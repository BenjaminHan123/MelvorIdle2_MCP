import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createGuideServer } from '../src/mcp/server.ts';

const smelt = { id: 'copper-bar', name: 'Smelt Copper Bar', level: 1, xp: 3, seconds: 2.5,
  inputs: [{ item: 'copper-ore', count: 1 }], product: { item: 'copper-bar', count: 1 } };
const data = {
  thresholds: [0, 83, 174, 276],
  items: [{ id: 'copper-ore', name: 'Copper Ore', href: '/items/copper-ore/' }],
  smithing: [smelt, { ...smelt, level: 2, id: 'iron-bar', name: 'Smelt Iron Bar',
    inputs: [{ item: 'iron-ore', count: 1 }], product: { item: 'iron-bar', count: 1 } }],
  rates: { 'copper-ore': { level: 2, swingSeconds: 3, breakChance: 1, yield: 1 } },
  mining: [{ id: 'stone', name: 'Stone', level: 1, xp: 3, seconds: 3, products: [{ item: 'stone', perAction: 1 }] }],
  fishing: [], woodcutting: [{ id: 'normal-log', name: 'Normal Tree', level: 1, xp: 3, seconds: 3,
    products: [{ item: 'normal-log', perAction: 1 }] }],
  artisanRoutes: { firemaking: [{ id: 'burn', name: 'Burn Normal Log', level: 1, xp: 6, seconds: 4,
    inputs: [{ item: 'normal-log', count: 1 }], outputs: [] }] },
  astrology: [{ id: 'sky', level: 1, requirements: [{ skill: 'farming', level: 3 }] }],
};

async function setup(t: TestContext) {
  const fetches = t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    if (url.pathname === '/api/guide/v1/locales/zh-Hans.json') return new Response(null, { status: 404 });
    assert.equal(url.pathname, '/tools/xp-calculator/skill-data.json');
    assert.equal(options.body, undefined);
    return Response.json(data);
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = createGuideServer();
  const client = new Client({ name: 'test', version: '1' });
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  const call = (args: Record<string, unknown>) => client.callTool({ name: 'recommend_next_steps', arguments: args });
  async function recommend(args: Record<string, unknown>) {
    const result = await call(args);
    assert(!result.isError, JSON.stringify(result.content));
    return JSON.parse((result.content[0] as { text: string }).text);
  }
  return { call, recommend, fetches };
}

test('ranks independent routes by bank and gives a concrete next action using one planner fetch', async t => {
  const { recommend, fetches } = await setup(t);
  const levels = { mining: 2, smithing: 1, firemaking: 1, woodcutting: 2 };
  const first = await recommend({ levels, bank: { 'copper-ore': 20 }, language: 'zh-Hans', limit: 1 });
  assert.deepEqual(fetches.mock.calls.map(call => call.arguments[0].pathname).sort(),
    ['/api/guide/v1/locales/zh-Hans.json', '/tools/xp-calculator/skill-data.json']);
  assert.equal(first.recommendations.length, 1);
  const [plan] = first.recommendations;
  assert.equal(plan.skill, 'smithing');
  assert.equal(plan.firstStep.quantity, 8);
  assert.match(plan.firstStep.action, /铜矿石/);
  assert.equal(plan.totalSeconds, 94);
  assert.equal(plan.targetLevel, 2);
  assert.match(plan.levelMilestones[0], /Iron Bar/);
  const second = await recommend({ levels, bank: { 'normal-log': 14, 'copper-ore': 20 } });
  assert.equal(second.recommendations[0].skill, 'firemaking');
  assert.equal(second.recommendations[0].firstStep.actions, 14);
  assert.equal(second.recommendations[1].skill, 'smithing');
  assert.equal(second.recommendations.length, 3);
});

test('uses exact XP and a stocked older recipe without exposing unrelated bank entries', async t => {
  const { recommend } = await setup(t);
  const snapshot = { format: 'melvor2-guide-player-v1', source: 'game-save', unmappedBankItems: 0,
    skills: { smithing: { xp: 170 }, mining: { level: 2 } }, bank: { 'copper-ore': 2, secret: 45 } };
  const result = await recommend({ snapshot });
  const [top] = result.recommendations;
  assert.equal(top.skill, 'smithing');
  assert.equal(top.targetLevel, 3);
  assert.equal(top.totalSeconds, 5);
  assert.equal(top.firstStep.action, 'Smelt Copper Bar');
  assert.deepEqual(top.shortages, []);
  assert(!JSON.stringify(result).includes('secret'));
});

test('separates missing sources, locked routes, skill gates, measured skills and capped levels', async t => {
  const { recommend } = await setup(t);
  const result = await recommend({ levels: { smithing: 1, mining: 1, woodcutting: 1, magic: 2, agility: 4, astrology: 1 }, bank: {} });
  assert.equal(result.recommendations[0].skill, 'woodcutting');
  assert.equal(result.blocked[0].shortages[0].access, 'locked');
  assert.equal(result.blocked[1].skill, 'astrology');
  assert.deepEqual(result.skipped.needsSample, ['magic']);
  assert.deepEqual(result.skipped.maxLevel, ['agility']);
  const absent = await recommend({ levels: { smithing: 1 } });
  assert.deepEqual(absent.recommendations, []);
  assert.equal(absent.blocked[0].shortages[0].access, 'assumed');
  const unknown = await recommend({ levels: { smithing: 2 }, bank: {} });
  assert.deepEqual(unknown.recommendations, []);
  assert.equal(unknown.blocked[0].shortages[0].seconds, null);
});

test('rejects missing skill progress, mixed sources, invalid quantities and unsupported fields', async t => {
  const { call, fetches } = await setup(t);
  const snapshot = { format: 'melvor2-guide-player-v1', source: 'guide-character', bank: {} };
  for (const args of [{ snapshot }, { snapshot, levels: { mining: 1 } }, { levels: { mining: 1 }, limit: 6 },
    { levels: { mining: 1 }, bank: { stone: -1 } }, { save: 'raw' }]) assert((await call(args)).isError);
  assert.equal(fetches.mock.callCount(), 0);
});
