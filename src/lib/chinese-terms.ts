import game from '../data/game-zh.json' with { type: 'json' };

export const gameSkillTerms = game.skills;
export const gameTechniqueTerms = game.techniques;
export const gameUiTerms = {
  ...game.ui,
  petsCompletionLog: game.ui.completionLog + ' → ' + game.ui.pets,
  createXRecipes: '完成指定数量的配方',
} as const;
export const petLabels: Readonly<Record<string, string>> = game.pets;
export const gloveSlotLabels: Readonly<Record<string, string>> = game.gloveSlots;
export const gameTargets: Readonly<Record<string, string>> = game.targets;
export const gameRanks: Readonly<Record<string, Readonly<Record<string, string>>>> = game.ranks;

/**
 * Legacy terms retained only as search aliases so players searching older site wording
 * still reach the canonical pages. Do not use these in visible UI copy.
 */
export const legacyTermAliases: Readonly<Record<string, readonly string[]>> = {
  masteryGuild: ['专精公会', '公会阶级'],
  thieving: ['偷窃'],
  crafting: ['工艺'],
  fletching: ['制箭'],
  runecrafting: ['符文制作'],
  astrology: ['占星'],
  slayer: ['屠杀'],
  beastcrafting: ['兽材制作'],
  evading: ['闪避'],
  prayer: ['祷告'],
  prayerPoints: ['祷告点数'],
  farming: ['耕作'],
  agility: ['敏捷'],
  bank: ['银行', '银行格扩容'],
  smelting: ['熔炼'],
  rappelling: ['速降'],
};

/**
 * Concise mapping table for auditing or automating future zh-CN translations.
 */
export const legacyTermReplacements: ReadonlyArray<readonly [from: string, to: string]> = [
  ['专精公会', gameUiTerms.masteryGuild],
  ['祷告点数', gameUiTerms.prayerPoints],
  ['祷告', gameSkillTerms.prayer],
  ['耕作', gameSkillTerms.farming],
  ['敏捷', gameSkillTerms.agility],
  ['熔炼', gameUiTerms.smelting],
  ['速降', gameTechniqueTerms.rappelling],
  ['银行', gameUiTerms.bank],
];
