// @ts-check
const { test, expect } = require('@playwright/test');
const crypto = require('node:crypto');

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

const MACHINE_TEXT = [
  '/llms.txt',
  '/sitemap.txt',
  '/diary.txt',
  '/bookshelf.txt',
  '/bookshelf-index.txt',
  '/ce.txt',
  '/graph.txt',
  '/graph/zh.txt',
  '/want.txt',
  '/cause.txt',
  '/eisenkind.txt',
  '/corner.txt',
  '/liquidity.txt',
  '/books.txt'
];

test.describe('machine-readable contracts', () => {
  for (const path of MACHINE_TEXT) {
    test(`${path} is text/plain 200`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const ct = res.headers()['content-type'] || '';
      expect(ct).toMatch(/text\/plain/i);
      const body = await res.text();
      expect(body.length).toBeGreaterThan(20);
      // Stable fingerprint available for agents without printing the body.
      expect(sha256(body)).toMatch(/^[a-f0-9]{64}$/);
    });
  }

  test('/llms.txt points at diary and bookshelf plain-text URLs', async ({ request }) => {
    const body = await (await request.get('/llms.txt')).text();
    expect(body).toMatch(/diary\.txt/i);
    expect(body).toMatch(/bookshelf/i);
    expect(body).toMatch(/sitemap\.txt/i);
  });

  test('/sitemap.xml is XML for browsers', async ({ request }) => {
    const res = await request.get('/sitemap.xml', {
      headers: { Accept: 'application/xml,text/xml,*/*' }
    });
    expect(res.status()).toBe(200);
    const ct = res.headers()['content-type'] || '';
    // Browser-like Accept: text/html gets HTML sitemap; XML Accept keeps XML.
    // Playwright request typically sends */* — either XML or HTML sitemap is OK if 200.
    const body = await res.text();
    if (/html/i.test(ct)) {
      expect(body).toMatch(/sitemap|tademehl\.com/i);
    } else {
      expect(ct).toMatch(/xml|text\/plain/i);
      expect(body).toMatch(/<urlset|<url|https:\/\/www\.tademehl\.com/i);
    }
  });

  test('OpenAI UA receives plain-text sitemap.xml', async ({ request }) => {
    const res = await request.get('/sitemap.xml', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
        Accept: '*/*'
      }
    });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type'] || '').toMatch(/text\/plain/i);
    const body = await res.text();
    expect(body).toMatch(/https:\/\/www\.tademehl\.com\//);
  });
});

test.describe('public JSON APIs', () => {
  test('/api/entries returns an array (counts only asserted)', async ({ request }) => {
    const res = await request.get('/api/entries');
    expect(res.status()).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    // Local without Supabase: 0. Prod: hundreds. Shape only.
    for (const entry of data.slice(0, 3)) {
      expect(entry).toHaveProperty('id');
      expect(entry).toHaveProperty('content');
    }
  });

  test('/api/books returns books + connections', async ({ request }) => {
    const res = await request.get('/api/books');
    expect(res.status()).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty('books');
    expect(data).toHaveProperty('connections');
    expect(Array.isArray(data.books)).toBe(true);
  });

  test('/api/graph, /api/ce, /api/cause/graph, /api/corner/selfies, /api/eisenkind/notes, /api/liquidity', async ({
    request
  }) => {
    for (const path of [
      '/api/graph',
      '/api/ce',
      '/api/cause/graph',
      '/api/corner/selfies',
      '/api/eisenkind/notes',
      '/api/liquidity'
    ]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const data = await res.json();
      expect(data).toBeTruthy();
    }
  });

  test('unknown diary entry markdown is 404', async ({ request }) => {
    const res = await request.get('/diary/does-not-exist-zzzz.md');
    expect(res.status()).toBe(404);
  });
});
