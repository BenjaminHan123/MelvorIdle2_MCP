export type SearchEntry = { title: string; type: string; href: string; context?: string; keywords?: string };

export const normalizeSearchText = (value: string) => value.toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function findEntries<T extends SearchEntry>(entries: T[], query: string) {
  const needle = normalizeSearchText(query);
  if (!needle) return [];
  const words = [...new Set(needle.split(' '))];
  return entries.flatMap(entry => {
    const title = normalizeSearchText(entry.title);
    const index = normalizeSearchText(`${entry.title} ${entry.type} ${entry.context ?? ''} ${entry.keywords ?? ''}`);
    if (!words.every(word => index.includes(word))) return [];
    const score = title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
    return [{ entry, score }];
  }).sort((a, b) => a.score - b.score
    || Number(a.entry.type === 'Quest step') - Number(b.entry.type === 'Quest step')
    || a.entry.title.localeCompare(b.entry.title, 'en'))
    .map(match => match.entry);
}
