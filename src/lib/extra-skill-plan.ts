import { trainingPlan } from './calculators.ts';
import type { GatheringAction, Product, Progress } from './skill-plan.ts';

export type TrainingRecipe = {
  id: string; name: string; href?: string; level: number; xp: number; seconds: number; inputs: Product[]; outputs: Product[];
};
export type SupplyRate = { action: string; level: number; skill: string; perAction: number; seconds: number };
export type StageUsage = { item: string; used: number; bank: number; carried: number; missing: number };
export type Course = Omit<GatheringAction, 'products' | 'seconds'> & {
  obstacles: { seconds: number; difficulty: number; technique: string | null; trap: boolean }[];
};
export type ThievingTarget = { id: string; name: string; area: string; level: number; xp: number; seconds: number;
  perception: number; stages: number; damage: number };

export function courseSeconds(course: Course, techniques: Record<string, number>) {
  let reached = 1;
  let seconds = 0;
  for (const step of course.obstacles) {
    const level = step.technique ? techniques[step.technique] ?? 1 : 1;
    const chance = step.trap ? 0.8 : step.technique ? 0.95 ** (Math.max(0, step.difficulty - level + 1) / 2) : 0.6;
    seconds += reached * step.seconds;
    reached *= chance;
  }
  return seconds / reached;
}

export function planThieving({ thresholds, currentXp, targetLevel, targets }: Progress & { targets: ThievingTarget[] }) {
  let xp = currentXp;
  const stages: { target: ThievingTarget; start: number; end: number; completions: number; attempts: number; xp: number; seconds: number }[] = [];
  while (xp < thresholds[targetLevel - 1]) {
    const level = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const targetXp = thresholds[level] - xp;
    const options = targets.filter(row => row.level <= level).map(target => {
      const chance = Math.min(1, (100 + level) / (100 + target.perception));
      const run = trainingPlan({ remainingXp: targetXp, xpPerAction: target.xp, seconds: target.seconds, materials: [] });
      const attempts = run.actions * target.stages / chance;
      return { target, completions: run.actions, attempts, xp: run.earnedXp, seconds: attempts * (target.seconds + 2 * (1 - chance)) };
    });
    const best = options.reduce((a, b) => a.seconds <= b.seconds ? a : b);
    xp += best.xp;
    const end = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const last = stages.at(-1);
    if (last?.target === best.target) {
      last.end = end;
      last.completions += best.completions;
      last.attempts += best.attempts;
      last.xp += best.xp;
      last.seconds += best.seconds;
    } else stages.push({ ...best, start: level, end });
  }
  return { stages, xpGained: xp - currentXp, trainingSeconds: stages.reduce((total, row) => total + row.seconds, 0) };
}

export function planRecipes({ thresholds, currentXp, targetLevel, recipes, bank, supply, plotLevels = [], plots = 1 }:
  Progress & { recipes: TrainingRecipe[]; bank: Record<string, number>; supply: Record<string, SupplyRate>; plotLevels?: number[]; plots?: number }) {
  const stock = new Map(Object.entries(bank));
  const outputs = new Map<string, number>();
  const materials = new Map<string, StageUsage>();
  const stages: { recipe: TrainingRecipe; start: number; end: number; actions: number; cycles: number; seconds: number; xp: number }[] = [];
  const milestones = [...new Set([...recipes.map(row => row.level), ...plotLevels])].sort((a, b) => a - b);
  let xp = currentXp;
  const owned = (item: string) => (stock.get(item) ?? 0) + (outputs.get(item) ?? 0);

  while (xp < thresholds[targetLevel - 1]) {
    const level = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const next = Math.min(targetLevel, milestones.find(unlock => unlock > level) ?? targetLevel);
    const neededXp = thresholds[next - 1] - xp;
    const parallel = plotLevels.length ? Math.min(plots, plotLevels.filter(unlock => unlock <= level).length) : 1;
    const options = recipes.filter(recipe => recipe.level <= level).flatMap(recipe => {
      const { actions: toMilestone } = trainingPlan({ remainingXp: neededXp, xpPerAction: recipe.xp, seconds: recipe.seconds, materials: [] });
      const funded = Math.min(...recipe.inputs.map(input => Math.floor(owned(input.item) / input.count)));
      const counts = funded > 0 && funded < toMilestone ? [funded, toMilestone] : [toMilestone];
      return counts.map(actions => {
        const gained = Math.min(neededXp, actions * recipe.xp);
        const cycles = Math.ceil(actions / parallel);
        let seconds = cycles * recipe.seconds;
        let untimed = 0;
        for (const input of recipe.inputs) {
          const missing = Math.max(0, actions * input.count - owned(input.item));
          const rate = supply[input.item];
          if (rate) seconds += Math.ceil(missing / rate.perAction) * rate.seconds;
          else untimed += missing;
        }
        return { recipe, actions, cycles, secondsPerXp: seconds / gained, untimedPerXp: untimed / gained };
      });
    });
    const best = options.reduce((a, b) =>
      b.untimedPerXp < a.untimedPerXp || (b.untimedPerXp === a.untimedPerXp && b.secondsPerXp < a.secondsPerXp) ? b : a);
    const { recipe, actions, cycles } = best;
    for (const input of recipe.inputs) {
      const used = actions * input.count;
      const fromBank = Math.min(stock.get(input.item) ?? 0, used);
      const carried = Math.min(outputs.get(input.item) ?? 0, used - fromBank);
      const row = materials.get(input.item) ?? { item: input.item, used: 0, bank: 0, carried: 0, missing: 0 };
      stock.set(input.item, (stock.get(input.item) ?? 0) - fromBank);
      outputs.set(input.item, (outputs.get(input.item) ?? 0) - carried);
      row.used += used;
      row.bank += fromBank;
      row.carried += carried;
      row.missing += used - fromBank - carried;
      materials.set(input.item, row);
    }
    for (const output of recipe.outputs) outputs.set(output.item, (outputs.get(output.item) ?? 0) + actions * output.count);
    const gained = recipe.xp * actions;
    xp += gained;
    const end = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const seconds = recipe.seconds * cycles;
    const last = stages.at(-1);
    if (last?.recipe === recipe) {
      last.end = end;
      last.actions += actions;
      last.cycles += cycles;
      last.seconds += seconds;
      last.xp += gained;
    } else stages.push({ recipe, start: level, end, actions, cycles, seconds, xp: gained });
  }
  return { stages, materials: [...materials.values()], xpGained: xp - currentXp,
    trainingSeconds: stages.reduce((total, row) => total + row.seconds, 0) };
}

export function planMeasured({ thresholds, currentXp, targetLevel, sampleXp, sampleMinutes, spent, bank }:
  Progress & { sampleXp: number; sampleMinutes: number; spent: Product[]; bank: Record<string, number> }) {
  const xpGained = Math.max(0, thresholds[targetLevel - 1] - currentXp);
  const samples = xpGained / sampleXp;
  const quantities = new Map<string, number>();
  for (const row of spent) quantities.set(row.item, (quantities.get(row.item) ?? 0) + row.count);
  const materials = [...quantities.entries()].map(([item, count]) => {
    const used = Math.ceil(count * samples);
    const fromBank = Math.min(bank[item] ?? 0, used);
    return { item, used, bank: fromBank, carried: 0, missing: used - fromBank };
  }).filter(row => row.used > 0);
  return { xpGained, start: thresholds.findLastIndex(threshold => threshold <= currentXp) + 1,
    trainingSeconds: samples * sampleMinutes * 60, materials };
}
