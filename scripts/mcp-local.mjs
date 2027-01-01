import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createGuideServer } from '../src/mcp/server.ts';
import { registerLocalPlayerTool } from '../src/mcp/local-player-tool.ts';

const groupFlags = [
  ['skills', 'share-skills'],
  ['bank', 'share-bank'],
  ['totals', 'share-totals'],
  ['currencies', 'share-currencies'],
  ['quests', 'share-quests'],
  ['astrology', 'share-astrology'],
  ['agility', 'share-agility'],
  ['masteryGuild', 'share-mastery-guild'],
  ['slayer', 'share-slayer'],
  ['pets', 'share-pets'],
  ['bonfire', 'share-bonfire'],
  ['loadout', 'share-loadout'],
];
const { values } = parseArgs({
  options: {
    ...Object.fromEntries(groupFlags.map(([, flag]) => [flag, { type: 'boolean' }])),
    'share-all': { type: 'boolean' },
    'save-file': { type: 'string' },
  },
});
const groups = new Set(groupFlags.filter(([, flag]) => values['share-all'] || values[flag]).map(([group]) => group));
const manualPath = values['save-file'] ? resolve(values['save-file']) : undefined;
if (manualPath && !groups.size) {
  throw new Error('Choose which save fields to authorize with --share-all or individual --share-* flags (e.g. --share-skills, --share-bank, --share-quests).');
}

serveStdio(() => {
  const server = createGuideServer();
  registerLocalPlayerTool(server, { groups, manualPath });
  return server;
});
