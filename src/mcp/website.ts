import { load } from 'cheerio/slim';
import registry from '../../server.json' with { type: 'json' };

export const site = new URL(registry.websiteUrl);

export const calculatorPaths = {
  xp: '/tools/xp-calculator/',
  drop: '/tools/drop-calculator/',
  gp: '/tools/gp-calculator/',
  idle: '/tools/can-i-idle/',
};

export function websiteUrl(path: string | URL) {
  const url = new URL(path, site);
  if (url.origin !== site.origin || url.username || url.password) {
    throw new Error('Expected a URL on the Melvor Idle 2 Guide website.');
  }
  return url;
}

export function calculatorUrl(path: string, params: Record<string, string | number> = {}) {
  const result = websiteUrl(path);
  for (const [key, value] of Object.entries(params)) result.searchParams.set(key, String(value));
  return result.href;
}

async function readWebsite(path: string | URL, contentType: string, optional = false) {
  const url = websiteUrl(path);
  if (/^\/zh(?:\/|$)/.test(url.pathname)) throw new Error('Localized pages are links only.');
  url.hash = '';
  let failure: unknown;
  for (const timeout of [12_000, 8_000]) {
    const signal = AbortSignal.timeout(timeout);
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        redirect: 'manual',
        headers: { Accept: contentType },
        signal,
      });
      if (optional && response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!response.headers.get('content-type')?.startsWith(contentType)) {
        throw new Error('unexpected response format');
      }
      return await response.text();
    } catch (error) {
      failure = error;
      if (!signal.aborted && !(error instanceof TypeError)) break;
    }
  }
  throw new Error(`Could not read the published page at ${url.href}: ${failure instanceof Error ? failure.message : 'request failed'}.`);
}

export function parseWebsiteJson(text: string, source: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`The published data at ${source} is missing or invalid.`);
  }
}

export async function readWebsiteJsonText(path: string) {
  return (await readWebsite(path, 'application/json'))!;
}

export async function readWebsiteJson(path: string) {
  return parseWebsiteJson(await readWebsiteJsonText(path), websiteUrl(path).href);
}

export async function readOptionalGuideJson(path: string) {
  const data = await readWebsite(path, 'application/json', true);
  return data === null ? null : parseWebsiteJson(data, websiteUrl(path).href);
}

export async function readWebsitePage(path: string | URL) {
  return load((await readWebsite(path, 'text/html'))!);
}

export async function readOptionalWebsitePage(path: string | URL) {
  const html = await readWebsite(path, 'text/html', true);
  return html === null ? null : load(html);
}
