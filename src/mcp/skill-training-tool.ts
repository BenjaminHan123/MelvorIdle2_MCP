import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { courseSeconds, planMeasured, planRecipes, planThieving, type StageUsage } from '../lib/extra-skill-plan.ts';
import { playerSnapshot, type PlayerSnapshot } from '../lib/player-snapshot.ts';
import { hasSkillGate, measuredSkills, planCooking, planGathering, plannedSkills, type Product } from '../lib/skill-plan.ts';
import { baseSupplySources, skillPlanDataPath, type PlannerData } from '../lib/skill-plan-data.ts';
import { planSmithing } from '../lib/smithing-plan.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { calculatorPaths, calculatorUrl, readWebsiteJson, websiteUrl } from './website.ts';

const quantity = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const level = z.number().int().min(1).max(99);
const skills = z.enum(plannedSkills);

export const skillTrainingInput = z.object({
  skill: skills,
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
  agilityTechniques: z.object({ climbing: level.optional(), jumping: level.optional(), evading: level.optional() }).strict().optional(),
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

export async function describeSkillTraining(input: z.infer<typeof skillTrainingInput>, snapshot: PlayerSnapshot | undefined = input.snapshot) {
  const { skill, current, targetLevel, sample, supplyRates } = input;
  const progress = current ?? snapshot?.skills?.[skill];
  if (!progress) return problem(`Provide the current ${skill} level or total XP, or a snapshot that includes this skill.`);
  const data = await readWebsiteJson(skillPlanDataPath) as PlannerData;
  const { thresholds } = data;
  const originalXp = ('xp' in progress ? progress.xp : undefined)
    ?? thresholds[('level' in progress ? progress.level ?? 0 : 0) - 1];
  if (originalXp === undefined || targetLevel > thresholds.length) {
    return problem(`Use a current and target level in the published range, 1–${thresholds.length}.`);
  }
  const getLevel = (xp: number) => thresholds.findLastIndex(value => value <= xp) + 1;
  const currentLevel = getLevel(originalXp);
  const measured = measuredSkills.some(id => id === skill);
  const remainingXp = Math.max(0, thresholds[targetLevel - 1] - originalXp);
  if (measured && remainingXp && !sample) {
    return problem(`To plan ${skill}, supply a timed sample with minutes, XP gained, and any net supplies spent. Use the same setup you intend to train with.`);
  }

  const levels = Object.fromEntries(Object.entries(snapshot?.skills ?? {}).map(([id, value]) => [id,
    value.xp === undefined ? value.level! : getLevel(value.xp)]));
  Object.assign(levels, input.otherLevels);
  const bank = Object.assign(Object.create(null) as Record<string, number>, snapshot?.bank, input.bank);
  const settings = { thresholds, currentXp: originalXp, targetLevel, bank };
  const materials: (StageUsage & { smelted?: number })[] = [];
  const stages: Stage[] = [];
  const shortages: Shortage[] = [];
  const notes: string[] = [];
  const items = new Map(data.items.map(item => [item.id, item]));
  const itemInfo = (id: string) => {
    const item = items.get(id);
    return item ? { id, name: item.name, url: websiteUrl(item.href).href } : { id, name: id };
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
      : { action: `Mine ${itemInfo(row.item).name}`, skill: 'mining', level: row.level },
      access: row.level === undefined ? undefined : levels.mining === undefined ? 'assumed' as const
        : levels.mining < row.level ? 'locked' as const : undefined })));
    notes.push('Base ore tiers, recipes and deposit speeds. Extra smelting earns XP and is counted in supply time.');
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
    notes.push('Uses expected burns and standard Fishing catches. Supplied Fishing level limits catch sources.');
  } else if (remainingXp && skill === 'thieving') {
    const plan = planThieving({ ...settings, targets: data.thieving });
    xpGained = plan.xpGained;
    stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.end, action: `${row.target.name} · ${row.target.area}`,
      actionId: row.target.id, actions: row.attempts, successes: row.completions,
      maxHpPerFailure: row.target.damage, xp: row.xp, seconds: row.seconds })));
    notes.push('Uses base Perception, repeated attempts and failure stun time. Food and recovery downtime are excluded.');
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
      notes.push(skill === 'farming' ? 'Uses manually tended, single-harvest allotments. Growth time assumes healthy crops and prompt harvesting.'
        : 'Uses repeatable base recipes with level-only requirements, carrying outputs into subsequent stages.');
    } else {
      stages.push({ startLevel: plan.start, endLevel: targetLevel, action: 'Repeat the measured setup', xp: plan.xpGained,
        seconds: plan.trainingSeconds, sampleXpPerHour: 60 * sample!.xp / sample!.minutes });
      notes.push('Holds measured XP and net supply consumption constant for the current setup.');
    }
  } else if (remainingXp) {
    const actions = skill === 'astrology' ? data.astrology
      .filter(row => input.astrologyRequirementsMet || hasSkillGate(row.requirements, levels))
      .map(row => ({ ...row, products: [{ item: 'knowledge', perAction: row.knowledge }] }))
      : skill === 'agility' ? data.agility.map(row => ({ ...row, seconds: courseSeconds(row, input.agilityTechniques ?? {}), products: [] }))
      : data[skill as 'mining' | 'fishing' | 'woodcutting'];
    if (!actions.some(row => row.level <= currentLevel)) {
      const gates = data.astrology.filter(row => row.level <= currentLevel).flatMap(row => row.requirements)
        .map(row => `${row.skill} ${row.level}`).join(' or ');
      return problem(`No constellation can be studied with the supplied levels. Provide the secondary levels${gates ? ` (${gates})` : ''} or confirm the requirements with astrologyRequirementsMet.`);
    }
    const plan = planGathering({ ...settings, actions });
    xpGained = plan.xpGained;
    stages.push(...plan.stages.map(row => ({ startLevel: row.start, endLevel: row.end, action: row.action.name,
      actionId: row.action.id, url: items.has(row.action.id) ? itemInfo(row.action.id).url : undefined,
      actions: row.actions, xp: row.xp, seconds: row.seconds, outputs: row.products })));
    notes.push(skill === 'agility' ? 'Uses free, repeatable courses with expected restarts and technique levels held fixed.'
      : skill === 'astrology' ? 'Uses base study times and unlocked constellations. Time to train secondary skills is excluded.'
      : skill === 'fishing' ? 'Base casts all grant XP. Expected ordinary catches exclude junk, bait and priority fishing.'
      : 'Uses base rates and excludes equipment bonuses and actions with extra unlock requirements.');
  }

  if (materials.some(row => !Number.isSafeInteger(row.used))) {
    return problem('Use a smaller goal or a larger sample to keep supply counts within the supported range.');
  }
  const trainingSeconds = stages.reduce((sum, row) => sum + row.seconds, 0);
  const missing = shortages.map(row => {
    const unitsPerHour = supplyRates && Object.hasOwn(supplyRates, row.item) ? supplyRates[row.item] : undefined;
    const seconds = row.seconds ?? (unitsPerHour === undefined ? null : 3600 * row.quantity / unitsPerHour);
    return { item: itemInfo(row.item), quantity: row.quantity, seconds, source: row.source, access: row.access,
      measuredUnitsPerHour: row.seconds === undefined ? unitsPerHour : undefined };
  });
  const knownSupplySeconds = smeltingSeconds + missing.reduce((sum, row) => sum + (row.seconds ?? 0), 0);
  const supplySeconds = missing.some(row => row.seconds === null) ? null : knownSupplySeconds;
  const conditionalOnAccess = missing.some(row => row.access !== undefined);
  if (conditionalOnAccess) notes.push('Supply estimates with assumed or locked sources require access. Time to unlock those sources is excluded.');
  if (supplySeconds === null) notes.push('Enter measured units per hour for untimed shortages to calculate a complete total.');
  if (materials.some(row => !Object.hasOwn(bank, row.item))
    && !(snapshot?.source === 'game-save' && snapshot.bank && snapshot.unmappedBankItems === 0)) {
    notes.push('Unlisted bank quantities were assumed to be zero. Supply counts to account for additional stock.');
  }

  return ok({ skill, mode: measured ? 'measured' : 'automatic', currentLevel, currentXp: originalXp, targetLevel, remainingXp,
    xpGained, finalXp: originalXp + xpGained, trainingSeconds, smeltingSeconds, knownSupplySeconds, supplySeconds,
    totalSeconds: supplySeconds === null ? null : trainingSeconds + supplySeconds, conditionalOnAccess,
    stages: stages.map(row => ({ ...row, outputs: row.outputs?.map(output => ({ ...itemInfo(output.item), count: output.count })) })),
    materials: materials.map(({ item, ...row }) => ({ item: itemInfo(item), ...row })), shortages: missing, notes,
    calculatorUrl: calculatorUrl(calculatorPaths.xp + '#xp-mode', { mode: 'skill', skill }) });
}

export function registerSkillTraining(server: McpServer) {
  server.registerTool('plan_skill_training', {
    title: 'Plan Melvor Idle 2 training by skill',
    description: 'Plan from current level or XP to a target level for any of the 25 skills. Use explicit inputs or an authorized My character snapshot. Returns staged actions, XP, stock and carried outputs, shortages, and separate training and supply time. Ranching, Hunting, Attack, Strength, Defence, Hitpoints, Ranged, Magic, Prayer and Slayer require a timed XP sample. Never request a raw save or upload an unshared bank.',
    annotations: readOnly,
    inputSchema: skillTrainingInput,
  }, async input => describeSkillTraining(input));
}
