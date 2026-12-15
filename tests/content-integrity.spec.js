// @ts-check
const { test, expect } = require('@playwright/test');
const {
  fingerprints,
  isProdTarget,
  entryIdHash,
  bookIdHash,
  cornerYearHash,
  countNestedCeVideos,
  parseDiaryEntryCount,
  parseBookshelfIndexTotal
} = require('./helpers/integrity');

/**
 * Content integrity vs Phase 1 frozen fingerprints.
 * Local (no Supabase): shape + correspondence only.
 * Prod (VERIFY_PROD=1 or BASE_URL on tademehl.com): floors + id hashes when counts match freeze.
 * Never asserts or stores private diary/liquidity bodies.
 */

test.describe('API shape (always)', () => {
  test('public JSON endpoints return expected keys', async ({ request }) => {
    const entriesRes = await request.get('/api/entries');
    expect(entriesRes.status()).toBe(200);
    const entries = await entriesRes.json();
    expect(Array.isArray(entries)).toBe(true);

    const booksRes = await request.get('/api/books');
    const books = await booksRes.json();
    expect(books).toHaveProperty('books');
    expect(books).toHaveProperty('connections');

    const graph = await (await request.get('/api/graph')).json();
    expect(graph).toHaveProperty('nodes');
    expect(graph).toHaveProperty('edges');

    const cause = await (await request.get('/api/cause/graph')).json();
    expect(cause.success === true || cause.graph).toBeTruthy();

    const corner = await (await request.get('/api/corner/selfies')).json();
    expect(corner).toHaveProperty('selfies');

    const eisen = await (await request.get('/api/eisenkind/notes')).json();
    expect(eisen).toHaveProperty('story');

    const liq = await (await request.get('/api/liquidity')).json();
    expect(liq).toHaveProperty('series');
    expect(liq).toHaveProperty('recurring');
    // Do not assert amount values.
  });
});

test.describe('Machine correspondence (always)', () => {
  test('.md and .txt siblings match for want/ce/graph', async ({ request }) => {
    for (const base of ['/want', '/ce', '/graph', '/corner']) {
      const a = await (await request.get(`${base}.txt`)).text();
      const b = await (await request.get(`${base}.md`)).text();
      expect(a, base).toBe(b);
    }
  });

  test('diary.txt Entry count matches /api/entries length', async ({ request }) => {
    const entries = await (await request.get('/api/entries')).json();
    const diary = await (await request.get('/diary.txt')).text();
    const parsed = parseDiaryEntryCount(diary);
    expect(parsed).toBe(entries.length);
  });

  test('bookshelf-index Total books matches /api/books', async ({ request }) => {
    const books = await (await request.get('/api/books')).json();
    const index = await (await request.get('/bookshelf-index.txt')).text();
    const total = parseBookshelfIndexTotal(index);
    expect(total).toBe((books.books || []).length);
  });

  test('sitemap.txt lists required machine URLs', async ({ request }) => {
    const body = await (await request.get('/sitemap.txt')).text();
    for (const url of fingerprints.sitemapMustInclude) {
      expect(body, url).toContain(url);
    }
  });

  test('page titles match frozen SEO titles for key paths', async ({ request }) => {
    for (const [path, title] of Object.entries(fingerprints.pageTitles)) {
      const html = await (await request.get(path)).text();
      const found = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
      expect(found).toBe(title);
    }
  });
});

test.describe('Prod floors vs Phase 1 freeze', () => {
  test('count floors and id hashes when targeting production', async ({ request, baseURL }) => {
    test.skip(!isProdTarget(baseURL), 'Set VERIFY_PROD=1 or BASE_URL=https://www.tademehl.com');

    const floors = fingerprints.floors;
    const hashes = fingerprints.hashes;

    const entries = await (await request.get('/api/entries')).json();
    expect(entries.length).toBeGreaterThanOrEqual(floors.entries);
    if (entries.length === floors.entries) {
      expect(entryIdHash(entries)).toBe(hashes.entryIdHash);
    }

    const booksPayload = await (await request.get('/api/books')).json();
    expect(booksPayload.books.length).toBeGreaterThanOrEqual(floors.books);
    expect(booksPayload.connections.length).toBeGreaterThanOrEqual(floors.bookConnections);
    if (booksPayload.books.length === floors.books) {
      expect(bookIdHash(booksPayload.books)).toBe(hashes.bookIdHash);
    }

    const ce = await (await request.get('/api/ce')).json();
    const cats = ce.categories || [];
    expect(cats.length).toBeGreaterThanOrEqual(floors.ceCategories);
    expect(countNestedCeVideos(ce)).toBeGreaterThanOrEqual(floors.ceVideosNested);

    const graph = await (await request.get('/api/graph')).json();
    expect((graph.nodes || []).length).toBeGreaterThanOrEqual(floors.graphNodes);
    expect((graph.edges || []).length).toBeGreaterThanOrEqual(floors.graphEdges);

    const cause = await (await request.get('/api/cause/graph')).json();
    const g = cause.graph || {};
    expect((g.points || []).length).toBeGreaterThanOrEqual(floors.causePoints);
    expect((g.edges || []).length).toBeGreaterThanOrEqual(floors.causeEdges);

    const corner = await (await request.get('/api/corner/selfies')).json();
    expect((corner.selfies || []).length).toBeGreaterThanOrEqual(floors.cornerSelfies);
    if ((corner.selfies || []).length === floors.cornerSelfies) {
      expect(cornerYearHash(corner.selfies)).toBe(hashes.cornerYearHash);
    }

    const eisen = await (await request.get('/api/eisenkind/notes')).json();
    expect(String(eisen.story || '').length).toBeGreaterThanOrEqual(floors.eisenkindStoryChars);

    // Opaque size floors for machine docs (no body dump).
    for (const [path, minChars] of Object.entries(fingerprints.machineMinChars)) {
      const text = await (await request.get(path)).text();
      expect(text.length, path).toBeGreaterThanOrEqual(minChars);
    }
  });
});
