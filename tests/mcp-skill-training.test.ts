import assert from 'node:assert/strict';
import test from 'node:test';
import { describeSkillTraining, skillTrainingInput } from '../src/mcp/skill-training-tool.ts';

test('MCP skill estimates keep unmeasured supply time separate and respect explicit inventory', async t => {
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(url.pathname, '/tools/xp-calculator/skill-data.json');
    reads++;
    return Response.json({ thresholds: [0, 83], mining: [], fishing: [], woodcutting: [], items: [] });
  });
  const input = {
    skill: 'magic', targetLevel: 2,
    snapshot: { format: 'melvor2-guide-player-v1', source: 'guide-character',
      skills: { magic: { xp: 0 } }, bank: { 'mind-rune': 40, 'unrelated-stock': 123 } },
    bank: { 'mind-rune': 4 },
    sample: { minutes: 5, xp: 83, supplies: [{ item: 'mind-rune', count: 10 }] },
  };
  const unmeasured = (await describeSkillTraining(skillTrainingInput.parse(input))).structuredContent!;
  assert.equal(unmeasured.trainingSeconds, 300);
  assert.equal(unmeasured.knownSupplySeconds, 0);
  assert.equal(unmeasured.supplySeconds, null);
  assert.equal(unmeasured.totalSeconds, null);
  assert.deepEqual(unmeasured.materials, [{ item: { id: 'mind-rune', name: 'mind-rune' }, used: 10, bank: 4, carried: 0, missing: 6 }]);
  assert(!JSON.stringify(unmeasured).includes('unrelated-stock'));
  const measured = (await describeSkillTraining(skillTrainingInput.parse({
    ...input, supplyRates: { 'mind-rune': 12 },
  }))).structuredContent!;
  assert.equal(measured.supplySeconds, 1800);
  assert.equal(measured.totalSeconds, 2100);
  assert.equal(reads, 2);

  const alreadyMet = (await describeSkillTraining(skillTrainingInput.parse({
    skill: 'magic', targetLevel: 2, current: { xp: 83 },
  }))).structuredContent!;
  assert.equal(alreadyMet.totalSeconds, 0);
  assert.deepEqual(alreadyMet.stages, []);
  assert((await describeSkillTraining(skillTrainingInput.parse({ ...input, sample: undefined }))).isError);
});

test('MCP training accepts Chinese skill names with identical numerical results', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    thresholds: [0, 83], items: [{ id: 'copper-ore', name: 'Copper Ore', href: '/items/copper-ore/' }],
    mining: [], fishing: [], woodcutting: [],
    smithing: [{ id: 'copper-bar', name: 'Smelt Copper Bar', level: 1, xp: 3, seconds: 2.5,
      inputs: [{ item: 'copper-ore', count: 1 }], product: { item: 'copper-bar', count: 1 } }],
    rates: [],
  }));
  const args = { current: { level: 1 }, targetLevel: 2, bank: { 'copper-ore': 28 } };
  const en = (await describeSkillTraining(skillTrainingInput.parse({ ...args, skill: 'smithing' }))).structuredContent!;
  const zh = (await describeSkillTraining(skillTrainingInput.parse({ ...args, skill: '锻造' }))).structuredContent!;
  for (const key of ['skill', 'mode', 'finalXp', 'trainingSeconds', 'supplySeconds', 'totalSeconds']) {
    assert.equal(zh[key], en[key], key);
  }
  assert.deepEqual(zh.shortages, []);
  assert.match(JSON.stringify(zh.stages), /熔炼铜锭/);
  assert.match(String(zh.calculatorUrl), /\/zh\/tools\/xp-calculator\//);
  assert.match(String(zh.notes), /额外熔炼/);
});

test('Astrology plans use snapshot XP to check secondary skill gates', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    thresholds: [0, 83], items: [], artisanRoutes: {}, astrology: [{ id: 'deedree', name: 'Deedree', level: 1,
      xp: 4, seconds: 3, requirements: [{ skill: 'farming', level: 2 }], knowledge: 1 }],
  }));
  const input = skillTrainingInput.parse({
    skill: 'astrology', targetLevel: 2, current: { level: 1 },
    snapshot: { format: 'melvor2-guide-player-v1', source: 'game-save', skills: { farming: { xp: 83 } } },
  });
  const plan = (await describeSkillTraining(input)).structuredContent!;
  assert.equal(plan.trainingSeconds, 63);
  assert.equal(plan.finalXp, 84);
  assert.equal(plan.supplySeconds, 0);
  assert((await describeSkillTraining({ ...input, snapshot: undefined })).isError);
});
