import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const registry = JSON.parse(await readFile(new URL('../server.json', import.meta.url), 'utf8'));
const endpoint = new URL(process.argv[2] ?? 'http://127.0.0.1:8787/mcp');
const requestTimeoutMs = 65_000;
const toolNames = ['calculate_drop', 'calculate_gp', 'calculate_xp', 'check_idle_combat', 'get_wiki_entry', 'plan_skill_training', 'read_player_save', 'recommend_next_steps', 'search_wiki'];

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

    const robe = (await call('get_wiki_entry', { type: 'Item', id: 'adept-wizard-robe', section: 'how-to-make' })).entry;
    assert.match(robe.url, /\/items\/series\/wizard-armour\/#adept-wizard-robe--how-to-make$/);
    assert(robe.blocks.entries.every(b => b.sectionIds.includes('adept-wizard-robe')));
    const boots = (await call('get_wiki_entry', { type: 'Item', id: 'rune-boots-u', section: 'sources-and-drops' })).entry;
    assert.match(boots.url, /\/items\/equipment\/#rune-boots-u--sources-and-drops$/);
    assert.equal(boots.verification.status, 'verified');
    assert(boots.blocks.entries.some(b => b.text.includes('35,000 GP')));
    const log = (await call('get_wiki_entry', { type: 'Item', id: 'meteorite-sightings-log', section: 'stats', language: 'zh-Hans' })).entry;
    assert.equal(log.language, 'en');
    assert.match(log.url, /#meteorite-sightings-log--stats$/);
    if (log.verification.status === 'pending') assert(log.verification.pendingReason);
    const mark = (await call('get_wiki_entry', { type: 'Item', id: 'agility-mark', section: 'uses', limit: 20 })).entry;
    assert.equal(mark.blocks.nextOffset, 20);
    assert(mark.blocks.entries.some(b => b.text.includes('175 × Agility Mark → 1,000 × Balancing Cheat Sheet')));
    const tail = (await call('get_wiki_entry', { type: 'Item', id: 'agility-mark', section: 'uses', limit: 20, offset: mark.blocks.total - 1 })).entry;
    assert.equal(tail.blocks.entries.length, 1);
    assert.equal(tail.blocks.nextOffset, null);
    assert.deepEqual(tail.verification, mark.verification);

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
      && block.text.includes('40 × Molten Glass') && /193 XP · 12\s?s\b/.test(block.text)));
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

    const sampleProgress = {
      format: 'melvor2-guide-player-v1', source: 'game-save', saveVersion: 34,
      skills: { agility: { level: 1 } }, bank: { 'stone-arrows': 9, shrimp: 0 }, unmappedBankItems: 0,
      totals: { totalLevel: 10, gp: '10' }, currencies: { 'MelvorBase:GoldPieces': '10' },
      quests: { completed: [], claimed: [], active: [{ id: 'MelvorBase:MQ1', steps: [{ id: '0', state: 'active',
        tasks: [{ id: '0', state: 'active', goals: [] }] }] }] },
      astrology: { studied: 'MelvorBase:Deedree', constellations: { 'MelvorBase:Deedree': { minor: [], major: [], knowledge: 42 } } },
      agility: { techniques: { 'MelvorBase:Climbing': { xp: 150 } } },
      masteryGuild: { smithing: { tasksTotal: 1, goalTasksTotal: 1, goalTasksCompleted: 0, triggerTasksMet: 0,
        inProgress: [{ id: 'MelvorBase:SmithingTask1', progress: 472 }] } },
      slayer: { active: [{ master: 'MelvorBase:Kuren', enemy: 'MelvorBase:Golbin', length: 20, progress: 7, extended: false, autoSlayer: false }] },
      pets: { unlocked: [{ id: 'MelvorBase:Andy', skill: 'smithing' }], totalTracked: 25 },
      bonfire: { isActive: true, paused: false, maxTicks: 100, ticksLeft: 25, fractionLeft: 0.25 },
      loadout: { equipment: [], toolbelt: [], food: 'shrimp' },
    };
    const { guidance } = await call('read_player_save', { snapshot: sampleProgress, language: 'zh-Hans' });
    assert.deepEqual(guidance.warnings, []);
    assert.equal(guidance.wallet[0].amount, '10');
    assert.equal(guidance.quests.active[0].objectives[0].remaining, 15);
    assert.equal(guidance.masteryGuild.closest[0].remaining, 28);
    assert.match(guidance.masteryGuild.closest[0].objective, /[\u4e00-\u9fff]/u);
    assert.equal(guidance.slayer[0].remaining, 13);
    assert.equal(guidance.loadout.foodStock, 0);
    assert.equal(guidance.bonfire.percentLeft, 25);
    assert.equal(guidance.astrology.constellations[0].missingMajor.length, 4);
    assert.match(guidance.pets.unlocked[0], /安迪/);
    const skillArgs = { skill: 'agility', targetLevel: 2, snapshot: sampleProgress };
    const agility = await call('plan_skill_training', skillArgs);
    assert.equal(agility.techniqueLevels.climbing, 2);
    assert.equal(agility.reservedForQuests['stone-arrows'], 9);
    assert.equal((await call('plan_skill_training', { ...skillArgs, language: 'zh-Hans' })).trainingSeconds, agility.trainingSeconds);
    const { quests, ...partial } = sampleProgress;
    const incomplete = await call('recommend_next_steps', { snapshot: { ...partial, unavailableGroups: ['quests'] } });
    assert(incomplete.guidance.warnings.length && !incomplete.guidance.quests);
    assert.equal(incomplete.guidance.slayer[0].remaining, 13);

    const chineseItem = (await call('search_wiki', { type: 'Item', query: '铜锭', limit: 1 })).entries[0];
    assert.equal(chineseItem.id, 'copper-bar');
    assert.equal(chineseItem.title, '铜锭（Copper Bar）');
    const chineseGuide = (await call('get_wiki_entry', {
      type: 'Skill', id: 'smithing', section: 'copper-swords', language: 'zh-Hans',
    })).entry;
    assert.equal(chineseGuide.language, 'en');
    assert.equal(chineseGuide.sourceUrl, new URL('/skills/smithing/#copper-swords', registry.websiteUrl).href);
    assert.match(chineseGuide.localizedUrl, /\/zh\/skills\/smithing\/#copper-swords$/);
    assert(chineseGuide.blocks.entries.some(block => block.text.includes('Copper Swords')));
    assert.equal(chineseGuide.terms['Copper Sword'], '铜制剑');
    for (const [type, query, id] of [['Skill', '扒窃', 'thieving'], ['Quest', '寒地探秘', 'cold-plunge']]) {
      assert.equal((await call('search_wiki', { type, query, limit: 1 })).entries[0].id, id);
    }
    const guild = { type: 'Guide', id: 'cooking', language: 'zh-Hans' };
    const task = (await call('get_wiki_entry', { ...guild, section: 'cooking-task1' })).entry;
    assert.equal(task.blocks.entries[0].zh.objective, '烹饪达到 10 级');
    const ranks = (await call('get_wiki_entry', { ...guild, section: 'ranks', limit: 10 })).entry;
    assert(ranks.blocks.entries.some(row => row.zh?.rank === '出师厨师' && row.zh.rewards.includes('烹饪熟练度 +30')));
    const englishFallback = (await call('get_wiki_entry', { type: 'Item', id: chineseItem.id, language: 'zh-Hans' })).entry;
    assert.equal(englishFallback.language, 'en');
    assert.equal(englishFallback.url, new URL('/items/copper-bar/', registry.websiteUrl).href);
    const chinesePlan = await call('plan_skill_training', {
      skill: '锻造', current: { level: 5 }, targetLevel: 7, otherLevels: { mining: 8 }, bank: { 'copper-ore': 20 },
    });
    for (const field of ['skill', 'trainingSeconds', 'supplySeconds', 'finalXp']) {
      assert.equal(chinesePlan[field], skillPlan[field]);
    }
    assert.match(chinesePlan.stages[1].action, /锻造铜制剑/);
    assert.equal(chinesePlan.shortages[0].quantity, 22);
    assert.match(chinesePlan.calculatorUrl, /\/zh\/tools\/xp-calculator\//);

    const levels = { smithing: 5, mining: 8, firemaking: 1, woodcutting: 3 };
    const next = await call('recommend_next_steps', {
      language: 'zh-Hans', levels, bank: { 'copper-ore': 20 }, limit: 1,
    });
    assert.equal(next.recommendations.length, 1);
    const [top] = next.recommendations;
    assert.equal(top.skill, 'smithing');
    assert.equal(top.targetLevel, 6);
    assert.equal(top.firstStep.quantity, 22);
    assert.match(top.firstStep.action, /铜矿石/);
    assert.match(top.levelMilestones[0], /铜制剑/);
    const stocked = await call('recommend_next_steps', {
      snapshot: { format: 'melvor2-guide-player-v1', source: 'guide-character',
        skills: Object.fromEntries(Object.entries(levels).map(([id, level]) => [id, { level }])),
        bank: { 'normal-log': 50, 'private-item': 90 } },
    });
    assert.equal(stocked.recommendations[0].skill, 'firemaking');
    assert.deepEqual(stocked.recommendations[0].shortages, []);
    assert(!JSON.stringify(stocked).includes('private-item'));
  } finally {
    await client.close();
  }
  console.log(`MCP ${mode}: ${toolNames.length} tools verified in English, with Chinese search, guides and skill planning checked.`);
}

const unexpectedOrigin = await fetch(endpoint, { headers: { Origin: 'https://other.example' } });
assert.equal(unexpectedOrigin.status, 403);
assert.equal(unexpectedOrigin.headers.get('cache-control'), 'no-store');
assert.equal(unexpectedOrigin.headers.get('x-robots-tag'), 'noindex');
const otherPath = await fetch(new URL('/missing-mcp-path', endpoint));
assert.equal(otherPath.status, 404);
