// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Visual snapshots for a small set of public pages that do not embed private diary/liquidity bodies.
 * Snapshots live under tests/__screenshots__/ (committed) for agent-fast regression.
 * Full desktop/mobile gallery for all pages lives in Project Library media/engineering-baseline/.
 */

const SNAP_DIR = path.join(__dirname, '__screenshots__');

const SAFE_PAGES = [
  { name: 'want', path: '/want' },
  { name: 'admin-gate', path: '/admin' },
  { name: 'edu-gate', path: '/edu' }
];

test.beforeAll(() => {
  fs.mkdirSync(SNAP_DIR, { recursive: true });
});

for (const route of SAFE_PAGES) {
  test(`visual ${route.name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(route.path, { waitUntil: 'networkidle' });
    await expect(page).toHaveScreenshot(`${route.name}.png`, {
      animations: 'disabled',
      maxDiffPixelRatio: 0.02
    });
  });
}
