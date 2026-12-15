// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Proof guards for dead / unused surfaces.
 * Fail if someone re-wires removed deps or accidental goals usage without intent.
 */

const ROOT = path.join(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function listJs(dirRel) {
  const abs = path.join(ROOT, dirRel);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  for (const name of fs.readdirSync(abs)) {
    const full = path.join(abs, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      for (const nested of listJs(path.join(dirRel, name))) out.push(nested);
    } else if (name.endsWith('.js')) {
      out.push(path.join(dirRel, name));
    }
  }
  return out;
}

test.describe('dead-code guards', () => {
  test('no runtime file requires unused pg package', () => {
    const files = [
      ...listJs('server'),
      ...listJs('scripts').filter((f) => f.endsWith('.js') || f.endsWith('.mjs')),
      'server/server.js'
    ];
    const hits = [];
    for (const rel of new Set(files)) {
      if (!fs.existsSync(path.join(ROOT, rel))) continue;
      const src = read(rel);
      if (/require\(['"]pg['"]\)|from ['"]pg['"]/.test(src)) hits.push(rel);
    }
    expect(hits, 'pg should stay uninstalled until a route needs it').toEqual([]);
  });

  test('route modules do not import goals helpers', () => {
    for (const rel of ['server/server.js', 'server/routes/diary.js', 'server/routes/admin.js', 'server/routes/machine.js']) {
      const src = read(rel);
      expect(src).not.toMatch(/\bgetGoals\b|\bcreateGoal\b|\bupdateGoal\b|\bdeleteGoal\b/);
    }
  });

  test('corner route hardcodes goals: []', () => {
    expect(read('server/server.js')).toMatch(/goals:\s*\[\s*\]/);
  });

  test('bookshelf.js does not set invalid zoomMin/zoomMax interaction options', () => {
    const src = read('public/js/bookshelf.js');
    expect(src).not.toMatch(/zoomMin\s*:/);
    expect(src).not.toMatch(/zoomMax\s*:/);
    expect(src).toMatch(/zoomView:\s*true/);
  });

  test('/supreme remains absent from Express mounts', () => {
    expect(read('server/server.js')).not.toMatch(/supreme/i);
    expect(fs.existsSync(path.join(ROOT, 'server/routes/supreme.js'))).toBe(false);
  });
});
