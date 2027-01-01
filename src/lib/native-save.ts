export const maxSaveBytes = 4 * 1024 * 1024;
export const maxUnpackedSaveBytes = 32 * 1024 * 1024;
export const nativeSaveFilename = /^save_.+\.sav$/i;
const decoder = new TextDecoder('utf-8', { fatal: true });

const questStates = ['unstarted', 'in-progress', 'completed', 'claimed'] as const;
const questStepStates = ['inactive', 'active', 'complete'] as const;
export type QuestStateName = typeof questStates[number];
export type QuestStepStateName = typeof questStepStates[number];

export type NativeQuestGoal = { id: string; progress: number; complete: boolean; active: boolean };
export type NativeQuestTask = { id: string; state: QuestStepStateName; visible: boolean; costsMet: boolean; conditionGoalsConfirmed: boolean; goals: NativeQuestGoal[] };
export type NativeQuestStep = { id: string; state: QuestStepStateName; visible: boolean; tasks: NativeQuestTask[] };
export type NativeQuestRecord = { id: string; state: QuestStateName; steps: NativeQuestStep[] };

export type NativeAstrologyConstellation = { id: string; knowledge: number; minor: string[]; major: string[] };
export type NativeAstrology = { studied?: string; selected?: string; constellations: NativeAstrologyConstellation[] };

export type NativeAgility = {
  techniques: Map<string, number>;
  activeCourse?: string;
  activePath?: string;
  selectedLocation?: string;
  isStarted?: boolean;
};

export type NativeMasteryTask = {
  id: string;
  hasGoal: boolean;
  goalId?: string;
  progress?: number;
  complete?: boolean;
  active?: boolean;
  triggerMet: boolean;
};
export type NativeMasteryGuildSkill = { selectedCategory?: string; tasks: NativeMasteryTask[] };

export type NativeSlayerMaster = {
  id: string;
  currentTask?: string;
  taskLength: number;
  taskProgress: number;
  extended: boolean;
  autoSlayer: boolean;
};
export type NativeSlayer = { recentMaster?: string; masters: NativeSlayerMaster[] };

export type NativePetRecord = { id: string; skill: string; unlocked: boolean };
export type NativeBonfire = {
  bonfireId?: string;
  isActive: boolean;
  paused: boolean;
  maxTicks: number;
  ticksLeft: number;
  fractionLeft: number;
};
export type NativeLoadout = {
  equipment: { slot: string; item: string; quantity: number }[];
  toolbelt: { owner: string; slot: string; item: string; quantity: number }[];
  food?: string;
};

export type NativeSave = {
  version: number;
  totalLevel: number;
  gp: string;
  xp: Map<string, number>;
  bank: Map<string, number>;
  currencies?: Map<string, string>;
  quests?: NativeQuestRecord[];
  astrology?: NativeAstrology;
  agility?: NativeAgility;
  masteryGuild?: Map<string, NativeMasteryGuildSkill>;
  slayer?: NativeSlayer;
  pets?: NativePetRecord[];
  bonfire?: NativeBonfire;
  loadout?: NativeLoadout;
  unavailableGroups?: string[];
};

const namespacedIdPattern = /^[^:\s]+:[^:\s]+$/u;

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
  bool() { return this.byte() !== 0; }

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

  skipRegion() {
    const length = this.int();
    this.bytesAt(length);
  }
}

function assertNamespaced(id: string, label: string) {
  if (!namespacedIdPattern.test(id)) throw new Error(`The save contains an invalid ${label} entry.`);
  return id;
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
      const gameId = assertNamespaced(inventory.string(), 'bank');
      if (quantity < 0) throw new Error('The save contains an invalid bank entry.');
      if (quantity > 0) bank.set(gameId, (bank.get(gameId) ?? 0) + quantity);
    }
    inventory.string(); // Tab label
    const tags = inventory.count(100_000);
    for (let tag = 0; tag < tags; tag++) {
      inventory.bytesAt(2);
      inventory.string();
    }
    // Format 32 introduced the tab icon flag and optional item ID.
    if (version >= 32 && inventory.byte()) inventory.string();
  }
  return bank;
}

function readCurrencies(reader: SaveReader) {
  const currencies = new Map<string, string>();
  const count = reader.count(1000);
  for (let i = 0; i < count; i++) {
    const quantity = reader.long();
    const id = assertNamespaced(reader.string(), 'currency');
    if (quantity < 0n) throw new Error('The save contains an invalid currency amount.');
    currencies.set(id, quantity.toString());
  }
  return currencies;
}

function readQuests(reader: SaveReader): NativeQuestRecord[] {
  const quests: NativeQuestRecord[] = [];
  const count = reader.count(500);
  for (let i = 0; i < count; i++) {
    const id = assertNamespaced(reader.string(), 'quest');
    const q = reader.region();
    const stateIndex = q.int();
    const state = questStates[stateIndex];
    if (!state) throw new Error('The save contains an invalid quest state.');
    const steps: NativeQuestStep[] = [];
    const stepCount = q.count(200);
    for (let s = 0; s < stepCount; s++) {
      const stepId = q.string();
      const sr = q.region();
      const tasks: NativeQuestTask[] = [];
      const taskCount = sr.count(200);
      for (let t = 0; t < taskCount; t++) {
        const taskId = sr.string();
        const tr = sr.region();
        const goals: NativeQuestGoal[] = [];
        const goalCount = tr.count(200);
        for (let g = 0; g < goalCount; g++) {
          const goalId = tr.string();
          const gr = tr.region();
          const progress = gr.float();
          const complete = gr.bool();
          const active = gr.bool();
          if (!Number.isFinite(progress) || progress < 0) throw new Error('The save contains an invalid quest goal progress.');
          goals.push({ id: goalId, progress, complete, active });
        }
        const visible = tr.bool();
        const costsMet = tr.bool();
        // SaveVersion.Alpha0_11_5 is format 29, so all supported saves include this flag.
        const conditionGoalsConfirmed = tr.bool();
        const taskState = questStepStates[tr.int()];
        if (!taskState) throw new Error('The save contains an invalid quest task state.');
        tasks.push({ id: taskId, state: taskState, visible, costsMet, conditionGoalsConfirmed, goals });
      }
      const stepVisible = sr.bool();
      const stepState = questStepStates[sr.int()];
      if (!stepState) throw new Error('The save contains an invalid quest step state.');
      steps.push({ id: stepId, state: stepState, visible: stepVisible, tasks });
    }
    quests.push({ id, state, steps });
  }
  return quests;
}

function readAstrology(reader: SaveReader): NativeAstrology {
  reader.bool(); // IsStarted
  reader.bool(); // ActionTimer.AutoRestart
  reader.int(); // ActionTimer.State
  reader.int(); // ActionTimer.WaitTicks
  reader.int(); // ActionTimer.TicksLeft
  reader.bool(); // ShowConstellationImage
  reader.bool(); // ShowConstellationLines
  const constellations: NativeAstrologyConstellation[] = [];
  const count = reader.count(200);
  for (let i = 0; i < count; i++) {
    const id = assertNamespaced(reader.string(), 'constellation');
    const cr = reader.region();
    const knowledge = cr.float();
    if (!Number.isFinite(knowledge) || knowledge < 0) throw new Error('The save contains an invalid astrology knowledge value.');
    const minorCount = cr.count(500);
    const minor: string[] = [];
    for (let m = 0; m < minorCount; m++) minor.push(assertNamespaced(cr.string(), 'astrology node'));
    const majorCount = cr.count(500);
    const major: string[] = [];
    for (let m = 0; m < majorCount; m++) major.push(assertNamespaced(cr.string(), 'astrology node'));
    constellations.push({ id, knowledge, minor, major });
  }
  const selected = reader.bool() ? assertNamespaced(reader.string(), 'constellation') : undefined;
  const studied = reader.bool() ? assertNamespaced(reader.string(), 'constellation') : undefined;
  if (reader.bool()) {
    reader.string(); // ActiveBonuses.Event
    reader.skipRegion();
  }
  return { ...(studied ? { studied } : {}), ...(selected ? { selected } : {}), constellations };
}

function readAgilityTechniques(reader: SaveReader) {
  const techniques = new Map<string, number>();
  const count = reader.count(100);
  for (let i = 0; i < count; i++) {
    const id = assertNamespaced(reader.string(), 'agility technique');
    const tr = reader.region();
    const xp = tr.float();
    if (!Number.isFinite(xp) || xp < 0) throw new Error('The save contains an invalid technique XP value.');
    techniques.set(id, xp);
  }
  return techniques;
}

function readAgilityAction(reader: SaveReader): Omit<NativeAgility, 'techniques'> {
  const isStarted = reader.bool();
  const selectedLocation = reader.bool() ? assertNamespaced(reader.string(), 'agility location') : undefined;
  let activeCourse: string | undefined;
  let activePath: string | undefined;
  if (reader.bool()) {
    activeCourse = assertNamespaced(reader.string(), 'agility course');
    if (reader.bool()) activePath = assertNamespaced(reader.string(), 'agility path');
  }
  return {
    isStarted,
    ...(selectedLocation ? { selectedLocation } : {}),
    ...(activeCourse ? { activeCourse } : {}),
    ...(activePath ? { activePath } : {}),
  };
}

function readMasteryGuild(reader: SaveReader): NativeMasteryGuildSkill {
  const selectedCategory = reader.bool() ? assertNamespaced(reader.string(), 'mastery category') : undefined;
  const tasks: NativeMasteryTask[] = [];
  const count = reader.count(5000);
  for (let i = 0; i < count; i++) {
    const id = assertNamespaced(reader.string(), 'mastery task');
    const tr = reader.region();
    const hasGoal = tr.bool();
    let goalId: string | undefined;
    let progress: number | undefined;
    let complete: boolean | undefined;
    let active: boolean | undefined;
    if (hasGoal) {
      goalId = tr.string();
      const gr = tr.region();
      progress = gr.float();
      complete = gr.bool();
      active = gr.bool();
      if (!Number.isFinite(progress) || progress < 0) throw new Error('The save contains an invalid mastery progress value.');
    }
    const triggerMet = tr.bool();
    tasks.push({
      id, hasGoal, triggerMet,
      ...(hasGoal ? { goalId, progress, complete, active } : {}),
    });
  }
  return { ...(selectedCategory ? { selectedCategory } : {}), tasks };
}

function readSlayer(reader: SaveReader): NativeSlayer {
  const masters: NativeSlayerMaster[] = [];
  const count = reader.count(100);
  for (let i = 0; i < count; i++) {
    const id = assertNamespaced(reader.string(), 'slayer master');
    const mr = reader.region();
    const currentTask = mr.bool() ? assertNamespaced(mr.string(), 'slayer enemy') : undefined;
    const taskLength = mr.int();
    const taskProgress = mr.int();
    const extended = mr.bool();
    const autoSlayer = mr.bool();
    const blockCount = mr.count(50);
    for (let b = 0; b < blockCount; b++) {
      mr.string();
      mr.skipRegion();
    }
    if (taskLength < 0 || taskProgress < 0) throw new Error('The save contains an invalid slayer task count.');
    masters.push({ id, ...(currentTask ? { currentTask } : {}), taskLength, taskProgress, extended, autoSlayer });
  }
  const recentMaster = reader.bool() ? assertNamespaced(reader.string(), 'slayer master') : undefined;
  return { ...(recentMaster ? { recentMaster } : {}), masters };
}

function readPets(reader: SaveReader, skill: string): NativePetRecord[] {
  const pets: NativePetRecord[] = [];
  const count = reader.count(500);
  for (let i = 0; i < count; i++) {
    const id = assertNamespaced(reader.string(), 'pet');
    const pr = reader.region();
    // ActivePet writes IsUnlocked first; reading only that byte stays compatible with format 34 ObtainedInfo.
    const unlocked = pr.bool();
    pets.push({ id, skill, unlocked });
  }
  return pets;
}

function readBonfire(reader: SaveReader): NativeBonfire {
  const maxTicks = reader.int();
  const ticksLeft = reader.int();
  const paused = reader.bool();
  const bonfireId = reader.bool() ? assertNamespaced(reader.string(), 'bonfire') : undefined;
  const isActive = reader.bool();
  if (maxTicks < 0 || ticksLeft < 0) throw new Error('The save contains an invalid bonfire timer.');
  return {
    ...(bonfireId ? { bonfireId } : {}),
    isActive, paused, maxTicks, ticksLeft,
    fractionLeft: maxTicks > 0 ? Math.min(1, ticksLeft / maxTicks) : 0,
  };
}

function readEquipment(reader: SaveReader) {
  const equipment: NativeLoadout['equipment'] = [];
  const count = reader.count(200);
  for (let i = 0; i < count; i++) {
    const slot = assertNamespaced(reader.string(), 'equipment slot');
    const sr = reader.region();
    const quantity = sr.int();
    sr.bool(); // IsOccupied
    if (sr.bool()) {
      const item = assertNamespaced(sr.string(), 'equipment item');
      if (quantity > 0) equipment.push({ slot, item, quantity });
    }
  }
  return equipment;
}

function readToolbelt(reader: SaveReader, owner: string) {
  const entries: NativeLoadout['toolbelt'] = [];
  const count = reader.count(200);
  for (let i = 0; i < count; i++) {
    const slot = assertNamespaced(reader.string(), 'toolbelt slot');
    const sr = reader.region();
    const quantity = sr.int();
    if (sr.bool()) {
      const item = assertNamespaced(sr.string(), 'toolbelt item');
      if (quantity > 0) entries.push({ owner, slot, item, quantity });
    }
  }
  return entries;
}

function readFood(reader: SaveReader) {
  return reader.bool() ? assertNamespaced(reader.string(), 'food item') : undefined;
}

function readContents(bytes: Uint8Array): NativeSave {
  const reader = new SaveReader(bytes);
  const version = reader.int();
  if (version < 29 || version > 34) throw new Error(`Unsupported Melvor Idle 2 save format (${version}).`);
  reader.bytesAt(16); // Save UUID
  reader.string(); // Character name
  reader.string(); // Game mode
  reader.long(); // Timestamp
  for (let field = 0; field < 4; field++) reader.string(); // Active task names and icons
  const totalLevel = reader.count(100_000);
  const gp = reader.long();
  reader.long(); // Slayer coins (also present in MelvorBase:Bank -> Wallet)
  reader.byte(); // Demo flag
  if (gp < 0n) throw new Error('The save contains an invalid GP amount.');

  const xp = new Map<string, number>();
  let bank: Map<string, number> | undefined;
  let currencies: Map<string, string> | undefined;
  let quests: NativeQuestRecord[] | undefined;
  let astrology: NativeAstrology | undefined;
  let agilityTechniques: Map<string, number> | undefined;
  let agilityAction: Omit<NativeAgility, 'techniques'> | undefined;
  const masteryGuild = new Map<string, NativeMasteryGuildSkill>();
  let slayer: NativeSlayer | undefined;
  const pets: NativePetRecord[] = [];
  let bonfire: NativeBonfire | undefined;
  const loadoutEquipment: NativeLoadout['equipment'] = [];
  const loadoutToolbelt: NativeLoadout['toolbelt'] = [];
  let loadoutFood: string | undefined;
  let sawEquipment = false;
  let sawToolbelt = false;
  let sawFood = false;
  const unavailable = new Set<string>();

  const safeRead = (group: string, fn: () => void) => {
    try {
      fn();
    } catch {
      unavailable.add(group);
    }
  };

  const entities = reader.count(10_000);
  for (let entity = 0; entity < entities; entity++) {
    const gameId = reader.string();
    const region = reader.region();
    if (!gameId.startsWith('MelvorBase:')) continue;
    const owner = gameId.slice('MelvorBase:'.length).toLowerCase();
    const components = region.count(10_000);
    for (let component = 0; component < components; component++) {
      const id = region.string();
      const details = region.region();
      if (gameId === 'MelvorBase:Bank' && id === 'Inventory') bank = readBank(details, version);
      else if (id === 'Experience') {
        const value = details.float();
        if (!Number.isFinite(value) || value < 0) throw new Error('The save contains an invalid XP value.');
        xp.set(owner, value);
      } else if (gameId === 'MelvorBase:Bank' && id === 'Wallet') {
        safeRead('currencies', () => { currencies = readCurrencies(details); });
      } else if (gameId === 'MelvorBase:Quests' && id === 'Quests') {
        safeRead('quests', () => { quests = readQuests(details); });
      } else if (gameId === 'MelvorBase:Astrology' && id === 'Action') {
        safeRead('astrology', () => { astrology = readAstrology(details); });
      } else if (gameId === 'MelvorBase:Agility' && id === 'Techniques') {
        safeRead('agility', () => { agilityTechniques = readAgilityTechniques(details); });
      } else if (gameId === 'MelvorBase:Agility' && id === 'Action') {
        safeRead('agility', () => { agilityAction = readAgilityAction(details); });
      } else if (id === 'MasteryGuild') {
        safeRead('masteryGuild', () => { masteryGuild.set(owner, readMasteryGuild(details)); });
      } else if (gameId === 'MelvorBase:Slayer' && id === 'Tasks') {
        safeRead('slayer', () => { slayer = readSlayer(details); });
      } else if (id === 'Pets') {
        safeRead('pets', () => { pets.push(...readPets(details, owner)); });
      } else if (gameId === 'MelvorBase:Firemaking' && id === 'Bonfire') {
        safeRead('bonfire', () => { bonfire = readBonfire(details); });
      } else if (gameId === 'MelvorBase:Combat' && id === 'Equipment') {
        safeRead('loadout', () => {
          loadoutEquipment.push(...readEquipment(details));
          sawEquipment = true;
        });
      } else if (id === 'Toolbelt') {
        safeRead('loadout', () => {
          loadoutToolbelt.push(...readToolbelt(details, owner));
          sawToolbelt = true;
        });
      } else if (gameId === 'MelvorBase:Combat' && id === 'Food') {
        safeRead('loadout', () => {
          loadoutFood = readFood(details);
          sawFood = true;
        });
      }
    }
  }
  if (!bank || !xp.size) throw new Error('The file does not contain a recognizable Melvor Idle 2 character.');

  const result: NativeSave = { version, totalLevel, gp: gp.toString(), xp, bank };
  if (currencies && !unavailable.has('currencies')) result.currencies = currencies;
  if (quests && !unavailable.has('quests')) result.quests = quests;
  if (astrology && !unavailable.has('astrology')) result.astrology = astrology;
  if (agilityTechniques && !unavailable.has('agility')) {
    result.agility = { techniques: agilityTechniques, ...(agilityAction ?? {}) };
  }
  if (masteryGuild.size && !unavailable.has('masteryGuild')) result.masteryGuild = masteryGuild;
  if (slayer && !unavailable.has('slayer')) result.slayer = slayer;
  if (pets.length && !unavailable.has('pets')) result.pets = pets;
  if (bonfire && !unavailable.has('bonfire')) result.bonfire = bonfire;
  if ((sawEquipment || sawToolbelt || sawFood) && !unavailable.has('loadout')) {
    result.loadout = {
      equipment: loadoutEquipment,
      toolbelt: loadoutToolbelt,
      ...(loadoutFood ? { food: loadoutFood } : {}),
    };
  }
  if (unavailable.size) result.unavailableGroups = [...unavailable].sort();
  return result;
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
