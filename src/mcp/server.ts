import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import registry from '../../server.json' with { type: 'json' };
import { getWikiEntry, searchWiki, wikiTypes } from './wiki.ts';
import { site } from './website.ts';
import { registerCalculators } from './calculator-tools.ts';
import { registerPlayerTool } from './player-tool.ts';
import { registerSkillTraining } from './skill-training-tool.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { copyFor, languageInput } from './language.ts';

const paging = {
  limit: z.number().int().min(1).max(20).default(8),
  offset: z.number().int().min(0).max(10_000).default(0),
};

export function createGuideServer() {
  const server = new McpServer({
    name: registry.name, title: registry.title, version: registry.version, websiteUrl: site.href,
  }, {
    instructions: 'Use search_wiki to resolve English or Simplified Chinese game names before calling tools with IDs. '
      + '用户用中文提问时，工具支持 language: zh-Hans。沿用搜索返回的英文 type 和 ID，保留游戏内英文名。'
      + 'If an article returns language en, cite the English source and summarize it in the user’s language. '
      + 'Use plan_skill_training for goals that can span several actions or unlock levels. '
      + 'Use the published page links and section text as evidence. Calculator probabilities are fractions unless a field says percent. '
      + 'Melvor Idle 2 Guide is an independent fan guide.',
  });
  server.registerTool('search_wiki', {
    title: 'Search the Melvor Idle 2 Wiki',
    description: 'Search the published wiki by English or Simplified Chinese name or keyword. 支持中文物品、技能、任务和已收录译名。 Use Recipe to search by ingredient or output, or Enemy to search by drop. Action and Income route search calculator presets. For a Quest step, pass its questId and section ID to get_wiki_entry as a Quest.',
    annotations: readOnly,
    inputSchema: z.object({
      query: z.string().trim().min(1).max(120),
      type: z.enum([...wikiTypes, 'Quest step']).optional(),
      language: languageInput,
      ...paging,
    }).strict(),
  }, async ({ query, type, limit, offset, language }) => ok(await searchWiki(query, type, limit, offset, language)));
  server.registerTool('get_wiki_entry', {
    title: 'Read a Melvor Idle 2 Wiki entry',
    description: 'Read the published guide for a type and ID from search_wiki. Returns an outline and paginated text, table rows and source links. With zh-Hans, prefers the published Chinese guide and marks English sources when a translation is unavailable. Pass a section ID from the outline for a specific topic. Action and Income route return calculator presets.',
    annotations: readOnly,
    inputSchema: z.object({ type: z.enum(wikiTypes), id, section: id.optional(), language: languageInput, ...paging }).strict(),
  }, async ({ type, id, section, limit, offset, language }) => {
    const entry = await getWikiEntry(type, id, section, limit, offset, language);
    if (entry) return ok({ type, entry });
    const t = copyFor(language ?? 'en');
    return problem(section
      ? t('Entry or section not found. Read the entry without a section to see its outline.', '未找到条目或章节。请先读取条目目录，再选择其中的章节 ID。')
      : t('Entry not found. Use search_wiki to find its type and ID.', '未找到条目。请用 search_wiki 查找类型和 ID。'));
  });
  registerCalculators(server);
  registerSkillTraining(server);
  registerPlayerTool(server);
  return server;
}
