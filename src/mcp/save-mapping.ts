import { z } from 'zod';
import { readOptionalGuideJson } from './website.ts';
import { readWikiIndex } from './wiki.ts';

export const saveMappingPath = '/api/guide/v1/save-mapping.json';
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);
export const saveMapping = z.object({ nativeItemIds: z.record(z.string(), slug), skillIds: z.array(slug) });

const normalizedId = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '');

export async function readSaveMapping(): Promise<{ skillIds: string[]; itemIdFor: (id: string) => string | undefined }> {
  const data = await readOptionalGuideJson(saveMappingPath);
  if (data !== null) {
    const { skillIds, nativeItemIds } = saveMapping.parse(data);
    return { skillIds, itemIdFor: id => Object.hasOwn(nativeItemIds, id) ? nativeItemIds[id] : undefined };
  }
  // Allow the local MCP to use the current production site during API rollout.
  const index = await readWikiIndex();
  const itemIds = new Map<string, string | null>();
  for (const row of index.filter(row => row.type === 'Item')) {
    const key = normalizedId(row.id);
    const previous = itemIds.get(key);
    itemIds.set(key, previous === undefined || previous === row.id ? row.id : null);
  }
  return {
    skillIds: index.filter(row => row.type === 'Skill').map(row => row.id),
    itemIdFor: id => id.startsWith('MelvorBase:') ? itemIds.get(normalizedId(id.slice('MelvorBase:'.length))) ?? undefined : undefined,
  };
}
