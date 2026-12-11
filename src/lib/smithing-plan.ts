import { trainingPlan } from './calculators.ts';

export type SmithingIngredient = { item: string; count: number };
export type SmithingRecipe = {
  id: string;
  name: string;
  level: number;
  xp: number;
  seconds: number;
  inputs: SmithingIngredient[];
  product: SmithingIngredient;
};
export type SmithingStage = SmithingRecipe & { smelt?: SmithingRecipe };
export type MiningRate = { level: number; swingSeconds: number; breakChance: number; yield: number };

export function miningSecondsPerBreak({ swingSeconds, breakChance }: MiningRate) {
  // A failed early-break roll adds the same fraction to prospecting progress.
  const swings = Math.ceil(0.9999 / breakChance);
  return swingSeconds * (1 - (1 - breakChance) ** swings) / breakChance;
}

function countActions(recipe: SmithingRecipe, remainingXp: number) {
  return trainingPlan({ remainingXp, xpPerAction: recipe.xp, seconds: recipe.seconds, materials: [] }).actions;
}

function stageActions(recipe: SmithingStage, xpNeeded: number, barsInStock: number) {
  const maxActions = countActions(recipe, xpNeeded);
  const smelt = recipe.smelt;
  if (!smelt) return { actions: maxActions, smelts: 0 };

  const barsPerAction = recipe.inputs.find(input => input.item === smelt.product.item)!.count;
  const smeltsFor = (actions: number) => Math.max(0, Math.ceil((actions * barsPerAction - barsInStock) / smelt.product.count));
  let low = 1;
  let high = maxActions;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (middle * recipe.xp + smeltsFor(middle) * smelt.xp >= xpNeeded) high = middle;
    else low = middle + 1;
  }

  // Stop after the last smelt if it reaches the milestone before the next forge.
  const smeltsToLevel = countActions(smelt, xpNeeded - (low - 1) * recipe.xp);
  return smeltsToLevel <= smeltsFor(low)
    ? { actions: low - 1, smelts: smeltsToLevel }
    : { actions: low, smelts: smeltsFor(low) };
}

type Material = { item: string; used: number; bank: number; carried: number; smelted: number; missing: number };

export function planSmithing({ thresholds, route, mining, currentXp, targetLevel, bank }: {
  thresholds: number[];
  route: SmithingStage[];
  mining: Record<string, MiningRate>;
  currentXp: number;
  targetLevel: number;
  bank: Record<string, number>;
}) {
  const stock = new Map(Object.entries(bank));
  const crafted = new Map<string, number>();
  const materials = new Map<string, Material>();
  const stages = [];
  let xp = currentXp;

  function consume(item: string, count: number, madeThisStage = 0) {
    if (!count) return;
    const bankQuantity = stock.get(item) ?? 0;
    const craftedQuantity = crafted.get(item) ?? 0;
    const fromBank = Math.min(bankQuantity, count);
    const carried = Math.min(craftedQuantity, count - fromBank);
    const smelted = Math.min(madeThisStage, count - fromBank - carried);
    stock.set(item, bankQuantity - fromBank);
    crafted.set(item, craftedQuantity - carried);
    const total = materials.get(item) ?? { item, used: 0, bank: 0, carried: 0, smelted: 0, missing: 0 };
    total.used += count;
    total.bank += fromBank;
    total.carried += carried;
    total.smelted += smelted;
    total.missing += count - fromBank - carried - smelted;
    materials.set(item, total);
    return smelted;
  }

  for (const [index, recipe] of route.entries()) {
    const finish = Math.min(route[index + 1]?.level ?? targetLevel, targetLevel);
    if (xp >= thresholds[finish - 1]) continue;
    const start = thresholds.findLastIndex(threshold => threshold <= xp) + 1;
    const smelt = recipe.smelt;
    const bar = smelt?.product.item;
    const barsInStock = bar ? (stock.get(bar) ?? 0) + (crafted.get(bar) ?? 0) : 0;
    const { actions, smelts } = stageActions(recipe, thresholds[finish - 1] - xp, barsInStock);
    const prepared = smelt ? smelts * smelt.product.count : 0;
    if (smelt) for (const input of smelt.inputs) consume(input.item, smelts * input.count);
    let barsUsed = 0;
    for (const input of recipe.inputs) {
      const smelted = consume(input.item, actions * input.count, input.item === bar ? prepared : 0);
      if (input.item === bar) barsUsed = smelted ?? 0;
    }
    if (bar && prepared > barsUsed) crafted.set(bar, (crafted.get(bar) ?? 0) + prepared - barsUsed);
    const output = actions * recipe.product.count;
    crafted.set(recipe.product.item, (crafted.get(recipe.product.item) ?? 0) + output);

    const stageXp = actions * recipe.xp + smelts * (smelt?.xp ?? 0);
    xp += stageXp;
    stages.push({
      recipe, start, finish: thresholds.findLastIndex(threshold => threshold <= xp) + 1, actions, smelts,
      xp: stageXp, seconds: actions * recipe.seconds, smeltSeconds: smelts * (smelt?.seconds ?? 0),
    });
  }

  const shortages = [...materials.values()].filter(row => row.missing > 0).map(row => {
    const rate = mining[row.item];
    const seconds = rate ? Math.ceil(row.missing / rate.yield) * miningSecondsPerBreak(rate) : undefined;
    return { item: row.item, quantity: row.missing, level: rate?.level, seconds };
  });
  return {
    stages, materials: [...materials.values()], shortages, xpGained: xp - currentXp, finalXp: xp,
    trainingSeconds: stages.reduce((sum, stage) => sum + stage.seconds, 0),
    smeltingSeconds: stages.reduce((sum, stage) => sum + stage.smeltSeconds, 0),
    gatheringSeconds: shortages.reduce((sum, row) => sum + (row.seconds ?? 0), 0),
  };
}
