import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { legacyTermAliases } from '../lib/chinese-terms.ts';
import { techniqueLevels, progressAdvice } from './progress.ts';
import { dictionaryFor } from './lexicon.ts';
import { chineseSkills, namesFor } from '../lib/chinese-names.ts';
import { courseSeconds, planMeasured, planRecipes, planThieving, type StageUsage } from '../lib/extra-skill-plan.ts';
import { playerSnapshot, type PlayerSnapshot } from '../lib/player-snapshot.ts';
import { hasSkillGate, measuredSkills, planCooking, planGathering, plannedSkills, type Product } from '../lib/skill-plan.ts';
import { baseSupplySources, skillPlanDataPath, type PlannerData } from '../lib/skill-plan-data.ts';
import { planSmithing } from '../lib/smithing-plan.ts';
import { copyFor, guideHref, languageInput, responseLanguage } from './language.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { calculatorPaths, calculatorUrl, readWebsiteJson, websiteUrl } from './website.ts';

const quantity = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const level = z.number().int().min(1).max(99);
const skills = z.enum(plannedSkills);
const skillByName = new Map(plannedSkills.flatMap(skill =>
  [chineseSkills[skill], ...(legacyTermAliases[skill] ?? [])].map(name => [name, skill] as const)));

export const skillTrainingInput = z.object({
  skill: z.enum([...plannedSkills, ...skillByName.keys()]).describe('Skill ID or Simplified Chinese name, such as smithing or 锻造.'),
  language: languageInput,
  targetLevel: level,
  current: z.union([z.object({ level }).strict(), z.object({ xp: z.number().min(0).max(Number.MAX_SAFE_INTEGER) }).strict()])
    .optional().describe('Current total XP or level. Overrides shared skill progress. A level starts at its XP threshold.'),
  snapshot: playerSnapshot.optional().describe('Optional player snapshot JSON explicitly shared from My character.'),
  bank: z.record(id, quantity).optional().describe('Bank counts keyed by item ID from search_wiki. Provided counts override the snapshot.'),
  otherLevels: z.partialRecord(skills, level).optional()
    .describe('Overrides shared levels for material sources and secondary skill requirements.'),
  supplyRates: z.record(id, z.number().min(0.01).max(1e9)).optional()
    .describe('Measured units per hour keyed by item ID for shortages without a modeled source.'),
  cookingProficiencyBonus: z.number().min(-1000).max(1000).default(0),
  farmingPlots: z.number().int().min(1).max(10).default(1).describe('Owned allotment plots to plant in parallel.'),
  astrologyRequirementsMet: z.boolean().default(false).describe('Set only if the player confirms the secondary skill requirements are met.'),
  agilityTechniques: z.object({ climbing: level.optional(), jumping: level.optional(), evading: level.optional(), balancing: level.optional(), rappelling: level.optional() }).strict().optional(),
  sample: z.object({
    minutes: z.number().min(0.01).max(1e6),
    xp: z.number().min(0.0001).max(1e9),
    supplies: z.array(z.object({ item: id, count: quantity }).strict()).max(50).default([])
      .describe('Net amount of each supply consumed during the sample.'),
  }).strict().optional().describe('Timed XP sample with the current setup for Ranching, Hunting or a combat skill.'),
}).strict();

type Shortage = {
  item: string; quantity: number; seconds?: number;
  source?: { action: string; skill?: string; level?: number; casts?: number };
  access?: 'assumed' | 'locked';
};
type Stage = {
  startLevel: number; endLevel: number; action: string; actionId?: string; url?: string; actions?: number;
  xp: number; seconds: number; outputs?: Product[]; extraSmelting?: { action: string; batches: number; seconds: number };
  successes?: number; maxHpPerFailure?: number; growthCycles?: number; sampleXpPerHour?: number;
};

export function trainingContext(data: PlannerData, terms?: Awaited<ReturnType<typeof dictionaryFor>>, guidance?: Awaited<ReturnType<typeof progressAdvice>>) {
  return { data, terms, guidance, items: new Map(data.items.map(item => [item.id, item])) };
}

export async function computeSkillTraining(input: z.infer<typeof skillTrainingInput>, snapshot: PlayerSnapshot | undefined = input.snapshot,
  context?: ReturnType<typeof trainingContext>) {
  const { current, targetLevel, sample, supplyRates } = input;
  const language = responseLanguage(input.language, input.skill);
  const terms = context?.terms ?? await dictionaryFor(language);
  const { actionName, gatheringName, itemName, skillName } = namesFor(terms);
  const skill = skillByName.get(input.skill) ?? skills.parse(input.skill);
  const t = copyFor(language);
  const skillLabel = skillName(language, skill, skill);
  const progress = current ?? snapshot?.skills?.[skill];
  if (!progress) return t(`Provide the current ${skill} level or total XP, or a snapshot that includes this skill.`,
    `请提供${skillLabel}的当前等级、累计经验或包含该技能的角色快照。`);
  const { data, items } = context ?? trainingContext(await readWebsiteJson(skillPlanDataPath) as PlannerData);
  const { thresholds } = data;
  const originalXp = ('xp' in progress ? progress.xp : undefined)
    ?? thresholds[('level' in progress ? progress.level ?? 0 : 0) - 1];
  if (originalXp === undefined || targetLevel > thresholds.length) {
    return t(`Use a current and target level in the published range, 1–${thresholds.length}.`,
      `当前等级和目标等级须在 1–${thresholds.length} 级之间。`);
  }
  const getLevel = (xp: number) => thresholds.findLastIndex(value => value <= xp) + 1;
  const currentLevel = getLevel(originalXp);
  const measured = measuredSkills.some(id => id === skill);
  const remainingXp = Math.max(0, thresholds[targetLevel - 1] - originalXp);
  if (measured && remainingXp && !sample) {
    return t(`To plan ${skill}, supply a timed sample with minutes, XP gained, and any net supplies spent. Use the same setup you intend to train with.`,
      `规划${skillLabel}需要实测样本。请用打算练级的配置记录时长（分钟）、获得的经验和净消耗补给。`);
  }

  const levels = Object.fromEntries(Object.entries(snapshot?.skills ?? {}).map(([id, value]) => [id,
    value.xp === undefined ? value.level! : getLevel(value.xp)]));
  Object.assign(levels, input.otherLevels);
  const bank = Object.assign(Object.create(null) as Record<string, number>, snapshot?.bank, input.bank);
  const guidance = context ? context.guidance : snapshot && await progressAdvice(snapshot, language, terms);
  const reserved: Record<string, number> = Object.create(null);
  for (const [item, required] of Object.entries(guidance?.quests?.handIns ?? {})) {
    if (!bank[item]) continue;
    const hold = Math.min(required, bank[item]);
    bank[item] -= hold;
    reserved[item] = hold;
  }
  const techniques = { ...techniqueLevels(snapshot), ...input.agilityTechniques };
  const settings = { thresholds, currentXp: originalXp, targetLevel, bank };
  const materials: (StageUsage & { smelted?: number })[] = [];
  const stages: Stage[] = [];
  const shortages: Shortage[] = [];
  const notes: string[] = [];
  if (Object.keys(reserved).length) notes.push(t('Active quest hand-ins are reserved before using bank stock.',
    '优先为进行中的任务预留交付物品，再抵扣仓库库存。'));
  const itemInfo = (id: string) => {
    const item = items.get(id);
    const name = itemName(language, id, item?.name ?? id);
    return item ? { id, name, url: websiteUrl(item.href).href } : { id, name };
  };
  let xpGained = 0;
  let smeltingSeconds = 0;

  if (remainingXp && skill === 'smithing') {
    const plan = planSmithing({ ...settings, route: data.smithing, mining: data.rates });
    xpGained = plan.xpGained;
    smeltingSeconds = plan.smeltingSeconds;
    materials.push(...plan.materials);
    stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.finish, action: row.recipe.name,
      actionId: row.recipe.id, url: itemInfo(row.recipe.id).url, actions: row.actions, seconds: row.seconds, xp: row.xp,
      outputs: row.actions ? [{ item: row.recipe.product.item, count: row.actions * row.recipe.product.count }] : [],
      extraSmelting: row.smelts ? { action: row.recipe.smelt!.name, batches: row.smelts, seconds: row.smeltSeconds } : undefined })));
    shortages.push(...plan.shortages.map(row => ({ ...row, source: row.level === undefined ? undefined
      : { action: `Mine ${items.get(row.item)?.name ?? row.item}`, skill: 'mining', level: row.level },
      access: row.level === undefined ? undefined : levels.mining === undefined ? 'assumed' as const
        : levels.mining < row.level ? 'locked' as const : undefined })));
    notes.push(t('Base ore tiers, recipes and deposit speeds. Extra smelting earns XP and is counted in supply time.',
      '按基础矿石档位、配方和采矿速度估算。额外熔炼获得的经验计入锻造，耗时计入补料。'));
  } else if (remainingXp && skill === 'cooking') {
    const plan = planCooking({ ...settings, recipes: data.cooking, fishing: data.fishing,
      fishingLevel: levels.fishing, proficiencyBonus: input.cookingProficiencyBonus });
    xpGained = plan.xpGained;
    materials.push(...plan.materials);
    stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.end, action: `Cook ${row.recipe.name}`,
      actionId: row.recipe.id, url: itemInfo(row.recipe.id).url, actions: row.attempts, successes: row.successes,
      xp: row.xp, seconds: row.seconds, outputs: [{ item: row.recipe.id, count: row.successes * row.recipe.yield }] })));
    shortages.push(...plan.supplies.map(row => ({ item: row.item, quantity: row.quantity, seconds: row.seconds,
      source: { action: row.source.name, skill: 'fishing', level: row.source.level, casts: row.casts },
      access: levels.fishing === undefined ? 'assumed' as const : undefined })));
    notes.push(t('Uses expected burns and standard Fishing catches. Supplied Fishing level limits catch sources.',
      '计入预计烧焦次数，仅使用普通渔获。提供钓鱼等级后，按已解锁钓点补料。'));
  } else if (remainingXp && skill === 'thieving') {
    const plan = planThieving({ ...settings, targets: data.thieving });
    xpGained = plan.xpGained;
    stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.end, action: `${row.target.name} · ${row.target.area}`,
      actionId: row.target.id, actions: row.attempts, successes: row.completions,
      maxHpPerFailure: row.target.damage, xp: row.xp, seconds: row.seconds })));
    notes.push(t('Uses base Perception, repeated attempts and failure stun time. Food and recovery downtime are excluded.',
      '按基础感知、重复尝试和失败眩晕估算。食物和恢复时间另计。'));
  } else if (remainingXp && (measured || data.artisanRoutes[skill])) {
    const sources = baseSupplySources(data, levels);
    const plan = measured ? planMeasured({ ...settings, sampleXp: sample!.xp, sampleMinutes: sample!.minutes, spent: sample!.supplies })
      : planRecipes({ ...settings, recipes: data.artisanRoutes[skill]!, supply: sources,
        ...(skill === 'farming' && { plotLevels: data.plots, plots: input.farmingPlots }) });
    xpGained = plan.xpGained;
    materials.push(...plan.materials);
    shortages.push(...plan.materials.filter(row => row.missing > 0).map(row => {
      const source = sources[row.item];
      return { item: row.item, quantity: row.missing, source,
        seconds: source && Math.ceil(row.missing / source.perAction) * source.seconds,
        access: source && levels[source.skill] === undefined ? 'assumed' as const : undefined };
    }));
    if ('stages' in plan) {
      stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.end, action: row.recipe.name,
        actionId: row.recipe.id, url: websiteUrl(row.recipe.href ?? `/skills/${skill}/`).href, actions: row.actions,
        xp: row.xp, seconds: row.seconds, growthCycles: skill === 'farming' ? row.cycles : undefined,
        outputs: row.recipe.outputs.map(product => ({ ...product, count: product.count * row.actions })) })));
      notes.push(skill === 'farming' ? t('Uses manually tended, single-harvest allotments. Growth time assumes healthy crops and prompt harvesting.',
        '使用手动照料、收获一次的地块。生长时间按作物健康且及时收获估算。')
        : t('Uses repeatable base recipes with level-only requirements, carrying outputs into subsequent stages.',
          '使用仅有等级门槛的可重复基础配方，前一阶段产出可抵扣后续用料。'));
    } else {
      stages.push({ startLevel: plan.start, endLevel: targetLevel, action: t('Repeat the measured setup', '按实测配置继续练级'), xp: plan.xpGained,
        seconds: plan.trainingSeconds, sampleXpPerHour: 60 * sample!.xp / sample!.minutes });
      notes.push(t('Holds measured XP and net supply consumption constant for the current setup.',
        '按实测的经验速率和净消耗速率估算，假定练级期间配置保持一致。'));
    }
  } else if (remainingXp) {
    const actions = skill === 'astrology' ? data.astrology
      .filter(row => input.astrologyRequirementsMet || hasSkillGate(row.requirements, levels))
      .map(row => ({ ...row, products: [{ item: 'knowledge', perAction: row.knowledge }] }))
      : skill === 'agility' ? data.agility.map(row => ({ ...row, seconds: courseSeconds(row, techniques), products: [] }))
      : data[skill as 'mining' | 'fishing' | 'woodcutting'];
    if (!actions.some(row => row.level <= currentLevel)) {
      const gates = data.astrology.filter(row => row.level <= currentLevel).flatMap(row => row.requirements)
        .map(row => `${skillName(language, row.skill, row.skill)} ${row.level}`).join(t(' or ', ' 或 '));
      return t(`No constellation can be studied with the supplied levels. Provide the secondary levels${gates ? ` (${gates})` : ''} or confirm the requirements with astrologyRequirementsMet.`,
        `按提供的等级暂无可研究星座。请填写辅助技能等级${gates ? `（${gates}）` : ''}，或用 astrologyRequirementsMet 确认已满足条件。`);
    }
    const plan = planGathering({ ...settings, actions });
    xpGained = plan.xpGained;
    stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.end, action: row.action.name,
      actionId: row.action.id, url: items.has(row.action.id) ? itemInfo(row.action.id).url : undefined,
      actions: row.actions, xp: row.xp, seconds: row.seconds, outputs: row.products })));
    notes.push(skill === 'agility' ? t('Uses free, repeatable courses with expected restarts and technique levels held fixed.',
      '使用可重复的免费课程，技巧等级固定，计入失败重来时间。')
      : skill === 'astrology' ? t('Uses base study times and unlocked constellations. Time to train secondary skills is excluded.',
        '按已解锁星座的基础研究时间估算，训练辅助技能的时间另计。')
      : skill === 'fishing' ? t('Base casts all grant XP. Expected ordinary catches exclude junk, bait and priority fishing.',
        '每次基础投竿都给经验。普通渔获期望排除杂物、诱饵和优先钓取。')
      : t('Uses base rates and excludes equipment bonuses and actions with extra unlock requirements.',
        '按基础速率估算，排除装备加成和要求额外解锁的动作。'));
  }

  if (materials.some(row => !Number.isSafeInteger(row.used))) {
    return t('Use a smaller goal or a larger sample to keep supply counts within the supported range.',
      '请缩小目标或增大实测样本，使补给数量落在支持范围内。');
  }
  const trainingSeconds = stages.reduce((sum, row) => sum + row.seconds, 0);
  const missing = shortages.map(row => {
    const unitsPerHour = supplyRates && Object.hasOwn(supplyRates, row.item) ? supplyRates[row.item] : undefined;
    const seconds = row.seconds ?? (unitsPerHour === undefined ? null : 3600 * row.quantity / unitsPerHour);
    const source = row.source && { ...row.source, action: localAction(row.source.action),
      ...(language === 'zh-Hans' && row.source.skill && { skillName: skillName(language, row.source.skill, row.source.skill) }) };
    return { item: itemInfo(row.item), quantity: row.quantity, seconds, source, access: row.access,
      measuredUnitsPerHour: row.seconds === undefined ? unitsPerHour : undefined };
  });
  const knownSupplySeconds = smeltingSeconds + missing.reduce((sum, row) => sum + (row.seconds ?? 0), 0);
  const supplySeconds = missing.some(row => row.seconds === null) ? null : knownSupplySeconds;
  const conditionalOnAccess = missing.some(row => row.access !== undefined);
  if (conditionalOnAccess) notes.push(t('Supply estimates with assumed or locked sources require access. Time to unlock those sources is excluded.',
    '标记为假定可用或未解锁的来源须先满足条件。补料时间不含解锁耗时。'));
  if (supplySeconds === null) notes.push(t('Enter measured units per hour for untimed shortages to calculate a complete total.',
    '请为无法估时的缺料填写每小时实测产量，以计算完整用时。'));
  if (materials.some(row => !Object.hasOwn(bank, row.item))
    && !(snapshot?.source === 'game-save' && snapshot.bank && snapshot.unmappedBankItems === 0)) {
    notes.push(t('Unlisted bank quantities were assumed to be zero. Supply counts to account for additional stock.',
      '未列出的库存按零计算。补充库存数量后可重新抵扣。'));
  }

  function localAction(name: string) {
    const action = actionName(language, name);
    return action === name ? gatheringName(language, name) : action;
  }

  return { skill, ...(language === 'zh-Hans' && { skillName: skillLabel }),
    ...(Object.keys(reserved).length && { reservedForQuests: reserved }),
    ...(skill === 'agility' && { techniqueLevels: techniques }),
    ...(!context && guidance && { guidance }),
    mode: measured ? 'measured' : 'automatic', currentLevel, currentXp: originalXp, targetLevel, remainingXp,
    xpGained, finalXp: originalXp + xpGained, trainingSeconds, smeltingSeconds, knownSupplySeconds, supplySeconds,
    totalSeconds: supplySeconds === null ? null : trainingSeconds + supplySeconds, conditionalOnAccess,
    stages: stages.map(row => ({ ...row, action: localAction(row.action),
      ...(row.extraSmelting && { extraSmelting: { ...row.extraSmelting, action: localAction(row.extraSmelting.action) } }),
      outputs: row.outputs?.map(output => ({ ...itemInfo(output.item), count: output.count })) })),
    materials: materials.map(({ item, ...row }) => ({ item: itemInfo(item), ...row })), shortages: missing, notes,
    calculatorUrl: calculatorUrl(guideHref(language, calculatorPaths.xp + '#xp-mode'), { mode: 'skill', skill }) };
}

export async function describeSkillTraining(input: z.infer<typeof skillTrainingInput>, snapshot = input.snapshot) {
  const result = await computeSkillTraining(input, snapshot);
  return typeof result === 'string' ? problem(result) : ok(result);
}

export function registerSkillTraining(server: McpServer) {
  server.registerTool('plan_skill_training', {
    title: 'Plan Melvor Idle 2 training by skill',
    description: 'Plan from current level or XP to a target level for any of the 25 skills. Use explicit inputs or an authorized My character snapshot. Returns staged actions, XP, stock and carried outputs, shortages, and separate training and supply time. Ranching, Hunting, Attack, Strength, Defence, Hitpoints, Ranged, Magic, Prayer and Slayer require a timed XP sample. Never request a raw save or upload an unshared bank.',
    annotations: readOnly,
    inputSchema: skillTrainingInput,
  }, async input => describeSkillTraining(input));
}
