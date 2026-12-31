import { z } from 'zod';
import { actionName, itemName, skillName } from '../lib/chinese-names.ts';
import { chineseSearchEntries, searchTypesZh } from '../lib/chinese-search.ts';
import { findEntries, type SearchEntry } from '../lib/search.ts';
import { guideHref, responseLanguage, type GuideLanguage } from './language.ts';
import { readIncome, readXp } from './presets.ts';
import { calculatorPaths, calculatorUrl, parseWebsiteJson, readOptionalGuideJson, readOptionalWebsitePage, readWebsiteJsonText, readWebsitePage, websiteUrl } from './website.ts';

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
const verificationSchema = z.object({
  gameId: z.string(), build: z.string(), checked: z.string(),
  status: z.enum(['verified', 'pending']), pendingReason: z.string().optional(),
});

// Older v1 exports put the evidence at the end of the item, outside its sections.
function catalogVerification(lines: string[]): z.infer<typeof verificationSchema> | undefined {
  const evidence = lines.findLast(line => line.startsWith('Game item ID '));
  const match = evidence?.match(/^Game item ID (\S+) · Build (\d+) · Checked (\d{4}-\d{2}-\d{2}) · Status: (verified|pending)$/);
  if (!match) return;
  const [, gameId, build, checked, status] = match;
  const pendingReason = lines.find(line => line.startsWith('Pending check: '))?.slice('Pending check: '.length);
  return { gameId, build, checked, status: status === 'pending' ? 'pending' : 'verified',
    ...(status === 'pending' && pendingReason && { pendingReason }) };
}

const articleSchema = z.object({
  id: z.string(), name: z.string(), url: z.string(), description: z.string().optional(), siteRelease: z.string().optional(),
  verification: verificationSchema.optional(),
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

const indexPath = '/search-index.json';
const fallbackIndexTtlMs = 30_000;
// Keys belong to one published index or translation and expire with those entries.
const normalizedText = new WeakMap<SearchEntry, string>();
type WikiEntries = (SearchEntry & { id: string; questId?: string })[];
let latestIndex: {
  text: string;
  entries: WikiEntries;
  fallbackUntil: number;
  localized?: { display: boolean; entries: WikiEntries };
} | undefined;

export async function readWikiIndex() {
  // Always fetch the published index. Only reuse work for an identical response.
  const text = await readWebsiteJsonText(indexPath);
  if (latestIndex?.text === text) {
    latestIndex.fallbackUntil = Date.now() + fallbackIndexTtlMs;
    return latestIndex.entries;
  }
  const entries = parseWikiIndex(parseWebsiteJson(text, websiteUrl(indexPath).href));
  latestIndex = { text, entries, fallbackUntil: Date.now() + fallbackIndexTtlMs };
  return entries;
}

function withChineseAliases(entries: WikiEntries, display: boolean) {
  const index = latestIndex;
  if (entries !== index?.entries) return chineseSearchEntries(entries, display);
  if (index.localized?.display !== display) {
    index.localized = { display, entries: chineseSearchEntries(entries, display) };
  }
  return index.localized.entries;
}

async function findFallbackEntry(type: WikiType, id: string) {
  const matches = (entry: { type: string; id: string }) => entry.type === type && entry.id === id;
  const known = latestIndex && latestIndex.fallbackUntil > Date.now() && latestIndex.entries.find(matches);
  return known || (await readWikiIndex()).find(matches);
}

export const guideEntryPath = (type: string, id: string) => `/api/guide/v1/entries/${type.toLowerCase().replaceAll(' ', '-')}/${id}.json`;

async function searchEntries(type?: string): Promise<WikiEntries> {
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
    ? withChineseAliases(entries, language === 'zh-Hans') : entries;
  const candidates = type ? localized.filter(entry => entry.type === type) : localized;
  const matches = findEntries(candidates, query, type === 'Action' || type === 'Income route' ? undefined : normalizedText);
  // A stable slug can differ from the displayed name (for example a collectible).
  const exactItem = candidates.find(entry => entry.type === 'Item' && entry.id === query);
  const page = pageOf(exactItem ? [exactItem, ...matches.filter(entry => entry !== exactItem)] : matches, limit, offset);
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

function blocksFromPage($: Page, scope: ReturnType<Page>, pageUrl: URL, sectionsByNode = new WeakMap<object, string[]>()) {
  const selectors = 'p, li, tr, dt, h2, h3, h4';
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

function sectionHash(sections: { id: string; url: string }[], id: string) {
  const target = sections.find(section => section.id === id);
  return target ? websiteUrl(target.url).hash : id;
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
    const outline = new Map<string, { id: string; heading: string; url: string }>();
    const addSection = (key: string, anchor: string, heading: string) => {
      const link = new URL(url);
      link.hash = anchor;
      outline.set(key, { id: key, heading: clean(heading), url: link.href });
    };
    // A shared page needs unique anchors, but Item clients use the original section IDs.
    const seriesCard = entryScope.is('[data-series-item]');
    const catalogCard = entryScope.is('[data-catalog-item]');
    const itemCard = seriesCard || catalogCard;
    const itemSections = new Map<string, ReturnType<Page>>();
    const sectionsByNode = new WeakMap<object, string[]>();
    if (itemCard) {
      addSection(id, id, name);
      const sectionSelectors = catalogCard
        ? {
          'sources-and-drops': '[data-item-section="sources"]',
          stats: '[data-item-section="stats"]',
          uses: '[data-item-section="uses"]',
        }
        : {
          'how-to-make': '[data-item-section="making"]',
          'sources-and-drops': '[data-item-section="sources"]',
          'combat-drops': '[data-source-group="drops"]',
          uses: '[data-item-section="uses"]',
          related: '.series-item-links',
        };
      for (const [key, selector] of Object.entries(sectionSelectors)) {
        const part = entryScope.find(selector).first();
        if (!part.length) continue;
        const heading = key === 'related' ? 'Related training and items' : part.children('h3, h4, .series-group-label').first().text();
        addSection(key, part.attr('id') ?? id, heading);
        itemSections.set(key, part);
        sectionsByNode.set(part[0], [key]);
      }
    } else {
      entryScope.find('h2, h3').add(entryScope.filter('h2, h3')).each((_, node) => {
        const heading = $(node);
        const anchor = heading.closest('[id]').attr('id');
        if (anchor && anchor !== 'content' && slug.test(anchor) && !outline.has(anchor)) {
          addSection(anchor, anchor, heading.text());
        }
      });
    }
    const sections = [...outline.values()].slice(0, 50);
    const selected = new URL(url);
    if (section) selected.hash = sectionHash(sections, section);
    const sectionScope = section ? itemSections.get(section) ?? articleScope(entryScope, section) : entryScope;
    if (!sectionScope.length) return;
    const blocks = blocksFromPage($, sectionScope, selected, sectionsByNode);
    if (section && !blocks.length) return;
    const verification = catalogCard
      ? catalogVerification(entryScope.find('p.meta').toArray().map(node => clean($(node).text())))
      : undefined;
    return {
      id, name, url: selected.href,
      ...(verification && { verification }),
      description: seriesCard ? clean(entryScope.children('.series-item-summary').text())
        : catalogCard ? clean(entryScope.children('.catalog-item-summary').text())
          : url.hash ? undefined : description,
      siteRelease: release || undefined,
      sections,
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
    const itemAnchor = type === 'Item' && url.hash === '#' + id;
    const verification = itemAnchor
      ? article.verification ?? catalogVerification(article.blocks.entries.map(row => row.text))
      : undefined;
    // Older card exports lack an outline. Guide-only repair rows have no item card.
    if (itemAnchor && !article.description && (url.pathname.startsWith('/items/series/')
      || article.blocks.entries.some(row => row.text.startsWith('Game item ID ')))
      && article.sections.length === 1 && article.sections[0].id === id) {
      const page = await readOptionalWebsitePage(url).catch(() => null);
      if (page && slug.test(id) && page(`main [data-series-item="${id}"], main [data-catalog-item="${id}"]`).length) {
        const card = createArticleReader(page)(id, article.name, url.href, section, limit, offset);
        if (card) return { ...card, ...(language === 'zh-Hans' && { language: 'en' as const }) };
      }
    }
    const rows = section ? article.blocks.entries.filter(row => row.sectionIds.includes(section)) : article.blocks.entries;
    if (section && !rows.length) return;
    if (section) url.hash = sectionHash(article.sections, section);
    return { ...article, ...(verification && { verification }), url: url.href, blocks: pageOf(rows, limit, offset),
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
