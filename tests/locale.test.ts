import assert from 'node:assert/strict';
import test from 'node:test';
import { chineseHref, chinesePages, languagePair, sharedLanguageFragment } from '../src/lib/locale.ts';
import { chineseSearchEntries, chineseSearchQuery } from '../src/lib/chinese-search.ts';
import { actionName, gatheringName } from '../src/lib/chinese-names.ts';
import { findEntries, normalizeSearchText } from '../src/lib/search.ts';

test('Chinese guide search accepts both game names without losing the topic', () => {
  for (const game of ['梅尔沃放置2', '梅尔沃放置 ２', '梅尔沃2', '梅尔沃放置二', 'Melvor Idle 2']) {
    assert.equal(chineseSearchQuery(game + ' 中文攻略'), '梅尔沃放置2攻略');
    assert.equal(chineseSearchQuery(game + '铜锭'), '铜锭');
    assert.equal(chineseSearchQuery(game + ' Wiki'), 'Wiki');
  }
  assert.equal(chineseSearchQuery('前往梅尔沃之路'), '前往梅尔沃之路');
});

test('Chinese routes preserve the query and anchor, with an English fallback for unpublished translations', () => {
  assert.equal(new Set(chinesePages).size, 75);
  for (const path of [
    '/skills/woodcutting/#first-logs', '/skills/fishing/#fishing-spots', '/skills/cooking/#early-food',
    '/skills/cooking/#recipe-cooking-shrimp', '/skills/fletching/#recipe-artisan-stonearrows',
    '/skills/firemaking/#blessed-core-burns', '/skills/firemaking/#recipe-firemaking-normallog',
    '/tools/can-i-idle/#how-it-works', '/tools/drop-calculator/?enemy=golbin-ambusher&item=silver-topaz-ring#drop-form',
    '/tools/gp-calculator/?route=banked-copper#income-form', '/guides/money-making/#banked-copper',
    '/guides/toolbelt/#when-to-swap', '/combat/#before-fighting',
    '/early-access/#save-faq', '/early-access/#demo-save-transfer', '/early-access/#demo-level-reset',
  ]) assert.equal(chineseHref(path), '/zh' + path);
  assert.equal(chineseHref('/mcp-guide/#share-progress'), '/zh/mcp-guide/#share-progress');
  assert.equal(chineseHref('/tools/xp-calculator/?mode=skill&skill=smithing#xp-mode'), '/zh/tools/xp-calculator/?mode=skill&skill=smithing#xp-mode');
  assert.equal(chineseHref('/combat/golbin/'), '/combat/golbin/');
  assert.equal(chineseHref('/skills/smithing/#recipe-artisan-abyssalbar'), '/skills/smithing/#recipe-artisan-abyssalbar');
  assert.equal(chineseHref('/skills/smithing/#abyssal-recipes'), '/zh/skills/smithing/#abyssal-recipes');
  assert.equal(chineseHref('/quests/fishin-for-trouble/#step-copper-sword'), '/zh/quests/fishin-for-trouble/#step-copper-sword');
  assert.equal(sharedLanguageFragment('/skills/smithing/', '#recipe-artisan-abyssalbar'), false);
  assert.equal(sharedLanguageFragment('/zh/xp-table/', '#level-50'), true);
  assert.deepEqual(languagePair('/zh/character/'), { english: '/character/', chinese: '/zh/character/', indexable: false });
  assert.equal(languagePair('/zh/skills/mining/')?.indexable, true);
});

test('beginner guide preserves session links and can be found by offline play questions', () => {
  const href = '/guides/what-to-level-first/';
  for (const id of ['first-steps', 'playstyles', 'combat-styles', 'session-plan', 'offline-progress', 'further-reading']) {
    assert.equal(chineseHref(href + '#' + id), '/zh' + href + '#' + id);
  }
  const entries = chineseSearchEntries([{ type: 'Guide', title: 'What to Level First', href }]);
  for (const query of ['新手先练什么', '开荒顺序', '后台挂机', '离线收益']) {
    assert.equal(findEntries(entries, query)[0]?.href, href);
  }
});

test('localized search retains English names and finds Chinese item and ingredient queries', () => {
  const index = [
    { type: 'Item', title: 'Copper Bar', href: '/items/materials/#copper-bar', context: 'materials' },
    { type: 'Item', title: 'Copper Sword', href: '/items/copper-sword/' },
    { type: 'Skill', title: 'Smithing', href: '/skills/smithing/' },
    { type: 'Recipe', title: 'Forge Copper Sword', href: '/skills/smithing/#copper-swords', context: 'Smithing', keywords: '2× copper bar' },
    { type: 'Quest', title: 'Pointy Preparation', href: '/quests/pointy-preparation/' },
    { type: 'Quest step', title: 'Stone Arrows', href: '/quests/pointy-preparation/#step-stone-arrows', context: 'Pointy Preparation' },
    { type: 'Calculator', title: 'XP and Materials Calculator', href: '/tools/xp-calculator/', context: 'Training and crafting time, experience and materials' },
  ];
  const entries = chineseSearchEntries(index);
  assert.equal(findEntries(entries, '铜锭')[0].title, '铜锭（Copper Bar）');
  assert.equal(findEntries(entries, '铜锭')[0].context, '材料');
  assert.equal(findEntries(entries, 'copper bar')[0].href, '/items/materials/#copper-bar');
  assert.equal(findEntries(entries, '铜锭 铜剑').at(-1)?.type, 'Recipe');
  assert.equal(findEntries(chineseSearchEntries(index, false), '铜锭')[0].title, 'Copper Bar');
  assert.equal(entries.find(entry => entry.type === 'Recipe')?.context, '锻造');
  assert.equal(entries.find(entry => entry.type === 'Quest step')?.context, '准备尖锐的武器');
  assert.equal(entries.find(entry => entry.type === 'Calculator')?.context, '练级与制作所需经验、时间及材料');
  assert.equal(normalizeSearchText('铜锭（Copper Bar）'), '铜锭 copper bar');
});

test('action labels translate the target named by the action, independent of the output', () => {
  assert.equal(actionName('zh-Hans', 'Burn Blessed Core'), '焚烧祝福核心（Burn Blessed Core）');
  assert.equal(actionName('zh-Hans', 'Burn Blessed Iron Core'), '焚烧祝福铁核心（Burn Blessed Iron Core）');
  assert.equal(actionName('zh-Hans', 'Cut Normal Tree'), '砍伐普通树（Cut Normal Tree）');
  assert.equal(actionName('zh-Hans', 'Cut Flax Bush'), '砍伐亚麻丛（Cut Flax Bush）');
  assert.equal(actionName('zh-Hans', 'Cut Arrow Shafts'), '削制箭杆（Cut Arrow Shafts）');
  assert.equal(actionName('zh-Hans', 'Forge Dragon Sword'), '锻造龙岩剑（Forge Dragon Sword）');
  assert.equal(gatheringName('zh-Hans', 'Topaz Vein'), '黄宝石矿脉（Topaz Vein）');
  assert.equal(actionName('en', 'Burn Blessed Core'), 'Burn Blessed Core');
});

test('all eight Act 1 quests are localized with step anchor preservation and Chinese search', () => {
  const actOne = [
    ['/quests/pointy-preparation/', '#step-stone-arrows'],
    ['/quests/fishin-for-trouble/', '#step-copper-sword'],
    ['/quests/boarish-bonfire/', '#step-wood-debris'],
    ['/quests/misty-reconnaissance/', '#step-climbing-harness'],
    ['/quests/rocky-rumble/', '#step-canyon-support'],
    ['/quests/dungeon-breakout/', '#step-damaged-fortress-wall'],
    ['/quests/tree-trimming/', '#step-treant-remains-burn'],
    ['/quests/in-the-thick-of-it/', '#step-brazier-3'],
  ];
  for (const [path, hash] of actOne) {
    assert.equal(chineseHref(path + hash), '/zh' + path + hash);
    assert.equal(languagePair('/zh' + path)?.indexable, true);
  }
  const index = [
    { type: 'Quest', title: 'Rocky Rumble', href: '/quests/rocky-rumble/', context: 'Act 1' },
    { type: 'Quest step', title: 'Reinforced Woodcutter’s Axe', href: '/quests/dungeon-breakout/#step-reinforced-woodcutters-axe', context: 'Dungeon Breakout' },
    { type: 'Quest step', title: 'Fort Gate', href: '/quests/in-the-thick-of-it/#step-fort-gate', context: 'In the Thick of It' },
    { type: 'Quest step', title: 'Treant Remains', href: '/quests/tree-trimming/#step-treant-remains', context: 'Tree Trimming', keywords: 'Gather' },
    { type: 'Quest step', title: 'Treant Remains', href: '/quests/tree-trimming/#step-treant-remains-burn', context: 'Tree Trimming', keywords: 'Burn' },
  ];
  const entries = chineseSearchEntries(index);
  assert.equal(findEntries(entries, '岩地纷争')[0]?.href, '/quests/rocky-rumble/');
  assert.equal(findEntries(entries, '强化伐木斧')[0]?.href, '/quests/dungeon-breakout/#step-reinforced-woodcutters-axe');
  assert.equal(findEntries(entries, '堡垒大门')[0]?.href, '/quests/in-the-thick-of-it/#step-fort-gate');
  const remains = findEntries(entries, '树人残骸');
  assert.equal(remains.length, 2);
  assert.deepEqual(remains.map(entry => entry.title.split('（')[0]).sort(), ['焚烧树人残骸', '采集树人残骸']);
});

test('first five Act 2 quests are localized with step anchor preservation and Chinese search', () => {
  const actTwo = [
    ['/quests/sand-in-the-wind/', '#step-steel-platebody'],
    ['/quests/the-path-to-melvor/', '#step-confiscated-visitor-pass'],
    ['/quests/the-big-city/', '#step-sea-griffin-arrows'],
    ['/quests/the-ivory-athenaeum/', '#step-abyssal-vault-escape-course'],
    ['/quests/unfortunate-teller/', '#step-dreamtail-rare-species'],
  ];
  for (const [path, hash] of actTwo) {
    assert.equal(chineseHref(path + hash), '/zh' + path + hash);
    assert.equal(languagePair('/zh' + path)?.indexable, true);
  }
  assert.equal(sharedLanguageFragment('/quests/sand-in-the-wind/', '#prepare-supplies'), true);
  assert.equal(sharedLanguageFragment('/quests/the-big-city/', '#prepare-supplies'), true);
  for (const path of ['/quests/the-path-to-melvor/', '/quests/the-ivory-athenaeum/', '/quests/unfortunate-teller/']) {
    assert.equal(sharedLanguageFragment(path, '#prepare-supplies'), false);
    assert.equal(chineseHref(path + '#prepare-supplies'), path + '#prepare-supplies');
  }
  const index = [
    { type: 'Quest', title: 'The Ivory Athenaeum', href: '/quests/the-ivory-athenaeum/', context: 'Act 2' },
    { type: 'Quest step', title: 'Seer’s Incense', href: '/quests/unfortunate-teller/#step-seers-incense', context: 'Unfortunate Teller', keywords: 'Obtain' },
    { type: 'Quest step', title: 'Seer’s Incense', href: '/quests/unfortunate-teller/#step-seers-incense-burn', context: 'Unfortunate Teller', keywords: 'Burn' },
    { type: 'Quest step', title: 'Dreamtail', href: '/quests/unfortunate-teller/#step-dreamtail-rare-species', context: 'Unfortunate Teller', keywords: 'Trap' },
  ];
  const entries = chineseSearchEntries(index);
  assert.equal(findEntries(entries, '象牙藏书馆')[0]?.href, '/quests/the-ivory-athenaeum/');
  assert.equal(findEntries(entries, 'Dreamtail')[0]?.href, '/quests/unfortunate-teller/#step-dreamtail-rare-species');
  const incense = findEntries(entries, '占卜师熏香');
  assert.equal(incense.length, 2);
  assert.deepEqual(incense.map(entry => entry.title.split('（')[0]).sort(), ['焚烧先知熏香', '获取先知熏香']);
});

test('all nine Act 2 quests are localized with accurate shared anchors and Chinese search', () => {
  const remaining = [
    ['/quests/starlit-sky/', '#step-ceedyrs-pathway-event'],
    ['/quests/cold-plunge/', '#step-ice-yeti'],
    ['/quests/ship-shape/', '#step-ship-keel-repair'],
    ['/quests/the-sunken-tower/', '#step-talm'],
  ];
  for (const [path, hash] of remaining) {
    assert.equal(chineseHref(path + hash), '/zh' + path + hash);
    assert.equal(languagePair('/zh' + path)?.indexable, true);
  }
  assert.equal(sharedLanguageFragment('/quests/ship-shape/', '#prepare-supplies'), true);
  for (const path of ['/quests/starlit-sky/', '/quests/cold-plunge/', '/quests/the-sunken-tower/']) {
    assert.equal(sharedLanguageFragment(path, '#prepare-supplies'), false);
    assert.equal(chineseHref(path + '#prepare-supplies'), path + '#prepare-supplies');
  }
  const index = [
    { type: 'Quest', title: 'The Sunken Tower', href: '/quests/the-sunken-tower/', context: 'Act 2' },
    { type: 'Quest step', title: 'Potion of Rebirth', href: '/quests/the-sunken-tower/#step-potion-of-rebirth', context: 'The Sunken Tower' },
    { type: 'Quest step', title: 'Icy Doorway (2 of 3)', href: '/quests/cold-plunge/#step-icy-doorway-break', context: 'Cold Plunge' },
    { type: 'Quest step', title: 'Ship Keel Repair', href: '/quests/ship-shape/#step-ship-keel-repair', context: 'Ship Shape' },
  ];
  const entries = chineseSearchEntries(index);
  assert.equal(findEntries(entries, '沉没之塔')[0]?.href, '/quests/the-sunken-tower/');
  assert.equal(findEntries(entries, '重生药水')[0]?.href, '/quests/the-sunken-tower/#step-potion-of-rebirth');
  assert.equal(findEntries(entries, '冰封门扉')[0]?.href, '/quests/cold-plunge/#step-icy-doorway-break');
  assert.equal(findEntries(entries, '船只龙骨修复')[0]?.href, '/quests/ship-shape/#step-ship-keel-repair');
});

test('shop, mastery guilds, pets and game info pages are localized with shared anchors and search', () => {
  const routes = [
    ['/shop/', '#bank-box-slots'],
    ['/shop/', '#krakens-domain-bank-upgrade'],
    ['/mastery-guilds/', '#mining'],
    ['/mastery-guilds/', '#smithing'],
    ['/mastery-guilds/mining/', '#ranks'],
    ['/mastery-guilds/herblore/', '#novice'],
    ['/pets/', '#mining'],
    ['/pets/', '#unlock-history'],
    ['/updates/', '#v0-11-9'],
    ['/roadmap/', '#q1'],
    ['/release-date/', '#steam-early-access'],
  ];
  for (const [path, hash] of routes) {
    assert.equal(chineseHref(path + hash), '/zh' + path + hash);
    assert.equal(languagePair('/zh' + path)?.indexable, true);
  }
  const index = [
    { type: 'Guide', title: 'Shop', href: '/shop/' },
    { type: 'Guide', title: 'Mastery Guilds', href: '/mastery-guilds/' },
    { type: 'Guide', title: 'Skill Pets', href: '/pets/' },
    { type: 'Guide', title: 'Updates', href: '/updates/' },
    { type: 'Guide', title: 'Roadmap', href: '/roadmap/' },
    { type: 'Guide', title: 'Release Date', href: '/release-date/' },
  ];
  const entries = chineseSearchEntries(index);
  for (const [query, href] of [
    ['商店', '/shop/'],
    ['银行格扩容', '/shop/'],
    ['仓库格扩容', '/shop/'],
    ['精通公会', '/mastery-guilds/'],
    ['专精公会', '/mastery-guilds/'],
    ['公会阶级', '/mastery-guilds/'],
    ['技能宠物', '/pets/'],
    ['Stanley', '/pets/'],
    ['更新日志', '/updates/'],
    ['补丁说明', '/updates/'],
    ['路线图', '/roadmap/'],
    ['2027', '/roadmap/'],
    ['发售日期', '/release-date/'],
    ['上线时间', '/release-date/'],
  ]) {
    assert.equal(findEntries(entries, query)[0]?.href, href);
  }
  assert.ok(findEntries(entries, '手游').some(entry => entry.href === '/roadmap/'));
});

test('official game names and prior guide labels find the same skill, quest and guild', () => {
  const entries = chineseSearchEntries([
    { type: 'Enemy', title: 'Green Slime', href: '/combat/green-slime/', keywords: 'Copper Sword' },
    { type: 'Item', title: 'Copper Sword', href: '/items/copper-sword/' },
    { type: 'Skill', title: 'Thieving', href: '/skills/thieving/' },
    { type: 'Guide', title: 'Thieving Mastery Guild', href: '/mastery-guilds/thieving/' },
    { type: 'Guide', title: 'Cooking Mastery Guild', href: '/mastery-guilds/cooking/' },
    { type: 'Quest', title: 'Cold Plunge', href: '/quests/cold-plunge/' },
  ]);
  for (const name of ['铜剑', '铜制剑']) {
    assert.equal(findEntries(entries, name)[0]?.href, '/items/copper-sword/');
  }
  for (const name of ['偷窃', '扒窃']) {
    assert(findEntries(entries, name).some(row => row.title === '扒窃（Thieving）'));
    assert.equal(findEntries(entries, name + '精通公会')[0]?.href, '/mastery-guilds/thieving/');
  }
  for (const name of ['寒地探秘', '冰寒试炼']) {
    assert.equal(findEntries(entries, name)[0]?.title, '寒地探秘（Cold Plunge）');
  }
  for (const rank of ['出师厨师', '熟练厨师']) {
    assert.equal(findEntries(entries, rank)[0]?.href, '/mastery-guilds/cooking/');
  }
});
