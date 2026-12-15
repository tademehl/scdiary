#!/usr/bin/env node
/**
 * Read-only TTFB/size sampler for key routes.
 * Usage: node scripts/measure-perf.mjs --base https://www.tademehl.com --label prod --out ./perf.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:3000') || '').replace(/\/$/, '');
const LABEL = arg('label', 'run');
const OUT = arg('out', '');
const N = Number(arg('samples', '3')) || 3;

const ROUTES = [
  '/',
  '/bookshelf',
  '/corner',
  '/want',
  '/liquidity',
  '/ce',
  '/graph',
  '/graph/zh',
  '/eisenkind',
  '/cause',
  '/llms.txt',
  '/diary.txt',
  '/bookshelf-index.txt',
  '/sitemap.txt',
  '/api/entries',
  '/api/books',
  '/api/ce',
  '/api/graph'
];

async function sample(path) {
  const times = [];
  let bytes = 0;
  let status = 0;
  let contentType = '';
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    const res = await fetch(`${BASE}${path}`, {
      headers: { 'User-Agent': 'scdiary-perf/1.0', Accept: '*/*' },
      redirect: 'manual'
    });
    const buf = Buffer.from(await res.arrayBuffer());
    times.push(performance.now() - t0);
    bytes = buf.length;
    status = res.status;
    contentType = res.headers.get('content-type') || '';
  }
  times.sort((a, b) => a - b);
  return {
    path,
    status,
    contentType,
    bytes,
    minMs: Math.round(times[0]),
    medianMs: Math.round(times[Math.floor(times.length / 2)]),
    maxMs: Math.round(times[times.length - 1])
  };
}

const report = {
  label: LABEL,
  base: BASE,
  capturedAt: new Date().toISOString(),
  capturedAtAsiaShanghai: new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'medium'
  }).format(new Date()),
  samples: N,
  routes: []
};

for (const path of ROUTES) {
  report.routes.push(await sample(path));
  console.error(`${LABEL} ${path}`);
}

if (OUT) {
  const dir = path.dirname(OUT);
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report, null, 2));
