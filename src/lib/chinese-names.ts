import type { GuideLanguage } from './locale.ts';

export const chineseSkills: Readonly<Record<string, string>> = {
  woodcutting: '伐木', fishing: '钓鱼', mining: '采矿', farming: '耕作', thieving: '偷窃', hunting: '狩猎',
  ranching: '畜牧', firemaking: '生火', cooking: '烹饪', smithing: '锻造', crafting: '工艺',
  fletching: '制箭', runecrafting: '符文制作', herblore: '草药学', astrology: '占星', agility: '敏捷',
  beastcrafting: '兽材制作', attack: '攻击', strength: '力量', defence: '防御', hitpoints: '生命值',
  ranged: '远程', magic: '魔法', prayer: '祷告', slayer: '屠杀',
};

export const chineseItems: Readonly<Record<string, string>> = {
  stone: '石头', clay: '黏土', 'normal-log': '普通原木', 'copper-ore': '铜矿石', 'iron-ore': '铁矿石',
  coal: '煤炭', 'mithril-ore': '秘银矿石', 'adamantite-ore': '精金矿石',
  'rune-essence': '符文精华', 'attuned-essence': '调谐精华', 'pure-essence': '纯净精华',
  'dawnsteel-ore': '晨钢矿石', 'dragonite-ore': '龙岩矿石',
  'runite-ore': '符文矿石', 'gold-ore': '金矿石', 'silver-ore': '银矿石', 'copper-bar': '铜锭', 'iron-bar': '铁锭',
  'steel-bar': '钢锭', 'mithril-bar': '秘银锭', 'adamantite-bar': '精金锭', 'runite-bar': '符文锭',
  'silver-bar': '银锭', 'gold-bar': '金锭', 'stone-sword': '石剑', 'copper-sword': '铜剑', 'iron-sword': '铁剑',
  'steel-sword': '钢剑', 'copper-boots': '铜靴', 'iron-boots': '铁靴', 'steel-boots': '钢靴',
  'mithril-sword': '秘银剑', 'adamant-sword': '精金剑', 'rune-sword': '符文剑',
  'dawnsteel-bar': '晨钢锭', 'dawnsteel-sword': '晨钢剑', 'dragonite-bar': '龙岩锭', 'dragon-sword': '龙剑',
  'abyssal-bar': '深渊锭', 'abyssal-vault-key': '深渊宝库钥匙', 'abyssal-vault-key-mould': '深渊宝库钥匙模具',
  'blessed-core': '祝福核心', 'blessed-iron-core': '祝福铁核心',
  'stone-arrowtips': '石箭头', 'arrow-shaft': '箭杆', 'headless-arrows': '无头箭', 'stone-arrows': '石箭', feathers: '羽毛',
  'raw-shrimp': '生虾', shrimp: '虾', 'raw-sardine': '生沙丁鱼', sardine: '沙丁鱼', 'raw-trout': '生鳟鱼',
  trout: '鳟鱼', 'mackerel-bait': '鲭鱼饵', 'seed-bait': '种子诱饵', 'meat-bait': '肉类诱饵',
  'basic-snare': '基础套索', 'basic-net': '基础捕网', leather: '皮革', cowhide: '牛皮', rope: '绳索',
  wool: '羊毛', flax: '亚麻', 'molten-glass': '熔融玻璃', 'glass-jar': '玻璃罐', 'empty-lantern': '空灯笼',
  'hobforge-gloves': '霍布锻造手套', 'sulfur-protection-gloves': '硫磺防护手套', 'warm-gloves': '保暖手套',
  'climbing-gloves': '攀爬手套', 'climbing-rope': '攀爬绳', 'climbing-hook': '攀爬钩',
  'penril-herb': '彭里尔草药', 'penril-herb-seed': '彭里尔草药种子', 'potato-seed': '土豆种子',
  dreamleaf: '梦叶', 'ground-dreamleaf': '梦叶粉', 'mind-rune': '心灵符文', 'air-rune': '风之符文',
  'prayer-points': '祷告点数', knowledge: '知识', bone: '骨头', 'big-bone': '大骨',
};

export const chineseQuests: Readonly<Record<string, string>> = {
  'pointy-preparation': '备好石箭', 'fishin-for-trouble': '钓鱼惹麻烦', 'boarish-bonfire': '野猪篝火',
  'misty-reconnaissance': '迷雾侦察', 'rocky-rumble': '岩地纷争', 'dungeon-breakout': '地牢越狱',
  'tree-trimming': '修剪树木', 'in-the-thick-of-it': '深入险境', 'sand-in-the-wind': '风中沙',
  'the-path-to-melvor': '前往梅尔沃之路', 'the-big-city': '大城市', 'the-ivory-athenaeum': '象牙藏书馆',
  'unfortunate-teller': '倒霉的占卜师', 'starlit-sky': '星光之下', 'cold-plunge': '冰寒试炼',
  'ship-shape': '整备船只', 'the-sunken-tower': '沉没之塔',
};

export const chineseEnemies: Readonly<Record<string, string>> = {
  'archery-target': '射箭靶', 'golbin-ambusher': '哥布林伏击者', golbin: '哥布林', hobgolbin: '大哥布林',
  'enraged-boar': '暴怒野猪', 'tainted-treant': '腐化树人', 'giant-chicken': '巨型鸡', 'green-slime': '绿色史莱姆',
};

function nameIn(language: GuideLanguage, names: Readonly<Record<string, string>>, id: string, english: string) {
  const chinese = language === 'zh-Hans' && Object.hasOwn(names, id) ? names[id] : undefined;
  return chinese ? `${chinese}（${english}）` : english;
}

export const skillName = (lang: GuideLanguage, id: string, english: string) => nameIn(lang, chineseSkills, id, english);
export const itemName = (lang: GuideLanguage, id: string, english: string) => nameIn(lang, chineseItems, id, english);
export const questName = (id: string, english: string) => nameIn('zh-Hans', chineseQuests, id, english);
export const enemyName = (id: string, english: string) => nameIn('zh-Hans', chineseEnemies, id, english);

const verbs: Record<string, string> = {
  Smelt: '熔炼', Forge: '锻造', Mine: '开采', Make: '制作', Cook: '烹饪', Catch: '捕捞',
  Cut: '砍伐', Burn: '焚烧', Brew: '调配', Grow: '栽培',
};
const gatheringTargets: Readonly<Record<string, string>> = {
  'dense-coal': '致密煤炭', 'topaz-vein': '黄玉矿脉', 'sapphire-vein': '蓝宝石矿脉',
  'ruby-vein': '红宝石矿脉', 'emerald-vein': '祖母绿矿脉', 'diamond-vein': '钻石矿脉', 'jadestone-vein': '翡翠矿脉',
  'normal-tree': '普通树', 'flax-bush': '亚麻灌木', 'oak-tree': '橡树', 'ambervine-bush': '琥珀藤灌木',
  'willow-tree': '柳树', 'teak-tree': '柚木树', 'maple-tree': '枫树', 'spikemoss-shrub': '刺苔灌木',
  'mahogany-tree': '桃花心木', 'yew-tree': '紫杉', 'magic-tree': '魔法树', 'duskleaf-bush': '暮叶灌木',
  'hard-oak-tree': '硬橡树', 'redwood-tree': '红杉',
  'shallow-pools': '浅水池', 'calm-shallows': '平静浅滩', 'quiet-bend': '静水湾', 'dock-waters': '码头水域',
  'pebble-bank': '卵石岸', 'windswept-shores': '迎风海岸', 'pier-walk': '栈桥', 'rapid-runs': '急流水道',
  'rocky-shores': '岩石海岸', 'shimmering-depths': '微光深水', 'sea-edge': '海缘', 'windy-bay': '风湾',
  'gusty-cliffside': '疾风崖岸', 'vibrant-shallows': '缤纷浅滩', 'glowing-rift': '发光裂隙',
  'tuna-run': '金枪鱼洄游水域', 'shark-cove': '鲨鱼湾', 'luminous-abyss': '荧光深渊', 'bountiful-corals': '丰饶珊瑚区',
  'sunlit-stretch': '日照水域', 'deep-blue': '深蓝海域',
};

function chineseSubject(english: string) {
  const id = english.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (Object.hasOwn(gatheringTargets, id)) return gatheringTargets[id];
  if (Object.hasOwn(chineseItems, id)) return chineseItems[id];
  const singular = id.endsWith('s') ? id.slice(0, -1) : id;
  return Object.hasOwn(chineseItems, singular) ? chineseItems[singular] : undefined;
}

export function gatheringName(lang: GuideLanguage, english: string) {
  const subject = lang === 'zh-Hans' ? chineseSubject(english) : undefined;
  return subject ? `${subject}（${english}）` : english;
}

export function actionName(lang: GuideLanguage, english: string) {
  if (lang === 'en') return english;
  if (english === 'Cut Arrow Shafts') return `削制${chineseItems['arrow-shaft']}（${english}）`;
  const space = english.indexOf(' ');
  const verb = english.slice(0, space);
  const subject = chineseSubject(english.slice(space + 1));
  return Object.hasOwn(verbs, verb) && subject ? `${verbs[verb]}${subject}（${english}）` : english;
}

export const copperSwordExampleZh = '载入已有 1 把铜剑的示例';
