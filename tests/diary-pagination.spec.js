const { test, expect } = require('@playwright/test');
const { createDiaryReader, decodeCursor } = require('../server/db/diary-reader');
const { sendArchive } = require('../server/utils/diary-response');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const path = require('node:path');

function sample(size) {
  return Array.from({ length: size }, (_, i) => ({
    id: String(1800000000000 - i),
    timestamp: new Date(1800000000000 - Math.floor(i / 3) * 1000).toISOString(),
    content: 'Synthetic entry ' + i
  }));
}

function fixture(rows) {
  let clock = 0;
  const state = { reads: 0, fail: false, tick() { clock += 61000; } };
  const client = {
    from(table) {
      expect(table).toBe('entries');
      let take, time, id;
      const order = [];
      return {
        select() { return this; },
        order(field, options) { order.push([field, options.ascending]); return this; },
        limit(size) { take = size; return this; },
        or(filter) {
          const match = /^timestamp\.lt\.([^,]+),and\(timestamp\.eq\.\1,id\.lt\.(\d+)\)$/.exec(filter);
          if (!match) throw Error('Invalid keyset expression');
          [, time, id] = match;
          return this;
        },
        then(resolve, reject) {
          state.reads++;
          if (state.fail) return resolve({ error: new Error('offline') });
          if (take !== 101 || JSON.stringify(order) !== '[["timestamp",false],["id",false]]') {
            return reject(Error('Unbounded or unstable query'));
          }
          const data = rows.filter(r => !time || r.timestamp < time ||
            (r.timestamp === time && r.id < id)).slice(0, take);
          resolve({ data });
        }
      };
    }
  };
  state.reader = createDiaryReader(client, r => r, () => [], () => clock);
  return state;
}

test('complete archive over the row limit, including timestamp ties and concurrent posts', async () => {
  const rows = sample(1251);
  const { reader } = fixture(rows);
  const expected = rows.map(r => r.id);
  const first = await reader.page();
  expect(first.entries.length).toBe(100);
  rows.unshift({ ...rows[0], timestamp: '2030-01-01T00:00:00Z', id: '1900000000000' });
  const ids = first.entries.map(r => r.id);
  let token = first.next;
  while (token) {
    const batch = await reader.page(decodeCursor(token));
    ids.push(...batch.entries.map(r => r.id));
    token = batch.next;
  }
  expect(ids).toEqual(expected);
  reader.clear();
  expect((await reader.all()).map(r => r.id)).toEqual(rows.map(r => r.id));
});

test('cache coalesces requests, expires, refreshes and retries without caching errors', async () => {
  const db = fixture(sample(100));
  const [p] = await Promise.all([db.reader.page(), db.reader.page()]);
  expect(p.next).toBeNull();
  expect(db.reads).toBe(1);
  await db.reader.all(true);
  expect(db.reads).toBe(2);
  db.tick();
  db.fail = true;
  await expect(db.reader.page()).rejects.toThrow();
  db.fail = false;
  await db.reader.page();
  expect(db.reads).toBe(4);
  expect(decodeCursor('invalid')).toBeNull();
  expect(decodeCursor(Buffer.from(JSON.stringify(['2026-12-10T12:00:00Z', '1),id.not.is.null'])).toString('base64url'))).toBeNull();
});

test('large UTF-8 archive is delivered losslessly in bounded chunks', async () => {
  const chunks = [];
  const sink = new Writable({ write(c, _, done) { chunks.push(c); done(); } });
  const body = '汉字abc'.repeat(540000);
  const done = once(sink, 'finish');
  sendArchive(sink, body);
  await done;
  expect(chunks.length).toBeGreaterThan(1);
  expect(Buffer.concat(chunks).toString() === body).toBe(true);
});

test('infinite scrolling appends exactly once, then stops', async ({ page }) => {
  const html = (label, next) => '<main><div class="entries"><article class="entry" style="height:3000px">' +
    label + '</article></div>' + (next ? '<a id="older-entries" href="/?before=' + next + '">Older entries</a>' : '') + '</main>';
  let requests = 0;
  await page.route('http://diary.test/**', route => {
    const cursor = new URL(route.request().url()).searchParams.get('before');
    if (cursor) requests++;
    return route.fulfill({ contentType: 'text/html', body: cursor ? html(cursor) : html('first', 'second') });
  });
  await page.goto('http://diary.test/');
  await page.addScriptTag({ path: path.join(__dirname, '../public/js/diary-scroll.js') });
  await expect(page.locator('.entry')).toHaveText(['first', 'second']);
  await expect(page.locator('#older-entries')).toHaveCount(0);
  expect(requests).toBe(1);
});
