import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { playerSnapshot, type PlayerSnapshot } from '../lib/player-snapshot.ts';
import { readXp } from './presets.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { calculatorPaths, calculatorUrl, websiteUrl } from './website.ts';

export const snapshotQuery = {
  itemIds: z.array(id).max(30).default([]),
  compare: z.object({
    actionId: id,
    targetItems: z.number().int().min(1).max(1e9).optional()
      .describe('Desired total in the bank. When omitted, compare the materials for one batch.'),
  }).strict().optional(),
};

function bankQuantity(snapshot: PlayerSnapshot, id: string) {
  if (snapshot.bank && Object.hasOwn(snapshot.bank, id)) return snapshot.bank[id];
  return snapshot.bank && snapshot.source === 'game-save' && snapshot.unmappedBankItems === 0 ? 0 : null;
}

export async function describePlayerSnapshot(
  snapshot: PlayerSnapshot,
  { itemIds, compare }: { itemIds: string[]; compare?: z.infer<typeof snapshotQuery.compare> },
) {
    const result = {
      source: snapshot.source, saveVersion: snapshot.saveVersion, skills: snapshot.skills, totals: snapshot.totals,
      bankEntryCount: snapshot.bank && Object.keys(snapshot.bank).length,
      unmappedBankItems: snapshot.unmappedBankItems,
      requestedBankItems: itemIds.map(id => ({ id, quantity: bankQuantity(snapshot, id) })),
    };
    if (!compare) return ok(result);
    const { xp, presets } = await readXp();
    const action = presets.find(row => row.id === compare.actionId);
    if (!action) return problem('Unknown Action ID. Find a published action with search_wiki and type Action.');
    const progress = snapshot.skills?.[action.skill];
    const level = progress?.xp === undefined ? progress?.level ?? null : xp.findLastIndex(value => value <= progress.xp!) + 1;
    const productStock = bankQuantity(snapshot, action.product.item);
    const actions = compare.targetItems === undefined ? 1 : productStock === null ? null
      : Math.ceil(Math.max(0, compare.targetItems - productStock) / action.product.count);
    return ok({
      ...result,
      comparison: {
        action: action.name, actionId: action.id, skill: action.skill, currentLevel: level, currentXp: progress?.xp,
        unlockLevel: action.level, meetsLevel: level === null ? null : level >= action.level,
        targetItems: compare.targetItems,
        product: { id: action.product.item, name: action.productName, perBatch: action.product.count, stock: productStock },
        actions, baseSeconds: actions === null ? null : actions * action.seconds,
        materials: action.materials.map(row => {
          const stock = bankQuantity(snapshot, row.item);
          const required = actions === null ? null : actions * row.count;
          return { id: row.item, name: row.name, url: websiteUrl(row.href).href, perBatch: row.count, stock, required,
            missing: stock === null || required === null ? null : Math.max(0, required - stock) };
        }),
        calculatorUrl: calculatorUrl(calculatorPaths.xp, { action: action.id }),
        notes: 'Null values indicate progress or quantities absent from the shared snapshot. The comparison uses published base recipe rates.',
      },
    });
}

export function registerPlayerTool(server: McpServer) {
  server.registerTool('read_player_save', {
    title: 'Read authorized player progress',
    description: 'Read only the player snapshot JSON that the player explicitly shared from My character. Use itemIds to inspect selected bank counts, or compare a published recipe against the shared skill XP and bank. Never ask for a raw save string or a file path.',
    annotations: readOnly,
    inputSchema: z.object({ snapshot: playerSnapshot, ...snapshotQuery }).strict(),
  }, async ({ snapshot, ...query }) => describePlayerSnapshot(snapshot, query));
}
