import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const registry = JSON.parse(await readFile(new URL('../server.json', import.meta.url), 'utf8'));
const endpoint = new URL(process.argv[2] ?? 'http://127.0.0.1:8787/mcp');
const requestTimeoutMs = 65_000;
const toolNames = ['calculate_drop', 'calculate_gp', 'calculate_xp', 'check_idle_combat', 'get_wiki_entry', 'plan_skill_training', 'read_player_save', 'search_wiki'];

for (const mode of ['auto', 'legacy']) {
  const client = new Client({ name: 'melvor-guide-smoke', version: '1.0.0' }, { versionNegotiation: { mode } });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: (input, options) => fetch(input, { ...options, signal: options?.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(requestTimeoutMs)]) : AbortSignal.timeout(requestTimeoutMs) }),
  });
  await client.connect(transport);
  try {
    assert.equal(client.getProtocolEra(), mode === 'auto' ? 'modern' : 'legacy');
    assert.equal(client.getServerVersion().name, registry.name);
    assert.equal(client.getServerVersion().version, registry.version);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), toolNames);
    assert(tools.every(tool => tool.annotations?.readOnlyHint));

    async function call(name, args) {
      const result = await client.callTool({ name, arguments: args }, { timeout: requestTimeoutMs });
      assert(!result.isError, JSON.stringify(result.content));
      assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
      return result.structuredContent;
    }

    const found = await call('search_wiki', { query: 'pernil herb', type: 'Item', limit: 1 });
    assert.equal(found.entries[0].id, 'penril-herb');
    assert.equal(found.entries[0].url, new URL('/items/penril-herb/', registry.websiteUrl).href);
    const item = (await call('get_wiki_entry', {
      type: 'Item', id: found.entries[0].id, section: 'how-to-make', limit: 20,
    })).entry;
    assert(item.blocks.entries.some(block => block.kind === 'table row'));
    assert(item.sections.some(section => section.id === 'sources-and-drops'));
    const category = (await call('get_wiki_entry', { type: 'Item', id: 'iron-2h-sword' })).entry;
    assert(category.blocks.entries.some(block => block.text.includes('Iron 2H Sword')));

    const enemy = (await call('get_wiki_entry', { type: 'Enemy', id: 'golbin-ambusher', section: 'drops', limit: 1 })).entry;
    assert.equal(enemy.blocks.entries.length, 1);
    assert.equal(enemy.blocks.nextOffset, 1);
    const quest = (await call('get_wiki_entry', {
      type: 'Quest', id: 'fishin-for-trouble', section: 'step-copper-sword',
    })).entry;
    assert(quest.blocks.entries.some(block => block.text.includes('Copper Sword')));
    const actions = await call('search_wiki', { type: 'Action', query: 'forge copper sword' });
    assert.equal(actions.entries[0].id, 'copper-sword');
    const action = (await call('get_wiki_entry', { type: 'Action', id: actions.entries[0].id })).entry;
    await call('get_wiki_entry', { type: 'Income route', id: 'banked-copper' });

    const material = action.materials[0];
    const plan = await call('calculate_xp', {
      action: { mode: 'preset', id: action.id, stock: { [material.item]: material.count * 2 - 1 } },
      goal: { mode: 'craft', targetItems: action.product.count * 3, existingItems: action.product.count, currentLevel: action.level },
    });
    assert.equal(plan.actions, 2);
    assert.equal(plan.seconds, action.seconds * 2);
    assert.equal(plan.earnedXp, action.xp * 2);
    assert.equal(plan.fundedActions, 1);
    assert.equal(plan.inputs[0].missing, 1);
    assert.equal(new URL(plan.calculatorUrl).searchParams.get('bankStock'), String(action.product.count));
    assert(!new URL(plan.calculatorUrl).searchParams.has('stock'));
    const player = await call('read_player_save', {
      snapshot: { format: 'melvor2-guide-player-v1', source: 'guide-character',
        skills: { [action.skill]: { level: action.level } },
        bank: { [action.product.item]: action.product.count, [material.item]: material.count * 2 - 1 } },
      itemIds: [action.product.item, 'unshared-item'],
      compare: { actionId: action.id, targetItems: action.product.count * 3 },
    });
    assert.deepEqual(player.requestedBankItems.map(item => item.quantity), [action.product.count, null]);
    assert.equal(player.comparison.meetsLevel, true);
    assert.equal(player.comparison.actions, 2);
    assert.equal(player.comparison.materials[0].missing, 1);
    const locked = await client.callTool({ name: 'calculate_xp', arguments: {
      action: { mode: 'preset', id: 'copper-sword' }, goal: { mode: 'level', current: { level: 1 }, targetLevel: 8 },
    } });
    assert.equal(locked.isError, true);

    const skillPlan = await call('plan_skill_training', {
      skill: 'smithing', targetLevel: 7, otherLevels: { mining: 8 },
      snapshot: { format: 'melvor2-guide-player-v1', source: 'guide-character',
        skills: { smithing: { xp: 388 } }, bank: { 'copper-ore': 20 } },
    });
    assert.equal(skillPlan.currentLevel, 5);
    assert.deepEqual(skillPlan.stages.map(stage => stage.actionId), ['copper-bar', 'copper-sword']);
    assert.equal(skillPlan.trainingSeconds, 171);
    assert.equal(skillPlan.materials.find(row => row.item.id === 'copper-bar').carried, 22);
    assert.equal(skillPlan.shortages[0].quantity, 22);
    assert.equal(Math.round(skillPlan.supplySeconds), 84);
    assert.equal(new URL(skillPlan.calculatorUrl).searchParams.get('skill'), 'smithing');

    const measured = await call('plan_skill_training', {
      skill: 'magic', targetLevel: 2, current: { level: 1 }, bank: { 'mind-rune': 4 },
      sample: { minutes: 5, xp: 83, supplies: [{ item: 'mind-rune', count: 10 }] },
      supplyRates: { 'mind-rune': 12 },
    });
    assert.equal(measured.shortages[0].quantity, 6);
    assert.equal(measured.trainingSeconds, 300);
    assert.equal(measured.supplySeconds, 1800);
    assert.equal(measured.totalSeconds, 2100);

    const drop = await call('calculate_drop', {
      kills: 2, killsPerHour: 60, costPerKillGp: 1,
      drop: { mode: 'manual', chance: 0.25, quantityOnSuccess: 2, sellGp: 10 },
    });
    assert(Math.abs(drop.atLeastOne - 0.4375) < Number.EPSILON);
    assert.equal(drop.expected, 1);
    assert.equal(drop.hourlyNet, 240);
    const presetDrop = await call('calculate_drop', {
      kills: 100, drop: { mode: 'preset', enemyId: 'golbin-ambusher', itemId: 'silver-topaz-ring' },
    });
    assert(presetDrop.atLeastOne > 0);
    const slimeDrop = await call('calculate_drop', {
      kills: 100, drop: { mode: 'preset', enemyId: 'green-slime', itemId: 'amulet-of-melee' },
    });
    assert.equal(slimeDrop.chance, 0.25 * 10 / 110);
    const core = (await call('get_wiki_entry', {
      type: 'Recipe', id: 'recipe-firemaking-blessedironcore',
    })).entry;
    assert(core.blocks.entries.some(block => block.kind === 'table row'
      && block.text.includes('Firemaking 82 and Smithing 82') && block.text.includes('360 × Prayer Points')
      && block.text.includes('40 × Molten Glass') && block.text.includes('193 XP · 12 s')));
    const gp = await call('calculate_gp', { activeSeconds: 60, units: 4, unitGp: 10, costsGp: 10, goalGp: 60 });
    assert.equal(gp.hourly, 1800);
    assert.equal(gp.goalSeconds, 120);
    assert((await call('calculate_gp', { routeId: 'banked-copper' })).hourly > 0);
    const idle = await call('check_idle_combat', {
      maxHp: 400, thresholdPercent: 25, incomingDamage: 101, food: { available: 15, usedPerMinute: 2.5, minutes: 10 },
    });
    assert.equal(idle.survivesEnteredHit, false);
    assert.equal(idle.maximumSurvivableDamage, 100);
    assert.equal(idle.food.remaining, -10);
    const idleDefault = await call('check_idle_combat', { maxHp: 400, incomingDamage: 101 });
    assert(Number.isFinite(idleDefault.thresholdPercent));
  } finally {
    await client.close();
  }
  console.log(`MCP ${mode}: ${toolNames.length} tools verified`);
}

const unexpectedOrigin = await fetch(endpoint, { headers: { Origin: 'https://other.example' } });
assert.equal(unexpectedOrigin.status, 403);
assert.equal(unexpectedOrigin.headers.get('cache-control'), 'no-store');
assert.equal(unexpectedOrigin.headers.get('x-robots-tag'), 'noindex');
const otherPath = await fetch(new URL('/missing-mcp-path', endpoint));
assert.equal(otherPath.status, 404);
