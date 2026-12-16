import assert from 'node:assert/strict';
import test from 'node:test';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { decodeNativeSave } from '../src/lib/native-save.ts';
import { playerSnapshot, snapshotFormat } from '../src/lib/player-snapshot.ts';
import { saveData } from './fixtures/native-save.ts';

const decompress = async (data: Uint8Array) => brotliDecompressSync(data, { maxOutputLength: 32 * 1024 * 1024 });
const compressedSave = (version: number) => brotliCompressSync(saveData(version));

test('reads game saves and clipboard exports locally, preserving XP and bank quantities', async () => {
  const binary = compressedSave(31);
  const { version, totalLevel, gp, xp, bank } = await decodeNativeSave(Uint8Array.from(binary).buffer, decompress);
  assert.equal(version, 31);
  assert.equal(totalLevel, 23);
  assert.equal(gp, '9007199254740993');
  assert.deepEqual([...xp], [['smithing', 512.5]]);
  assert.deepEqual([...bank], [['MelvorBase:CopperBar', 3]]);
  assert.deepEqual(await decodeNativeSave(binary.toString('base64'), decompress), { version, totalLevel, gp, xp, bank });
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

test('the Agent snapshot accepts selected progress fields and rejects raw or empty exports', () => {
  const snapshot = { format: snapshotFormat, source: 'game-save', bank: { 'copper-bar': 3 } };
  assert(playerSnapshot.safeParse(snapshot).success);
  assert(!playerSnapshot.safeParse({ ...snapshot, rawSave: 'ABCD' }).success);
  assert(!playerSnapshot.safeParse({ format: snapshotFormat, source: 'game-save' }).success);
});
