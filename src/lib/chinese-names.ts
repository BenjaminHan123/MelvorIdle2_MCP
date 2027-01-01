import game from '../data/game-zh.json' with { type: 'json' };
import type { GuideLanguage } from './locale.ts';
import { gameSkillTerms, gameTechniqueTerms, gameTargets, gameUiTerms } from './chinese-terms.ts';

export const chineseSkills: Readonly<Record<string, string>> = gameSkillTerms;

export const chineseItems: Readonly<Record<string, string>> = { ...game.items, 'prayer-points': gameUiTerms.prayerPoints, knowledge: '知识' };
export const chineseEnemies: Readonly<Record<string, string>> = game.enemies;
export const chineseQuests: Readonly<Record<string, string>> = game.quests;

function nameIn(language: GuideLanguage, names: Readonly<Record<string, string>>, id: string, english: string) {
  const chinese = language === 'zh-Hans' && Object.hasOwn(names, id) ? names[id] : undefined;
  return chinese ? chinese + '（' + english.trim() + '）' : english;
}

export const skillName = (lang: GuideLanguage, id: string, english: string) => nameIn(lang, chineseSkills, id, english);
export const itemName = (lang: GuideLanguage, id: string, english: string) => nameIn(lang, chineseItems, id, english);
export const questName = (id: string, english: string) => nameIn('zh-Hans', chineseQuests, id, english);
export const enemyName = (id: string, english: string) => nameIn('zh-Hans', chineseEnemies, id, english);

const verbs: Record<string, string> = {
  Smelt: gameUiTerms.smelting, Forge: '锻造', Mine: '开采', Make: '制作', Cook: '烹饪', Catch: '捕捞',
  Cut: '砍伐', Burn: '焚烧', Brew: '调配', Grow: '栽培',
};
const gatheringTargets: Readonly<Record<string, string>> = {
  'dense-coal': '致密煤炭', 'topaz-vein': '黄玉矿脉', 'sapphire-vein': '蓝宝石矿脉',
  'ruby-vein': '红宝石矿脉', 'emerald-vein': '祖母绿矿脉', 'diamond-vein': '钻石矿脉', 'jadestone-vein': '翡翠矿脉',
  'normal-tree': '普通树', 'flax-bush': '亚麻丛', 'oak-tree': '橡树', 'ambervine-bush': '琥珀藤灌木',
  'willow-tree': '柳树', 'teak-tree': '柚木树', 'maple-tree': '枫树', 'spikemoss-shrub': '刺苔灌木',
  'mahogany-tree': '桃花心木', 'yew-tree': '紫杉', 'magic-tree': '魔法树', 'duskleaf-bush': '暮叶灌木',
  'hard-oak-tree': '硬橡树', 'redwood-tree': '红杉',
  'shallow-pools': '浅水潭', 'calm-shallows': '平静浅滩', 'quiet-bend': '静谧河湾', 'dock-waters': '码头水域',
  'pebble-bank': '卵石滩', 'windswept-shores': '迎风海岸', 'pier-walk': '栈桥', 'rapid-runs': '急流水道',
  'rocky-shores': '岩石海岸', 'shimmering-depths': '微光深水', 'sea-edge': '海缘', 'windy-bay': '风湾',
  'gusty-cliffside': '疾风崖岸', 'vibrant-shallows': '缤纷浅滩', 'glowing-rift': '发光裂隙',
  'tuna-run': '金枪鱼洄游水域', 'shark-cove': '鲨鱼湾', 'luminous-abyss': '荧光深渊', 'bountiful-corals': '丰饶珊瑚区',
  'sunlit-stretch': '日照水域', 'deep-blue': '深蓝海域',
  'wood-debris': '木料残骸', 'stone-debris': '碎石堆', 'fortress-wall': '要塞城墙',
  'damaged-fortress-wall': '受损的要塞城墙', 'fort-gate': '要塞大门',
  'brazier-1': '第一座火盆', 'brazier-2': '第二座火盆', 'brazier-3': '第三座火盆',
  'prisoner-wagon': '囚犯马车', 'warped-cacti': '扭曲仙人掌', 'stonehopper-whelp': '幼年石跳兽',
  'stonehopper-smoke-out': '烟熏石跳兽', 'capital-guard': '首都守卫', archivist: '典藏官',
  'lower-floors': '下层', 'abyssal-vault-door': '深渊宝库大门', 'abyssal-vault': '深渊宝库',
  'abyssal-vault-escape-course': '逃离深渊宝库课程',
  'dreamtail-rare-species': gameTargets.Dreamtail + '（稀有物种）', dreamtail: '梦尾兽', 'yellowtail-bird': '黄尾鸟',
  climbing: gameTechniqueTerms.climbing, jumping: gameTechniqueTerms.jumping, evading: gameTechniqueTerms.evading,
  'ceedyrs-pathway-event': '塞迪尔星路（事件）', 'iridans-pathway-event': '艾丽丹星路（事件）',
  'syllias-pathway-event': '希里亚星路（事件）',
  'icy-doorway-1-of-3': '寒冰之门（第 1 扇）', 'icy-doorway-2-of-3': '寒冰之门（第 2 扇）',
  'icy-doorway-3-of-3': '寒冰之门（第 3 扇）', 'icy-doorway': '寒冰之门',
  'syllia-major-nodes': '希里亚主要节点',
  'fleshbound-passage-course': '血肉通道课程', 'sinew-chasm-course': '筋腱裂谷课程',
  corn: '玉米', watermelon: '西瓜', tomato: '番茄',
};

export type Labels = Record<string, string>;
export type GameTerms = {
  build: string; items: Labels; enemies: Labels; skills: Labels; quests: Labels; targets: Labels;
  itemIds: Labels; enemyIds: Labels; ranks: Record<string, Labels>;
  terms?: Labels;
};

export function namesFor(data: GameTerms) {
  const { itemIds, enemyIds, items: chineseItems, enemies: chineseEnemies, targets: gameTargets } = data;
  function chineseSubject(english: string) {
    if (data.terms && Object.hasOwn(data.terms, english)) return data.terms[english];
    if (Object.hasOwn(itemIds, english)) return chineseItems[itemIds[english]];
    if (Object.hasOwn(enemyIds, english)) return chineseEnemies[enemyIds[english]];
    const id = english.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (Object.hasOwn(gameTargets, english)) return gameTargets[english];
    if (Object.hasOwn(chineseItems, id)) return chineseItems[id];
    if (Object.hasOwn(chineseEnemies, id)) return chineseEnemies[id];
    if (Object.hasOwn(gatheringTargets, id)) return gatheringTargets[id];
    const singular = id.endsWith('s') ? id.slice(0, -1) : id;
    return Object.hasOwn(chineseItems, singular) ? chineseItems[singular] : undefined;
  }

  function gatheringName(lang: GuideLanguage, english: string) {
    const subject = lang === 'zh-Hans' ? chineseSubject(english) : undefined;
    return subject ? `${subject}（${english}）` : english;
  }

  function actionName(lang: GuideLanguage, english: string) {
    if (lang === 'en') return english;
    if (english === 'Cut Arrow Shafts') return `削制${chineseItems['arrow-shaft']}（${english}）`;
    const space = english.indexOf(' ');
    const verb = english.slice(0, space);
    const subject = chineseSubject(english.slice(space + 1));
    return Object.hasOwn(verbs, verb) && subject ? `${verbs[verb]}${subject}（${english}）` : english;
  }

  return {
    chineseSubject, gatheringName, actionName,
    itemName: (lang: GuideLanguage, id: string, en: string) => nameIn(lang, chineseItems, id, en),
    skillName: (lang: GuideLanguage, id: string, en: string) => nameIn(lang, data.skills, id, en),
    questName: (id: string, en: string) => nameIn('zh-Hans', data.quests, id, en),
    enemyName: (id: string, en: string) => nameIn('zh-Hans', chineseEnemies, id, en),
  };
}
export const { chineseSubject, gatheringName, actionName } = namesFor(game);
export const questTargetName = gatheringName;
export function englishGuideLabel(name: string) {
  return name.endsWith('）') ? name.slice(0, -1) + '，英文页）' : name + '（英文页）';
}

export const copperSwordExampleZh = '载入已有 1 把' + chineseItems['copper-sword'] + '的示例';
