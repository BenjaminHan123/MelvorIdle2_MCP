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

export function fullProgressSaveData(version = 34, { corruptQuest = false } = {}) {
  const wallet = region(
    i32(3),
    i64(9007199254740993n), text('MelvorBase:GoldPieces'),
    i64(420n), text('MelvorBase:SlayerCoins'),
    i64(85n), text('MelvorBase:PrayerPoints'),
  );
  const quests = corruptQuest
    ? region(i32(1), text('MelvorBase:MQ1'), region(i32(99))) // invalid quest state
    : region(
      i32(3),
      text('MelvorBase:PointyPreparation'), region(i32(3), i32(0)),
      text('MelvorBase:FishinforTrouble'), region(i32(2), i32(0)),
      text('MelvorBase:MQ1'), region(
        i32(1), i32(2),
        text('0'), region(i32(0), Buffer.from([1]), i32(2)),
        text('1'), region(
          i32(1),
          text('0'), region(
            i32(1),
            text('g0'), region(f64(3), Buffer.from([0, 1])),
            Buffer.from([1, 0, 1]), i32(1),
          ),
          Buffer.from([1]), i32(1),
        ),
      ),
    );
  const astrology = region(
    Buffer.from([1, 1]), i32(0), i32(60), i32(30),
    Buffer.from([1, 1]),
    i32(1),
    text('MelvorBase:Deedree'), region(
      f64(120),
      i32(2), text('MelvorBase:DeedreeA1'), text('MelvorBase:DeedreeB1'),
      i32(1), text('MelvorBase:DeedreeMajor1'),
    ),
    Buffer.from([1]), text('MelvorBase:Deedree'),
    Buffer.from([1]), text('MelvorBase:Deedree'),
    Buffer.from([0]),
    Buffer.from([1]), // simulate v33+ trailing _showConstellationMiniMap
  );
  const agilityTechniques = region(
    i32(2),
    text('MelvorBase:Climbing'), region(f64(150)),
    text('MelvorBase:Jumping'), region(f64(40)),
  );
  const agilityAction = region(
    Buffer.from([1, 1]), text('MelvorBase:ClimbTraining'),
    Buffer.from([1]), text('MelvorBase:Climb1'),
    Buffer.from([1]), text('MelvorBase:Climb1SimplePath'),
    i32(0), i32(0),
  );
  const masteryTasks: Buffer[] = [];
  for (let i = 1; i <= 12; i++) {
    masteryTasks.push(text(`MelvorBase:SmithingTask${i}`), region(
      Buffer.from([1]), text(`goal${i}`), region(f64(i * 10), Buffer.from([0, 1])),
      Buffer.from([0]),
    ));
  }
  masteryTasks.push(text('MelvorBase:SmithingTaskDone'), region(
    Buffer.from([1]), text('done'), region(f64(100), Buffer.from([1, 0])),
    Buffer.from([1]),
  ));
  masteryTasks.push(text('MelvorBase:SmithingTaskZero'), region(
    Buffer.from([1]), text('zero'), region(f64(0), Buffer.from([0, 1])),
    Buffer.from([0]),
  ));
  const masteryGuild = region(Buffer.from([1]), text('MelvorBase:Novice'), i32(14), ...masteryTasks);
  const slayer = region(
    i32(2),
    text('MelvorBase:Kuren'), region(
      Buffer.from([1]), text('MelvorBase:Golbin'), i32(20), i32(7), Buffer.from([0, 1]), i32(0),
    ),
    text('MelvorBase:Arcana'), region(Buffer.from([0]), i32(0), i32(0), Buffer.from([0, 0]), i32(0)),
    Buffer.from([1]), text('MelvorBase:Kuren'),
  );
  const pets = region(
    i32(2),
    text('MelvorBase:SmithingPet'), region(Buffer.from([1, 0, 1]), f64(900), Buffer.from([1]), f64(60), i64(120n)),
    text('MelvorBase:OtherPet'), region(Buffer.from([0, 0])),
  );
  const bonfire = region(i32(1000), i32(250), Buffer.from([0, 1]), text('MelvorBase:Oak'), Buffer.from([1]));
  const equipment = region(
    i32(2),
    text('MelvorBase:Weapon'), region(i32(1), Buffer.from([1, 1]), text('MelvorBase:CopperSword')),
    text('MelvorBase:Ring'), region(i32(0), Buffer.from([0, 0])),
  );
  const combatToolbelt = region(i32(1), text('MelvorBase:Gloves'), region(i32(1), Buffer.from([1]), text('MelvorBase:WarmGloves')));
  const food = region(Buffer.from([1]), text('MelvorBase:Shrimp'), i32(0), i32(0), Buffer.from([0, 0]), i32(0), i32(0));
  const bankTab = [
    i32(20), i32(1), i32(1000), Buffer.from([1, 1]), i32(1),
    i32(5), Buffer.from([0, 0]), text('MelvorBase:CopperBar'),
    text('Main'), i32(0), ...(version >= 32 ? [Buffer.from([0])] : []),
  ];
  return Buffer.concat([
    i32(version), Buffer.alloc(16), text('Private Name'), text('Normal'), i64(0n),
    text(''), text(''), text(''), text(''), i32(42), i64(9007199254740993n), i64(420n), Buffer.from([0]),
    i32(8),
    text('MelvorBase:Bank'), region(i32(2), text('Inventory'), region(i32(0), i32(1), ...bankTab), text('Wallet'), wallet),
    text('MelvorBase:Smithing'), region(i32(3), text('Experience'), region(f64(512.5)), text('MasteryGuild'), masteryGuild, text('Pets'), pets),
    text('MelvorBase:Quests'), region(i32(1), text('Quests'), quests),
    text('MelvorBase:Astrology'), region(i32(1), text('Action'), astrology),
    text('MelvorBase:Agility'), region(i32(2), text('Techniques'), agilityTechniques, text('Action'), agilityAction),
    text('MelvorBase:Slayer'), region(i32(1), text('Tasks'), slayer),
    text('MelvorBase:Firemaking'), region(i32(1), text('Bonfire'), bonfire),
    text('MelvorBase:Combat'), region(i32(3), text('Equipment'), equipment, text('Toolbelt'), combatToolbelt, text('Food'), food),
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
