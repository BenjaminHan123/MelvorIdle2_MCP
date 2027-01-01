import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { fullProgressSaveData } from './fixtures/native-save.ts';
import { decodeNativeSave } from '../src/lib/native-save.ts';
import { playerSnapshot, projectNativeSave, snapshotGroups, snapshotFormat, type PlayerSnapshot } from '../src/lib/player-snapshot.ts';
import { computeSkillTraining, skillTrainingInput } from '../src/mcp/skill-training-tool.ts';
import { recommendNextSteps } from '../src/mcp/next-steps-tool.ts';
import { progressAdvice, techniqueLevels } from '../src/mcp/progress.ts';
import game from '../src/data/game-zh.json' with { type: 'json' };

const base = { format: snapshotFormat, source: 'game-save' } as const;
const quest = { claimed: [], completed: [], active: [{ id: 'MelvorBase:MQ1', steps: [{
  id: '0', state: 'active', tasks: [{ id: '0', state: 'active', goals: [] }],
}] }] } satisfies PlayerSnapshot['quests'];
const goals = { build: game.build, pets: [], bonfires: [], currencies: [], slayerMasters: [], courses: [], constellations: [],
  enemies: { 'MelvorBase:Golbin': { id: 'golbin', name: 'Golbin' } },
  quests: { 'MelvorBase:MQ1': { name: 'Pointy Preparation', id: 'pointy-preparation', objectives: [
    { step: '0', task: '0', kind: 'Costs', label: 'Stone Arrows', item: 'stone-arrows', target: 'MelvorBase:StoneArrows',
      required: 24, skill: 'fletching', anchor: 'step-stone-arrows' },
  ] } },
  guilds: { 'MelvorBase:SmithingTask1': { skill: 'smithing', slug: 'smithing-task1', points: 1, required: 500, summary: 'Make 500 weapons' } },
};
const get = async (url: URL) => {
  assert(!url.search);
  if (url.pathname === '/api/guide/v1/save-goals.json') return Response.json(goals);
  if (url.pathname === '/api/guide/v1/locales/zh-Hans/save-goals.json') return Response.json({
    build: game.build, guilds: { 'MelvorBase:SmithingTask1': '制作 500 把武器' },
  });
  if (url.pathname.endsWith('skill-data.json')) return Response.json({
    thresholds: [0, 83], items: [], mining: [], fishing: [], woodcutting: [], artisanRoutes: {},
    agility: [{ id: 'climb', name: 'Climb', xp: 1, level: 1, obstacles: [{ seconds: 1, technique: 'climbing', difficulty: 7 }] }],
  });
  return new Response(null, { status: 404 });
};

test('all twelve grants are independent, including wallet and totals', async () => {
  const save = await decodeNativeSave(Uint8Array.from(brotliCompressSync(fullProgressSaveData(34))).buffer,
    async bytes => brotliDecompressSync(bytes));
  for (const key of snapshotGroups) {
    const value = playerSnapshot.parse(projectNativeSave(save, new Set([key]), ['smithing'], () => undefined));
    assert.deepEqual(snapshotGroups.filter(k => value[k] !== undefined), [key]);
    assert.equal(value.unmappedBankItems !== undefined, key === 'bank');
  }
  save.unavailableGroups = ['quests'];
  delete save.quests;
  assert(!projectNativeSave(save, new Set(['skills']), ['smithing'], () => undefined).unavailableGroups);
  save.currencies = new Map([['MelvorBase:Invalid', '-1']]);
  const selected = projectNativeSave(save, new Set(['currencies','totals']), [], () => undefined);
  assert.deepEqual(selected.unavailableGroups, ['currencies']);
  assert.equal(selected.totals?.gp, save.gp);
  assert(!selected.currencies);
});

test('no skills needed for quest, guild, Slayer or gear advice and equipped gear is never hand-in stock', async t => {
  t.mock.method(globalThis, 'fetch', get);
  const value: PlayerSnapshot = { ...base, quests: quest, bank: { 'stone-arrows': 9, shrimp: 0 },
    loadout: { equipment: [{ item: 'stone-arrows', slot: 'MelvorBase:Ammo', quantity: 50 }], toolbelt: [], food: 'shrimp' },
    masteryGuild: { smithing: { tasksTotal: 5, goalTasksTotal: 3, goalTasksCompleted: 1, triggerTasksMet: 0,
      inProgress: [{ id: 'MelvorBase:SmithingTask1', progress: 472 }] } },
    slayer: { active: [{ master: 'MelvorBase:Kuren', enemy: 'MelvorBase:Golbin', length: 20, progress: 7, extended: false, autoSlayer: true }] },
  };
  const info = await progressAdvice(value, 'zh-Hans', game);
  assert.equal(info?.quests?.active?.[0].objectives[0].remaining, 15);
  assert.equal(info?.quests?.active?.[0].objectives[0].equipped, 50);
  assert.equal(info?.masteryGuild?.closest[0].remaining, 28);
  assert.equal(info?.masteryGuild?.closest[0].objective, '制作 500 把武器');
  assert.equal(info?.slayer?.[0].remaining, 13);
  assert.equal(info?.loadout?.foodStock, 0);
  assert.match(info!.loadout!.advice, /食物/);
  assert(!(await recommendNextSteps(value, 3, 'en')).isError);
});

test('technique curve, explicit override and quest reservations are applied without mutating the snapshot', async t => {
  t.mock.method(globalThis, 'fetch', get);
  const snapshot = { ...base, quests: quest, skills: { agility: { level: 1 } }, bank: { 'stone-arrows': 20 },
    agility: { techniques: { 'MelvorBase:Climbing': { xp: 150 }, 'MelvorBase:Jumping': { xp: 1e9 } } } };
  assert.deepEqual(techniqueLevels(snapshot), { climbing: 2, jumping: 40 });
  const args = { snapshot, skill: 'agility', targetLevel: 2 };
  const original = await computeSkillTraining(skillTrainingInput.parse(args));
  const override = await computeSkillTraining(skillTrainingInput.parse({ ...args, agilityTechniques: { climbing: 20 } }));
  assert(typeof original !== 'string' && typeof override !== 'string');
  assert(original.trainingSeconds > override.trainingSeconds);
  assert.equal(original.reservedForQuests?.['stone-arrows'], 20);
  assert.equal(snapshot.bank['stone-arrows'], 20);
});
