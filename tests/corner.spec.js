// @ts-check
const { test, expect } = require('@playwright/test');
const path = require('node:path');
const ejs = require('ejs');
const seo = require('../server/utils/seo');

test.use({ offline: true, isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  // Render the real wall with out-of-order, nonconsecutive ages and one broken image.
  const html = await ejs.renderFile(path.join(__dirname, '../views/trouble-corner.ejs'), {
    ...seo,
    seo: seo.getSeoForPath('/corner'),
    selfies: [9, 2, 6, 4].map(year => ({ year, image_url: `/${year}.svg` }))
  });
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://corner.test') return route.abort();
    if (pathname === '/corner') return route.fulfill({ contentType: 'text/html', body: html });
    if (['/css/style.css', '/js/main.js', '/js/corner.js'].includes(pathname)) {
      return route.fulfill({ path: path.join(__dirname, '../public', pathname) });
    }
    if (['/2.svg', '/4.svg', '/9.svg'].includes(pathname)) {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="420"><rect width="100%" height="100%"/></svg>'
      });
    }
    return route.abort();
  });
  await page.goto('http://corner.test/corner');
  await page.getByRole('button', { name: 'View age 4' }).tap();
  await expectPhoto(page, 4);
});

async function expectPhoto(page, age) {
  const image = page.locator('#selfie-lightbox-image');
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', `/${age}.svg`);
  await expect(image).toHaveAttribute('alt', String(age));
  await expect(page.locator('#selfie-lightbox-caption')).toHaveText(String(age));
}

// Send touch input through Chromium so the browser also handles tap/click synthesis.
async function swipe(page, dx, { dy = 0, fingers = 1, cancel = false } = {}) {
  const session = await page.context().newCDPSession(page);
  const points = fraction => Array.from({ length: fingers }, (_, id) => ({
    id, x: 195 + dx * fraction, y: 400 + id * 50 + dy * fraction
  }));
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(fraction) });
  }
  await session.send('Input.dispatchTouchEvent', {
    type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: []
  });
  await session.detach();
}

test('swipes step through loaded photos and stop at each end', async ({ page }) => {
  await swipe(page, -120, { dy: 12 });
  await expectPhoto(page, 9);
  await swipe(page, -120);
  await expectPhoto(page, 9);
  await swipe(page, 120);
  await expectPhoto(page, 4);
  await swipe(page, 120);
  await expectPhoto(page, 2);
  await swipe(page, 120);
  await expectPhoto(page, 2);
  await page.locator('#selfie-lightbox-image').tap();
  await expect(page.locator('#selfie-lightbox')).toBeHidden();
});

test('short and mostly vertical gestures leave the photo unchanged', async ({ page }) => {
  await swipe(page, -25);
  await expectPhoto(page, 4);
  await swipe(page, 60, { dy: -140 });
  await expectPhoto(page, 4);
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#selfie-lightbox')).toBeHidden();
});

test('two-finger swipes do not navigate', async ({ page }) => {
  await swipe(page, 110, { fingers: 2 });
  await expectPhoto(page, 4);
});

test('a cancelled swipe does not affect the next gesture', async ({ page }) => {
  await swipe(page, -110, { cancel: true });
  await expectPhoto(page, 4);
  await swipe(page, -110);
  await expectPhoto(page, 9);
});

test('keyboard navigation still works after a swipe', async ({ page }) => {
  await swipe(page, 110);
  await expectPhoto(page, 2);
  await page.keyboard.press('ArrowRight');
  await expectPhoto(page, 4);
  await page.keyboard.press('ArrowLeft');
  await expectPhoto(page, 2);
  await page.keyboard.press('Escape');
  await expect(page.locator('#selfie-lightbox')).toBeHidden();
  await page.getByRole('button', { name: 'View age 9' }).press('Enter');
  await expectPhoto(page, 9);
  await page.locator('#selfie-lightbox').tap({ position: { x: 30, y: 90 } });
  await expect(page.locator('#selfie-lightbox')).toBeHidden();
});
