// @ts-check
const crypto = require('node:crypto');
const fingerprints = require('../fixtures/baseline-fingerprints.json');

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function isProdTarget(baseURL) {
  if (process.env.VERIFY_PROD === '1' || process.env.VERIFY_PROD === 'true') return true;
  const base = String(baseURL || process.env.BASE_URL || '');
  return /tademehl\.com/i.test(base);
}

function entryIdHash(entries) {
  const ids = (entries || [])
    .map((e) => String(e.id || ''))
    .filter(Boolean)
    .sort();
  return sha256(ids.join('\n'));
}

function bookIdHash(books) {
  const ids = (books || [])
    .map((b) => String(b.id || ''))
    .filter(Boolean)
    .sort();
  return sha256(ids.join('\n'));
}

function cornerYearHash(selfies) {
  const years = (selfies || [])
    .map((s) => s.year)
    .filter((y) => y != null)
    .sort((a, b) => a - b);
  return sha256(years.join(','));
}

function countNestedCeVideos(cePayload) {
  const cats = cePayload.categories || (Array.isArray(cePayload) ? cePayload : []);
  if (!Array.isArray(cats)) return 0;
  return cats.reduce((n, c) => n + ((c.videos && c.videos.length) || 0), 0);
}

function parseDiaryEntryCount(diaryText) {
  const m = String(diaryText).match(/Entry count:\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

function parseBookshelfIndexTotal(text) {
  const m = String(text).match(/Total books:\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

module.exports = {
  fingerprints,
  sha256,
  isProdTarget,
  entryIdHash,
  bookIdHash,
  cornerYearHash,
  countNestedCeVideos,
  parseDiaryEntryCount,
  parseBookshelfIndexTotal
};
