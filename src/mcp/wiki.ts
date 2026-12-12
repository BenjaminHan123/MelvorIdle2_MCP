import { z } from 'zod';
import { actionName, itemName, skillName } from '../lib/chinese-names.ts';
import { chineseSearchEntries, searchTypesZh } from '../lib/chinese-search.ts';
import { findEntries, type SearchEntry } from '../lib/search.ts';
import { guideHref, responseLanguage, type GuideLanguage } from './language.ts';
import { readIncome, readXp } from './presets.ts';
import { calculatorPaths, calculatorUrl, readOptionalGuideJson, readOptionalWebsitePage, readWebsiteJson, readWebsitePage, websiteUrl } from './website.ts';

export const wikiTypes = ['Item', 'Skill', 'Quest', 'Enemy', 'Dungeon', 'Hunting', 'Guide', 'Calculator', 'Recipe', 'Action', 'Income route'] as const;
type WikiType = typeof wikiTypes[number];
type Page = Awaited<ReturnType<typeof readWebsitePage>>;

const searchIndex = z.array(z.object({
  title: z.string().min(1), type: z.string().regex(/^[A-Za-z]+(?: [A-Za-z]+)*$/), href: z.string().startsWith('/'),
  context: z.string().optional(), keywords: z.string().optional(),
}));

const slug = /^[a-z0-9][a-z0-9-]*$/;
const clean = (text: string) => text.replace(/\s+/gu, ' ').trim();
const anchoredHeadings = 'h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]';
const blockSchema = z.object({
  kind: z.string(), text: z.string(), url: z.string(), cells: z.array(z.string()).optional(),
  sectionIds: z.array(z.string()),
});
const articleSchema = z.object({
  id: z.string(), name: z.string(), url: z.string(), description: z.string().optional(), siteRelease: z.string().optional(),
  sections: z.array(z.object({ id: z.string(), heading: z.string(), url: z.string() })),
  blocks: z.object({ entries: z.array(blockSchema) }),
});

function pageOf<T>(rows: T[], limit: number, offset: number) {
  const next = offset + limit;
  return { total: rows.length, nextOffset: next < rows.length ? next : null, entries: rows.slice(offset, next) };
}

export function parseWikiIndex(input: unknown) {
  const data = searchIndex.safeParse(input);
  if (!data.success) throw new Error('The published wiki search index has an unexpected format.');
  return data.data.flatMap(entry => {
    const url = websiteUrl(entry.href);
    const pageId = url.pathname.split('/').filter(Boolean).at(-1) ?? '';
    const id = url.hash.slice(1) || pageId;
    return slug.test(id) ? [{ ...entry, id, questId: entry.type === 'Quest step' ? pageId : undefined }] : [];
  });
}

const fallbackIndexTtlMs = 30_000;
let fallbackIndex: { entries: ReturnType<typeof parseWikiIndex>; expiresAt: number } | undefined;

export async function readWikiIndex() {
  const entries = parseWikiIndex(await readWebsiteJson('/search-index.json'));
  fallbackIndex = { entries, expiresAt: Date.now() + fallbackIndexTtlMs };
  return entries;
}

async function findFallbackEntry(type: WikiType, id: string) {
  const matches = (entry: { type: string; id: string }) => entry.type === type && entry.id === id;
  const known = fallbackIndex && fallbackIndex.expiresAt > Date.now() && fallbackIndex.entries.find(matches);
  return known || (await readWikiIndex()).find(matches);
}

export const guideEntryPath = (type: string, id: string) => `/api/guide/v1/entries/${type.toLowerCase().replaceAll(' ', '-')}/${id}.json`;

async function searchEntries(type?: string): Promise<(SearchEntry & { id: string; questId?: string })[]> {
  if (type === 'Action') {
    const { presets } = await readXp();
    return presets.map(action => ({
      id: action.id, title: action.name, type, href: calculatorUrl(calculatorPaths.xp, { action: action.id }),
      context: `${action.skill} ${action.level}`, keywords: action.productName,
    }));
  }
  if (type === 'Income route') {
    const routes = await readIncome();
    return routes.map(route => ({
      id: route.id, title: route.name, type, href: calculatorUrl(calculatorPaths.gp, { route: route.id }),
      context: route.basis, keywords: route.unit,
    }));
  }
  return readWikiIndex();
}

export async function searchWiki(query: string, type: string | undefined, limit: number, offset: number, requestedLanguage?: GuideLanguage) {
  const queryLanguage = responseLanguage(undefined, query);
  const language = requestedLanguage ?? queryLanguage;
  const entries = await searchEntries(type);
  const localized = language === 'zh-Hans' || queryLanguage === 'zh-Hans'
    ? chineseSearchEntries(entries, language === 'zh-Hans') : entries;
  const page = pageOf(findEntries(type ? localized.filter(entry => entry.type === type) : localized, query), limit, offset);
  return {
    query, ...page, entries: page.entries.map(({ id, type, title, href, context, questId }) => {
      const source = websiteUrl(href);
      const route = guideHref(language, source.pathname + source.search + source.hash);
      return { id, type, title, url: websiteUrl(route).href, context, questId,
        ...(language === 'zh-Hans' && { typeLabel: searchTypesZh[type] ?? type,
          language: route.startsWith('/zh/') ? 'zh-Hans' : 'en' }) };
    }),
  };
}

function blocksFromPage($: Page, scope: ReturnType<Page>, pageUrl: URL) {
  const selectors = 'p, li, tr, dt, h2, h3, h4';
  const sectionsByNode = new WeakMap<object, string[]>();
  scope.find(anchoredHeadings).add(scope.filter(anchoredHeadings)).each((_, heading) => {
    const id = $(heading).attr('id')!;
    if (!slug.test(id)) return;
    headingScope($(heading)).each((_, node) => {
      const sections = sectionsByNode.get(node) ?? [];
      sections.push(id);
      sectionsByNode.set(node, sections);
    });
  });
  return scope.find(selectors).add(scope.filter(selectors)).toArray().flatMap(node => {
    const element = $(node);
    const tag = node.tagName;
    if (element.parents('tr, li').length && tag !== 'li') return [];
    if (tag === 'li' && element.parents('tr').length) return [];
    const sectionIds = [...new Set(element.parents().add(element).toArray().flatMap(parent => {
      const id = $(parent).attr('id');
      const sections = sectionsByNode.get(parent) ?? [];
      return id && id !== 'content' && slug.test(id) ? [...sections, id] : sections;
    }))];
    const anchor = element.closest('[id]').attr('id');
    const link = new URL(pageUrl);
    const sectionAnchor = anchor !== 'content' ? anchor ?? sectionIds.at(-1) : sectionIds.at(-1);
    if (sectionAnchor) link.hash = sectionAnchor;
    if (tag === 'tr') {
      const cells = element.children('th, td').toArray().map(cell => clean($(cell).text()).slice(0, 700));
      return cells.length ? [{ kind: 'table row', text: cells.join(' | '), cells, url: link.href, sectionIds }] : [];
    }
    const content = tag === 'li' ? element.clone() : element;
    if (tag === 'li') {
      content.find('ol, ul').remove();
      content.find('p, div, dl, br').before(' ').after(' ');
    }
    const text = clean(tag === 'dt' ? `${element.text()}: ${element.next('dd').text()}` : content.text());
    return text ? [{ kind: tag, text: text.slice(0, 3000), url: link.href, sectionIds }] : [];
  });
}

function headingScope(target: ReturnType<Page>) {
  const level = Number(target.prop('tagName')?.match(/^h([1-6])$/i)?.[1]);
  if (!level) return target;
  const nextHeadings = Array.from({ length: level }, (_, index) => `h${index + 1}`).join(',');
  return target.add(target.nextUntil(nextHeadings));
}

function articleScope(root: ReturnType<Page>, anchor: string) {
  const selector = `[id="${anchor}"]`;
  return headingScope(root.find(selector).add(root.filter(selector)).first());
}

export function createArticleReader($: Page) {
  const release = clean($('[data-tracked-game-release]').text());
  const description = $('meta[name="description"]').attr('content');
  const main = $('main#content');
  if (!main.length) throw new Error('The published guide is missing its main content.');
  main.find('script, style, nav, form, noscript, [hidden], [aria-hidden="true"]').remove();
  return (id: string, name: string, href: string, section: string | undefined, limit: number, offset: number) => {
    const url = websiteUrl(href);
    const entryScope = url.hash ? articleScope(main, url.hash.slice(1)) : main;
    if (!entryScope.length) throw new Error(`The published guide is missing the entry anchor at ${url.href}.`);
    const sectionScope = section ? articleScope(entryScope, section) : entryScope;
    if (!sectionScope.length) return;
    const outline = new Map<string, { id: string; heading: string; url: string }>();
    entryScope.find('h2, h3').add(entryScope.filter('h2, h3')).toArray().forEach(node => {
      const heading = $(node);
      const anchor = heading.closest('[id]').attr('id');
      if (anchor && anchor !== 'content' && slug.test(anchor) && !outline.has(anchor)) {
        const link = new URL(url);
        link.hash = anchor;
        outline.set(anchor, { id: anchor, heading: clean(heading.text()), url: link.href });
      }
    });
    const selected = new URL(url);
    if (section) selected.hash = section;
    const blocks = blocksFromPage($, sectionScope, selected);
    if (section && !blocks.length) return;
    return {
      id, name, url: selected.href, description: url.hash ? undefined : description, siteRelease: release || undefined,
      sections: [...outline.values()].slice(0, 50),
      blocks: pageOf(blocks, limit, offset),
    };
  };
}

export async function getWikiEntry(type: WikiType, id: string, section: string | undefined, limit: number, offset: number, language: GuideLanguage = 'en') {
  if (section && (type === 'Action' || type === 'Income route')) return;
  if (type === 'Action') {
    const action = (await readXp()).presets.find(preset => preset.id === id);
    return action && { ...action, name: actionName(language, action.name),
      productName: itemName(language, action.product.item, action.productName),
      ...(language === 'zh-Hans' && { skillName: skillName(language, action.skill, action.skill) }),
      url: calculatorUrl(guideHref(language, calculatorPaths.xp), { action: id }),
      materials: action.materials.map(row => ({ ...row, name: itemName(language, row.item, row.name), href: websiteUrl(row.href).href })) };
  }
  if (type === 'Income route') {
    const route = (await readIncome()).find(preset => preset.id === id);
    return route && { ...route, url: calculatorUrl(calculatorPaths.gp, { route: id }) };
  }
  const source = await readOptionalGuideJson(guideEntryPath(type, id));
  if (source !== null) {
    const article = articleSchema.parse(source);
    const url = websiteUrl(article.url);
    const localized = language === 'zh-Hans' ? await localizedArticle(type, id, article.name, url, section, limit, offset) : undefined;
    if (localized) return localized;
    const rows = section ? article.blocks.entries.filter(row => row.sectionIds.includes(section)) : article.blocks.entries;
    if (section && !rows.length) return;
    if (section) url.hash = section;
    return { ...article, url: url.href, blocks: pageOf(rows, limit, offset),
      ...(language === 'zh-Hans' && { language: 'en' as const }) };
  }
  const entry = await findFallbackEntry(type, id);
  if (entry) {
    const localized = language === 'zh-Hans' ? await localizedArticle(type, id, entry.title, websiteUrl(entry.href), section, limit, offset) : undefined;
    if (localized) return localized;
    const readArticle = createArticleReader(await readWebsitePage(entry.href));
    const article = readArticle(id, entry.title, entry.href, section, limit, offset);
    return article && { ...article, ...(language === 'zh-Hans' && { language: 'en' as const }) };
  }
}

async function localizedArticle(type: WikiType, id: string, name: string, url: URL, section: string | undefined, limit: number, offset: number) {
  const href = url.pathname + url.search + url.hash;
  const localizedHref = guideHref('zh-Hans', href);
  if (href === localizedHref) return;
  const page = await readOptionalWebsitePage(localizedHref);
  if (!page || page('html').attr('lang') !== 'zh-Hans') return;
  if (url.hash && !page(`main [id="${url.hash.slice(1)}"]`).length) return;
  const [display] = chineseSearchEntries([{ title: name, type, href }]);
  const article = createArticleReader(page)(id, display.title, localizedHref, section, limit, offset);
  return article && { ...article, language: 'zh-Hans' as const };
}
