import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createGuideServer } from '../src/mcp/server.ts';
import { registerLocalPlayerTool } from '../src/mcp/local-player-tool.ts';

const { values } = parseArgs({
  options: {
    'share-skills': { type: 'boolean' },
    'share-bank': { type: 'boolean' },
    'share-totals': { type: 'boolean' },
    'save-file': { type: 'string' },
  },
});
const groups = new Set(['skills', 'bank', 'totals'].filter(group => values[`share-${group}`]));
const manualPath = values['save-file'] ? resolve(values['save-file']) : undefined;
if (manualPath && !groups.size) throw new Error('Choose which save fields to authorize with --share-skills, --share-bank, or --share-totals.');

serveStdio(() => {
  const server = createGuideServer();
  registerLocalPlayerTool(server, { groups, manualPath });
  return server;
});
