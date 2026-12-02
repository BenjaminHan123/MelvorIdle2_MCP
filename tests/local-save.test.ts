import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { findDefaultSaves, readLocalSave } from '../src/mcp/local-save.ts';
import { flushedSave } from './fixtures/native-save.ts';

test('locates active saves in the Steam and offline folders and opens a game-flushed stream', async t => {
  const root = await mkdtemp(join(tmpdir(), 'melvor-guide-saves-'));
  t.after(async () => {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert(basename(root).startsWith('melvor-guide-saves-'));
    await rm(root, { recursive: true, force: true });
  });
  assert.deepEqual(await findDefaultSaves(root), []);
  const steam = join(root, 'steam', '76561190000000001', 'saves');
  const offline = join(root, 'saves');
  const backup = join(root, 'save_backups');
  await Promise.all([mkdir(steam, { recursive: true }), mkdir(offline), mkdir(backup)]);
  const older = join(offline, 'save_first.sav');
  const newer = join(steam, 'save_second.SAV');
  const contents = await flushedSave();
  assert.throws(() => brotliDecompressSync(contents));
  await Promise.all([writeFile(older, contents), writeFile(newer, contents),
    writeFile(join(backup, 'save_backup.sav'), contents), writeFile(join(offline, 'arbitrary.sav'), contents)]);
  await utimes(older, 1_000_000, 1_000_000);
  await utimes(newer, 2_000_000, 2_000_000);
  assert.deepEqual((await findDefaultSaves(root)).map(row => row.path), [newer, older]);
  assert.deepEqual([...(await readLocalSave(newer, false)).bank], [['MelvorBase:CopperBar', 3]]);

  const manual = join(root, 'manual.sav');
  await writeFile(manual, await flushedSave(33));
  const updated = await readLocalSave(manual, true);
  assert.equal(updated.version, 33);
  assert.equal(updated.totalLevel, 23);
  assert.deepEqual([...updated.bank], [['MelvorBase:CopperBar', 3], ['MelvorBase:IronOre', 6]]);
  await assert.rejects(readLocalSave(join(root, 'manual.txt'), true), /Choose a \.sav/);
});
