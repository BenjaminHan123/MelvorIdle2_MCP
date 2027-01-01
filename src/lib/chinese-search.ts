import { legacyItems, legacyQuests, legacyEnemies } from './chinese-aliases.ts';
import game from '../data/game-zh.json' with { type: 'json' };
import { namesFor, type GameTerms } from './chinese-names.ts';
import { petLabels, gameUiTerms, legacyTermAliases } from './chinese-terms.ts';
import { normalizeSearchText, type SearchEntry } from './search.ts';

export function chineseSearchQuery(query: string) {
  const trimmed = query.normalize('NFKC').trim();
  const topic = trimmed.replace(/^(?:梅尔沃(?:放置)?\s*(?:2|二)|melvor\s*(?:idle\s*)?2)\s*/i, '');
  if (topic === trimmed) return query;
  if (/^(?:中文)?(?:攻略|指南)?$/.test(topic)) return '梅尔沃放置2攻略';
  if (topic === '新手攻略') return '新手';
  if (topic === '经验计算器') return '经验与材料计算器';
  return topic.replace(/^中文\s*/, '');
}

export const searchTypesZh: Readonly<Record<string, string>> = {
  Item: '物品', Enemy: '怪物', Recipe: '配方', Guide: '攻略', Calculator: '计算器',
  Skill: '技能', Quest: '任务', 'Quest step': '任务目标', Dungeon: '副本', Hunting: '狩猎',
  Action: '计算器动作', 'Income route': '收益路线',
};

const guides: Readonly<Record<string, readonly [title: string, context: string, keywords?: string]>> = {
  '/early-access/': ['抢先体验', 'Steam 价格、试玩版存档继承、备份与等级重置'],
  '/combat/': ['战斗总览', '怪物位置、首领、副本、战前准备与掉落'],
  '/guides/toolbelt/': ['工具带攻略', '技能装备与手套槽位'],
  '/wiki/': ['梅尔沃放置2 Wiki', '技能、物品、战斗、任务与计算工具总览'],
  '/mcp-guide/': ['梅尔沃放置2 MCP', '连接 AI 助手、使用计算器与分享角色资料'],
  '/roadmap/': ['抢先体验路线图', '季度计划、移动端、新技能与 1.0', '2027 开发路线图 手游 移动版 召唤 建造 考古 附魔 模组 网页版'],
  '/guides/money-making/': ['赚钱攻略', '早期采集、生产与战斗的收益比较'],
  '/guides/what-to-level-first/': ['新手先练什么', '开荒顺序、技能解锁、后台挂机与离线收益'],
  '/xp-table/': ['经验表', '各等级的累计经验门槛'],
  '/shop/': ['商店', '仓库格扩容、矿镐锻造砧升级与通用槽位', `仓库扩容 银行格扩容 银行箱 海怪领域 海怪领地 维修 石匠之镐 通用槽 ${legacyTermAliases.bank.join(' ')}`],
  '/pets/': ['技能宠物', '25 只宠物永久加成、优先顺序与掉落概率', Object.entries(petLabels).flat().join(' ') + ' 宠物 掉率 解锁记录 永久加成'],
  '/mastery-guilds/': [gameUiTerms.masteryGuild, '技能阶级门槛、公会任务与奖励', `公会阶级 出师厨师 熟练厨师 通用槽位 矿工靴 ${legacyTermAliases.masteryGuild.join(' ')}`],
  '/updates/': ['更新日志', '抢先体验补丁说明与数据变动', '版本更新 补丁说明 公告 祝福核心 银行箱 树人种子'],
  '/release-date/': ['发售日期', 'Steam 抢先体验、手游目标与 1.0 时间线', '上线时间 发售时间 等级上限 99 120 移动版 Android iOS'],
  '/tools/xp-calculator/': ['经验与材料计算器', '练级与制作所需经验、时间及材料'],
  '/tools/drop-calculator/': ['掉率计算器', '掉落概率、战利品与出售价值'],
  '/tools/can-i-idle/': ['战斗挂机计算器', '自动进食、最大伤害与食物准备'],
  '/tools/gp-calculator/': ['金币收益计算器', '金币收益、成本与达成目标的时间'],
};

const contexts: Readonly<Record<string, string>> = {
  materials: '材料', equipment: '装备', food: '食物与渔获', loot: '掉落与消耗品',
  Gathering: '采集', Artisan: '生产', Combat: '战斗', 'Act 1': '第一章', 'Act 2': '第二章',
  'No configured encounter': '没有可选遭遇',
};

const stepVerbsZh: Readonly<Record<string, string>> = {
  Gather: '采集', Obtain: '获取', Burn: '焚烧', Cut: '砍伐', Mine: '开采', Catch: '钓取', Make: '制作', 'Hand in': '交付', Defeat: '击败',
};

const previousLabels: Readonly<Record<string, string>> = {
  ...legacyItems, ...legacyEnemies, 'fort-gate': '堡垒大门', dreamtail: '梦尾鸟',
  'icy-doorway': '冰封门扉', 'flax-bush': '亚麻灌木', 'topaz-vein': '黄玉矿脉',
};
export function chineseSearchEntries<T extends SearchEntry>(entries: T[], localizeDisplay = true, data: GameTerms = game): T[] {
  const { skills: chineseSkills, ranks: gameRanks } = data;
  const { actionName, gatheringName } = namesFor(data);
  const glossaries: Record<string, Record<string, string>> = {
    Item: data.items, Skill: data.skills, Enemy: data.enemies, Quest: data.quests,
  };
  const names = new Map<string, string>();
  const aliasesByName = new Map<string, string>();
  const stepCounts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.type !== 'Quest step') continue;
    const key = `${entry.context ?? ''}:${entry.title}`;
    stepCounts.set(key, (stepCounts.get(key) ?? 0) + 1);
  }
  const translated = entries.map(entry => {
    const [path, fragment] = entry.href.split('#');
    const id = entry.type === 'Item' && fragment ? fragment : path.split('/').filter(Boolean).at(-1) ?? '';
    const glossary = glossaries[entry.type];
    const guildSkillId = entry.type === 'Guide' ? /^\/mastery-guilds\/([a-z-]+)\/$/.exec(path)?.[1] : undefined;
    const guildGuide = guildSkillId && Object.hasOwn(chineseSkills, guildSkillId)
      ? [`${chineseSkills[guildSkillId]}${gameUiTerms.masteryGuild}`, '技能公会任务、难度筛选、点数门槛与永久奖励', `${chineseSkills[guildSkillId]}公会 ${chineseSkills[guildSkillId]}专精公会 精通任务 专精任务 阶级 奖励`] as const
      : undefined;
    const guide = (entry.type === 'Guide' || entry.type === 'Calculator' ? guides[path] : undefined) ?? guildGuide;
    const name = (glossary && Object.hasOwn(glossary, id) ? glossary[id] : undefined) ?? guide?.[0]
      ?? (entry.type === 'Dungeon' || entry.type === 'Hunting' || entry.type === 'Income route' ? data.terms?.[entry.title] : undefined);
    if (name && glossary) names.set(entry.title.toLowerCase(), name);
    const previous = entry.type === 'Item' ? legacyItems[id] : entry.type === 'Enemy' ? legacyEnemies[id]
      : entry.type === 'Quest' ? legacyQuests[id] : undefined;
    const legacy = guildSkillId
      ? [...Object.values(gameRanks[guildSkillId] ?? {}), ...(legacyTermAliases[guildSkillId] ?? []).flatMap(label =>
          [label + gameUiTerms.masteryGuild, label + '专精公会', label + '公会'])]
      : entry.type === 'Skill' ? legacyTermAliases[id] ?? []
      : path === '/mastery-guilds/' ? legacyTermAliases.masteryGuild : previous ? [previous] : [];
    const exactNames = name ? [name, ...legacy].map(normalizeSearchText) : undefined;
    if (previous) aliasesByName.set(entry.title.toLowerCase(), previous);
    const subject = entry.title.replace(/ \(\d+ of \d+\)$/, '').replace(/^(?:Forge|Make|Grow|Brew|Mine|Cook|Cut|Burn|Smelt|Catch) /, '')
      .toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return { entry, name, guide, exactNames, legacy: [...legacy, previousLabels[subject]] };
  });
  const aliases = [...names.keys()].sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const entities = aliases.length ? new RegExp(`\\b(?:${aliases.join('|')})\\b`, 'gi') : null;
  return translated.map(({ entry, name, guide, exactNames, legacy }) => {
    const text = [entry.title, entry.context, entry.keywords].join(' ');
    const matched = entities ? [...new Set((text.match(entities) ?? []).flatMap(word => [names.get(word.toLowerCase()), aliasesByName.get(word.toLowerCase())]))].join(' ') : '';
    const context = guide?.[1] ?? entry.context?.split(' · ').map(part =>
      Object.hasOwn(contexts, part) ? contexts[part] : names.get(part.toLowerCase()) ?? part).join(' · ');
    const duplicateStep = entry.type === 'Quest step' && (stepCounts.get(`${entry.context ?? ''}:${entry.title}`) ?? 0) > 1;
    const stepVerb = duplicateStep && entry.keywords && Object.hasOwn(stepVerbsZh, entry.keywords) ? entry.keywords : undefined;
    const action = entry.type === 'Action' || entry.type === 'Recipe' ? actionName('zh-Hans', entry.title)
      : entry.type === 'Quest step'
        ? gatheringName('zh-Hans', stepVerb ? `${stepVerb} ${entry.title}` : entry.title)
        : entry.title;
    const localizedStep = stepVerb && action === `${stepVerb} ${entry.title}`
      ? `${stepVerbsZh[stepVerb]}${gatheringName('zh-Hans', entry.title)}`
      : action;
    const title = name ? `${name}（${entry.title}）`
      : entry.type === 'Recipe' && action === entry.title ? gatheringName('zh-Hans', entry.title) : localizedStep;
    return { ...entry, exactNames, title: localizeDisplay ? title : entry.title,
      context: localizeDisplay ? context : entry.context,
      keywords: `${entry.keywords ?? ''} ${entry.context ?? ''} ${name ?? ''} ${guide?.[2] ?? ''} ${legacy.join(' ')} ${matched} ${title}` };
  });
}
