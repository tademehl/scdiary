#!/usr/bin/env node
/**
 * Read-only behavior baseline capture for tademehl.com / scdiary.
 * Writes JSON tables + content hashes (no private bodies) to an output directory.
 *
 * Usage:
 *   node scripts/capture-baseline.mjs --base http://127.0.0.1:3000 --out /path/to/out --label local
 *   node scripts/capture-baseline.mjs --base https://www.tademehl.com --out /path/to/out --label prod
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:3000') || '').replace(/\/$/, '');
const OUT = arg('out', path.join(process.cwd(), 'baseline-out'));
const LABEL = arg('label', 'run');

const PUBLIC_PAGES = [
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
  '/cause/admin',
  '/admin',
  '/edu',
  '/companyeducation',
  '/tademehl/eisenkind',
  '/tademehl/cause',
  '/robots.txt',
  '/llms.txt',
  '/sitemap.xml',
  '/sitemap.txt',
  '/sitemap',
  '/favicon.ico',
  '/favicon-16.png',
  '/favicon-32.png',
  '/favicon-48.png',
  '/apple-touch-icon.png',
  '/edu-episodes.json',
  '/googled4891fdbc939338a.html'
];

const MACHINE_ENDPOINTS = [
  '/diary.md',
  '/diary.txt',
  '/bookshelf.md',
  '/bookshelf.txt',
  '/bookshelf-index.txt',
  '/bookshelf-index.md',
  '/ce.md',
  '/ce.txt',
  '/graph.md',
  '/graph.txt',
  '/graph/zh.md',
  '/graph/zh.txt',
  '/want.md',
  '/want.txt',
  '/cause.md',
  '/cause.txt',
  '/eisenkind.md',
  '/eisenkind.txt',
  '/corner.md',
  '/corner.txt',
  '/liquidity.txt',
  '/liquidity.md',
  '/books.txt',
  '/api/books.txt',
  '/llms.txt',
  '/sitemap.txt'
];

const JSON_APIS = [
  '/api/entries',
  '/api/books',
  '/api/books/total-reading-time',
  '/api/ce',
  '/api/ce/categories',
  '/api/graph',
  '/api/liquidity',
  '/api/cause/graph',
  '/api/eisenkind/notes',
  '/api/corner/selfies'
];

const PROBE_404 = [
  '/supreme',
  '/entry/1',
  '/diary/does-not-exist.md',
  '/airsup',
  '/airsup20',
  '/.well-known/openai-apps-challenge',
  '/.well-known/mcp.json',
  '/feed.xml',
  '/openapi.json'
];

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function extractTitle(html) {
  const m = String(html).match(/<title[^>]*>([^<]*)<\/title>/i);
  return m ? m[1].trim() : null;
}

function extractMeta(html, name) {
  const re = new RegExp(
    `<meta[^>]*(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["'][^>]*>|<meta[^>]*content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["'][^>]*>`,
    'i'
  );
  const m = String(html).match(re);
  return m ? (m[1] || m[2] || null) : null;
}

function countMatches(hay, re) {
  const m = String(hay).match(re);
  return m ? m.length : 0;
}

async function fetchOne(pathname, opts = {}) {
  const url = `${BASE}${pathname}`;
  const headers = Object.assign(
    {
      'User-Agent':
        opts.ua ||
        'Mozilla/5.0 (compatible; scdiary-baseline/1.0; +https://www.tademehl.com)',
      Accept: opts.accept || '*/*'
    },
    opts.headers || {}
  );
  const t0 = performance.now();
  let res;
  try {
    res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      redirect: 'manual'
    });
  } catch (err) {
    return {
      path: pathname,
      error: String(err && err.message ? err.message : err),
      url
    };
  }
  const ttfbMs = Math.round(performance.now() - t0);
  const buf = Buffer.from(await res.arrayBuffer());
  const tTotalMs = Math.round(performance.now() - t0);
  const ct = res.headers.get('content-type') || '';
  const location = res.headers.get('location') || null;
  const text = buf.toString('utf8');
  const isHtml = ct.includes('text/html') || (text.trimStart().startsWith('<') && !ct.includes('json'));
  const isJson = ct.includes('json') || pathname.startsWith('/api/');
  let jsonSummary = null;
  if (isJson && buf.length && res.status < 400) {
    try {
      const data = JSON.parse(text);
      jsonSummary = summarizeJson(pathname, data);
    } catch {
      jsonSummary = { parseError: true };
    }
  }
  const machineCounts = summarizeMachineText(pathname, text, ct);
  return {
    path: pathname,
    url,
    status: res.status,
    ok: res.ok,
    redirect: location,
    contentType: ct,
    bytes: buf.length,
    sha256: sha256(buf),
    ttfbMs,
    totalMs: tTotalMs,
    title: isHtml ? extractTitle(text) : null,
    metaDescription: isHtml ? extractMeta(text, 'description') : null,
    ogTitle: isHtml ? extractMeta(text, 'og:title') : null,
    robotsMeta: isHtml ? extractMeta(text, 'robots') : null,
    htmlSignals: isHtml
      ? {
          entryArticles: countMatches(text, /class=["']entry["']/g),
          agentSourceBlocks: countMatches(text, /id=["'][^"']*-source["']/g),
          hasH1: /<h1[\s>]/i.test(text)
        }
      : null,
    jsonSummary,
    machineCounts,
    // Never store private bodies; store only a short public preview for tiny text files.
    preview:
      !isHtml &&
      !isJson &&
      buf.length < 4000 &&
      !/liquidity|admin|edu|supreme/i.test(pathname)
        ? text.slice(0, 240).replace(/\s+/g, ' ')
        : null
  };
}

function summarizeJson(pathname, data) {
  if (pathname === '/api/entries') {
    const arr = Array.isArray(data) ? data : data.entries || [];
    const ids = arr.map((e) => String(e.id || '')).filter(Boolean).sort();
    return {
      kind: 'entries',
      count: arr.length,
      idHash: sha256(Buffer.from(ids.join('\n'))),
      // lengths only — no content bodies
      contentCharTotal: arr.reduce((n, e) => n + String(e.content || '').length, 0),
      htmlCharTotal: arr.reduce((n, e) => n + String(e.html || '').length, 0)
    };
  }
  if (pathname === '/api/books' || pathname === '/api/books.txt') {
    const books = data.books || [];
    const connections = data.connections || [];
    return {
      kind: 'books',
      bookCount: books.length,
      connectionCount: connections.length,
      bookIdHash: sha256(
        Buffer.from(
          books
            .map((b) => String(b.id))
            .sort()
            .join('\n')
        )
      )
    };
  }
  if (pathname === '/api/books/total-reading-time') {
    return { kind: 'reading-time', keys: Object.keys(data || {}).sort() };
  }
  if (pathname === '/api/ce' || pathname === '/api/ce/categories') {
    const cats = data.categories || data || [];
    const videos = data.videos || [];
    const catList = Array.isArray(cats) ? cats : [];
    return {
      kind: 'ce',
      categoryCount: catList.length,
      videoCount: Array.isArray(videos)
        ? videos.length
        : catList.reduce((n, c) => n + ((c.videos && c.videos.length) || 0), 0)
    };
  }
  if (pathname === '/api/graph') {
    return {
      kind: 'graph',
      nodeCount: (data.nodes || []).length,
      edgeCount: (data.edges || []).length
    };
  }
  if (pathname === '/api/liquidity') {
    return {
      kind: 'liquidity',
      // counts/shapes only — no amounts or ledger bodies in baseline artifacts
      seriesPoints: Array.isArray(data.series) ? data.series.length : null,
      recurringCount: Array.isArray(data.recurring) ? data.recurring.length : null,
      pendingCount: Array.isArray(data.pending) ? data.pending.length : null,
      openLiabilities: Array.isArray(data.openLiabilities)
        ? data.openLiabilities.length
        : null,
      keys: Object.keys(data || {}).sort()
    };
  }
  if (pathname === '/api/cause/graph') {
    const g = data.graph || data || {};
    return {
      kind: 'cause',
      pointCount: (g.points || []).length,
      edgeCount: (g.edges || []).length
    };
  }
  if (pathname === '/api/eisenkind/notes') {
    return {
      kind: 'eisenkind',
      storyChars: String(data.story || '').length,
      hasStory: Boolean(data.story),
      keys: Object.keys(data || {}).sort()
    };
  }
  if (pathname === '/api/corner/selfies') {
    const selfies = data.selfies || [];
    const years = selfies
      .map((s) => s.year)
      .filter((y) => y != null)
      .sort((a, b) => a - b);
    return {
      kind: 'corner',
      count: selfies.length,
      years,
      yearHash: sha256(Buffer.from(years.join(',')))
    };
  }
  return {
    kind: 'unknown',
    keys: data && typeof data === 'object' ? Object.keys(data).sort() : [],
    isArray: Array.isArray(data),
    arrayLength: Array.isArray(data) ? data.length : null
  };
}

function summarizeMachineText(pathname, text, ct) {
  if (!ct.includes('text/plain') && !pathname.endsWith('.md') && !pathname.endsWith('.txt')) {
    return null;
  }
  const lines = String(text).split(/\r?\n/);
  const nonEmpty = lines.filter((l) => l.trim()).length;
  // For diary index: count entry-looking lines / headings without dumping bodies
  const headingCount = countMatches(text, /^#+ /gm);
  const urlCount = countMatches(text, /https?:\/\/\S+/g);
  return {
    lineCount: lines.length,
    nonEmptyLines: nonEmpty,
    charCount: text.length,
    headingCount,
    urlCount,
    bodySha256: sha256(Buffer.from(text))
  };
}

async function mapPool(items, concurrency, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return out;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const capturedAt = new Date().toISOString();
  const capturedAtShanghai = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'medium'
  }).format(new Date());

  console.error(`Capturing ${LABEL} against ${BASE} → ${OUT}`);

  const pageRows = await mapPool(PUBLIC_PAGES, 4, (p) => fetchOne(p));
  const machineRows = await mapPool(MACHINE_ENDPOINTS, 4, (p) => fetchOne(p));
  const apiRows = await mapPool(JSON_APIS, 3, (p) => fetchOne(p));
  const probeRows = await mapPool(PROBE_404, 3, (p) => fetchOne(p));

  // Auth boundary probes (no credentials): gated pages should show login/gate, not private bodies
  const authRows = await mapPool(
    ['/admin', '/edu', '/admin/bookshelf', '/admin/liquidity', '/admin/graph'],
    2,
    (p) => fetchOne(p)
  );

  // Redirect-follow sample for companyeducation
  const followed = await fetch(`${BASE}/companyeducation`, { redirect: 'follow' });
  const redirectFollow = {
    path: '/companyeducation',
    finalUrl: followed.url,
    finalStatus: followed.status
  };

  // OpenAI UA variant for liquidity + sitemap
  const openaiUa =
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
  const openaiRows = await mapPool(
    ['/liquidity', '/sitemap.xml', '/api/books'],
    2,
    (p) => fetchOne(p, { ua: openaiUa })
  );

  const report = {
    label: LABEL,
    base: BASE,
    capturedAt,
    capturedAtAsiaShanghai: capturedAtShanghai,
    gitHint: process.env.GIT_SHA || null,
    pages: pageRows,
    machine: machineRows,
    apis: apiRows,
    probes: probeRows,
    authBoundaries: authRows,
    redirectFollow,
    openaiVariants: openaiRows
  };

  const outFile = path.join(OUT, `${LABEL}-routes.json`);
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));

  // Compact CSV-like markdown table for humans
  const mdLines = [
    `# Baseline route table (${LABEL})`,
    '',
    `- Base: \`${BASE}\``,
    `- Captured: ${capturedAt} (UTC) / ${capturedAtShanghai} Asia/Shanghai`,
    '',
    '## Pages',
    '',
    '| Path | Status | Redirect | Bytes | SHA256 | Title | TTFB ms |',
    '|---|---:|---|---:|---|---|---:|'
  ];
  for (const r of pageRows) {
    mdLines.push(
      `| \`${r.path}\` | ${r.status ?? 'ERR'} | ${r.redirect || ''} | ${r.bytes ?? ''} | \`${(r.sha256 || '').slice(0, 12)}\` | ${(r.title || '').replace(/\|/g, '/')} | ${r.ttfbMs ?? ''} |`
    );
  }
  mdLines.push('', '## Machine-readable', '', '| Path | Status | Type | Bytes | SHA256 | Chars | Headings |', '|---|---:|---|---:|---|---:|---:|');
  for (const r of machineRows) {
    mdLines.push(
      `| \`${r.path}\` | ${r.status ?? 'ERR'} | ${r.contentType || ''} | ${r.bytes ?? ''} | \`${(r.sha256 || '').slice(0, 12)}\` | ${r.machineCounts?.charCount ?? ''} | ${r.machineCounts?.headingCount ?? ''} |`
    );
  }
  mdLines.push('', '## JSON APIs (counts only)', '', '| Path | Status | Bytes | Summary |', '|---|---:|---:|---|');
  for (const r of apiRows) {
    mdLines.push(
      `| \`${r.path}\` | ${r.status ?? 'ERR'} | ${r.bytes ?? ''} | \`${JSON.stringify(r.jsonSummary || {}).replace(/\|/g, '/')}\` |`
    );
  }
  mdLines.push('', '## Probes', '', '| Path | Status | Redirect | Bytes |', '|---|---:|---|---:|');
  for (const r of probeRows) {
    mdLines.push(`| \`${r.path}\` | ${r.status ?? 'ERR'} | ${r.redirect || ''} | ${r.bytes ?? ''} |`);
  }

  fs.writeFileSync(path.join(OUT, `${LABEL}-routes.md`), mdLines.join('\n') + '\n');
  console.error(`Wrote ${outFile}`);
  console.log(JSON.stringify({ outFile, pages: pageRows.length, machine: machineRows.length, apis: apiRows.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
