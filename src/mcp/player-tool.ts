import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { dictionaryFor } from './lexicon.ts';
import { namesFor } from '../lib/chinese-names.ts';
import { extendedFields, progressAdvice } from './progress.ts';
import { playerSnapshot, type PlayerSnapshot } from '../lib/player-snapshot.ts';
import { copyFor, guideHref, languageInput, type GuideLanguage } from './language.ts';
import { readXp } from './presets.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { calculatorPaths, calculatorUrl, websiteUrl } from './website.ts';

export const snapshotQuery = {
  language: languageInput,
  itemIds: z.array(id).max(30).default([]),
  compare: z.object({
    actionId: id,
    targetItems: z.number().int().min(1).max(1e9).optional()
      .describe('Desired total in the bank. When omitted, compare the materials for one batch.'),
  }).strict().optional(),
};

const playerInput = z.object({ snapshot: playerSnapshot, ...snapshotQuery }).strict();

function bankQuantity(snapshot: PlayerSnapshot, id: string) {
  if (snapshot.bank && Object.hasOwn(snapshot.bank, id)) return snapshot.bank[id];
  return snapshot.bank && snapshot.source === 'game-save' && snapshot.unmappedBankItems === 0 ? 0 : null;
}

export async function describePlayerSnapshot(
  snapshot: PlayerSnapshot,
  { itemIds, compare, language = 'en' }: { itemIds: string[]; compare?: z.infer<typeof snapshotQuery.compare>; language?: GuideLanguage },
) {
    const t = copyFor(language);
    const terms = await dictionaryFor(language);
    const { actionName, itemName, skillName } = namesFor(terms);
    const guidance = await progressAdvice(snapshot, language, terms);
    const result = {
      ...extendedFields(snapshot), ...(snapshot.unavailableGroups && { unavailableGroups: snapshot.unavailableGroups }), guidance,
      source: snapshot.source, saveVersion: snapshot.saveVersion, skills: snapshot.skills, totals: snapshot.totals,
      bankEntryCount: snapshot.bank && Object.keys(snapshot.bank).length,
      unmappedBankItems: snapshot.unmappedBankItems,
      requestedBankItems: itemIds.map(id => ({ id, quantity: bankQuantity(snapshot, id), ...(language === 'zh-Hans' && { name: itemName(language, id, id) }) })),
    };
    if (!compare) return ok(result);
    const { xp, presets } = await readXp();
    const action = presets.find(row => row.id === compare.actionId);
    if (!action) return problem(t('Unknown Action ID. Find a published action with search_wiki and type Action.',
      '未知动作 ID。请用 search_wiki 并将 type 设为 Action 查找动作。'));
    const progress = snapshot.skills?.[action.skill];
    const level = progress?.xp === undefined ? progress?.level ?? null : xp.findLastIndex(value => value <= progress.xp!) + 1;
    const productStock = bankQuantity(snapshot, action.product.item);
    const actions = compare.targetItems === undefined ? 1 : productStock === null ? null
      : Math.ceil(Math.max(0, compare.targetItems - productStock) / action.product.count);
    return ok({
      ...result,
      comparison: {
        action: actionName(language, action.name), actionId: action.id, skill: action.skill, currentLevel: level, currentXp: progress?.xp,
        ...(language === 'zh-Hans' && { skillName: skillName(language, action.skill, action.skill) }),
        unlockLevel: action.level, meetsLevel: level === null ? null : level >= action.level,
        targetItems: compare.targetItems,
        product: { id: action.product.item, name: itemName(language, action.product.item, action.productName),
          perBatch: action.product.count, stock: productStock },
        actions, baseSeconds: actions === null ? null : actions * action.seconds,
        materials: action.materials.map(row => {
          const stock = bankQuantity(snapshot, row.item);
          const reserve = guidance?.quests?.handIns[row.item] ?? 0;
          const required = actions === null ? null : actions * row.count;
          return { id: row.item, name: itemName(language, row.item, row.name), url: websiteUrl(row.href).href, perBatch: row.count, stock, required,
            ...(reserve && { reservedForQuests: reserve }),
            missing: stock === null || required === null ? null : Math.max(0, required - Math.max(0, stock - reserve)) };
        }),
        calculatorUrl: calculatorUrl(guideHref(language, calculatorPaths.xp), { action: action.id }),
        notes: t('Null values indicate progress or quantities absent from the shared snapshot. The comparison uses published base recipe rates.',
          '空值表示分享的快照缺少对应的进度或数量。对照使用站点发布的基础配方数值。'),
      },
    });
}

export function registerPlayerTool(server: McpServer) {
  server.registerTool('read_player_save', {
    title: 'Read authorized player progress',
    description: 'Read only the player snapshot JSON that the player explicitly shared from My character. Use guidance for claimable quests, hand-ins, guild counters, Slayer kills left, techniques, pets, nodes, wallet, bonfire and equipment checks. Use itemIds to inspect selected bank counts, or compare a published recipe against the shared skill XP and bank. Never ask for a raw save string or a file path.',
    annotations: readOnly,
    inputSchema: playerInput,
  }, async ({ snapshot, ...query }) => describePlayerSnapshot(snapshot, query));
}
