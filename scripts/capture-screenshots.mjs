#!/usr/bin/env node
/**
 * Desktop + mobile screenshots of important public pages.
 * Writes PNGs to --out. Does not commit. Avoids writing page HTML/body dumps.
 *
 * Usage:
 *   node scripts/capture-screenshots.mjs --base https://www.tademehl.com --out /path/to/media
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:3000') || '').replace(/\/$/, '');
const OUT = arg('out', path.join(process.cwd(), 'screenshot-out'));
const LABEL = arg('label', 'run');

// Important public pages. Liquidity screenshots go to Project Library only (never repo).
const PAGES = [
  { slug: 'home', path: '/' },
  { slug: 'bookshelf', path: '/bookshelf' },
  { slug: 'corner', path: '/corner' },
  { slug: 'want', path: '/want' },
  { slug: 'liquidity', path: '/liquidity' },
  { slug: 'ce', path: '/ce' },
  { slug: 'graph', path: '/graph' },
  { slug: 'graph-zh', path: '/graph/zh' },
  { slug: 'eisenkind', path: '/eisenkind' },
  { slug: 'cause', path: '/cause' },
  { slug: 'admin-gate', path: '/admin' },
  { slug: 'edu-gate', path: '/edu' }
];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 }
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const notes = [];

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.name === 'mobile' ? 2 : 1,
      userAgent:
        vp.name === 'mobile'
          ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
          : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    for (const route of PAGES) {
      const url = `${BASE}${route.path}`;
      const started = Date.now();
      let status = null;
      const network = [];
      page.removeAllListeners('response');
      page.on('response', (res) => {
        const u = res.url();
        if (u.includes('/api/') || u.endsWith('.js') || u.endsWith('.css')) {
          network.push({ url: u.replace(BASE, ''), status: res.status() });
        }
      });
      try {
        const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
        status = res ? res.status() : null;
        // Give canvas/JS pages a beat
        await page.waitForTimeout(800);
      } catch (err) {
        notes.push({
          label: LABEL,
          viewport: vp.name,
          path: route.path,
          error: String(err.message || err)
        });
        continue;
      }
      const file = `${LABEL}-${route.slug}-${vp.name}.png`;
      const fullPath = path.join(OUT, file);
      await page.screenshot({ path: fullPath, fullPage: false });
      const title = await page.title();
      notes.push({
        label: LABEL,
        viewport: vp.name,
        path: route.path,
        status,
        title,
        loadMs: Date.now() - started,
        file,
        consoleErrorCount: consoleErrors.length,
        consoleErrorsSample: consoleErrors.slice(0, 5),
        keyNetwork: network.slice(0, 20)
      });
      consoleErrors.length = 0;
      console.error(`shot ${file} (${status})`);
    }
    await context.close();
  }

  await browser.close();
  const notesPath = path.join(OUT, `${LABEL}-screenshot-notes.json`);
  fs.writeFileSync(notesPath, JSON.stringify({ base: BASE, label: LABEL, capturedAt: new Date().toISOString(), notes }, null, 2));
  console.log(JSON.stringify({ notesPath, count: notes.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
