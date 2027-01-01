import assert from 'node:assert/strict';
import test from 'node:test';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { decodeNativeSave } from '../src/lib/native-save.ts';
import { playerSnapshot, projectNativeSave, snapshotFormat, snapshotGroups, snapshotHasGroup, type PlayerSnapshot } from '../src/lib/player-snapshot.ts';
import { describePlayerSnapshot } from '../src/mcp/player-tool.ts';
import { fullProgressSaveData, saveData } from './fixtures/native-save.ts';

const decompress = async (data: Uint8Array) => brotliDecompressSync(data, { maxOutputLength: 32 * 1024 * 1024 });
const compressedSave = (version: number) => brotliCompressSync(saveData(version));

test('reads game saves and clipboard exports locally, preserving XP and bank quantities', async () => {
  const binary = compressedSave(31);
  const save = await decodeNativeSave(Uint8Array.from(binary).buffer, decompress);
  const { version, totalLevel, gp, xp, bank } = save;
  assert.equal(version, 31);
  assert.equal(totalLevel, 23);
  assert.equal(gp, '9007199254740993');
  assert.deepEqual([...xp], [['smithing', 512.5]]);
  assert.deepEqual([...bank], [['MelvorBase:CopperBar', 3]]);
  assert.deepEqual(await decodeNativeSave(binary.toString('base64'), decompress), save);
  for (const supported of [29, 30]) {
    assert.equal((await decodeNativeSave(compressedSave(supported).toString('base64'), decompress)).version, supported);
  }
  await assert.rejects(decodeNativeSave(compressedSave(35).toString('base64'), decompress), /Unsupported.*35/);
  await assert.rejects(decodeNativeSave(compressedSave(31).subarray(0, 15).toString('base64'), decompress));
});

test('reads formats 32 through 34 across bank tabs with and without custom icons', async () => {
  for (const version of [32, 33, 34]) {
    const binary = compressedSave(version);
    const save = await decodeNativeSave(Uint8Array.from(binary).buffer, decompress);
    assert.equal(save.version, version);
    assert.equal(save.totalLevel, 23);
    assert.equal(save.gp, '9007199254740993');
    assert.deepEqual([...save.xp], [['smithing', 512.5]]);
    assert.deepEqual([...save.bank], [['MelvorBase:CopperBar', 3], ['MelvorBase:IronOre', 6]]);
    assert.deepEqual(await decodeNativeSave(binary.toString('base64'), decompress), save);
  }
});

test('decodes all 9 optional progress groups, caps mastery summaries, and keeps v33/v34 trailing fields safe', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  const binary = brotliCompressSync(fullProgressSaveData(34));
  const save = await decodeNativeSave(Uint8Array.from(binary).buffer, decompress);
  assert.equal(save.unavailableGroups, undefined);
  const snapshot = playerSnapshot.parse(projectNativeSave(
    save,
    new Set(snapshotGroups),
    ['smithing'],
    id => ({ 'MelvorBase:CopperBar': 'copper-bar', 'MelvorBase:CopperSword': 'copper-sword', 'MelvorBase:Shrimp': 'shrimp' })[id],
  ));
  assert.deepEqual(snapshot.currencies, {
    'MelvorBase:GoldPieces': '9007199254740993',
    'MelvorBase:SlayerCoins': '420',
    'MelvorBase:PrayerPoints': '85',
  });
  assert.deepEqual(snapshot.quests?.claimed, ['MelvorBase:PointyPreparation']);
  assert.deepEqual(snapshot.quests?.completed, ['MelvorBase:FishinforTrouble']);
  assert.equal(snapshot.quests?.active.length, 1);
  assert.equal(snapshot.quests?.active[0].steps[0].tasks[0].goals[0].progress, 3);
  assert.equal(snapshot.astrology?.studied, 'MelvorBase:Deedree');
  assert.deepEqual(snapshot.astrology?.constellations['MelvorBase:Deedree'].major, ['MelvorBase:DeedreeMajor1']);
  assert.equal(snapshot.agility?.techniques['MelvorBase:Climbing'].xp, 150);
  assert.equal(snapshot.agility?.activePath, 'MelvorBase:Climb1SimplePath');
  assert.equal(snapshot.masteryGuild?.smithing.tasksTotal, 14);
  assert.equal(snapshot.masteryGuild?.smithing.goalTasksCompleted, 1);
  assert.equal(snapshot.masteryGuild?.smithing.inProgress.length, 10);
  assert.equal(snapshot.masteryGuild?.smithing.inProgress[0].id, 'MelvorBase:SmithingTask12');
  assert.deepEqual(snapshot.slayer?.active, [{
    master: 'MelvorBase:Kuren', enemy: 'MelvorBase:Golbin', progress: 7, length: 20, extended: false, autoSlayer: true,
  }]);
  assert.deepEqual(snapshot.pets, { unlocked: [{ id: 'MelvorBase:SmithingPet', skill: 'smithing' }], totalTracked: 2 });
  assert.equal(snapshot.bonfire?.bonfireId, 'MelvorBase:Oak');
  assert.equal(snapshot.bonfire?.fractionLeft, 0.25);
  assert.deepEqual(snapshot.loadout?.equipment, [{ slot: 'MelvorBase:Weapon', item: 'copper-sword', quantity: 1 }]);
  assert.deepEqual(snapshot.loadout?.toolbelt, [{ owner: 'combat', slot: 'MelvorBase:Gloves', item: 'MelvorBase:WarmGloves', quantity: 1 }]);
  assert.equal(snapshot.loadout?.food, 'shrimp');
  for (const group of snapshotGroups) assert(snapshotHasGroup(snapshot, group), `Expected group ${group}`);
  const described = JSON.parse((await describePlayerSnapshot(snapshot, { itemIds: [] })).content[0].text);
  for (const group of ['currencies', 'quests', 'astrology', 'agility', 'masteryGuild', 'slayer', 'pets', 'bonfire', 'loadout']) {
    assert(group in described, `Expected ${group} in describePlayerSnapshot`);
  }
});

test('isolates a corrupted optional component without breaking core fields or other groups', async () => {
  const binary = brotliCompressSync(fullProgressSaveData(34, { corruptQuest: true }));
  const save = await decodeNativeSave(Uint8Array.from(binary).buffer, decompress);
  assert.deepEqual(save.unavailableGroups, ['quests']);
  assert.equal(save.totalLevel, 42);
  assert.deepEqual([...save.bank], [['MelvorBase:CopperBar', 5]]);
  assert.equal(save.astrology?.studied, 'MelvorBase:Deedree');
  const snapshot = projectNativeSave(save, new Set(snapshotGroups), ['smithing'], id => id === 'MelvorBase:CopperBar' ? 'copper-bar' : undefined);
  assert.equal(snapshot.quests, undefined);
  assert.deepEqual(snapshot.unavailableGroups, ['quests']);
});

test('the Agent snapshot accepts selected progress fields and rejects raw or empty exports', () => {
  const snapshot = { format: snapshotFormat, source: 'game-save', bank: { 'copper-bar': 3 } };
  assert(playerSnapshot.safeParse(snapshot).success);
  assert(!playerSnapshot.safeParse({ ...snapshot, rawSave: 'ABCD' }).success);
  assert(!playerSnapshot.safeParse({ format: snapshotFormat, source: 'game-save' }).success);
});

test('share groups require selectable data and preserve zero bank stock and unmapped items', () => {
  const groups = (snapshot: PlayerSnapshot) => (['skills', 'bank', 'totals'] as const).filter(group => snapshotHasGroup(snapshot, group));
  const empty = { format: snapshotFormat, source: 'game-save', skills: {}, bank: {}, unmappedBankItems: 0 } as const;
  const skills = { smithing: { xp: 0 } };
  const bank = { 'copper-bar': 0 };
  assert.deepEqual(groups(empty), []);
  assert.deepEqual(groups({ ...empty, skills }), ['skills']);
  assert.deepEqual(groups({ ...empty, bank }), ['bank']);
  assert.deepEqual(groups({ ...empty, skills, bank }), ['skills', 'bank']);
  assert.deepEqual(groups({ ...empty, unmappedBankItems: 2, totals: { totalLevel: 0, gp: '0' } }), ['bank', 'totals']);
});
