import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { progressAdvice } from './progress.ts';
import { dictionaryFor } from './lexicon.ts';
import { namesFor } from '../lib/chinese-names.ts';
import { playerSnapshot, snapshotFormat, type PlayerSnapshot } from '../lib/player-snapshot.ts';
import { cookingSuccess, measuredSkills, plannedSkills, type PlannedSkill } from '../lib/skill-plan.ts';
import { skillPlanDataPath, type PlannerData } from '../lib/skill-plan-data.ts';
import { copyFor, languageInput, type GuideLanguage } from './language.ts';
import { computeSkillTraining, skillTrainingInput, trainingContext } from './skill-training-tool.ts';
import { ok, problem, readOnly } from './tool-result.ts';
import { readWebsiteJson } from './website.ts';

export const recommendationOptions = z.object({ limit: z.number().int().min(1).max(5).default(3) }).strict();
export const nextStepsInput = recommendationOptions.extend({
  language: languageInput,
  snapshot: playerSnapshot.optional().describe('Only the progress JSON explicitly shared from My character.'),
  levels: skillTrainingInput.shape.otherLevels.describe('Manual skill levels keyed by skill ID, e.g. smithing, mining.'),
  bank: skillTrainingInput.shape.bank.describe('Manual bank counts by item ID. Use {} for an empty bank.'),
});

type Plan = Exclude<Awaited<ReturnType<typeof computeSkillTraining>>, string>;

function levelMilestones(data: PlannerData, skill: PlannedSkill, target: number, language: GuideLanguage, names: ReturnType<typeof namesFor>) {
  const { actionName, gatheringName } = names;
  const groups: Partial<Record<PlannedSkill, { level: number; name: string }[]>> = { ...data, ...data.artisanRoutes };
  const actions = groups[skill] ?? [];
  return actions.filter(row => row.level === target).slice(0, 3).map(row => {
    const name = actionName(language, row.name);
    return name === row.name ? gatheringName(language, name) : name;
  });
}

function firstStep(plan: Plan) {
  const shortage = plan.shortages[0];
  if (shortage) return { kind: 'gather', action: shortage.source!.action, item: shortage.item, quantity: shortage.quantity };
  const stage = plan.stages[0];
  if (stage.extraSmelting) return { kind: 'smelt', action: stage.extraSmelting.action, actions: stage.extraSmelting.batches };
  return { kind: 'train', action: stage.action, actions: Math.ceil(stage.actions!) };
}

function rankRoute(plan: Plan, started: (skill: PlannedSkill) => boolean, t: ReturnType<typeof copyFor>) {
  if (plan.skill === 'woodcutting' && plan.currentLevel === 1 && !started('mining') && !started('fishing') && !started('smithing')) {
    return [0, t('On the tutorial path, level 2 opens Mining and Fishing.', '按新手教程推进时，伐木 2 级可开启采矿和钓鱼。')] as const;
  }
  if (plan.skill === 'mining' && plan.currentLevel === 1 && !started('smithing')) {
    return [1, t('On the tutorial path, level 2 opens Smithing.', '按新手教程推进时，采矿 2 级可开启锻造。')] as const;
  }
  if (plan.skill === 'thieving') {
    return [6, t('Check damage per failure and food before attempting this route.', '失败会受伤，开始前请核对单次伤害和食物储备。')] as const;
  }
  if (plan.materials.some(row => row.bank > 0)) {
    if (!plan.shortages.length) return [2, t('The shared stock covers the estimated materials.', '现有库存足够覆盖预计用料。')] as const;
    return [3, t('Use existing stock after gathering the shortfall.', '补齐缺口后即可利用现有库存升级。')] as const;
  }
  if (!plan.shortages.length) return [4, t('No additional materials are modeled for this route.', '按基础模型无需另备材料。')] as const;
  return [5, t('Your gathering levels cover the missing supplies.', '已有采集等级满足补料要求。')] as const;
}

// The normal planner may prefer a higher tier even when an older recipe is fully funded.
async function preferStockedRoute(plan: Plan, input: z.infer<typeof skillTrainingInput>, snapshot: PlayerSnapshot,
  context: ReturnType<typeof trainingContext>) {
  const { bank } = snapshot;
  if (!plan.shortages.length || !bank) return plan;
  const { data } = context;
  const { skill, currentLevel, remainingXp } = plan;
  const alternatives: PlannerData[] = [];
  if (skill === 'smithing') {
    for (const recipe of data.smithing) {
      if (recipe.level > currentLevel) continue;
      const inputs = [...recipe.inputs, ...(recipe.smelt?.inputs ?? [])];
      if (inputs.some(row => bank[row.item])) alternatives.push({ ...data, smithing: [recipe] });
    }
  } else if (skill === 'cooking') {
    const cooking = data.cooking.filter(row => row.level <= currentLevel &&
      (bank[row.input.item] ?? 0) >= row.input.count * Math.ceil(Math.ceil(remainingXp / row.xp) / cookingSuccess(currentLevel, row.difficulty, 0)));
    if (cooking.length) alternatives.push({ ...data, cooking });
  } else if (data.artisanRoutes[skill]) {
    // Reuse the recipe planner's preference for avoiding unmodeled shortages.
    alternatives.push({ ...data, mining: [], fishing: [], woodcutting: [] });
  }
  let best = plan;
  for (const alternative of alternatives) {
    const result = await computeSkillTraining(input, snapshot, { ...context, data: alternative });
    if (typeof result !== 'string' && !result.shortages.length &&
      (best.shortages.length || result.totalSeconds! < best.totalSeconds!)) best = result;
  }
  return best;
}

export async function recommendNextSteps(snapshot: PlayerSnapshot, limit: number, language: GuideLanguage = 'en') {
  const t = copyFor(language);
  const skills = plannedSkills.filter(skill => snapshot.skills?.[skill]);
  const terms = await dictionaryFor(language);
  const guidance = await progressAdvice(snapshot, language, terms);
  if (!skills.length && guidance) return ok({ recommendations: [], guidance, notes: [
    t('Share skill levels or XP to add training estimates.', '分享技能等级或经验后可额外估算练级耗时。')] });
  if (!skills.length) return problem(t('Share at least one supported skill level or total XP.',
    '请至少分享一项支持的技能等级或累计经验。'));
  const context = trainingContext(await readWebsiteJson(skillPlanDataPath) as PlannerData, terms, guidance);
  const { data } = context;
  const started = (skill: PlannedSkill) => {
    const value = snapshot.skills?.[skill];
    return value?.xp === undefined ? (value?.level ?? 1) > 1 : value.xp >= data.thresholds[1];
  };
  const candidates = [];
  const skipped = { maxLevel: [] as string[], needsSample: [] as string[], invalidLevel: [] as string[] };
  const blocked = [];
  for (const skill of skills) {
    const progress = snapshot.skills![skill];
    const level = progress.xp === undefined ? progress.level! : data.thresholds.findLastIndex(x => x <= progress.xp!) + 1;
    if (level > data.thresholds.length) { skipped.invalidLevel.push(skill); continue; }
    if (level === data.thresholds.length) { skipped.maxLevel.push(skill); continue; }
    if (measuredSkills.some(id => id === skill)) { skipped.needsSample.push(skill); continue; }

    const targetLevel = level + 1;
    const input = skillTrainingInput.parse({ skill, targetLevel, language });
    const baseline = await computeSkillTraining(input, snapshot, context);
    if (typeof baseline === 'string') {
      blocked.push({ skill, reason: baseline });
      continue;
    }
    const plan = await preferStockedRoute(baseline, input, snapshot, context);
    if (plan.conditionalOnAccess || plan.totalSeconds === null) {
      const locked = plan.shortages.some(row => row.access === 'locked');
      blocked.push({ skill, targetLevel, shortages: plan.shortages, reason: locked
        ? t('A gathering level is too low.', '采集等级不足。')
        : t('Confirm the supply source, level or rate first.', '请先确认补料来源、采集等级或产量。') });
      continue;
    }

    const [base, reason] = rankRoute(plan, started, t);
    const relevant = guidance?.focus.includes(skill) && base >= 2 && base < 6;
    const priority = relevant ? 1.5 : base;
    const milestones = levelMilestones(data, skill, targetLevel, language, namesFor(terms));
    candidates.push({ priority, seconds: plan.totalSeconds,
      result: { ...plan, reason: relevant ? t('Related to an active quest or guild counter. Check the exact objective. ',
        '与当前任务或精通公会目标有关，请核对具体动作。') + reason : reason, firstStep: firstStep(plan), levelMilestones: milestones } });
  }
  candidates.sort((a, b) => a.priority - b.priority
    || Number(Boolean(b.result.levelMilestones.length)) - Number(Boolean(a.result.levelMilestones.length))
    || a.seconds - b.seconds);
  const notes = [
    t('Alternatives share the same starting bank. Prioritize early tutorial levels, relevant quest and guild skills, stocked routes, partial stock, no inputs, gathering, then Thieving risk. Break ties by level milestones and time.',
      '各方案独立使用同一份库存。依次优先考虑教程初期等级、任务与精通公会相关技能、库存充足、部分库存可用、无需材料、需从头采集，最后考虑有受伤风险的扒窃。同组优先下一级有新动作的路线，再按总用时排序。'),
    t('Base estimates only. Level milestones do not confirm tutorial, quest, equipment or other unlocks. Reserve any items needed elsewhere.',
      '按基础速率估算。新动作仅表示达到等级门槛，未核对教程、任务、装备等其他解锁条件。请预留另有用途的材料。'),
  ];
  if (!snapshot.bank || snapshot.unmappedBankItems) notes.push(t('Missing or unmapped stock is not credited. Share known bank counts to refine the ranking.',
    '未分享或无法识别的库存没有抵扣。补充物品数量后可重新排序。'));
  if (skipped.needsSample.length) notes.push(t('Use plan_skill_training with a timed XP sample for skills marked needsSample.',
    'needsSample 中的技能需要提供实测经验和时长，再用 plan_skill_training 规划。'));
  if (!candidates.length) notes.push(t('No automatic route is available for the shared progress. Check blocked and skipped, or share more skills.',
    '已分享的进度中暂无可自动推荐的路线。请查看受限和跳过的技能，或补充其他技能进度。'));
  return ok({ recommendations: candidates.slice(0, limit).map(({ result }, i) => ({ rank: i + 1, ...result })),
    guidance, blocked, skipped, notes });
}

export function registerNextSteps(server: McpServer) {
  server.registerTool('recommend_next_steps', {
    title: 'Recommend what to train next',
    description: 'What should I do next? 下一步练什么？ Rank next-level alternatives using an explicitly shared snapshot OR manual levels and bank. Use guidance to report active goals and food checks even when skills are absent. Explain the top firstStep, materials, shortages and time. Do not request raw saves or treat blocked routes as available.',
    annotations: readOnly,
    inputSchema: nextStepsInput,
  }, async ({ snapshot, levels, bank, limit, language }) => {
    if (snapshot && (levels || bank)) return problem(copyFor(language ?? 'en')(
      'Use either a shared snapshot or manual levels and bank.', '请选择分享快照或手动填写等级和库存，不能混用。'));
    return recommendNextSteps(snapshot ?? { format: snapshotFormat, source: 'guide-character',
      skills: Object.fromEntries(Object.entries(levels ?? {}).map(([id, level]) => [id, { level }])), bank }, limit, language);
  });
}
