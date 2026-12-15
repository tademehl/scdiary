// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * Unauthenticated auth-boundary checks only.
 * Do not unlock admin/edu. Do not submit passwords.
 */

const ADMIN_PROTECTED = [
  '/admin/bookshelf',
  '/admin/ce',
  '/admin/corner',
  '/admin/eisenkind',
  '/admin/liquidity',
  '/admin/graph'
];

test.describe('admin gate (logged out)', () => {
  test('/admin is a small password form', async ({ request }) => {
    const res = await request.get('/admin');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html.length).toBeLessThan(20_000);
    expect(html).toMatch(/type=["']password["']/i);
    expect(html).toMatch(/<title[^>]*>admin<\/title>/i);
  });

  for (const path of ADMIN_PROTECTED) {
    test(`${path} redirects to /admin`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([301, 302, 303, 307, 308]).toContain(res.status());
      expect(res.headers()['location'] || '').toMatch(/\/admin\/?$/);
    });
  }

  test('POST /admin/entry without cookie is rejected or redirected', async ({ request }) => {
    const res = await request.post('/admin/entry', {
      form: { content: 'integrity-probe-should-not-write' },
      maxRedirects: 0
    });
    // Must not succeed as a write. Redirect to login or 401/403.
    expect([301, 302, 303, 307, 308, 401, 403]).toContain(res.status());
  });
});

/**
 * Mutating book / CE / cause APIs must reject unauthenticated callers.
 * Safe probes only: no valid payloads that could write if auth were missing.
 */
const UNAUTH_MUTATIONS = [
  { method: 'post', path: '/api/books', data: {} },
  { method: 'post', path: '/api/books/connections', data: { fromId: 'x', toId: 'y' } },
  { method: 'post', path: '/api/books/recategorize-all', data: {} },
  { method: 'post', path: '/api/books/rebuild-connections', data: {} },
  { method: 'post', path: '/api/books/00000000-0000-0000-0000-000000000000/reread', data: { dateRead: '2099-01-01' } },
  { method: 'patch', path: '/api/books/00000000-0000-0000-0000-000000000000/research-about', data: { about: 'probe' } },
  { method: 'delete', path: '/api/books/connections/00000000-0000-0000-0000-000000000000' },
  { method: 'delete', path: '/api/books/00000000-0000-0000-0000-000000000000' },
  { method: 'put', path: '/api/ce/categories/order', data: { categoryIds: ['x'] } },
  {
    method: 'put',
    path: '/api/ce/categories/00000000-0000-0000-0000-000000000000/videos/order',
    data: { videoIds: ['x'] }
  },
  { method: 'delete', path: '/api/ce/videos/00000000-0000-0000-0000-000000000000' },
  { method: 'post', path: '/api/ce/videos', data: { youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ', category: 'x', title: 'x' } },
  { method: 'put', path: '/api/cause/graph', data: { graph: { points: [], edges: [] } } }
];

test.describe('mutating APIs require admin cookie (logged out)', () => {
  for (const { method, path, data } of UNAUTH_MUTATIONS) {
    test(`${method.toUpperCase()} ${path} → 401`, async ({ request }) => {
      const res = await request[method](path, {
        data,
        maxRedirects: 0
      });
      expect(res.status()).toBe(401);
      const body = await res.json();
      expect(body.success).toBe(false);
      expect(body.error).toMatch(/unauthorized/i);
    });
  }

  test('GET /api/cause/graph stays public', async ({ request }) => {
    const res = await request.get('/api/cause/graph');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });
});

test.describe('edu gate (locked)', () => {
  test('/edu shows password gate', async ({ request }) => {
    const res = await request.get('/edu');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html.length).toBeLessThan(20_000);
    expect(html).toMatch(/type=["']password["']/i);
    expect(html).toMatch(/noindex|edu/i);
  });

  test('/edu/unknown-id without cookie shows password gate', async ({ request }) => {
    // requireEdu runs before episode lookup, so locked clients get the gate (200).
    const res = await request.get('/edu/not-a-real-episode', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toMatch(/type=["']password["']/i);
  });
});

test.describe('removed private surfaces stay closed', () => {
  test('/supreme is 404', async ({ request }) => {
    expect((await request.get('/supreme')).status()).toBe(404);
  });
});
