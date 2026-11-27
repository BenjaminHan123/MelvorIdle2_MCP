import { z } from 'zod';
import type { decodeNativeSave } from './native-save.ts';

const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);
const amount = z.number().min(0).max(Number.MAX_SAFE_INTEGER);
const quantity = amount.int();
const entries = <T extends z.ZodType>(value: T, max: number) =>
  z.record(key, value).refine(data => Object.keys(data).length <= max);

export const snapshotFormat = 'melvor2-guide-player-v1';
export const playerSnapshot = z.object({
  format: z.literal(snapshotFormat),
  source: z.enum(['game-save', 'guide-character']),
  saveVersion: z.number().int().positive().optional(),
  skills: entries(z.object({ level: quantity.min(1).optional(), xp: amount.optional() }).strict()
    .refine(skill => skill.level !== undefined || skill.xp !== undefined), 100).optional(),
  bank: entries(quantity, 3500).optional(),
  unmappedBankItems: quantity.optional(),
  totals: z.object({ totalLevel: quantity, gp: z.string().regex(/^\d{1,19}$/) }).strict().optional(),
}).strict().refine(data => data.skills !== undefined || data.bank !== undefined || data.totals !== undefined);

export type PlayerSnapshot = z.infer<typeof playerSnapshot>;
export type SnapshotGroup = 'skills' | 'bank' | 'totals';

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
  return snapshot;
}
