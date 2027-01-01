export type GuideLanguage = 'en' | 'zh-Hans';

export const chinesePages = [
  '/tools/can-i-idle/', '/tools/drop-calculator/', '/tools/gp-calculator/', '/guides/money-making/', '/guides/toolbelt/', '/combat/',
  '/', '/wiki/', '/skills/', '/items/', '/guides/what-to-level-first/',
  '/quests/', '/quests/pointy-preparation/', '/quests/fishin-for-trouble/',
  '/quests/boarish-bonfire/', '/quests/misty-reconnaissance/', '/quests/rocky-rumble/',
  '/quests/dungeon-breakout/', '/quests/tree-trimming/', '/quests/in-the-thick-of-it/',
  '/quests/sand-in-the-wind/', '/quests/the-path-to-melvor/', '/quests/the-big-city/',
  '/quests/the-ivory-athenaeum/', '/quests/unfortunate-teller/',
  '/quests/starlit-sky/', '/quests/cold-plunge/', '/quests/ship-shape/', '/quests/the-sunken-tower/',
  '/tools/', '/tools/xp-calculator/', '/xp-table/', '/character/',
  '/skills/woodcutting/', '/skills/fishing/', '/skills/cooking/', '/skills/fletching/', '/skills/firemaking/',
  '/skills/mining/', '/skills/smithing/', '/search/', '/platforms/', '/mcp-guide/', '/early-access/',
  '/shop/', '/mastery-guilds/', '/pets/', '/updates/', '/roadmap/', '/release-date/',
  '/mastery-guilds/woodcutting/', '/mastery-guilds/fishing/', '/mastery-guilds/mining/',
  '/mastery-guilds/thieving/', '/mastery-guilds/farming/', '/mastery-guilds/ranching/',
  '/mastery-guilds/hunting/', '/mastery-guilds/astrology/', '/mastery-guilds/agility/',
  '/mastery-guilds/firemaking/', '/mastery-guilds/cooking/', '/mastery-guilds/smithing/',
  '/mastery-guilds/crafting/', '/mastery-guilds/fletching/', '/mastery-guilds/runecrafting/',
  '/mastery-guilds/beastcrafting/', '/mastery-guilds/herblore/', '/mastery-guilds/attack/',
  '/mastery-guilds/strength/', '/mastery-guilds/defence/', '/mastery-guilds/hitpoints/',
  '/mastery-guilds/ranged/', '/mastery-guilds/magic/', '/mastery-guilds/prayer/',
  '/mastery-guilds/slayer/',
] as const;

const translated = new Set<string>(chinesePages);
const privatePages = new Set<string>(['/character/', '/search/']);
// Preserve deep links only for sections present in both guides.
const sharedSections: Readonly<Record<string, readonly string[]>> = {
  '/early-access/': ['steam-status-heading', 'is-it-worth-buying', 'what-you-can-play', 'save-faq', 'demo-save-transfer', 'demo-level-reset', 'start-a-new-character'],
  '/tools/can-i-idle/': ['idle-combat-form', 'idle-combat-result', 'how-it-works'],
  '/tools/drop-calculator/': ['drop-form', 'drop-example', 'drop-heading', 'drop-results'],
  '/tools/gp-calculator/': ['income-form', 'income-example', 'income-heading', 'income-results'],
  '/guides/money-making/': ['shallow-pools', 'mine-and-smelt', 'banked-copper', 'topaz-ring', 'air-wand', 'citizen', 'slime-forest', 'giant-chicken'],
  '/guides/toolbelt/': ['how-slots-work', 'glove-slots-by-skill', 'when-to-swap'],
  '/combat/': ['combat-guides', 'featured-combat-drops', 'areas', 'no-configured-encounter', 'before-fighting'],
  '/wiki/': ['wiki-goals', 'coverage', 'recent-updates', 'popular-entries'],
  '/skills/': ['gathering', 'artisan', 'combat', 'skill-xp-tables'],
  '/skills/woodcutting/': ['first-logs'],
  '/skills/fishing/': ['early-catches', 'fishing-spots'],
  '/skills/cooking/': ['early-food', 'recipe-milestones', 'wine-automation', 'recipe-reference'],
  '/skills/fletching/': ['recipe-reference'],
  '/skills/firemaking/': ['blessed-core-burns', 'recipe-reference'],
  '/skills/mining/': ['break-rates'],
  '/skills/smithing/': ['copper-swords', 'abyssal-recipes'],
  '/items/': ['featured-item-routes', 'item-filter', 'item-results', 'item-group-materials', 'item-group-equipment', 'item-group-food', 'item-group-loot'],
  '/guides/what-to-level-first/': [
    'first-steps', 'playstyles', 'combat-styles', 'session-plan', 'offline-progress', 'first-character', 'skipping-onboarding',
    'returning-from-the-demo', 'mine-smelt-forge', 'expand-after-the-first-hand-ins', 'further-reading',
  ],
  '/quests/': ['act-1', 'act-2'],
  '/quests/pointy-preparation/': ['objectives', 'step-stone-arrows', 'step-archery-target-with-ranged', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/fishin-for-trouble/': ['objectives', 'step-copper-sword', 'training', 'step-raw-sardine', 'step-golbin-ambusher', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/boarish-bonfire/': ['objectives', 'step-wood-debris', 'step-stone-debris', 'step-mackerel-bait', 'step-raw-trout', 'step-enraged-boar', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/misty-reconnaissance/': ['objectives', 'step-climbing-hook', 'step-climbing-gloves', 'step-climbing-boots', 'step-climbing-rope', 'step-climbing-harness', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/rocky-rumble/': ['objectives', 'step-sulfur-protection-gloves', 'step-volatile-fire-rune', 'step-grumpy-golem', 'step-steel-rock-anchor', 'step-canyon-support', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/dungeon-breakout/': ['objectives', 'step-silver-bar', 'step-fortress-wall', 'step-reinforced-woodcutters-axe', 'step-damaged-fortress-wall', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/tree-trimming/': ['objectives', 'step-strawberry-cake', 'step-tainted-treant', 'step-treant-remains', 'step-treant-remains-burn', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/in-the-thick-of-it/': ['objectives', 'step-brazier-1', 'step-brazier-2', 'step-brazier-3', 'step-fort-gate', 'step-ringleader', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/sand-in-the-wind/': ['objectives', 'step-prisoner-wagon', 'step-teak-log', 'step-steel-sword', 'step-steel-shield', 'step-steel-platebody', 'step-relief-rations-meat', 'step-relief-rations-seafood', 'step-relief-rations-veggie', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/the-path-to-melvor/': [
    'objectives', 'step-silkback-scarab', 'step-silkback-fibre', 'step-siltspinner', 'step-silt-webbing',
    'step-cacti-filter', 'step-filtered-vial', 'step-warped-cacti', 'step-warped-cacti-water',
    'step-dancing-cactus', 'step-stonehopper-gloves', 'step-stonehopper-whelp', 'step-stonehopper-smoke-out',
    'step-gas-mask', 'step-mature-stonehopper', 'step-capital-guard', 'step-confiscated-visitor-pass',
    'route-notes', 'walkthrough', 'rewards',
  ],
  '/quests/the-big-city/': ['objectives', 'step-sea-griffin', 'step-sea-griffin-arrows', 'step-toxic-butterfly-in-a-jar', 'step-true-shot-potion', 'route-notes', 'prepare-supplies', 'walkthrough', 'rewards'],
  '/quests/the-ivory-athenaeum/': [
    'objectives', 'step-ivory-athenaeum-hood', 'step-ivory-athenaeum-robe', 'step-ivory-athenaeum-bottoms',
    'step-archivist', 'step-ivory-athenaeum-key', 'step-lower-floors', 'step-map-of-lower-floors',
    'step-abyssal-vault-key-mould', 'step-abyssal-bar', 'step-abyssal-vault-key', 'step-abyssal-vault-door',
    'step-abyssal-vault', 'step-abyssal-vault-escape-course',
    'route-notes', 'walkthrough', 'rewards',
  ],
  '/quests/unfortunate-teller/': [
    'objectives', 'step-dreamtail-rare-species', 'step-dreamleaf', 'step-ground-dreamleaf',
    'step-seers-incense', 'step-seers-incense-burn', 'step-soulsmith-novice', 'step-soulsmith-whelp',
    'route-notes', 'walkthrough', 'rewards',
  ],
  '/quests/starlit-sky/': [
    'objectives', 'step-climbing', 'step-jumping', 'step-evading',
    'step-soulsmith-novice', 'step-soulsmith-whelp',
    'step-ceedyrs-pathway-event', 'step-iridans-pathway-event', 'step-syllias-pathway-event',
    'route-notes', 'walkthrough', 'rewards',
  ],
  '/quests/cold-plunge/': [
    'objectives', 'step-warm-hat', 'step-warm-body', 'step-warm-legs', 'step-warm-boots', 'step-warm-gloves',
    'step-maple-log', 'step-icy-doorway', 'step-mahogany-log', 'step-icy-doorway-break',
    'step-yew-log', 'step-icy-doorway-2', 'step-ice-yeti',
    'route-notes', 'walkthrough', 'rewards',
  ],
  '/quests/ship-shape/': [
    'objectives', 'step-corn', 'step-watermelon', 'step-tomato',
    'step-ship-keel-repair', 'step-ship-sail-repair',
    'route-notes', 'prepare-supplies', 'walkthrough', 'rewards',
  ],
  '/quests/the-sunken-tower/': [
    'objectives', 'step-syllia-major-nodes',
    'step-melee-amalgamation', 'step-ranged-amalgamation', 'step-magic-amalgamation',
    'step-potion-of-rebirth', 'step-fleshbound-passage-course', 'step-sinew-chasm-course', 'step-talm',
    'route-notes', 'walkthrough', 'rewards',
  ],
  '/tools/xp-calculator/': ['xp-form', 'xp-mode', 'sword-example', 'skill-plan-heading', 'plan-results-heading', 'result-heading'],
  '/xp-table/': ['read-the-xp-table', 'use-the-xp-calculator', 'level-lookup'],
  '/character/': ['character-form', 'share-character', 'character-sharing'],
  '/search/': ['wiki-search-form', 'wiki-search-results'],
  '/platforms/': ['steam-languages', 'official-localization', 'community-translations', 'mobile', 'steam-deck', 'mods'],
  '/mcp-guide/': ['connect', 'examples', 'share-progress'],
  '/shop/': ['bank-slots', 'krakens-domain-bank-upgrade', 'bank-box-slots', 'tools', 'repairs', 'utility-slot'],
  '/mastery-guilds/': ['gathering', 'artisan', 'combat', 'how-ranks-work', 'mining', 'smithing', 'cooking', 'attack-and-thieving'],
  '/pets/': [
    'best-skill-pets', 'skill-pet-odds', 'unlock-history',
    'agility', 'astrology', 'attack', 'beastcrafting', 'cooking', 'crafting', 'defence', 'farming',
    'firemaking', 'fishing', 'fletching', 'herblore', 'hitpoints', 'hunting', 'magic', 'mining',
    'prayer', 'ranching', 'ranged', 'runecrafting', 'slayer', 'smithing', 'strength', 'thieving', 'woodcutting',
  ],
  '/updates/': ['steam-announcements-heading', 'v0-11-9', 'v0-11-8', 'v0-11-7', 'early-access-launch'],
  '/roadmap/': ['quarterly-plans', 'q1', 'q2', 'q3', 'q4', 'throughout-2027', 'roadmap-sources'],
  '/release-date/': ['release-timeline', 'steam-early-access', 'roadmap-and-version-10', 'android-and-ios', 'which-level-cap-applies', 'steam-announcements-heading', 'release-date-faq'],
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
  if (page === '/skills/cooking/' && id.startsWith('recipe-cooking-')) return true;
  if (page === '/skills/firemaking/' && id.startsWith('recipe-firemaking-')) return true;
  if (page === '/skills/fletching/' && id.startsWith('recipe-artisan-')) return true;
  if (/^\/mastery-guilds\/[a-z-]+\/$/.test(page) && (
    ['ranks', 'tasks', 'novice', 'easy', 'adept', 'intermediate', 'hard', 'expert', 'other-guilds'].includes(id)
    || /^[a-z0-9-]+-task\d+[a-z0-9-]*$/.test(id)
  )) return true;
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
