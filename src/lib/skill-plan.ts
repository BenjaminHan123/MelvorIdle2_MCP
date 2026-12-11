import { trainingPlan } from './calculators.ts';

export const artisanSkills = ['firemaking', 'crafting', 'fletching', 'runecrafting', 'beastcrafting', 'herblore', 'farming'] as const;
export const measuredSkills = ['ranching', 'hunting', 'attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic', 'prayer', 'slayer'] as const;
export const plannedSkills = ['smithing', 'mining', 'fishing', 'cooking', 'woodcutting', 'astrology', 'agility', 'thieving',
  ...artisanSkills, ...measuredSkills] as const;
export type PlannedSkill = typeof plannedSkills[number];

export type Progress = { thresholds: number[]; currentXp: number; targetLevel: number };
export type Product = { item: string; count: number };
export type GatheringAction = {
  id: string; name: string; location?: string; level: number; xp: number; seconds: number;
  products: { item: string; perAction: number }[];
};
export type CookingRecipe = {
  id: string; name: string; level: number; xp: number; seconds: number; difficulty: number;
  input: Product; yield: number;
};

export function hasSkillGate(requirements: { skill: string; level: number }[], levels: Record<string, number>) {
  return !requirements.length || requirements.some(gate => (levels[gate.skill] ?? 1) >= gate.level);
}

export function planGathering({ thresholds, currentXp, targetLevel, actions }: Progress & { actions: GatheringAction[] }) {
  const route: GatheringAction[] = [];
  for (const action of actions.toSorted((a, b) => a.level - b.level || b.xp / b.seconds - a.xp / a.seconds)) {
    const previous = route.at(-1);
    if (!previous || action.xp / action.seconds > previous.xp / previous.seconds) route.push(action);
  }
  let xp = currentXp;
  const stages = route.flatMap((action, index) => {
    const endLevel = Math.min(targetLevel, route[index + 1]?.level ?? targetLevel);
    if (xp >= thresholds[endLevel - 1]) return [];
    const start = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const run = trainingPlan({ remainingXp: thresholds[endLevel - 1] - xp, xpPerAction: action.xp, seconds: action.seconds, materials: [] });
    xp += run.earnedXp;
    return [{ action, start, end: thresholds.findLastIndex(threshold => threshold <= xp) + 1,
      actions: run.actions, xp: run.earnedXp, seconds: run.seconds,
      products: action.products.map(product => ({ item: product.item, count: run.actions * product.perAction })),
    }];
  });
  return { stages, xpGained: xp - currentXp, trainingSeconds: stages.reduce((total, row) => total + row.seconds, 0) };
}

export function cookingSuccess(level: number, difficulty: number, bonus: number) {
  const proficiency = Math.max(0, level + bonus);
  return Math.min(1, (69 + proficiency) / (69 + Math.max(0, difficulty)));
}

type CookingStage = {
  recipe: CookingRecipe; start: number; end: number; successes: number; attempts: number; xp: number; seconds: number;
};
type CookMaterial = { item: string; used: number; bank: number; carried: number; missing: number };
type FishSupply = { item: string; source: GatheringAction; quantity: number; casts: number; seconds: number };

export function planCooking({ thresholds, currentXp, targetLevel, recipes, fishing, fishingLevel, proficiencyBonus, bank }: Progress & {
  recipes: CookingRecipe[]; fishing: GatheringAction[]; fishingLevel?: number;
  proficiencyBonus: number; bank: Record<string, number>;
}) {
  const sources = new Map<string, { action: GatheringAction; perCast: number }>();
  for (const action of fishing) {
    if (fishingLevel !== undefined && action.level > fishingLevel) continue;
    for (const product of action.products) {
      const selected = sources.get(product.item);
      if (!selected || product.perAction / action.seconds > selected.perCast / selected.action.seconds) {
        sources.set(product.item, { action, perCast: product.perAction });
      }
    }
  }

  const stock = new Map(Object.entries(bank));
  const catches = new Map<string, number>();
  const expectedAttempts = new Map<string, number>();
  const materials = new Map<string, CookMaterial>();
  const supplies = new Map<string, FishSupply>();
  const stages: CookingStage[] = [];
  let xp = currentXp;

  while (xp < thresholds[targetLevel - 1]) {
    const level = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const remainingXp = thresholds[level] - xp;
    const options = recipes.flatMap(recipe => {
      if (recipe.level > level) return [];
      const { item, count } = recipe.input;
      const required = trainingPlan({ remainingXp, xpPerAction: recipe.xp, seconds: recipe.seconds, materials: [] }).actions;
      const chance = cookingSuccess(level, recipe.difficulty, proficiencyBonus);
      const priorAttempts = expectedAttempts.get(recipe.id) ?? 0;
      const inBank = stock.get(item) ?? 0;
      const caught = Math.floor((catches.get(item) ?? 0) + 1e-9);
      const source = sources.get(item);
      const fundedAttempts = Math.ceil(priorAttempts) - priorAttempts + Math.floor((inBank + caught) / count);
      const successes = source ? required : Math.min(required, Math.floor(fundedAttempts * chance));
      if (!successes) return [];
      const attempts = successes / chance;
      const used = (Math.ceil(priorAttempts + attempts) - Math.ceil(priorAttempts)) * count;
      const fromBank = Math.min(used, inBank);
      const carried = Math.min(used - fromBank, caught);
      const missing = used - fromBank - carried;
      if (missing && !source) return [];
      const casts = missing && source ? Math.ceil(missing / source.perCast) : 0;
      const fishSeconds = casts * (source?.action.seconds ?? 0);
      return [{ recipe, item, successes, attempts, used, fromBank, carried, missing, source, casts, fishSeconds,
        secondsPerXp: (attempts * recipe.seconds + fishSeconds) / Math.min(remainingXp, successes * recipe.xp) }];
    });
    const selected = options.reduce((best, option) => option.secondsPerXp < best.secondsPerXp ? option : best);
    const { recipe, item, successes, attempts, used, fromBank, carried, missing, source, casts, fishSeconds } = selected;
    expectedAttempts.set(recipe.id, (expectedAttempts.get(recipe.id) ?? 0) + attempts);
    stock.set(item, (stock.get(item) ?? 0) - fromBank);
    catches.set(item, (catches.get(item) ?? 0) - carried);
    const material = materials.get(item) ?? { item, used: 0, bank: 0, carried: 0, missing: 0 };
    material.used += used;
    material.bank += fromBank;
    material.carried += carried;
    material.missing += missing;
    materials.set(item, material);

    if (casts && source) {
      for (const product of source.action.products) {
        const remaining = product.perAction * casts - (product.item === item ? missing : 0);
        catches.set(product.item, (catches.get(product.item) ?? 0) + remaining);
      }
      const supply = supplies.get(item) ?? { item, source: source.action, quantity: 0, casts: 0, seconds: 0 };
      supply.quantity += missing;
      supply.casts += casts;
      supply.seconds += fishSeconds;
      supplies.set(item, supply);
    }

    const earnedXp = successes * recipe.xp;
    xp += earnedXp;
    const end = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const previous = stages.at(-1);
    if (previous?.recipe === recipe) {
      previous.end = end;
      previous.successes += successes;
      previous.attempts += attempts;
      previous.xp += earnedXp;
      previous.seconds += attempts * recipe.seconds;
    } else {
      stages.push({ recipe, start: level, end, successes, attempts, xp: earnedXp, seconds: attempts * recipe.seconds });
    }
  }

  return { stages, materials: [...materials.values()], supplies: [...supplies.values()], xpGained: xp - currentXp,
    trainingSeconds: stages.reduce((total, row) => total + row.seconds, 0),
    gatheringSeconds: [...supplies.values()].reduce((total, row) => total + row.seconds, 0) };
}
