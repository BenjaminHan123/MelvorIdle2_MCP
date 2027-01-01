import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import registry from '../../server.json' with { type: 'json' };
import { getWikiEntry, searchWiki, wikiTypes } from './wiki.ts';
import { site } from './website.ts';
import { registerCalculators } from './calculator-tools.ts';
import { registerPlayerTool } from './player-tool.ts';
import { registerSkillTraining } from './skill-training-tool.ts';
import { registerNextSteps } from './next-steps-tool.ts';
import { id, ok, problem, readOnly } from './tool-result.ts';
import { copyFor, languageInput } from './language.ts';

const paging = {
  limit: z.number().int().min(1).max(20).default(8),
  offset: z.number().int().min(0).max(10_000).default(0),
};

const searchInput = z.object({
  query: z.string().trim().min(1).max(120),
  type: z.enum([...wikiTypes, 'Quest step']).optional(),
  language: languageInput,
  ...paging,
}).strict();

const entryInput = z.object({ type: z.enum(wikiTypes), id, section: id.optional(), language: languageInput, ...paging }).strict();

export function createGuideServer() {
  const server = new McpServer({
    name: registry.name, title: registry.title, version: registry.version, websiteUrl: site.href,
  }, {
    instructions: 'Use search_wiki to resolve English or Simplified Chinese game names before calling tools with IDs. '
      + '用户用中文提问时，工具支持 language: zh-Hans。沿用英文 type 和 ID，优先使用游戏简中术语。'
      + 'Use only authorized snapshot fields. Give concrete guidance from active objectives, remaining counts and food checks. Unknown, missing or unavailable groups never establish completion or safety. '
      + 'Article evidence is English. For zh-Hans, use terms and row.zh labels to explain it in Simplified Chinese. Keep all numeric values, conditions and uncertainty. Cite sourceUrl and offer localizedUrl when present. '
      + 'For items use the returned URL including its fragment. Mention verification.pendingReason when relevant. Never assume unknown odds are guaranteed. '
      + 'For open-ended next steps use recommend_next_steps with shared progress, or read_local_player_save with recommend: {} when locally authorized. No target level is needed. Present alternatives, not a sequence. '
      + 'Use plan_skill_training for goals that can span several actions or unlock levels. '
      + 'Use the published page links and section text as evidence. Calculator probabilities are fractions unless a field says percent. '
      + 'Melvor Idle 2 Guide is an independent fan guide.',
  });
  server.registerTool('search_wiki', {
    title: 'Search the Melvor Idle 2 Wiki',
    description: 'Search by English or Simplified Chinese name, keyword or exact item ID. 支持中文物品、技能、任务和已收录译名。 Use Item for an individual item and Guide for series comparisons. Use Recipe for ingredients or outputs, Enemy for drops, Action or Income route for calculator presets. For a Quest step pass questId and the section ID to get_wiki_entry as a Quest.',
    annotations: readOnly,
    inputSchema: searchInput,
  }, async ({ query, type, limit, offset, language }) => ok(await searchWiki(query, type, limit, offset, language)));
  server.registerTool('get_wiki_entry', {
    title: 'Read a Melvor Idle 2 Wiki entry',
    description: 'Read one published entry using its type and ID from search_wiki. Select a section from the outline, e.g. sources-and-drops, stats or uses. Pass blocks.nextOffset as offset for more rows in the same section. Catalog items include verification status and pending reasons when available. zh-Hans adds localized names, terms and guild translations to English evidence. Action and Income route return calculator presets.',
    annotations: readOnly,
    inputSchema: entryInput,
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
  registerNextSteps(server);
  registerPlayerTool(server);
  return server;
}
