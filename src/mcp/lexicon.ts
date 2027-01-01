import { z } from 'zod';
import bundled from '../data/game-zh.json' with { type: 'json' };
import { namesFor, type GameTerms, type Labels } from '../lib/chinese-names.ts';
import { chineseSearchEntries } from '../lib/chinese-search.ts';
import { guideHref, type GuideLanguage } from './language.ts';
import { readOptionalGuideJson, readWebsiteJsonText, websiteUrl } from './website.ts';

const labels = z.record(z.string(), z.string().min(1));
const dictionary = z.object({
  schema: z.literal(1), build: z.string().regex(/^\d+$/), terms: labels,
  items: labels, enemies: labels, skills: labels, quests: labels, targets: labels,
  itemIds: labels, enemyIds: labels, ranks: z.record(z.string(), labels),
});
const guildLabels = z.object({
  build: z.string(), tasks: z.record(z.string(), z.tuple([z.string(), z.string()])), rewards: labels,
});
const fallback: GameTerms = bundled;
const path = '/api/guide/v1/locales/zh-Hans.json';
let cached: { raw: string; data: GameTerms } | undefined;

// Reuse only parsed public labels. Never cache a request, player state or a pending fetch.
export async function dictionaryFor(language: GuideLanguage): Promise<GameTerms> {
  if (language === 'en') return fallback;
  try {
    const raw = await readWebsiteJsonText(path);
    if (cached?.raw === raw) return cached.data;
    const data = dictionary.parse(JSON.parse(raw));
    if (Object.keys(data.skills).length < Object.keys(bundled.skills).length || !data.items['copper-bar']) return fallback;
    cached = { raw, data };
    return data;
  } catch {
    return fallback;
  }
}

export async function labelsFor(language: GuideLanguage) {
  return namesFor(await dictionaryFor(language));
}

function termIndex(data: GameTerms) {
  const byFirst = new Map<string, string[]>();
  for (const word of Object.keys(data.terms ?? {})) {
    const key = word.match(/^[A-Za-z0-9]+/)?.[0];
    if (!key || word.length < 3) continue;
    const values = byFirst.get(key) ?? [];
    values.push(word);
    byFirst.set(key, values);
  }
  for (const values of byFirst.values()) values.sort((a,b) => b.length - a.length);
  return byFirst;
}
const indexes = new WeakMap<GameTerms, ReturnType<typeof termIndex>>();
function mentionedTerms(data: GameTerms, text: string) {
  const result: Labels = {};
  if (!data.terms) return result;
  const words = indexes.get(data) ?? termIndex(data);
  indexes.set(data, words);
  const input = text.replaceAll('’', "'");
  let end = 0;
  for (const match of input.matchAll(/\b[A-Za-z0-9]+/g)) {
    if (match.index < end) continue;
    const name = words.get(match[0])?.find(key => input.startsWith(key, match.index)
      && /^(?:s)?(?:[^a-zA-Z0-9]|$)/.test(input.slice(match.index + key.length, match.index + key.length + 2)));
    if (!name) continue;
    result[name] = data.terms[name];
    end = match.index + name.length;
    if (Object.keys(result).length === 75) break;
  }
  return result;
}

type Block = { url: string; text: string; cells?: string[] };
type Article = { name: string; url: string; description?: string; siteRelease?: string; blocks: { entries: Block[] } };

async function guildTranslations(pathname: string, data: GameTerms, rows: Block[]) {
  const skill = /^\/mastery-guilds\/([a-z-]+)\/$/.exec(pathname)?.[1];
  if (!skill || !data.ranks[skill] || !rows.some(row => row.cells)) return;
  const raw = await readOptionalGuideJson('/api/guide/v1/locales/zh-Hans/mastery/' + skill + '.json').catch(() => null);
  const parsed = guildLabels.safeParse(raw);
  if (!parsed.success || parsed.data.build !== data.build) return;
  const { tasks, rewards } = parsed.data;
  return (row: Block) => {
    if (!row.cells) return;
    const [label] = row.cells;
    const task = tasks[websiteUrl(row.url).hash.slice(1)];
    if (task && label.startsWith(task[0])) return { objective: task[1] };
    const rank = data.ranks[skill][label];
    if (!rank) return;
    const bonuses = Object.entries(rewards).filter(([en]) => row.cells!.slice(3).join(' ').includes(en));
    return { rank, rewards: bonuses.map(([, zh]) => zh) };
  };
}

// Keep English blocks, numbers, URLs and section IDs byte-for-byte usable as evidence.
export async function presentArticle<T extends Article>(type: string, article: T, language: GuideLanguage) {
  if (language === 'en') return article;
  const data = await dictionaryFor(language);
  const url = websiteUrl(article.url);
  const href = url.pathname + url.search + url.hash;
  const localized = guideHref(language, href);
  const [display] = chineseSearchEntries([{ type, title: article.name, href }], true, data);
  const rows = article.blocks.entries;
  const build = article.siteRelease?.match(/Steam build (\d+)/)?.[1];
  const translate = !build || build === data.build ? await guildTranslations(url.pathname, data, rows) : undefined;
  const terms = mentionedTerms(data, [article.name, article.description, ...rows.map(row => row.text)].join('\n'));
  const entries = translate ? rows.map(row => {
    const label = translate(row);
    return label ? { ...row, zh: label } : row;
  }) : rows;
  return { ...article, name: display.title, englishName: article.name, language: 'en' as const,
    sourceLanguage: 'en' as const, sourceUrl: article.url, localeBuild: data.build, terms,
    ...(localized !== href && { localizedUrl: websiteUrl(localized).href }),
    blocks: { ...article.blocks, entries } };
}
