import type { CookingRecipe, GatheringAction, PlannedSkill } from './skill-plan.ts';
import type { Course, SupplyRate, ThievingTarget, TrainingRecipe } from './extra-skill-plan.ts';
import type { MiningRate, SmithingStage } from './smithing-plan.ts';

export const skillPlanDataPath = '/tools/xp-calculator/skill-data.json';

export type PlannerData = {
  thresholds: number[]; smithing: SmithingStage[]; rates: Record<string, MiningRate>;
  mining: GatheringAction[]; fishing: GatheringAction[]; woodcutting: GatheringAction[]; cooking: CookingRecipe[];
  astrology: (Omit<GatheringAction, 'products'> & {
    requirements: { skill: string; level: number }[]; knowledge: number;
  })[];
  plots: number[]; agility: Course[]; thieving: ThievingTarget[];
  artisanRoutes: Partial<Record<PlannedSkill, TrainingRecipe[]>>;
  artisanInventory: Partial<Record<PlannedSkill, string[]>>;
  combatTips: Partial<Record<PlannedSkill, { text: string }>>;
  items: { id: string; name: string; href: string }[];
};

export function baseSupplySources(data: PlannerData, levels: Record<string, number>) {
  const sources: Record<string, SupplyRate> = Object.create(null);
  for (const skill of ['mining', 'woodcutting', 'fishing'] as const) {
    for (const action of data[skill]) {
      if (action.level > (levels[skill] ?? data.thresholds.length)) continue;
      for (const product of action.products) {
        const previous = sources[product.item];
        if (previous && previous.perAction / previous.seconds >= product.perAction / action.seconds) continue;
        sources[product.item] = { action: action.name, skill, level: action.level,
          perAction: product.perAction, seconds: action.seconds };
      }
    }
  }
  return sources;
}
