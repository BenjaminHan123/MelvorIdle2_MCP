export const maxSaveBytes = 4 * 1024 * 1024;
export const maxUnpackedSaveBytes = 32 * 1024 * 1024;
export const nativeSaveFilename = /^save_.+\.sav$/i;
const decoder = new TextDecoder('utf-8', { fatal: true });

class SaveReader {
  private offset = 0;
  private bytes: Uint8Array;
  private view: DataView;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  bytesAt(length: number) {
    if (length < 0 || this.offset + length > this.bytes.length) throw new Error('The save is truncated or has an invalid region.');
    const start = this.offset;
    this.offset += length;
    return start;
  }

  int() { return this.view.getInt32(this.bytesAt(4), true); }
  float() { return this.view.getFloat64(this.bytesAt(8), true); }
  long() { return this.view.getBigInt64(this.bytesAt(8), true); }
  byte() { return this.view.getUint8(this.bytesAt(1)); }

  count(maximum: number) {
    const count = this.int();
    if (count < 0 || count > maximum) throw new Error('The save contains an invalid record count.');
    return count;
  }

  string() {
    // .NET BinaryReader uses a 7-bit encoded UTF-8 byte length.
    let length = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const byte = this.byte();
      length += (byte & 127) * 2 ** shift;
      if (byte < 128) {
        const start = this.bytesAt(length);
        return decoder.decode(this.bytes.subarray(start, start + length));
      }
    }
    throw new Error('The save contains an invalid string.');
  }

  region() {
    const length = this.int();
    const start = this.bytesAt(length);
    return new SaveReader(this.bytes.subarray(start, start + length));
  }
}

function readBank(inventory: SaveReader, version: number) {
  const bank = new Map<string, number>();
  inventory.int(); // Default tab
  const tabs = inventory.count(256);
  for (let tab = 0; tab < tabs; tab++) {
    inventory.bytesAt(14); // Three stack limits and two stack flags
    const stacks = inventory.count(100_000);
    for (let stack = 0; stack < stacks; stack++) {
      const quantity = inventory.int();
      inventory.bytesAt(2); // Placeholder and lock flags
      const gameId = inventory.string();
      if (quantity < 0 || !/^[^:\s]+:[^:\s]+$/u.test(gameId)) throw new Error('The save contains an invalid bank entry.');
      if (quantity > 0) bank.set(gameId, (bank.get(gameId) ?? 0) + quantity);
    }
    inventory.string(); // Tab label
    const tags = inventory.count(100_000);
    for (let tag = 0; tag < tags; tag++) {
      inventory.bytesAt(2);
      inventory.string();
    }
    // Formats 32 and 33 write a presence flag and an optional item ID for the tab icon.
    if (version >= 32 && inventory.byte()) inventory.string();
  }
  return bank;
}

function readContents(bytes: Uint8Array) {
  const reader = new SaveReader(bytes);
  const version = reader.int();
  if (version < 29 || version > 33) throw new Error(`Unsupported Melvor Idle 2 save format (${version}).`);
  reader.bytesAt(16); // Save UUID
  reader.string(); // Character name
  reader.string(); // Game mode
  reader.long(); // Timestamp
  for (let field = 0; field < 4; field++) reader.string(); // Active task names and icons
  const totalLevel = reader.count(100_000);
  const gp = reader.long();
  reader.long(); // Slayer coins
  reader.byte(); // Demo flag
  if (gp < 0n) throw new Error('The save contains an invalid GP amount.');

  const xp = new Map<string, number>();
  let bank: Map<string, number> | undefined;
  const entities = reader.count(10_000);
  for (let entity = 0; entity < entities; entity++) {
    const gameId = reader.string();
    const region = reader.region();
    if (!gameId.startsWith('MelvorBase:')) continue;
    const components = region.count(10_000);
    for (let component = 0; component < components; component++) {
      const id = region.string();
      const details = region.region();
      if (gameId === 'MelvorBase:Bank' && id === 'Inventory') bank = readBank(details, version);
      if (id === 'Experience') {
        const value = details.float();
        if (!Number.isFinite(value) || value < 0) throw new Error('The save contains an invalid XP value.');
        xp.set(gameId.slice('MelvorBase:'.length).toLowerCase(), value);
      }
    }
  }
  if (!bank || !xp.size) throw new Error('The file does not contain a recognizable Melvor Idle 2 character.');
  return { version, totalLevel, gp: gp.toString(), xp, bank };
}

export async function decodeNativeSave(input: ArrayBuffer | string, decompress: (bytes: Uint8Array) => Promise<Uint8Array>) {
  if ((typeof input === 'string' ? input.length : input.byteLength) > maxSaveBytes) {
    throw new Error('Choose a save or pasted export smaller than 4 MiB.');
  }
  const compressed = typeof input === 'string'
    ? Uint8Array.from(atob(input.trim()), character => character.charCodeAt(0))
    : new Uint8Array(input);
  return readContents(await decompress(compressed));
}
