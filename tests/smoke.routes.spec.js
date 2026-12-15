// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * Fast route smoke: status codes, redirects, titles.
 * Does not dump private diary/liquidity bodies.
 */

const PUBLIC_OK = [
  { path: '/', title: /diary/i },
  { path: '/bookshelf', title: /bookshelf/i },
  { path: '/corner', title: /corner/i },
  { path: '/want', title: /want/i },
  { path: '/liquidity', title: /liquidity/i },
  { path: '/ce', title: /company education|ce/i },
  { path: '/graph', title: /graph/i },
  { path: '/graph/zh', title: /图谱|graph/i },
  { path: '/eisenkind', title: /eisenkind/i },
  { path: '/cause', title: /cause/i }
];

const REDIRECTS = [
  { path: '/companyeducation', location: '/edu' },
  { path: '/tademehl/eisenkind', location: '/eisenkind' },
  { path: '/tademehl/cause', location: '/cause' }
];

const GATES = [
  { path: '/admin', title: /admin/i },
  { path: '/edu', title: /edu/i }
];

test.describe('public page smoke', () => {
  for (const route of PUBLIC_OK) {
    test(`${route.path} returns 200 with expected title`, async ({ request }) => {
      const res = await request.get(route.path);
      expect(res.status(), route.path).toBe(200);
      const html = await res.text();
      const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
      expect(title).toMatch(route.title);
    });
  }
});

test.describe('redirects', () => {
  for (const route of REDIRECTS) {
    test(`${route.path} redirects to ${route.location}`, async ({ request }) => {
      const res = await request.get(route.path, { maxRedirects: 0 });
      expect([301, 302, 307, 308]).toContain(res.status());
      const loc = res.headers()['location'] || '';
      expect(loc).toContain(route.location);
    });
  }
});

test.describe('auth gates (unauthenticated)', () => {
  for (const route of GATES) {
    test(`${route.path} shows gate, not private content shell dump`, async ({ request }) => {
      const res = await request.get(route.path);
      expect(res.status()).toBe(200);
      const html = await res.text();
      const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
      expect(title).toMatch(route.title);
      // Gate pages are small; private unlocked pages are much larger.
      expect(html.length).toBeLessThan(20_000);
      expect(html).toMatch(/password|type=["']password["']/i);
    });
  }

  test('/admin/bookshelf redirects to /admin when logged out', async ({ request }) => {
    const res = await request.get('/admin/bookshelf', { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()['location'] || '').toMatch(/\/admin\/?$/);
  });
});

test.describe('removed / private probes', () => {
  for (const path of ['/supreme', '/airsup', '/airsup20', '/entry/1', '/feed.xml']) {
    test(`${path} is 404`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(404);
    });
  }

  test('/edu-episodes.json stays 404', async ({ request }) => {
    const res = await request.get('/edu-episodes.json');
    expect(res.status()).toBe(404);
  });
});
