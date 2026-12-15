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

// Pages that stay visually stable without Supabase data and without private bodies.
const SAFE_PAGES = [
  { name: 'want', path: '/want' },
  { name: 'admin-gate', path: '/admin' },
  { name: 'edu-gate', path: '/edu' }
];

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 390, height: 844 }
];

test.beforeAll(() => {
  fs.mkdirSync(SNAP_DIR, { recursive: true });
});

for (const route of SAFE_PAGES) {
  for (const vp of VIEWPORTS) {
    test(`visual ${route.name} ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(route.path, { waitUntil: 'networkidle' });
      await expect(page).toHaveScreenshot(`${route.name}-${vp.name}.png`, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.02
      });
    });
  }
}
