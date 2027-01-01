import assert from 'node:assert/strict';
import test from 'node:test';
import game from '../src/data/game-zh.json' with { type: 'json' };
import { presentArticle } from '../src/mcp/lexicon.ts';
import { readXp } from '../src/mcp/presets.ts';
import { createArticleReader, getWikiEntry, readWikiIndex, searchWiki } from '../src/mcp/wiki.ts';
import { load } from 'cheerio/slim';
import { readWebsiteJson } from '../src/mcp/website.ts';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createGuideServer } from '../src/mcp/server.ts';

test('wiki and calculators follow changes to the published pages without rebuilding', async t => {
  let release = 1;
  let indexReads = 0;
  const response = (body: string, contentType: string) => new Response(body, { headers: { 'Content-Type': contentType } });
  t.mock.method(globalThis, 'fetch', async (input: URL, options: RequestInit) => {
    assert.equal(input.origin, 'https://melvoridle2guide.com');
    assert.equal(input.hash, '');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'manual');
    if (release === 3) return new Response(null, { status: 503 });
    if (input.pathname === '/search-index.json') {
      indexReads++;
      return response(JSON.stringify([
        { title: `Test Ore ${release}`, type: 'Item', href: '/items/materials/#test-ore', keywords: 'ore alias' },
      ]), 'application/json');
    }
    if (input.pathname === '/items/materials/') return response(`
      <main id="content"><h1>Materials</h1><table><tbody>
        <tr id="unrelated"><td>Other material</td></tr>
        <tr id="test-ore"><td>Test Ore</td><td>${release * 5} GP &amp; new rate</td></tr>
      </tbody></table></main><footer><p data-tracked-game-release>Build ${release}</p></footer>`, 'text/html');
    if (input.pathname === '/tools/xp-calculator/') return response(`
      <script id="xp-config" type="application/json">${JSON.stringify({
        xp: [0, release * 100],
        presets: [{ id: 'test-mine', name: 'Mine Test Ore', skill: 'mining', level: 1, xp: 5, seconds: release,
          product: { item: 'test-ore', count: 1 }, productName: 'Test Ore', materials: [] }],
      })}</script>`, 'text/html');
    return new Response(null, { status: 404 });
  });

  const before = await searchWiki('ore alias', 'Item', 5, 0);
  assert.equal(before.entries[0].title, 'Test Ore 1');
  const first = await getWikiEntry('Item', before.entries[0].id, undefined, 5, 0);
  assert(first && 'blocks' in first);
  assert.deepEqual(first.blocks.entries.map(row => row.text), ['Test Ore | 5 GP & new rate']);
  assert.equal(first.siteRelease, 'Build 1');
  assert.equal(indexReads, 1, 'HTML fallback reuses the route from the fresh search index');
  assert.equal((await readXp()).presets[0].seconds, 1);

  release = 2;
  const reread = await getWikiEntry('Item', before.entries[0].id, undefined, 5, 0);
  assert(reread && 'blocks' in reread);
  assert.deepEqual(reread.blocks.entries.map(row => row.text), ['Test Ore | 10 GP & new rate']);
  assert.equal(indexReads, 1, 'the fallback caches locations, but loads fresh HTML');
  const current = await searchWiki('ore alias', 'Item', 5, 0);
  assert.equal(current.entries[0].title, 'Test Ore 2');
  const updated = await getWikiEntry('Item', current.entries[0].id, undefined, 5, 0);
  assert(updated && 'blocks' in updated);
  assert.deepEqual(updated.blocks.entries.map(row => row.text), ['Test Ore | 10 GP & new rate']);
  assert.equal(updated.siteRelease, 'Build 2');
  assert.equal(indexReads, 2);
  const xp = await readXp();
  assert.equal(xp.xp[1], 200);
  assert.equal(xp.presets[0].seconds, 2);

  release = 3;
  await assert.rejects(readXp(), /HTTP 503/);
  await assert.rejects(searchWiki('ore alias', 'Item', 5, 0), /HTTP 503/);
});

test('identical public indexes reuse parsing while updates invalidate Chinese aliases immediately', async t => {
  let body = JSON.stringify([{ title: 'Copper Bar', type: 'Item', href: '/items/copper-bar/' }]);
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    if (url.pathname === '/api/guide/v1/locales/zh-Hans.json') return new Response(null, { status: 404 });
    assert.equal(url.pathname, '/search-index.json');
    assert.equal(options.cache, 'no-store');
    reads++;
    return new Response(body, { headers: { 'Content-Type': 'application/json' } });
  });
  const index = await readWikiIndex();
  assert.equal(await readWikiIndex(), index);
  const search = () => searchWiki('铜锭', 'Item', 5, 0);
  assert.equal((await search()).entries[0].title, '铜锭（Copper Bar）');
  assert.equal((await search()).entries[0].title, '铜锭（Copper Bar）');
  body = body.replace('Copper Bar', 'Copper Ore').replace('copper-bar', 'copper-ore');
  assert.equal((await search()).total, 0);
  assert.equal((await searchWiki('铜矿石', 'Item', 5, 0)).entries[0].id, 'copper-ore');
  body = '{';
  await assert.rejects(search(), /missing or invalid/);
  body = '[{}]';
  await assert.rejects(search(), /unexpected format/);
  assert.equal(reads, 8);
});

test('prefers the public guide JSON and filters its article blocks by section', async t => {
  const articleUrl = 'https://melvoridle2guide.com/items/test-ore/';
  const called: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    called.push(input.pathname);
    const result = input.pathname.includes('/entries/') ? {
      id: 'test-ore', name: 'Test Ore', url: articleUrl, sections: [],
      blocks: { entries: [
        { kind: 'p', text: 'Unrelated note', url: articleUrl, sectionIds: [] },
        { kind: 'table row', text: 'Mining | 5', cells: ['Mining', '5'], url: articleUrl, sectionIds: ['sources'] },
      ] },
    } : { xp: [0, 125], presets: [] };
    return Response.json(result);
  });
  const entry = await getWikiEntry('Item', 'test-ore', 'sources', 5, 0);
  assert(entry && 'blocks' in entry);
  assert.equal(entry.url, articleUrl + '#sources');
  assert.deepEqual(entry.blocks.entries[0].cells, ['Mining', '5']);
  assert.deepEqual((await readXp()).xp, [0, 125]);
  assert.deepEqual(called, ['/api/guide/v1/entries/item/test-ore.json', '/api/guide/v1/calculators/xp.json']);
});

test('merged items keep their own summary and legacy sections in guide JSON and HTML fallback', async t => {
  const href = '/items/series/wizard-armour/#adept-wizard-robe';
  const url = 'https://melvoridle2guide.com' + href;
  const html = `<meta name="description" content="All wizard robes"><main id="content">
    <article id="adept-wizard-robe" data-series-item="adept-wizard-robe">
      <h3>Adept Wizard Robe</h3><p class="series-item-summary">Make the adept robe.</p>
      <div id="adept-wizard-robe--how-to-make" data-item-section="making"><h4>Recipe</h4><p>Runecrafting 19</p></div>
      <div id="adept-wizard-robe--sources-and-drops" data-item-section="sources"><h4>Sources</h4><p>Craft</p>
        <div id="adept-wizard-robe--combat-drops" data-source-group="drops"><p class="series-group-label">Drops</p><p>Chest</p></div>
      </div>
      <div id="adept-wizard-robe--uses" data-item-section="uses"><h4>Uses</h4><p>Equip</p></div>
      <ul id="adept-wizard-robe--related" class="series-item-links"><li>Wool</li></ul>
    </article>
    <article id="air-wizard-robe" data-series-item="air-wizard-robe">
      <h3>Air Wizard Robe</h3><div id="air-wizard-robe--how-to-make"><h4>Recipe</h4><p>Other robe</p></div>
    </article></main>`;
  const read = createArticleReader(load(html));
  const article = read('adept-wizard-robe', 'Adept Wizard Robe', href, undefined, 100, 0)!;
  assert.equal(article.description, 'Make the adept robe.');
  assert.equal(article.url, url);
  assert(!article.blocks.entries.some(block => block.text.includes('Other robe')));
  const guide = read('wizard-armour', 'Wizard Armour', '/items/series/wizard-armour/', undefined, 100, 0)!;
  assert.equal(guide.description, 'All wizard robes');
  assert(!guide.blocks.entries.some(block => block.sectionIds.includes('how-to-make')));
  let mode = 'json';
  const legacyHtml = html.replace(/ id="adept-wizard-robe--[a-z-]+"/g, '');
  const legacy = { ...article, description: undefined, sections: article.sections.slice(0, 1),
    blocks: { entries: article.blocks.entries.map(row => ({ ...row, url, sectionIds: [article.id] })) } };
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    if (input.pathname === '/search-index.json') return Response.json([{ type: 'Item', title: article.name, href }]);
    if (input.pathname === '/items/series/wizard-armour/') {
      assert.notEqual(mode, 'json');
      return new Response(mode === 'legacy' ? legacyHtml : html, { headers: { 'Content-Type': 'text/html' } });
    }
    if (mode === 'legacy') return Response.json(legacy);
    return mode === 'json' ? Response.json(article) : new Response(null, { status: 404 });
  });
  for (mode of ['json', 'html', 'legacy']) {
    for (const [key, texts] of Object.entries({
      'how-to-make': ['Recipe', 'Runecrafting 19'],
      'sources-and-drops': ['Sources', 'Craft', 'Drops', 'Chest'],
      'combat-drops': ['Drops', 'Chest'],
      uses: ['Uses', 'Equip'],
      related: ['Wool'],
    })) {
      const entry = await getWikiEntry('Item', article.id, key, 10, 0);
      assert(entry && 'blocks' in entry);
      assert.equal(entry.url, mode === 'legacy' ? url : url + '--' + key);
      assert.equal(entry.description, article.description);
      assert.deepEqual(entry.blocks.entries.map(row => row.text), texts);
    }
    assert.equal(await getWikiEntry('Item', article.id, 'unknown', 10, 0), undefined);
  }
});

test('catalog cards preserve section URLs, verification and pagination across JSON and HTML', async t => {
  const id = 'test-log-c';
  const href = '/items/equipment/#' + id;
  const url = 'https://melvoridle2guide.com' + href;
  const title = 'Test Log (collectible)';
  const html = `<main id="content"><article id="test-log-c" data-catalog-item="test-log-c">
    <h3>Test Log</h3><p class="catalog-item-summary">A log for mining.</p>
    <div id="test-log-c--stats" data-item-section="stats"><h4>Stats</h4><p>Mining</p></div>
    <div id="test-log-c--uses" data-item-section="uses"><h4>Uses</h4><ul><li>First</li><li>Last</li></ul></div>
    <p class="meta">Pending check: Base odds unknown.</p>
    <p class="meta">Game item ID <code>MelvorBase:TestLog</code> · Build 123 · Checked 2026-12-19 · Status: pending</p>
    </article><article id="other"><p>Another item</p></article></main>`;
  const article = createArticleReader(load(html))(id, title, href, undefined, 100, 0)!;
  const expected = { status: 'pending', pendingReason: 'Base odds unknown.', gameId: 'MelvorBase:TestLog', build: '123', checked: '2026-12-19' };
  assert.deepEqual(article.verification, expected);
  let mode = 'current';
  let htmlReads = 0;
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    if (input.pathname === '/search-index.json') return Response.json([{ title, type: 'Item', href }]);
    if (input.pathname === '/items/equipment/') {
      htmlReads++;
      return new Response(html, { headers: { 'Content-Type': 'text/html' } });
    }
    if (mode === 'html') return new Response(null, { status: 404 });
    if (mode === 'current') return Response.json({ ...article, verification: undefined });
    return Response.json({ ...article, blocks: { entries: article.blocks.entries.filter(b => b.kind !== 'p') } });
  });
  const match = await searchWiki(id, 'Item', 1, 0);
  assert.equal(match.entries[0].url, url);
  assert.equal(match.total, 1);
  for (mode of ['current', 'structured', 'html']) {
    for (const offset of [0, 2]) {
      const result = await getWikiEntry('Item', id, 'uses', 2, offset, 'zh-Hans');
      assert(result && 'blocks' in result);
      assert.equal(result.language, 'en');
      assert.equal(result.url, url + '--uses');
      assert.equal(result.description, 'A log for mining.');
      assert.deepEqual(result.verification, expected);
      assert.equal(result.blocks.total, 3);
      assert.equal(result.blocks.nextOffset, offset ? null : 2);
      assert.deepEqual(result.blocks.entries.map(b => b.text), offset ? ['Last'] : ['Uses', 'First']);
    }
    assert.equal(await getWikiEntry('Item', id, 'unknown', 2, 0), undefined);
    if (mode !== 'html') assert.equal(htmlReads, 0);
  }
});

test('Chinese search resolves stable IDs and keeps English evidence without reading translated pages', async t => {
  const index = [
    { title: 'Copper Bar', type: 'Item', href: '/items/copper-bar/', context: 'materials' },
    { title: 'Smithing', type: 'Skill', href: '/skills/smithing/', context: 'Artisan' },
    { title: 'Forge Copper Sword', type: 'Recipe', href: '/skills/smithing/#recipe-artisan-coppersword', keywords: 'Copper Bar' },
  ];
  const visited: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    if (url.pathname === '/search-index.json') return Response.json(index);
    visited.push(url.pathname);
    if (url.pathname.endsWith('/skill/smithing.json')) {
      const url = 'https://melvoridle2guide.com/skills/smithing/';
      return Response.json({ id: 'smithing', name: 'Smithing', url, sections: [], blocks: { entries: [
        { kind: 'p', text: 'Two bars per sword.', url, sectionIds: ['copper-swords'] },
        { kind: 'p', text: 'English-only recipe.', url, sectionIds: ['recipe-artisan-coppersword'] },
      ] } });
    }
    return new Response(null, { status: 404 });
  });

  const copper = (await searchWiki('铜锭', 'Item', 1, 0)).entries[0];
  assert.equal(copper.id, 'copper-bar');
  assert.equal(copper.title, '铜锭（Copper Bar）');
  assert.equal(copper.language, 'en');
  assert.equal(copper.type, 'Item');
  assert.equal(copper.typeLabel, '物品');
  assert.equal((await searchWiki('铜锭', 'Item', 1, 0, 'en')).entries[0].title, 'Copper Bar');
  const recipe = (await searchWiki('铜锭', 'Recipe', 1, 0)).entries[0];
  assert.equal(recipe.id, 'recipe-artisan-coppersword');
  assert.match(recipe.url, /\/skills\/smithing\/#recipe-artisan-coppersword$/);
  const found = (await searchWiki('锻造', 'Skill', 1, 0)).entries[0];
  assert.equal(found.url, 'https://melvoridle2guide.com/zh/skills/smithing/');

  const local = await getWikiEntry('Skill', found.id, 'copper-swords', 10, 0, 'zh-Hans');
  assert(local && 'blocks' in local);
  assert.equal(local.language, 'en');
  assert.equal(local.url, 'https://melvoridle2guide.com/skills/smithing/#copper-swords');
  assert.equal(local.name, '锻造（Smithing）');
  assert('localizedUrl' in local && local.localizedUrl === found.url + '#copper-swords');
  assert.deepEqual(local.blocks.entries.map(row => row.text), ['Two bars per sword.']);
  const fallback = await getWikiEntry('Skill', found.id, 'recipe-artisan-coppersword', 10, 0, 'zh-Hans');
  assert(fallback && 'blocks' in fallback);
  assert.equal(fallback.language, 'en');
  assert.deepEqual(fallback.blocks.entries.map(row => row.text), ['English-only recipe.']);
  assert(!visited.some(path => path.startsWith('/zh/')));
});

test('API and HTML agree on headed sections and keep quest lists separate', () => {
  const read = createArticleReader(load(`
    <main id="content">
      <h2 id="first">First section</h2><p>Opening text.</p>
      <h3 id="tables">Tables</h3><div><table><tr><td>Ore</td><td>5</td></tr></table></div>
      <h3>End of tables</h3><p>Still in the first section.</p>
      <h2 id="objectives">Objectives</h2><ol><li id="step-trial">Hand in a sword.<p>Bring a spare.</p>
        <div class="actions"><a>Plan</a><ul><li>Stone</li><li>Copper Ore</li></ul></div>
      </li></ol>
    </main>`));
  const article = read('trial', 'Trial', '/quests/trial/', undefined, 50, 0);
  assert(article);
  for (const id of ['first', 'tables', 'objectives', 'step-trial']) {
    const fromApi = article.blocks.entries.filter(block => block.sectionIds.includes(id)).map(block => block.text);
    const fromHtml = read('trial', 'Trial', '/quests/trial/', id, 50, 0)?.blocks.entries.map(block => block.text);
    assert.deepEqual(fromApi, fromHtml, id);
  }
  assert.deepEqual(article.blocks.entries.filter(block => block.sectionIds.includes('tables')).map(block => block.text),
    ['Tables', 'Ore | 5']);
  assert.deepEqual(article.blocks.entries.filter(block => block.sectionIds.includes('step-trial')).map(block => block.text),
    ['Hand in a sword. Bring a spare. Plan', 'Stone', 'Copper Ore']);
});

test('unknown sections use the same tool error for JSON and HTML', async t => {
  const calls: string[] = [];
  let fallback = false;
  const url = 'https://melvoridle2guide.com/quests/section-test/';
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    calls.push(input.pathname);
    if (!fallback) return Response.json({ id: 'section-test', name: 'Trial', url, sections: [], blocks: { entries: [] } });
    if (input.pathname === '/search-index.json') return Response.json([{ title: 'Trial', type: 'Quest', href: '/quests/section-test/' }]);
    if (input.pathname === '/quests/section-test/') return new Response('<main id="content"><p>Quest details</p></main>', { headers: { 'content-type': 'text/html' } });
    return new Response(null, { status: 404 });
  });
  const handler = createMcpHandler(createGuideServer);
  const call = async () => {
    const response = await handler.fetch(new Request('http://localhost/mcp', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
        name: 'get_wiki_entry', arguments: { type: 'Quest', id: 'section-test', section: 'missing' },
      } }),
    }));
    assert.equal(response.status, 200);
    const body = await response.text();
    return JSON.parse(body.match(/^data: (.+)$/m)?.[1] ?? body).result;
  };
  const api = await call();
  assert.deepEqual(api, { isError: true, content: [{ type: 'text', text: 'Entry or section not found. Read the entry without a section to see its outline.' }] });
  assert.deepEqual(calls, ['/api/guide/v1/entries/quest/section-test.json']);
  fallback = true;
  assert.deepEqual(await call(), api);
  assert.deepEqual(calls.slice(1), ['/api/guide/v1/entries/quest/section-test.json', '/search-index.json', '/quests/section-test/']);
});

test('published reads retry a transient transport error once and keep HTTP errors single-shot', async t => {
  let reads = 0;
  let status = 200;
  t.mock.method(globalThis, 'fetch', async () => {
    reads++;
    if (reads === 1) throw new TypeError('network connection reset');
    return Response.json({ version: 1 }, { status });
  });
  assert.deepEqual(await readWebsiteJson('/api/guide/v1/index.json'), { version: 1 });
  assert.equal(reads, 2);
  status = 503;
  await assert.rejects(readWebsiteJson('/api/guide/v1/index.json'), /HTTP 503/);
  assert.equal(reads, 3);
});

test('invalid guide data and unavailable servers remain distinct from a missing section', async t => {
  let response = () => Response.json({ malformed: true });
  t.mock.method(globalThis, 'fetch', async () => response());
  await assert.rejects(getWikiEntry('Quest', 'trial', 'missing', 5, 0), { name: 'ZodError' });
  response = () => new Response(null, { status: 503 });
  await assert.rejects(getWikiEntry('Quest', 'trial', 'missing', 5, 0), /HTTP 503/);
});

test('live terminology changes preserve English facts and reject stale guild translations', async t => {
  const url = 'https://melvoridle2guide.com/mastery-guilds/cooking/';
  const row = { url: url + '#cooking-task1', text: 'Reach Cooking level 10', cells: ['Reach Cooking level 10'] };
  const article = { name: 'Cooking Mastery Guild', url, blocks: { entries: [row] } };
  let term = '烹饪';
  let build = game.build;
  const reads: string[] = [];
  t.mock.method(globalThis, 'fetch', async (request: URL) => {
    reads.push(request.pathname);
    if (request.pathname.endsWith('zh-Hans.json')) {
      return Response.json({ ...game, schema: 1, terms: { Cooking: term } });
    }
    return Response.json({ build, tasks: { 'cooking-task1': [row.text, '烹饪达到 10 级'] }, rewards: {} });
  });
  assert.equal(await presentArticle('Guide', article, 'en'), article);
  assert.deepEqual(reads, []);
  const localized = await presentArticle('Guide', article, 'zh-Hans');
  assert('terms' in localized && localized.terms.Cooking === term);
  assert.deepEqual(localized.blocks.entries, [{ ...row, zh: { objective: '烹饪达到 10 级' } }]);
  term = '新译名';
  build = '1';
  const changed = await presentArticle('Guide', article, 'zh-Hans');
  assert('terms' in changed && changed.terms.Cooking === term);
  assert.deepEqual(changed.blocks.entries, [row]);
  assert(reads.every(path => path.startsWith('/api/guide/v1/locales/')));
});
