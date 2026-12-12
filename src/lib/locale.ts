export type GuideLanguage = 'en' | 'zh-Hans';

export const chinesePages = [
  '/', '/wiki/', '/skills/', '/items/', '/guides/what-to-level-first/',
  '/quests/', '/quests/pointy-preparation/', '/quests/fishin-for-trouble/',
  '/tools/', '/tools/xp-calculator/', '/xp-table/', '/character/',
  '/skills/mining/', '/skills/smithing/', '/search/', '/platforms/', '/mcp-guide/',
] as const;

const translated = new Set<string>(chinesePages);
const privatePages = new Set<string>(['/character/', '/search/']);
// Preserve deep links only for sections present in both guides.
const sharedSections: Readonly<Record<string, readonly string[]>> = {
  '/wiki/': ['wiki-goals', 'coverage', 'recent-updates', 'popular-entries'],
  '/skills/': ['gathering', 'artisan', 'combat', 'skill-xp-tables'],
  '/skills/mining/': ['break-rates'],
  '/skills/smithing/': ['copper-swords', 'abyssal-recipes'],
  '/items/': ['featured-item-routes', 'item-filter', 'item-results', 'item-group-materials', 'item-group-equipment', 'item-group-food', 'item-group-loot'],
  '/guides/what-to-level-first/': ['first-character', 'skipping-onboarding', 'returning-from-the-demo', 'mine-smelt-forge', 'expand-after-the-first-hand-ins'],
  '/quests/': ['act-1', 'act-2'],
  '/quests/pointy-preparation/': ['objectives', 'step-stone-arrows', 'step-archery-target-with-ranged', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/fishin-for-trouble/': ['objectives', 'step-copper-sword', 'training', 'step-raw-sardine', 'step-golbin-ambusher', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/tools/xp-calculator/': ['xp-form', 'xp-mode', 'sword-example', 'skill-plan-heading', 'plan-results-heading', 'result-heading'],
  '/xp-table/': ['read-the-xp-table', 'use-the-xp-calculator', 'level-lookup'],
  '/character/': ['character-form', 'share-character', 'character-sharing'],
  '/search/': ['wiki-search-form', 'wiki-search-results'],
  '/platforms/': ['steam-languages', 'official-localization', 'community-translations', 'mobile', 'steam-deck', 'mods'],
  '/mcp-guide/': ['connect', 'examples', 'share-progress'],
};

export function guideLanguage(path: string): GuideLanguage {
  return path.startsWith('/zh/') ? 'zh-Hans' : 'en';
}

export function englishPath(path: string) {
  return guideLanguage(path) === 'zh-Hans' ? path.slice(3) : path;
}

export function chineseHref(href: string): string {
  const path = href.split(/[?#]/, 1)[0];
  if (!translated.has(path)) return href;
  const fragment = href.includes('#') ? href.slice(href.indexOf('#')) : '';
  return sharedLanguageFragment(path, fragment) ? '/zh' + href : href;
}

export function sharedLanguageFragment(path: string, fragment: string): boolean {
  if (!fragment || fragment === '#' || fragment === '#content') return true;
  const page = englishPath(path);
  const id = fragment.slice(1);
  return (sharedSections[page]?.includes(id) ?? false) || (page === '/xp-table/' && /^level-[1-9]\d*$/.test(id));
}

export function languagePair(path: string) {
  const english = englishPath(path);
  return translated.has(english)
    ? { english, chinese: chineseHref(english), indexable: !privatePages.has(english) }
    : undefined;
}

export function copyFor(language: GuideLanguage) {
  return (english: string, chinese: string) => language === 'zh-Hans' ? chinese : english;
}
