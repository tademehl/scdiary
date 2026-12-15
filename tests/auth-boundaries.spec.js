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
