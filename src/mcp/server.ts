import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import registry from '../../server.json' with { type: 'json' };
import { getWikiEntry, searchWiki, wikiTypes } from './wiki.ts';
import { site } from './website.ts';
import { registerCalculators } from './calculator-tools.ts';
import { registerPlayerTool } from './player-tool.ts';
import { registerSkillTraining } from './skill-training-tool.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';

const paging = {
  limit: z.number().int().min(1).max(20).default(8),
  offset: z.number().int().min(0).max(10_000).default(0),
};

export function createGuideServer() {
  const server = new McpServer({
    name: registry.name, title: registry.title, version: registry.version, websiteUrl: site.href,
  }, {
    instructions: 'Use search_wiki to resolve English game names or aliases before calling tools with IDs. '
      + 'Use plan_skill_training for goals that can span several actions or unlock levels. '
      + 'Use the published page links and section text as evidence. Calculator probabilities are fractions unless a field says percent. '
      + 'Melvor Idle 2 Guide is an independent fan guide.',
  });
  server.registerTool('search_wiki', {
    title: 'Search the Melvor Idle 2 Wiki',
    description: 'Search the published wiki by English name or keyword. Use Recipe to search by ingredient or output, or Enemy to search by drop. Action and Income route search calculator presets. For a Quest step, pass its questId and section ID to get_wiki_entry as a Quest.',
    annotations: readOnly,
    inputSchema: z.object({
      query: z.string().trim().min(1).max(120),
      type: z.enum([...wikiTypes, 'Quest step']).optional(),
      ...paging,
    }).strict(),
  }, async ({ query, type, limit, offset }) => ok(await searchWiki(query, type, limit, offset)));
  server.registerTool('get_wiki_entry', {
    title: 'Read a Melvor Idle 2 Wiki entry',
    description: 'Read the published guide for a type and ID from search_wiki. Returns an outline and paginated text, table rows and source links. Pass a section ID from the outline for a specific topic, such as drops or recipes. Action and Income route return their published calculator presets.',
    annotations: readOnly,
    inputSchema: z.object({ type: z.enum(wikiTypes), id, section: id.optional(), ...paging }).strict(),
  }, async ({ type, id, section, limit, offset }) => {
    const entry = await getWikiEntry(type, id, section, limit, offset);
    if (entry) return ok({ type, entry });
    return problem(section
      ? 'Entry or section not found. Read the entry without a section to see its outline.'
      : 'Entry not found. Use search_wiki to find its type and ID.');
  });
  registerCalculators(server);
  registerSkillTraining(server);
  registerPlayerTool(server);
  return server;
}
