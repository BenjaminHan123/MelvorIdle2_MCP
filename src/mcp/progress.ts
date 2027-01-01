import { z } from 'zod';
import { namesFor, type GameTerms } from '../lib/chinese-names.ts';
import { groupLabels, snapshotGroups, type PlayerSnapshot } from '../lib/player-snapshot.ts';
import { copyFor, guideHref, type GuideLanguage } from './language.ts';
import { readWebsiteJsonText, websiteUrl } from './website.ts';

const id = z.string().regex(/^[a-z0-9-]+$/);
const named = z.object({ gameId: z.string(), name: z.string() });
const objective = z.object({
  step: z.string(), task: z.string(), anchor: id, kind: z.string(), label: z.string(),
  skill: id.optional(), item: id.optional(), target: z.string(), required: z.number(),
});
const catalog = z.object({
  build: z.string(),
  quests: z.record(z.string(), z.object({ id, name: z.string(), objectives: z.array(objective) })),
  enemies: z.record(z.string(), z.object({ id, name: z.string() })),
  guilds: z.record(z.string(), z.object({
    skill: id, slug: id, points: z.number(), required: z.number().positive(), summary: z.string(),
  })),
  pets: z.array(named.extend({ skill: id })), bonfires: z.array(named), currencies: z.array(named),
  slayerMasters: z.array(named), courses: z.array(named),
  constellations: z.array(named.extend({ minorNodes: z.array(z.string()), majorNodes: z.array(z.string()) })),
});
const translations = z.object({ build: z.string(), guilds: z.record(z.string(), z.string()) });

// Only public, fixed paths are requested. No save data is sent with the lookup.
function publicTable<T>(path: string, schema: z.ZodType<T>) {
  let cached: { text: string; data: T } | undefined;
  return async () => {
    try {
      const text = await readWebsiteJsonText(path);
      if (cached?.text === text) return cached.data;
      const data = schema.parse(JSON.parse(text));
      cached = { text, data };
      return data;
    } catch {
      return undefined;
    }
  };
}
const readCatalog = publicTable('/api/guide/v1/save-goals.json', catalog);
const readTranslations = publicTable('/api/guide/v1/locales/zh-Hans/save-goals.json', translations);

export function extendedFields(snapshot: PlayerSnapshot) {
  return Object.fromEntries(snapshotGroups.slice(3).filter(k => snapshot[k] !== undefined).map(k => [k, snapshot[k]]));
}

// AgilityTechniqueExperienceTable uses its own curve, capped at 40 for these five techniques.
export function techniqueLevels(snapshot?: PlayerSnapshot) {
  const levels: Record<string, number> = {};
  const ratio = 2 ** (1 / 3.25);
  for (const name of ['Climbing', 'Jumping', 'Evading', 'Balancing', 'Rappelling']) {
    const xp = snapshot?.agility?.techniques['MelvorBase:' + name]?.xp;
    if (xp === undefined) continue;
    let level = 1;
    for (let n = 2; n <= 40; n++) {
      const threshold = Math.floor((n * n - n + 600 * ((2 ** (n / 3.25) - ratio) / (ratio - 1))) / 6);
      if (xp < threshold) break;
      level = n;
    }
    levels[name.toLowerCase()] = level;
  }
  return levels;
}

export async function progressAdvice(s: PlayerSnapshot, language: GuideLanguage, terms: GameTerms) {
  if (!snapshotGroups.slice(3).some(group => s[group] !== undefined) && !s.unavailableGroups?.length) return;
  const t = copyFor(language);
  const zh = language === 'zh-Hans';
  const [data, localized] = await Promise.all([readCatalog(), zh && s.masteryGuild ? readTranslations() : undefined]);
  const { gatheringName, itemName, skillName, enemyName, questName } = namesFor(terms);
  const href = (path: string) => websiteUrl(guideHref(language, path)).href;
  const nameOf = (rows: z.infer<typeof named>[] | undefined, key: string) =>
    gatheringName(language, rows?.find(row => row.gameId === key)?.name ?? key);
  const skillLabel = (key: string) => skillName(language, key, key);
  const levels = techniqueLevels(s);
  const warnings = (s.unavailableGroups ?? []).map(group => t('Unavailable: ', '读取失败：') + t(...groupLabels[group]));
  if (!data) warnings.push(t('Guide references unavailable. Keep unmatched IDs as unknown.', '未能获取攻略对照表，无法识别的 ID 保留为未知。'));
  const guildGoals = Object.entries(s.masteryGuild ?? {}).flatMap(([skill, guild]) => guild.inProgress.flatMap(row => {
    const task = data?.guilds[row.id];
    if (!task || task.skill !== skill || row.progress >= task.required) return [];
    const translated = localized && localized.build === data?.build ? localized.guilds[row.id] : undefined;
    return [{ skill, skillName: skillLabel(skill), id: row.id, objective: translated ?? task.summary,
      progress: row.progress, required: task.required, remaining: task.required - row.progress,
      points: task.points, url: href('/mastery-guilds/' + skill + '/#' + task.slug) }];
  })).sort((a,b) => b.progress / b.required - a.progress / a.required);
  const questInfo = (key: string) => {
    const q = data?.quests[key];
    return q ? { id: key, name: zh ? questName(q.id, q.name) : q.name, url: href('/quests/' + q.id + '/') } : { id: key };
  };
  const knownStock = (key: string) => s.bank?.[key] ?? (s.source === 'game-save' && s.bank && s.unmappedBankItems === 0 ? 0 : undefined);
  const active = s.quests?.active.map(q => {
    const guide = data?.quests[q.id];
    const objectives = q.steps.filter(step => step.state === 'active').flatMap(step =>
      step.tasks.filter(task => task.state === 'active').flatMap(task => {
        const matches = guide?.objectives.filter(o => o.step === step.id && o.task === task.id) ?? [];
        return matches.map(o => {
          const handIn = o.kind === 'Costs';
          const technique = o.kind === 'MelvorBase:AgilityTechniqueLevel';
          const progress = handIn ? (o.item ? knownStock(o.item) : undefined)
            : technique ? levels[o.target.split(':')[1]?.toLowerCase()]
            : o.kind === 'MelvorBase:AstrologyMajorNodeUnlockCount' ? s.astrology?.constellations[o.target]?.major.length
            : matches.length === 1 && task.goals.length === 1 ? task.goals[0].progress : undefined;
          return { label: o.item ? itemName(language, o.item, o.label) : gatheringName(language, o.label),
            equipped: o.item && s.loadout ? [...s.loadout.equipment, ...s.loadout.toolbelt]
              .filter(row => row.item === o.item).reduce((sum, row) => sum + row.quantity, 0) : undefined,
            skill: o.skill, item: o.item, required: o.required, kind: handIn ? 'reserve' : technique ? 'technique' : 'objective',
            progress: progress ?? null, remaining: progress === undefined ? null : Math.max(0, o.required - progress),
            url: href('/quests/' + guide!.id + '/#' + o.anchor) };
        });
      }));
    return { ...questInfo(q.id), objectives };
  });
  const slayer = s.slayer?.active.map(task => {
    const enemy = data?.enemies[task.enemy];
    return { master: nameOf(data?.slayerMasters, task.master),
      target: enemy ? zh ? enemyName(enemy.id, enemy.name) : enemy.name : task.enemy,
      remaining: Math.max(0, task.length - task.progress), url: enemy && href('/combat/' + enemy.id + '/') };
  });
  const gear = (row: { slot: string; item: string; quantity: number }) => ({
    ...row, slotName: gatheringName(language, row.slot.replace(/^MelvorBase:/, '')),
    name: itemName(language, row.item, row.item),
  });
  const food = s.loadout?.food;
  const foodStock = food ? knownStock(food) ?? null : null;
  const handIns: Record<string, number> = Object.create(null);
  for (const quest of active ?? []) for (const row of quest.objectives) {
    if (row.kind === 'reserve' && row.item) handIns[row.item] = (handIns[row.item] ?? 0) + row.required;
  }
  const activeSkills = new Set(active?.flatMap(q => q.objectives.flatMap(o => o.skill && o.remaining !== 0 ? [o.skill] : [])));
  if (slayer?.some(row => row.remaining > 0)) activeSkills.add('slayer');
  const focus = [...new Set([...activeSkills, ...guildGoals.slice(0, 3).map(g => g.skill)])];
  const constellations = Object.entries(s.astrology?.constellations ?? {}).map(([key, row]) => {
    const star = data?.constellations.find(c => c.gameId === key);
    const missing = (nodes: string[], owned: string[]) => nodes.filter(n => !owned.includes('MelvorBase:' + n) && !owned.includes(n));
    return { id: key, name: nameOf(data?.constellations, key), knowledge: row.knowledge,
      studied: s.astrology?.studied === key, selected: s.astrology?.selected === key,
      missingMinor: star && missing(star.minorNodes, row.minor), missingMajor: star && missing(star.majorNodes, row.major) };
  });
  return {
    build: data?.build, warnings, focus,
    wallet: s.currencies && Object.entries(s.currencies).map(([key, amount]) => ({ name: nameOf(data?.currencies, key), amount })),
    quests: s.quests && { handIns, readyToClaim: s.quests.completed.map(questInfo), claimed: s.quests.claimed.map(questInfo), active,
      note: t('Reserve hand-ins from the bank. Existing stock does not count toward new actions. Unknown progress is null.',
        '交付物品按仓库库存预留。需要新完成的动作不能用库存抵扣。未确认的进度显示为 null。') },
    masteryGuild: s.masteryGuild && { closest: guildGoals.slice(0, 10),
      note: t('Ranked by completion share among reported counters, up to ten per skill. Conditions and triggers are separate.',
        '按已分享计数任务的完成比例排序，每项技能最多取 10 条进行中记录。条件和触发任务另计。') },
    slayer, loadout: s.loadout && {
      equipment: s.loadout.equipment.map(gear), toolbelt: s.loadout.toolbelt.map(row => ({ ...gear(row), ownerName: skillLabel(row.owner) })),
      selectedFood: food ? itemName(language, food, food) : null,
      foodStock,
      advice: !food || foodStock === 0 ? t('Check food before combat. No selected food or no known stock.', '开战前请补充并选好食物。')
        : t('Check the maximum hit before idling. Equipped items are excluded from crafting stock.', '挂机前请核对最大单次伤害。已穿戴物品不计入制作库存。'),
      check: href('/tools/can-i-idle/') },
    pets: s.pets && { unlocked: s.pets.unlocked.map(p => nameOf(data?.pets, p.id)),
      unconfirmedSkillPets: data?.pets.filter(p => !s.pets!.unlocked.some(u => u.id === p.gameId))
        .map(p => ({ skill: skillLabel(p.skill), name: nameOf(data?.pets, p.gameId) })), url: href('/pets/') },
    bonfire: s.bonfire && { name: s.bonfire.bonfireId && nameOf(data?.bonfires, s.bonfire.bonfireId),
      percentLeft: Math.round(s.bonfire.fractionLeft * 100), state: !s.bonfire.isActive ? t('Inactive','未点燃') : s.bonfire.paused ? t('Paused','暂停') : t('Burning','燃烧中') },
    astrology: s.astrology && { constellations, url: href('/skills/astrology/') },
    agility: s.agility && { techniques: Object.entries(levels).map(([key, level]) => ({
      name: gatheringName(language, key[0].toUpperCase() + key.slice(1)), level })),
      course: s.agility.activeCourse && nameOf(data?.courses, s.agility.activeCourse) },
  };
}
