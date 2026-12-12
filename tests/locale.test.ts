import assert from 'node:assert/strict';
import test from 'node:test';
import { chineseHref, chinesePages, languagePair, sharedLanguageFragment } from '../src/lib/locale.ts';
import { chineseSearchEntries } from '../src/lib/chinese-search.ts';
import { actionName, gatheringName } from '../src/lib/chinese-names.ts';
import { findEntries, normalizeSearchText } from '../src/lib/search.ts';

test('Chinese routes preserve the query and anchor, with an English fallback for unpublished translations', () => {
  assert.equal(new Set(chinesePages).size, 17);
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
  assert.equal(entries.find(entry => entry.type === 'Quest step')?.context, '备好石箭');
  assert.equal(entries.find(entry => entry.type === 'Calculator')?.context, '练级与制作所需经验、时间及材料');
  assert.equal(normalizeSearchText('铜锭（Copper Bar）'), '铜锭 copper bar');
});

test('action labels translate the target named by the action, independent of the output', () => {
  assert.equal(actionName('zh-Hans', 'Burn Blessed Core'), '焚烧祝福核心（Burn Blessed Core）');
  assert.equal(actionName('zh-Hans', 'Burn Blessed Iron Core'), '焚烧祝福铁核心（Burn Blessed Iron Core）');
  assert.equal(actionName('zh-Hans', 'Cut Normal Tree'), '砍伐普通树（Cut Normal Tree）');
  assert.equal(actionName('zh-Hans', 'Cut Flax Bush'), '砍伐亚麻灌木（Cut Flax Bush）');
  assert.equal(actionName('zh-Hans', 'Cut Arrow Shafts'), '削制箭杆（Cut Arrow Shafts）');
  assert.equal(actionName('zh-Hans', 'Forge Dragon Sword'), '锻造龙剑（Forge Dragon Sword）');
  assert.equal(gatheringName('zh-Hans', 'Topaz Vein'), '黄玉矿脉（Topaz Vein）');
  assert.equal(actionName('en', 'Burn Blessed Core'), 'Burn Blessed Core');
});
