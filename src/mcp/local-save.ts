import { lstat, open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, isAbsolute, join } from 'node:path';
import { brotliDecompressSync, constants } from 'node:zlib';
import { decodeNativeSave, maxSaveBytes, maxUnpackedSaveBytes, nativeSaveFilename } from '../lib/native-save.ts';

export function defaultSaveRoot() {
  if (process.platform !== 'win32') return undefined;
  const appData = process.env.APPDATA;
  const roaming = appData && isAbsolute(appData) ? appData : join(homedir(), 'AppData', 'Roaming');
  return join(roaming, 'Games By Malcs', 'Melvor Idle 2');
}

const unavailable = (error: unknown) => ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '');

async function listDirectory(path: string) {
  try {
    return (await lstat(path)).isDirectory() ? await readdir(path, { withFileTypes: true }) : [];
  } catch (error) {
    if (unavailable(error)) return [];
    throw error;
  }
}

export async function findDefaultSaves(gameRoot: string | undefined) {
  if (!gameRoot) return [];
  const steam = join(gameRoot, 'steam');
  const accounts = (await listDirectory(steam)).filter(entry => entry.isDirectory() && /^\d+$/.test(entry.name));
  const directories = [join(gameRoot, 'saves'), ...accounts.map(entry => join(steam, entry.name, 'saves'))];
  const results: { path: string; modifiedAt: number }[] = [];
  for (const directory of directories) {
    for (const entry of await listDirectory(directory)) {
      if (!entry.isFile() || !nativeSaveFilename.test(entry.name)) continue;
      const path = join(directory, entry.name);
      try {
        const stat = await lstat(path);
        if (stat.isFile()) results.push({ path, modifiedAt: stat.mtimeMs });
      } catch (error) {
        if (!unavailable(error)) throw error;
      }
    }
  }
  return results.sort((a, b) => b.modifiedAt - a.modifiedAt || a.path.localeCompare(b.path));
}

export class LocalSaveError extends Error {}

export async function readLocalSave(path: string, manual: boolean) {
  if (extname(path).toLowerCase() !== '.sav') throw new LocalSaveError('Choose a .sav file.');
  if (!manual && !(await lstat(path)).isFile()) throw new LocalSaveError('The default save is no longer available.');
  const file = await open(path, 'r');
  try {
    const before = await file.stat();
    if (!before.isFile() || before.size < 1 || before.size > maxSaveBytes) {
      throw new LocalSaveError('Choose a nonempty .sav file smaller than 4 MiB.');
    }
    const buffer = Buffer.alloc(before.size + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await file.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    const after = await file.stat();
    if (size !== before.size || after.mtimeMs !== before.mtimeMs || after.size !== before.size) {
      throw new LocalSaveError('The game changed this save while it was being read. Retry after the save completes.');
    }
    const bytes = Uint8Array.from(buffer.subarray(0, size));
    try {
      return await decodeNativeSave(bytes.buffer, async compressed => brotliDecompressSync(compressed, {
        finishFlush: constants.BROTLI_OPERATION_FLUSH, maxOutputLength: maxUnpackedSaveBytes,
      }));
    } catch (error) {
      throw new LocalSaveError(error instanceof Error ? error.message : 'Could not decode the save.');
    }
  } finally {
    await file.close();
  }
}
