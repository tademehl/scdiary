const PAGE_SIZE = 100;
const MAX_PAGES = 32;
const MAX_BYTES = 12 * 1024 * 1024;

function cursorFor(row) {
  // Keep the database timestamp verbatim, including sub-millisecond precision.
  return Buffer.from(JSON.stringify([row.timestamp, row.id])).toString('base64url');
}

function decodeCursor(token) {
  if (typeof token !== 'string' || token.length > 256 || !/^[\w-]+$/.test(token)) return null;
  try {
    const [timestamp, id] = JSON.parse(Buffer.from(token, 'base64url').toString());
    // These values enter a PostgREST logic expression. Accept no filter operators.
    if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id) ||
        typeof timestamp !== 'string' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(timestamp) ||
        !Number.isFinite(Date.parse(timestamp))) return null;
    const cursor = { timestamp, id };
    return cursorFor(cursor) === token ? cursor : null;
  } catch {
    return null;
  }
}

function createDiaryReader(client, render, readLocal, now = Date.now) {
  // One small cache per warm instance. Coalesce concurrent requests, but never
  // reuse failures or let a read in flight repopulate the cache after a write.
  const pages = new Map();
  let bytes = 0;
  function evict(key) {
    bytes -= pages.get(key).size;
    pages.delete(key);
  }

  async function load(cursor) {
    let rows;
    if (client) {
      let query = client.from('entries')
        .select('id,timestamp,content,created_at')
        .order('timestamp', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_SIZE + 1);
      if (cursor) {
        const { timestamp, id } = cursor;
        query = query.or('timestamp.lt.' + timestamp + ',and(timestamp.eq.' + timestamp + ',id.lt.' + id + ')');
      }
      const { data, error } = await query;
      if (error || !data) throw new Error('Diary page unavailable');
      rows = data;
      // Only legacy HTML-only posts need the stored copy of rendered Markdown.
      const legacy = rows.slice(0, PAGE_SIZE).filter(row => !row.content);
      if (legacy.length) {
        const result = await client.from('entries').select('id,html').in('id', legacy.map(row => row.id));
        if (result.error || result.data.length !== legacy.length) throw new Error('Missing diary HTML');
        const byId = new Map(result.data.map(row => [row.id, row.html]));
        for (const row of legacy) row.html = byId.get(row.id);
      }
    } else {
      const local = readLocal();
      const start = cursor ? local.findIndex(row => String(row.id) === cursor.id) + 1 : 0;
      rows = cursor && start === 0 ? [] : local.slice(start, start + PAGE_SIZE + 1);
    }
    const entries = rows.slice(0, PAGE_SIZE).map(render);
    const next = rows.length > PAGE_SIZE ? cursorFor(entries.at(-1)) : null;
    if (next && !decodeCursor(next)) throw new Error('Unsupported diary cursor');
    return { entries, next };
  }

  function page(cursor = null, fresh = false) {
    if (fresh || !client) return load(cursor);
    const key = cursor ? cursorFor(cursor) : '';
    const previous = pages.get(key);
    if (previous && previous.until > now()) return previous.promise;
    if (previous) evict(key);
    const slot = { size: 0, until: now() + (cursor ? 60000 : 15000) };
    slot.promise = load(cursor).then(result => {
      if (pages.get(key) === slot) {
        slot.size = Buffer.byteLength(JSON.stringify(result));
        bytes += slot.size;
        while (bytes > MAX_BYTES) evict(pages.keys().next().value);
      }
      return result;
    }).catch(error => {
      if (pages.get(key) === slot) evict(key);
      throw error;
    });
    pages.set(key, slot);
    if (pages.size > MAX_PAGES) evict(pages.keys().next().value);
    return slot.promise;
  }

  async function all(fresh = false) {
    const entries = [];
    let cursor = null;
    const seen = new Set();
    do {
      const batch = await page(cursor, fresh);
      entries.push(...batch.entries);
      if (seen.has(batch.next)) throw new Error('Repeated diary cursor');
      seen.add(batch.next);
      cursor = batch.next && decodeCursor(batch.next);
    } while (cursor);
    return entries;
  }

  async function one(id) {
    if (!client) return readLocal().find(item => String(item.id) === id);
    const { data, error } = await client.from('entries').select('id,timestamp,content')
      .eq('id', id).maybeSingle();
    if (error) throw new Error('Diary entry unavailable');
    return data;
  }

  return { page, all, one, clear() { pages.clear(); bytes = 0; } };
}

module.exports = { createDiaryReader, decodeCursor };
