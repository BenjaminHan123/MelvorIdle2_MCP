import { createHmac, randomBytes } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { playerSnapshot, projectNativeSave, type SnapshotGroup } from '../lib/player-snapshot.ts';
import { defaultSaveRoot, findDefaultSaves, LocalSaveError, readLocalSave } from './local-save.ts';
import { describePlayerSnapshot, snapshotQuery } from './player-tool.ts';
import { readSaveMapping } from './save-mapping.ts';
import { ok, problem, readOnly } from './tool-result.ts';
import { describeSkillTraining, skillTrainingInput } from './skill-training-tool.ts';

type LocalSaveOptions = { groups: ReadonlySet<SnapshotGroup>; manualPath?: string };

export function registerLocalPlayerTool(server: McpServer, { groups, manualPath }: LocalSaveOptions) {
  if (!groups.size) return;
  const salt = randomBytes(32);
  const fallback = 'Set --save-file to a player-selected .sav in the local MCP launch configuration, or import it from the My character page.';
  server.registerTool('read_local_player_save', {
    title: 'Read an authorized local Melvor Idle 2 save',
    description: 'Read the Windows default game save or a .sav authorized in the local launch configuration. With multiple discovered saves, ask the player which modification time to use and call again with its saveId. Use itemIds for selected bank counts, compare for recipe requirements, or skillPlan to calculate a training route using authorized save fields.',
    annotations: readOnly,
    inputSchema: z.object({ saveId: z.string().regex(/^[a-f0-9]{24}$/).optional(), ...snapshotQuery,
      skillPlan: skillTrainingInput.omit({ snapshot: true }).optional() }).strict(),
  }, async ({ saveId, skillPlan, ...query }) => {
    if (skillPlan && (query.itemIds.length || query.compare)) {
      return problem('Use skillPlan separately from item lookups and recipe comparisons.');
    }
    let source = manualPath;
    if (!source) {
      const saves = (await findDefaultSaves(defaultSaveRoot())).map(row => ({
        ...row, id: createHmac('sha256', salt).update(row.path).digest('hex').slice(0, 24),
      }));
      if (!saves.length) return problem(`No .sav was found in the default Windows save folders. ${fallback}`);
      const chosen = saveId ? saves.find(save => save.id === saveId) : saves.length === 1 ? saves[0] : undefined;
      if (!chosen) {
        return ok({
          status: 'choose-save',
          saves: saves.map(({ id, modifiedAt }) => ({ saveId: id, modifiedAt: new Date(modifiedAt).toISOString() })),
          message: 'Ask the player which save to read and use its saveId.',
        });
      }
      source = chosen.path;
    }
    let save;
    try {
      save = await readLocalSave(source, Boolean(manualPath));
    } catch (error) {
      const reason = error instanceof LocalSaveError ? error.message : 'The file is unavailable.';
      return problem(`Could not read the local save. ${reason} ${fallback}`);
    }
    const mapping = groups.has('skills') || groups.has('bank') ? await readSaveMapping() : undefined;
    const snapshot = playerSnapshot.parse(projectNativeSave(save, groups, mapping?.skillIds ?? [],
      nativeId => mapping?.itemIdFor(nativeId)));
    if (skillPlan) return describeSkillTraining(skillPlan, snapshot);
    return describePlayerSnapshot(snapshot, query);
  });
}
