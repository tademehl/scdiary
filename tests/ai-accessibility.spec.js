// @ts-check
const { test, expect } = require('@playwright/test');
const { sha256 } = require('./helpers/integrity');

/**
 * Lock machine-readable + hidden HTML agent-source invariants.
 * No private unlock / no body dumps of diary or liquidity ledgers.
 */

const MD_TXT_PAIRS = [
  '/want',
  '/ce',
  '/graph',
  '/graph/zh',
  '/corner',
  '/cause',
  '/eisenkind',
  '/diary',
  '/bookshelf',
  '/bookshelf-index'
];

const AGENT_SOURCE_PAGES = [
  { path: '/want', id: 'want-source' },
  { path: '/ce', id: 'ce-source' },
  { path: '/graph', id: 'graph-source' },
  { path: '/graph/zh', id: 'graph-zh-source' },
  { path: '/corner', id: 'corner-source' },
  { path: '/liquidity', id: 'liquidity-source' }
];

test.describe('plain-text / markdown parity', () => {
  for (const base of MD_TXT_PAIRS) {
    test(`${base}.txt matches ${base}.md`, async ({ request }) => {
      const a = await (await request.get(`${base}.txt`)).text();
      const b = await (await request.get(`${base}.md`)).text();
      expect(sha256(a)).toBe(sha256(b));
      expect(a.length).toBeGreaterThan(20);
    });
  }
});

test.describe('llms + sitemap discovery', () => {
  test('/llms.txt is plain text and lists core machine URLs', async ({ request }) => {
    const res = await request.get('/llms.txt');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type'] || '').toMatch(/text\/plain/i);
    const body = await res.text();
    for (const needle of [
      'diary.txt',
      'bookshelf-index.txt',
      'bookshelf.txt',
      'sitemap.txt',
      'ce.txt',
      'graph.txt',
      'want.txt',
      'cause.txt',
      'eisenkind.txt',
      'corner.txt',
      'liquidity.txt'
    ]) {
      expect(body).toContain(needle);
    }
    // Must not advertise Airsup as part of this personal-site index.
    expect(body).not.toMatch(/airsup\.co\/airsup|live-companies\.json/i);
  });

  test('/sitemap.txt lists the same core machine URLs', async ({ request }) => {
    const body = await (await request.get('/sitemap.txt')).text();
    expect(body).toContain('https://www.tademehl.com/diary.txt');
    expect(body).toContain('https://www.tademehl.com/llms.txt');
    expect(body).toContain('https://www.tademehl.com/bookshelf-index.txt');
  });
});

test.describe('hidden HTML agent sources', () => {
  for (const page of AGENT_SOURCE_PAGES) {
    test(`${page.path} includes #${page.id} with aria-hidden`, async ({ request }) => {
      const res = await request.get(page.path);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain(`id="${page.id}"`);
      expect(html).toMatch(new RegExp(`id="${page.id}"[^>]*aria-hidden="true"`));
      // Prefer noscript twin when renderAgentSourceHtml is used (liquidity/ce/graph/corner/want).
      if (page.id !== 'bookshelf-title-source') {
        expect(html).toContain(`${page.id}-noscript`);
      }
    });
  }

  test('/bookshelf advertises title index; embeds hidden source when books exist', async ({ request }) => {
    const html = await (await request.get('/bookshelf')).text();
    // Always present (even with empty local Supabase).
    expect(html).toContain('bookshelf-index.txt');
    const books = await (await request.get('/api/books')).json();
    const count = (books.books || []).length;
    if (count > 0) {
      expect(html).toContain('id="bookshelf-title-source"');
      expect(html).toMatch(/id="bookshelf-title-source"[^>]*aria-hidden="true"/);
    } else {
      // Empty dataset: template skips the title block (titles.length === 0).
      expect(html).not.toContain('id="bookshelf-title-source"');
    }
  });

  test('/eisenkind and /cause HTML include agent source ids', async ({ request }) => {
    const eisen = await (await request.get('/eisenkind')).text();
    expect(eisen).toContain('id="eisenkind-source"');
    const cause = await (await request.get('/cause')).text();
    expect(cause).toContain('id="cause-source"');
  });
});

test.describe('private surfaces stay closed to public machine reads', () => {
  test('/edu-episodes.json stays 404', async ({ request }) => {
    expect((await request.get('/edu-episodes.json')).status()).toBe(404);
  });

  test('/supreme stays 404', async ({ request }) => {
    expect((await request.get('/supreme')).status()).toBe(404);
  });
});
