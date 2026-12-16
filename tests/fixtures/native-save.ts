import { constants, createBrotliCompress } from 'node:zlib';

const i32 = (value: number) => { const buffer = Buffer.alloc(4); buffer.writeInt32LE(value); return buffer; };
const i64 = (value: bigint) => { const buffer = Buffer.alloc(8); buffer.writeBigInt64LE(value); return buffer; };
const f64 = (value: number) => { const buffer = Buffer.alloc(8); buffer.writeDoubleLE(value); return buffer; };
const text = (value: string) => { const bytes = Buffer.from(value); return Buffer.concat([Buffer.from([bytes.length]), bytes]); };
const region = (...fields: Buffer[]) => {
  const data = Buffer.concat(fields);
  return Buffer.concat([i32(data.length), data]);
};

export function saveData(version = 31, quantity = 3) {
  const bankTab = [
    i32(20), i32(1), i32(1000), Buffer.from([1, 1]), i32(2),
    i32(quantity), Buffer.from([0, 0]), text('MelvorBase:CopperBar'),
    i32(0), Buffer.from([1, 0]), text('MelvorBase:Stone'),
    text('Main'), i32(0),
  ];
  const bankTabs = version >= 32 ? [
    ...bankTab, Buffer.from([1]), text('MelvorBase:Stone'),
    i32(20), i32(1), i32(1000), Buffer.from([1, 1]), i32(1),
    i32(2), Buffer.from([0, 0]), text('MelvorBase:IronOre'),
    text('Ores'), i32(0), Buffer.from([0]),
    i32(20), i32(1), i32(1000), Buffer.from([1, 1]), i32(1),
    i32(4), Buffer.from([0, 0]), text('MelvorBase:IronOre'),
    text('Reserve'), i32(0), Buffer.from([1]), text('MelvorBase:CopperBar'),
  ] : bankTab;
  const petRecords = version === 34 ? [
    text('Pets'), region(i32(1), text('MelvorBase:Aaron'), region(
      Buffer.from([1, 0, 1]), f64(512.5), Buffer.from([1]), f64(120), i64(600n),
    )),
  ] : [];
  return Buffer.concat([
    i32(version), Buffer.alloc(16), text('Unshared name'), text('Test'), i64(0n),
    text(''), text(''), text(''), text(''), i32(23), i64(9007199254740993n), i64(0n), Buffer.from([0]),
    i32(2),
    text('MelvorBase:Smithing'), region(i32(petRecords.length ? 2 : 1), text('Experience'), region(f64(512.5)), ...petRecords),
    text('MelvorBase:Bank'), region(i32(1), text('Inventory'), region(i32(0), i32(version >= 32 ? 3 : 1), ...bankTabs)),
  ]);
}

// Capture the compressed bytes at the same point as the game's save writer.
export async function flushedSave(version = 31, quantity = 3) {
  const brotli = createBrotliCompress();
  const output: Buffer[] = [];
  brotli.on('data', (chunk: Buffer) => output.push(chunk));
  try {
    await new Promise<void>((resolve, reject) => {
      brotli.once('error', reject);
      brotli.write(saveData(version, quantity));
      brotli.flush(constants.BROTLI_OPERATION_FLUSH, resolve);
    });
    return Buffer.concat(output);
  } finally {
    brotli.destroy();
  }
}
