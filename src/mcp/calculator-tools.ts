import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { dropEstimate, formatDropChance, idleCombatCheck, incomeEstimate, trainingPlan } from '../lib/calculators.ts';
import { labelsFor } from './lexicon.ts';
import { copyFor, guideHref, languageInput } from './language.ts';
import { readDrops, readIdleThreshold, readIncome, readXp } from './presets.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { calculatorPaths, calculatorUrl, websiteUrl } from './website.ts';

const amount = z.number().min(0).max(1e9);
const count = amount.int();
const positive = z.number().min(0.001).max(1e9);
const level = count.min(1);
const material = z.object({ name: z.string().trim().min(1).max(100), perAction: count.min(1), stock: count.default(0) }).strict();

const xpInput = z.object({
  language: languageInput,
  action: z.discriminatedUnion('mode', [
    z.object({
      mode: z.literal('preset'), id, stock: z.record(id, count).default({})
        .describe('Bank quantities keyed by material item ID, as returned by get_wiki_entry for the action.'),
    }).strict(),
    z.object({
      mode: z.literal('manual'), xpPerAction: positive, secondsPerAction: positive,
      productsPerAction: count.min(1).default(1), materials: z.array(material).max(20).default([]),
    }).strict(),
  ]),
  goal: z.discriminatedUnion('mode', [
    z.object({
      mode: z.literal('level'), targetLevel: level,
      current: z.union([
        z.object({ level }).strict(),
        z.object({ xp: amount }).strict(),
      ]).describe('Total current skill XP, or the current level at its starting threshold.'),
    }).strict(),
    z.object({ mode: z.literal('remaining'), xp: amount }).strict(),
    z.object({
      mode: z.literal('craft'), targetItems: count, existingItems: count.default(0),
      currentLevel: level.optional(),
    }).strict(),
  ]),
}).strict();

const dropInput = z.object({
  language: languageInput,
  kills: count, killsPerHour: amount.optional(), costPerKillGp: amount.default(0),
  drop: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('preset'), enemyId: id, itemId: id }).strict(),
    z.object({
      mode: z.literal('manual'), chance: z.number().min(0).max(1), quantityOnSuccess: amount,
      sellGp: amount.default(0), directGpPerKill: amount.default(0), otherLootGpPerKill: amount.default(0),
    }).strict(),
  ]),
}).strict();

const incomeInput = z.object({
  language: languageInput,
  routeId: id.optional(), activeSeconds: positive.optional(), gatheringSeconds: amount.optional(),
  units: amount.optional(), unitGp: amount.optional(), directGp: amount.optional(), otherGp: amount.optional(),
  costsGp: amount.optional(), stockValue: amount.optional(), goalGp: amount.default(0),
}).strict();

const idleInput = z.object({
  language: languageInput,
  maxHp: count.min(1), thresholdPercent: z.number().min(0).max(100).optional().describe('Defaults to the value displayed on the website.'),
  incomingDamage: count,
  food: z.object({
    available: count, usedPerMinute: z.number().min(0).max(1e6), minutes: z.number().min(1).max(1e6),
  }).strict().optional(),
}).strict();

export function registerCalculators(server: McpServer) {
  server.registerTool('calculate_xp', {
    title: 'XP and materials calculator',
    description: 'Plan actions, time, XP and missing materials for a target level, remaining XP, or a batch of items. Use an Action ID from search_wiki or supply your measured action values. Stock defaults to zero. Results use base rates unless you supply measured values.',
    annotations: readOnly,
    inputSchema: xpInput,
  }, async ({ action, goal, language = 'en' }) => {
    const { actionName, itemName } = await labelsFor(language);
    const t = copyFor(language);
    const published = action.mode === 'preset' || goal.mode === 'level' ? await readXp() : undefined;
    const preset = action.mode === 'preset' ? published?.presets.find(row => row.id === action.id) : undefined;
    if (action.mode === 'preset' && !preset) return problem(t('Unknown Action ID. Find an action with search_wiki and type Action.',
      '未知动作 ID。请用 search_wiki 并将 type 设为 Action 查找动作。'));
    const thresholds = published?.xp ?? [];
    const levels = goal.mode === 'level' ? [goal.targetLevel, 'level' in goal.current ? goal.current.level : 1]
      : goal.mode === 'craft' && preset && goal.currentLevel !== undefined ? [goal.currentLevel] : [];
    if (levels.some(value => value > thresholds.length)) {
      return problem(t(`Enter levels within the published XP table (1–${thresholds.length}).`, `请输入 1–${thresholds.length} 级。`));
    }
    const currentXp = goal.mode === 'level'
      ? 'xp' in goal.current ? goal.current.xp : thresholds[goal.current.level - 1]
      : goal.mode === 'craft' && goal.currentLevel !== undefined ? thresholds[goal.currentLevel - 1] : undefined;
    const remainingXp = goal.mode === 'remaining' ? goal.xp
      : goal.mode === 'level' ? Math.max(0, thresholds[goal.targetLevel - 1] - currentXp!) : 0;
    const remainingProducts = goal.mode === 'craft' ? Math.max(0, goal.targetItems - goal.existingItems) : 0;
    if (preset && currentXp !== undefined && currentXp < thresholds[preset.level - 1] && (remainingXp || remainingProducts)) {
      return problem(t(`${preset.name} unlocks at level ${preset.level}. Choose an earlier action or use progress after unlocking it.`,
        `${actionName(language, preset.name)}在 ${preset.level} 级解锁。请选择低阶动作，或填写解锁后的进度。`));
    }
    const settings = action.mode === 'manual'
      ? { xpPerAction: action.xpPerAction, seconds: action.secondsPerAction, productsPerAction: action.productsPerAction, materials: action.materials }
      : {
        xpPerAction: preset!.xp, seconds: preset!.seconds, productsPerAction: preset!.product.count,
        materials: preset!.materials.map(row => ({
          id: row.item, name: itemName(language, row.item, row.name), url: websiteUrl(row.href).href,
          perAction: row.count, stock: action.stock[row.item] ?? 0,
        })),
      };
    const plan = trainingPlan({ remainingXp, remainingProducts, ...settings });
    if (![plan.actions, plan.produced, ...plan.inputs.map(input => input.required)].every(Number.isSafeInteger)) {
      return problem(t('Use a smaller goal to keep action and material counts within the supported range.', '请缩小目标，使动作次数和材料数量落在支持范围内。'));
    }
    const params: Record<string, string | number> = { action: preset?.id ?? 'manual', mode: goal.mode };
    if (goal.mode === 'craft') Object.assign(params, { quantity: goal.targetItems, bankStock: goal.existingItems });
    return ok({
      calculatorUrl: calculatorUrl(guideHref(language, calculatorPaths.xp), params), goal, remainingXp, remainingProducts,
      action: preset && { id: preset.id, name: actionName(language, preset.name), unlockLevel: preset.level,
        product: { id: preset.product.item, name: itemName(language, preset.product.item, preset.productName) } },
      xpPerAction: settings.xpPerAction, secondsPerAction: settings.seconds, itemsPerAction: settings.productsPerAction,
      ...plan, assumptions: preset?.skill === 'farming'
        ? t('Base yield and time for one plot before crop losses and bonuses.', '使用单块地的基础产量和耗时，作物损失及加成另计。')
        : t('Uses the supplied or base action rates and materials without preservation or doubling.',
          '按输入值或基础动作速率和材料估算，材料保留和双倍产出另计。'),
    });
  });

  server.registerTool('calculate_drop', {
    title: 'Drop chance and loot calculator',
    description: 'Calculate the chance of at least one drop, expected items and GP from independent kills. Use an enemy and item ID for site presets or provide manual values. Chance inputs and numeric probability results are fractions from 0 to 1.',
    annotations: readOnly,
    inputSchema: dropInput,
  }, async ({ kills, killsPerHour, costPerKillGp, drop, language = 'en' }) => {
    const { enemyName, itemName } = await labelsFor(language);
    const t = copyFor(language);
    const preset = drop.mode === 'preset'
      ? (await readDrops()).find(row => row.key === `${drop.enemyId}:${drop.itemId}`) : undefined;
    if (drop.mode === 'preset' && !preset) {
      return problem(t('No calculator preset for this pair. Look up the enemy with get_wiki_entry and use manual values for an independent per-kill drop.',
        '没有这组怪物和物品的预设。可用 get_wiki_entry 查怪物掉落，再手动输入每次击杀的独立掉率。'));
    }
    const settings = drop.mode === 'manual'
      ? { chance: drop.chance, quantity: drop.quantityOnSuccess, price: drop.sellGp, directPerKill: drop.directGpPerKill, otherLootPerKill: drop.otherLootGpPerKill }
      : { chance: preset!.chance, quantity: preset!.average, price: preset!.price,
        directPerKill: preset!.directGp, otherLootPerKill: preset!.otherLootGp };
    const result = dropEstimate({ ...settings, attempts: kills, costPerKill: costPerKillGp, killsPerHour: killsPerHour ?? null });
    return ok({
      calculatorUrl: calculatorUrl(guideHref(language, calculatorPaths.drop), preset && drop.mode === 'preset' ? { enemy: drop.enemyId, item: drop.itemId } : {}),
      drop: preset && drop.mode === 'preset' && { enemy: language === 'zh-Hans' ? enemyName(drop.enemyId, preset.enemy) : preset.enemy,
        enemyUrl: websiteUrl(preset.enemyHref).href, item: itemName(language, drop.itemId, preset.item),
        itemUrl: websiteUrl(preset.itemHref).href, version: preset.version },
      kills, killsPerHour, ...settings, ...result,
      atLeastOneFormatted: formatDropChance(settings.chance, kills, result.atLeastOne),
      assumptions: t('Each kill has the same independent probability. GP values depend on the prices and costs shown.',
        '每次击杀的掉率相同且彼此独立。金币收益按列出的售价与成本计算。'),
    });
  });

  server.registerTool('calculate_gp', {
    title: 'GP income calculator',
    description: 'Calculate net GP, GP per hour and time to a GP goal from a website Income route ID or a measured run. Input fields override preset values. Active time is required for a manual run.',
    annotations: readOnly,
    inputSchema: incomeInput,
  }, async ({ routeId, goalGp, language = 'en', ...overrides }) => {
    const t = copyFor(language);
    const { gatheringName } = await labelsFor(language);
    const route = routeId ? (await readIncome()).find(preset => preset.id === routeId) : undefined;
    if (routeId && !route) return problem(t('Unknown Income route ID. Find routes with search_wiki and type Income route.',
      '未知收益路线 ID。请用 search_wiki 并将 type 设为 Income route 查找路线。'));
    const settings = {
      activeSeconds: undefined, gatheringSeconds: 0, units: 0, unitGp: 0, directGp: 0, otherGp: 0, costsGp: 0, stockValue: 0,
      ...route?.config, ...overrides,
    };
    const { activeSeconds, gatheringSeconds, directGp, otherGp, costsGp } = settings;
    if (activeSeconds == null || gatheringSeconds == null || directGp == null || otherGp == null || costsGp == null) {
      const missing = Object.entries(settings).filter(([, value]) => value == null).map(([key]) => key);
      return problem(t(`Supply measured values for: ${missing.join(', ')}.`, `请提供这些字段的实测值：${missing.join('、')}。`));
    }
    const result = incomeEstimate({ ...settings, activeSeconds, gatheringSeconds, directGp, otherGp, costsGp, goalGp });
    return ok({
      calculatorUrl: calculatorUrl(guideHref(language, calculatorPaths.gp), routeId ? { route: routeId } : {}),
      route: route && { id: route.id, name: gatheringName(language, route.name), basis: route.basis, description: route.description },
      inputs: { ...settings, goalGp }, ...result,
    });
  });

  server.registerTool('check_idle_combat', {
    title: 'Can I Idle? Auto Eat calculator',
    description: 'Check whether a specified hit leaves the player alive before Auto Eat. Supply the largest HP loss after protection, including concurrent effects before the next check. Optionally estimate food from a measured test fight.',
    annotations: readOnly,
    inputSchema: idleInput,
  }, async ({ maxHp, thresholdPercent: threshold, incomingDamage, food, language = 'en' }) => {
    const t = copyFor(language);
    const thresholdPercent = threshold ?? await readIdleThreshold();
    const result = idleCombatCheck(maxHp, thresholdPercent, incomingDamage);
    const needed = food ? Math.ceil(food.usedPerMinute * food.minutes) : undefined;
    return ok({
      calculatorUrl: calculatorUrl(calculatorPaths.idle), maxHp, thresholdPercent, incomingDamage, ...result,
      survivesEnteredHit: result.margin >= 0,
      food: food && needed !== undefined ? { ...food, needed, remaining: food.available - needed } : undefined,
      assumptions: t('Equip enough food and verify the smallest Auto Eat recovery takes HP above the threshold. Include specials and damage over time in the largest HP loss.',
        '备好食物，并确认最低一次自动进食回血能让生命值回到阈值以上。最大掉血量要计入特殊攻击和持续伤害。'),
    });
  });
}
