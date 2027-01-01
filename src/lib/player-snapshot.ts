import { z } from 'zod';
import type { decodeNativeSave } from './native-save.ts';

const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);
const gameIdKey = z.string().max(256).regex(/^[^:\s]+:[^:\s]+$/u);
const amount = z.number().min(0).max(Number.MAX_SAFE_INTEGER);
const quantity = amount.int();
const bigIntString = z.string().regex(/^\d{1,19}$/);
const entries = <T extends z.ZodType>(value: T, max: number) =>
  z.record(key, value).refine(data => Object.keys(data).length <= max);

export const snapshotGroups = [
  'skills', 'bank', 'totals', 'currencies', 'quests', 'astrology',
  'agility', 'masteryGuild', 'slayer', 'pets', 'bonfire', 'loadout',
] as const;
export type SnapshotGroup = typeof snapshotGroups[number];

export const groupLabels: Record<SnapshotGroup, [string, string]> = {
  skills: ['Skills', '技能'], bank: ['Bank counts', '仓库库存数量'], totals: ['Total level and GP', '总等级与金币'],
  currencies: ['Wallet including GP', '货币（含金币、屠杀者硬币和祝祭点）'], quests: ['Quest progress', '任务进度'],
  astrology: ['Constellations, nodes and knowledge', '星象学星座、节点与知识'], agility: ['Techniques and course', '灵巧技巧与当前赛道'],
  masteryGuild: ['Mastery Guild summaries', '精通公会任务摘要'], slayer: ['Slayer tasks', '屠杀者任务'],
  pets: ['Unlocked pets', '已解锁宠物'], bonfire: ['Bonfire status', '篝火状态'],
  loadout: ['Equipment, toolbelt and food', '装备、工具带与食物'],
};

const questStepState = z.enum(['inactive', 'active', 'complete']);
const questsSnapshot = z.object({
  completed: z.array(z.string()).max(500),
  claimed: z.array(z.string()).max(500),
  active: z.array(z.object({
    id: z.string(),
    steps: z.array(z.object({
      id: z.string(),
      state: questStepState,
      tasks: z.array(z.object({
        id: z.string(),
        state: questStepState,
        goals: z.array(z.object({
          id: z.string(),
          progress: z.number().min(0),
          complete: z.boolean(),
        }).strict()).max(100),
      }).strict()).max(100),
    }).strict()).max(100),
  }).strict()).max(500),
}).strict();

const astrologySnapshot = z.object({
  studied: z.string().optional(),
  selected: z.string().optional(),
  constellations: z.record(z.string(), z.object({
    knowledge: z.number().min(0),
    minor: z.array(z.string()).max(200),
    major: z.array(z.string()).max(200),
  }).strict()).refine(data => Object.keys(data).length <= 200),
}).strict();

const agilitySnapshot = z.object({
  techniques: z.record(z.string(), z.object({ xp: z.number().min(0) }).strict())
    .refine(data => Object.keys(data).length <= 100),
  activeCourse: z.string().optional(),
  activePath: z.string().optional(),
  selectedLocation: z.string().optional(),
  isStarted: z.boolean().optional(),
}).strict();

const masteryGuildSnapshot = z.record(key, z.object({
  selectedCategory: z.string().optional(),
  tasksTotal: quantity,
  goalTasksTotal: quantity,
  goalTasksCompleted: quantity,
  triggerTasksMet: quantity,
  inProgress: z.array(z.object({ id: z.string(), progress: z.number().min(0) }).strict()).max(20),
}).strict()).refine(data => Object.keys(data).length <= 100);

const slayerSnapshot = z.object({
  recentMaster: z.string().optional(),
  active: z.array(z.object({
    master: z.string(),
    enemy: z.string(),
    progress: quantity,
    length: quantity,
    extended: z.boolean(),
    autoSlayer: z.boolean(),
  }).strict()).max(100),
}).strict();

const petsSnapshot = z.object({
  unlocked: z.array(z.object({ id: z.string(), skill: z.string() }).strict()).max(500),
  totalTracked: quantity,
}).strict();

const bonfireSnapshot = z.object({
  bonfireId: z.string().optional(),
  isActive: z.boolean(),
  paused: z.boolean(),
  maxTicks: quantity,
  ticksLeft: quantity,
  fractionLeft: z.number().min(0).max(1),
}).strict();

const loadoutSnapshot = z.object({
  equipment: z.array(z.object({ slot: z.string(), item: z.string(), quantity: quantity }).strict()).max(200),
  toolbelt: z.array(z.object({ owner: z.string(), slot: z.string(), item: z.string(), quantity: quantity }).strict()).max(500),
  food: z.string().optional(),
}).strict();

export const snapshotFormat = 'melvor2-guide-player-v1';
export const playerSnapshot = z.object({
  format: z.literal(snapshotFormat),
  source: z.enum(['game-save', 'guide-character']),
  saveVersion: z.number().int().positive().optional(),
  skills: entries(z.object({ level: quantity.min(1).optional(), xp: amount.optional() }).strict()
    .refine(skill => skill.level !== undefined || skill.xp !== undefined), 100).optional(),
  bank: entries(quantity, 3500).optional(),
  unmappedBankItems: quantity.optional(),
  totals: z.object({ totalLevel: quantity, gp: bigIntString }).strict().optional(),
  currencies: z.record(gameIdKey, bigIntString).refine(data => Object.keys(data).length <= 100).optional(),
  quests: questsSnapshot.optional(),
  astrology: astrologySnapshot.optional(),
  agility: agilitySnapshot.optional(),
  masteryGuild: masteryGuildSnapshot.optional(),
  slayer: slayerSnapshot.optional(),
  pets: petsSnapshot.optional(),
  bonfire: bonfireSnapshot.optional(),
  loadout: loadoutSnapshot.optional(),
  unavailableGroups: z.array(z.enum(snapshotGroups)).max(snapshotGroups.length).optional(),
}).strict().refine(data => snapshotGroups.some(group => data[group] !== undefined)
  && (!data.unavailableGroups || data.unavailableGroups.every(group => data[group] === undefined)));

export type PlayerSnapshot = z.infer<typeof playerSnapshot>;

export function snapshotHasGroup(snapshot: PlayerSnapshot | undefined, group: SnapshotGroup) {
  if (!snapshot) return false;
  switch (group) {
    case 'totals':
    case 'quests':
    case 'astrology':
    case 'bonfire':
      return snapshot[group] !== undefined;
    case 'skills':
      return Object.keys(snapshot.skills ?? {}).length > 0;
    case 'bank':
      return Object.keys(snapshot.bank ?? {}).length > 0 || (snapshot.unmappedBankItems ?? 0) > 0;
    case 'currencies':
    case 'masteryGuild':
      return Object.keys(snapshot[group] ?? {}).length > 0;
    case 'agility':
      return snapshot.agility !== undefined && (Object.keys(snapshot.agility.techniques).length > 0 || snapshot.agility.activeCourse !== undefined);
    case 'slayer':
      return snapshot.slayer !== undefined && (snapshot.slayer.active.length > 0 || snapshot.slayer.recentMaster !== undefined);
    case 'pets':
      return snapshot.pets !== undefined && snapshot.pets.totalTracked > 0;
    case 'loadout':
      return snapshot.loadout !== undefined && (
        snapshot.loadout.equipment.length > 0 || snapshot.loadout.toolbelt.length > 0 || snapshot.loadout.food !== undefined
      );
  }
}

export function nativeItemMapping(items: Iterable<{ id: string; gameId?: string }>) {
  const mappings = new Map<string, string>();
  for (const { id, gameId } of items) {
    if (!gameId) continue;
    const existing = mappings.get(gameId);
    if (existing && existing !== id) throw new Error(`Conflicting save mapping for ${gameId}: ${existing}, ${id}.`);
    mappings.set(gameId, id);
  }
  return Object.fromEntries(mappings);
}

const shortName = (id: string) => id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
const maxMasteryInProgress = 10;

export function projectNativeSave(
  save: Awaited<ReturnType<typeof decodeNativeSave>>,
  groups: ReadonlySet<SnapshotGroup>,
  skillIds: readonly string[],
  itemIdFor: (nativeId: string) => string | undefined,
): PlayerSnapshot {
  const snapshot: PlayerSnapshot = { format: snapshotFormat, source: 'game-save', saveVersion: save.version };
  if (groups.has('skills')) {
    snapshot.skills = Object.fromEntries(skillIds.flatMap(id => save.xp.has(id) ? [[id, { xp: save.xp.get(id)! }]] : []));
  }
  if (groups.has('bank')) {
    const bank = new Map<string, number>();
    let unmapped = 0;
    for (const [nativeId, quantity] of save.bank) {
      const id = itemIdFor(nativeId);
      if (id) bank.set(id, (bank.get(id) ?? 0) + quantity);
      else unmapped++;
    }
    snapshot.bank = Object.fromEntries(bank);
    snapshot.unmappedBankItems = unmapped;
  }
  if (groups.has('totals')) snapshot.totals = { totalLevel: save.totalLevel, gp: save.gp };
  if (groups.has('currencies') && save.currencies) {
    snapshot.currencies = Object.fromEntries(save.currencies);
  }
  if (groups.has('quests') && save.quests) {
    const completed: string[] = [];
    const claimed: string[] = [];
    const active: NonNullable<PlayerSnapshot['quests']>['active'] = [];
    for (const quest of save.quests) {
      if (quest.state === 'completed') completed.push(quest.id);
      else if (quest.state === 'claimed') claimed.push(quest.id);
      else if (quest.state === 'in-progress') {
        active.push({
          id: quest.id,
          steps: quest.steps
            .filter(step => step.state !== 'complete')
            .map(step => ({
              id: step.id,
              state: step.state,
              tasks: step.tasks.map(task => ({
                id: task.id,
                state: task.state,
                goals: task.goals.map(({ id, progress, complete }) => ({ id, progress, complete })),
              })),
            })),
        });
      }
    }
    snapshot.quests = { completed, claimed, active };
  }
  if (groups.has('astrology') && save.astrology) {
    snapshot.astrology = {
      ...(save.astrology.studied ? { studied: save.astrology.studied } : {}),
      ...(save.astrology.selected ? { selected: save.astrology.selected } : {}),
      constellations: Object.fromEntries(save.astrology.constellations.map(row => [
        row.id, { knowledge: row.knowledge, minor: row.minor, major: row.major },
      ])),
    };
  }
  if (groups.has('agility') && save.agility) {
    snapshot.agility = {
      techniques: Object.fromEntries([...save.agility.techniques].map(([id, xp]) => [id, { xp }])),
      ...(save.agility.activeCourse ? { activeCourse: save.agility.activeCourse } : {}),
      ...(save.agility.activePath ? { activePath: save.agility.activePath } : {}),
      ...(save.agility.selectedLocation ? { selectedLocation: save.agility.selectedLocation } : {}),
      ...(save.agility.isStarted !== undefined ? { isStarted: save.agility.isStarted } : {}),
    };
  }
  if (groups.has('masteryGuild') && save.masteryGuild) {
    snapshot.masteryGuild = Object.fromEntries([...save.masteryGuild].map(([skill, guild]) => {
      const goalTasks = guild.tasks.filter(task => task.hasGoal);
      const completed = goalTasks.filter(task => task.complete).length;
      const inProgress = goalTasks
        .filter(task => !task.complete && (task.progress ?? 0) > 0)
        .sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0) || a.id.localeCompare(b.id))
        .slice(0, maxMasteryInProgress)
        .map(task => ({ id: task.id, progress: task.progress ?? 0 }));
      return [skill, {
        ...(guild.selectedCategory ? { selectedCategory: shortName(guild.selectedCategory) } : {}),
        tasksTotal: guild.tasks.length,
        goalTasksTotal: goalTasks.length,
        goalTasksCompleted: completed,
        triggerTasksMet: guild.tasks.filter(task => task.triggerMet).length,
        inProgress,
      }];
    }));
  }
  if (groups.has('slayer') && save.slayer) {
    snapshot.slayer = {
      ...(save.slayer.recentMaster ? { recentMaster: save.slayer.recentMaster } : {}),
      active: save.slayer.masters
        .filter(master => master.currentTask)
        .map(master => ({
          master: master.id,
          enemy: master.currentTask!,
          progress: master.taskProgress,
          length: master.taskLength,
          extended: master.extended,
          autoSlayer: master.autoSlayer,
        })),
    };
  }
  if (groups.has('pets') && save.pets) {
    snapshot.pets = {
      unlocked: save.pets.filter(pet => pet.unlocked).map(({ id, skill }) => ({ id, skill })),
      totalTracked: save.pets.length,
    };
  }
  if (groups.has('bonfire') && save.bonfire) {
    snapshot.bonfire = { ...save.bonfire };
  }
  if (groups.has('loadout') && save.loadout) {
    snapshot.loadout = {
      equipment: save.loadout.equipment.map(row => ({ slot: row.slot, item: itemIdFor(row.item) ?? row.item, quantity: row.quantity })),
      toolbelt: save.loadout.toolbelt.map(row => ({
        owner: row.owner, slot: row.slot, item: itemIdFor(row.item) ?? row.item, quantity: row.quantity,
      })),
      ...(save.loadout.food ? { food: itemIdFor(save.loadout.food) ?? save.loadout.food } : {}),
    };
  }
  const unavailable = (save.unavailableGroups ?? []).filter(group =>
    (snapshotGroups as readonly string[]).includes(group) && groups.has(group as SnapshotGroup)) as SnapshotGroup[];
  if (unavailable.length) snapshot.unavailableGroups = unavailable;
  // A malformed optional section must never suppress another authorized section.
  for (const group of snapshotGroups.slice(3)) {
    if (snapshot[group] === undefined || playerSnapshot.shape[group].safeParse(snapshot[group]).success) continue;
    delete snapshot[group];
    (snapshot.unavailableGroups ??= []).push(group);
  }
  return snapshot;
}
