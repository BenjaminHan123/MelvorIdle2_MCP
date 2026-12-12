import { actionName, chineseEnemies, chineseItems, chineseQuests, chineseSkills, gatheringName } from './chinese-names.ts';
import type { SearchEntry } from './search.ts';

export const searchTypesZh: Readonly<Record<string, string>> = {
  Item: '物品', Enemy: '怪物', Recipe: '配方', Guide: '攻略', Calculator: '计算器',
  Skill: '技能', Quest: '任务', 'Quest step': '任务目标', Dungeon: '副本', Hunting: '狩猎',
  Action: '计算器动作', 'Income route': '收益路线',
};

const guides: Readonly<Record<string, readonly [title: string, context: string]>> = {
  '/guides/toolbelt/': ['工具带攻略', '技能装备与手套槽位'],
  '/wiki/': ['Melvor Idle 2 中文 Wiki', '技能、物品、战斗、任务与计算工具总览'],
  '/mcp-guide/': ['Melvor Idle 2 攻略 MCP', '连接 AI 助手、使用计算器与分享角色资料'],
  '/roadmap/': ['抢先体验路线图', '季度计划、移动端、新技能与 1.0'],
  '/guides/money-making/': ['赚钱攻略', '早期采集、生产与战斗的收益比较'],
  '/guides/what-to-level-first/': ['新手开荒顺序', '技能解锁与第一章进度'],
  '/xp-table/': ['经验表', '各等级的累计经验门槛'],
  '/shop/': ['商店', '可购买的物品、货币与升级'],
  '/pets/': ['技能宠物', '宠物加成与解锁方式'],
  '/mastery-guilds/': ['专精公会', '技能等级、里程碑与奖励'],
  '/tools/xp-calculator/': ['经验与材料计算器', '练级与制作所需经验、时间及材料'],
  '/tools/drop-calculator/': ['掉率计算器', '掉落概率、战利品与出售价值'],
  '/tools/can-i-idle/': ['战斗挂机计算器', '自动进食、最大伤害与食物准备'],
  '/tools/gp-calculator/': ['金币收益计算器', '金币收益、成本与达成目标的时间'],
};

const glossaries: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  Item: chineseItems, Skill: chineseSkills, Enemy: chineseEnemies, Quest: chineseQuests,
};
const contexts: Readonly<Record<string, string>> = {
  materials: '材料', equipment: '装备', food: '食物与渔获', loot: '掉落与消耗品',
  Gathering: '采集', Artisan: '生产', Combat: '战斗', 'Act 1': '第一章', 'Act 2': '第二章',
  'No configured encounter': '没有可选遭遇',
};

export function chineseSearchEntries<T extends SearchEntry>(entries: T[], localizeDisplay = true): T[] {
  const names = new Map<string, string>();
  const translated = entries.map(entry => {
    const [path, fragment] = entry.href.split('#');
    const id = entry.type === 'Item' && fragment ? fragment : path.split('/').filter(Boolean).at(-1) ?? '';
    const glossary = glossaries[entry.type];
    const guide = entry.type === 'Guide' || entry.type === 'Calculator' ? guides[path] : undefined;
    const name = (glossary && Object.hasOwn(glossary, id) ? glossary[id] : undefined) ?? guide?.[0];
    if (name && glossary) names.set(entry.title.toLowerCase(), name);
    return { entry, name, guide };
  });
  const aliases = [...names.keys()].sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const entities = aliases.length ? new RegExp(`\\b(?:${aliases.join('|')})\\b`, 'gi') : null;
  return translated.map(({ entry, name, guide }) => {
    const text = [entry.title, entry.context, entry.keywords].join(' ');
    const matched = entities ? [...new Set((text.match(entities) ?? []).map(word => names.get(word.toLowerCase())))].join(' ') : '';
    const context = guide?.[1] ?? entry.context?.split(' · ').map(part =>
      Object.hasOwn(contexts, part) ? contexts[part] : names.get(part.toLowerCase()) ?? part).join(' · ');
    const action = entry.type === 'Action' || entry.type === 'Recipe' ? actionName('zh-Hans', entry.title) : entry.title;
    const title = name ? `${name}（${entry.title}）`
      : entry.type === 'Recipe' && action === entry.title ? gatheringName('zh-Hans', entry.title) : action;
    return { ...entry, title: localizeDisplay ? title : entry.title,
      context: localizeDisplay ? context : entry.context,
      keywords: `${entry.keywords ?? ''} ${entry.context ?? ''} ${name ?? ''} ${matched} ${title}` };
  });
}
