const { Readable } = require('node:stream');

// Keep the complete public feeds, even past the buffered function response limit.
// Finish reading the database before sending headers so errors cannot masquerade
// as short, successful archives. Split bytes, never UTF-16 surrogate pairs.
function sendArchive(res, body) {
  if (Buffer.byteLength(body) < 4 * 1024 * 1024) return res.send(body);
  const bytes = Buffer.from(body);
  function* chunks() {
    const size = 64 * 1024;
    for (let start = 0; start < bytes.length; start += size) {
      yield bytes.subarray(start, start + size);
    }
  }
  const stream = Readable.from(chunks(), { objectMode: false });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

module.exports = { sendArchive };
