const SITE_URL = 'https://www.tademehl.com';

function line(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function block(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim();
}

function formatBookDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  const readable = d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC'
  });
  return `${readable} (${String(dateStr).slice(0, 10)})`;
}

function formatEntryDate(timestamp) {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return String(timestamp || '');
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC'
  });
}

function bookReadDates(book) {
  const dates = [book.date_read, ...((book.rereads || []).map((r) => r.date_read))]
    .filter(Boolean)
    .sort((a, b) => new Date(a) - new Date(b));
  return dates;
}

function booksWithRereadsSorted(books, rereads) {
  const rereadsByBook = {};
  for (const r of rereads || []) {
    if (!rereadsByBook[r.book_id]) rereadsByBook[r.book_id] = [];
    rereadsByBook[r.book_id].push({ date_read: r.date_read });
  }

  const withRereads = (books || []).map((book) => ({
    ...book,
    rereads: rereadsByBook[book.id] || book.rereads || []
  }));

  withRereads.sort((a, b) => {
    const dateCmp = String(b.date_read || '').localeCompare(String(a.date_read || ''));
    if (dateCmp) return dateCmp;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });

  return withRereads;
}

function bookIndexDates(book) {
  const dates = bookReadDates(book)
    .map((value) => String(value).slice(0, 10))
    .filter(Boolean);
  return dates.join(', ') || 'unknown';
}

function bookshelfTitleLines(books) {
  return (books || []).map((book, index) => {
    const title = line(book.title) || 'Untitled';
    const author = line(book.author) || 'Unknown';
    return `${index + 1}. ${title} — ${author} — ${bookIndexDates(book)}`;
  });
}

function bookshelfHtmlTitles(books, rereads) {
  return bookshelfTitleLines(booksWithRereadsSorted(books, rereads)).map((text, index) => ({
    number: index + 1,
    line: text
  }));
}

function renderBookshelfIndex(books, rereads) {
  const withRereads = booksWithRereadsSorted(books, rereads);
  return [
    'Bookshelf titles',
    '',
    'Plain numbered list of every book title on the bookshelf of Tade Mehl.',
    'Read this URL for book titles. The /bookshelf HTML page does not list titles without JavaScript.',
    '',
    `Total books: ${withRereads.length}`,
    '',
    'Each line is: number. Title — Author — date read',
    '',
    ...bookshelfTitleLines(withRereads),
    '',
    `Full bookshelf text: ${SITE_URL}/bookshelf.txt`,
    ''
  ].join('\n');
}

function renderBookSection(book) {
  const dates = bookReadDates(book);
  const lines = [
    `## ${line(book.title) || 'Untitled'}`,
    '',
    `- Author: ${line(book.author) || 'Unknown'}`,
    `- Date read: ${formatBookDate(book.date_read) || 'unknown'}`,
    `- Reading dates: ${dates.map(formatBookDate).join('; ') || 'unknown'}`,
    `- Id: ${book.id}`,
    `- Markdown: ${SITE_URL}/bookshelf/${encodeURIComponent(book.id)}.md`
  ];
  if (book.category) lines.push(`- Category: ${line(book.category)}`);
  if (book.audio_duration_minutes) {
    lines.push(`- Audio duration minutes: ${book.audio_duration_minutes}`);
  }
  const about = book.research_profile && typeof book.research_profile.about === 'string'
    ? book.research_profile.about.trim()
    : '';
  if (about) {
    lines.push('', about);
  }
  lines.push('');
  return lines.join('\n');
}

function renderBookshelfMarkdown(books, rereads, connections) {
  const withRereads = booksWithRereadsSorted(books, rereads);

  const byId = new Map(withRereads.map((book) => [book.id, book]));
  const parts = [
    '# Bookshelf',
    '',
    'Books read by Tade Mehl. Generated from the same live bookshelf data as /bookshelf.',
    'The numbered list below is every book title. Read /bookshelf-index.txt for this list alone.',
    '',
    `Total books: ${withRereads.length}`,
    '',
    'Book titles',
    '',
    ...bookshelfTitleLines(withRereads),
    '',
    'Full records follow.',
    ''
  ];

  for (const book of withRereads) {
    parts.push(renderBookSection(book));
  }

  if (connections && connections.length) {
    parts.push('## Connections', '');
    for (const conn of connections) {
      const from = byId.get(conn.from_book_id);
      const to = byId.get(conn.to_book_id);
      const fromTitle = from ? line(from.title) : conn.from_book_id;
      const toTitle = to ? line(to.title) : conn.to_book_id;
      const reason = conn.reason ? ` — ${line(conn.reason)}` : '';
      parts.push(`- ${fromTitle} ↔ ${toTitle}${reason}`);
    }
    parts.push('');
  }

  return parts.join('\n');
}

function renderBookMarkdown(book, rereads, connections, books) {
  const withRereads = {
    ...book,
    rereads: (rereads || [])
      .filter((r) => r.book_id === book.id)
      .map((r) => ({ date_read: r.date_read }))
  };
  const byId = new Map((books || []).map((item) => [item.id, item]));
  const related = (connections || []).filter(
    (conn) => conn.from_book_id === book.id || conn.to_book_id === book.id
  );

  const parts = [
    '# Book',
    '',
    `- Bookshelf: ${SITE_URL}/bookshelf.md`,
    '',
    renderBookSection(withRereads)
  ];

  if (related.length) {
    parts.push('## Connections', '');
    for (const conn of related) {
      const otherId = conn.from_book_id === book.id ? conn.to_book_id : conn.from_book_id;
      const other = byId.get(otherId);
      const otherTitle = other ? line(other.title) : otherId;
      const reason = conn.reason ? ` — ${line(conn.reason)}` : '';
      parts.push(`- ${otherTitle}${reason}`);
      parts.push(`  ${SITE_URL}/bookshelf/${encodeURIComponent(otherId)}.md`);
    }
    parts.push('');
  }

  return parts.join('\n');
}

function renderDiaryMarkdown(entries) {
  const list = entries || [];
  const parts = [
    '# Diary',
    '',
    'Public diary entries of Tade Mehl, newest first. Generated from the same live entries as the homepage.',
    '',
    `Entry count: ${list.length}`,
    '',
    'Each entry is also available on its own Markdown URL.',
    ''
  ];

  for (const entry of list) {
    const id = String(entry.id);
    parts.push(`## ${formatEntryDate(entry.timestamp)}`);
    parts.push('');
    parts.push(`- Id: ${id}`);
    parts.push(`- Timestamp: ${entry.timestamp || ''}`);
    parts.push(`- Markdown: ${SITE_URL}/diary/${encodeURIComponent(id)}.md`);
    parts.push('');
    parts.push(block(entry.content));
    parts.push('');
  }

  return parts.join('\n');
}

function renderDiaryEntryMarkdown(entry) {
  const id = String(entry.id);
  return [
    '# Diary entry',
    '',
    `- Id: ${id}`,
    `- Date: ${formatEntryDate(entry.timestamp)}`,
    `- Timestamp: ${entry.timestamp || ''}`,
    `- Index: ${SITE_URL}/diary.md`,
    '',
    block(entry.content),
    ''
  ].join('\n');
}

function renderCeMarkdown(categories) {
  const parts = [
    '# Company education',
    '',
    'Videos curated by Tade Mehl. Generated from the same live data as /ce.',
    ''
  ];
  for (const category of categories || []) {
    parts.push(`## ${line(category.name) || 'Category'}`, '');
    for (const video of category.videos || []) {
      const title = line(video.custom_title) || video.youtube_video_id || 'Video';
      parts.push(`- ${title}: ${video.youtube_url || ''}`);
    }
    parts.push('');
  }
  return parts.join('\n');
}

function renderGraphMarkdown(nodes, edges, lang) {
  const zh = lang === 'zh';
  const byId = new Map((nodes || []).map((node) => [node.id, node]));
  const parts = [
    zh ? '# 图谱' : '# Graph',
    '',
    zh
      ? 'Tade Mehl 的硬件引荐图谱。内容来自与 /graph/zh 相同的实时数据。'
      : 'People introduction graph of Tade Mehl. Generated from the same live data as /graph.',
    '',
    `People: ${(nodes || []).length}`,
    ''
  ];

  for (const node of nodes || []) {
    const name = zh ? (node.name_zh || node.name) : node.name;
    const description = zh ? (node.description_zh || node.description) : node.description;
    parts.push(`## ${line(name) || node.id}`, '');
    if (description) parts.push(block(description), '');
    if (node.photo_url) parts.push(`- Photo: ${node.photo_url}`);
    parts.push(`- Id: ${node.id}`, '');
  }

  if (edges && edges.length) {
    parts.push(zh ? '## 引荐' : '## Introductions', '');
    for (const edge of edges) {
      const from = byId.get(edge.from_id);
      const to = byId.get(edge.to_id);
      const fromName = from ? line(zh ? (from.name_zh || from.name) : from.name) : edge.from_id;
      const toName = to ? line(zh ? (to.name_zh || to.name) : to.name) : edge.to_id;
      parts.push(`- ${fromName} → ${toName}`);
    }
    parts.push('');
  }

  return parts.join('\n');
}

function renderWantMarkdown() {
  return [
    '# Want',
    '',
    'Requirements tree from /want. The same statements the page script uses.',
    '',
    '- i want to build a humanoid that i want (tade)',
    '  - it needs to be designed and care to spread optimism, confidence and love (tade)',
    '  - it can do all human motion needed to be useful and help with any given task (tade)',
    '  - every person, at every age, can teach the machine their own unique skills (tade)',
    '  - i, creative individuals and families can buy it for 11,000€ VAT included (tade)',
    ''
  ].join('\n');
}

function renderCauseMarkdown(graph) {
  const points = (graph && graph.points) || [];
  const edges = (graph && graph.edges) || [];
  const byId = new Map(points.map((point) => [point.id, point]));
  const parts = [
    '# Cause',
    '',
    'Cause-and-effect map. Generated from the same live data as /cause.',
    '',
    `Points: ${points.length}`,
    `Edges: ${edges.length}`,
    ''
  ];

  for (const point of points) {
    parts.push(`## ${line(point.title) || point.id}`, '');
    if (point.description) parts.push(block(point.description), '');
    if (point.condition) parts.push(`- Condition: ${line(point.condition)}`);
    parts.push(`- Id: ${point.id}`, '');
  }

  if (edges.length) {
    parts.push('## Edges', '');
    for (const edge of edges) {
      const from = byId.get(edge.fromId);
      const to = byId.get(edge.toId);
      const fromTitle = from ? line(from.title) : edge.fromId;
      const toTitle = to ? line(to.title) : edge.toId;
      const unlock = edge.unlockCondition ? ` (${line(edge.unlockCondition)})` : '';
      parts.push(`- ${fromTitle} → ${toTitle}${unlock}`);
    }
    parts.push('');
  }

  return parts.join('\n');
}

function renderEisenkindMarkdown(notes) {
  const story = block(notes && notes.story);
  return [
    '# Eisenkind',
    '',
    '“love is the answer”',
    '',
    'I want a world where people are happy.',
    '',
    'I believe humanoid robots will inevitably be someday in every home. They will influence us.',
    '',
    'So it is the duty of humanity to make them spread love. To make them joyfull. To make us happy.',
    '',
    'This company tries to contribute as much as possible to the progress of humanoid robots to force that humanoids are a big event of spreading love.',
    '',
    'obsessive focus on user experience as the core innovation',
    '',
    '## Story',
    '',
    story || '(no story yet)',
    ''
  ].join('\n');
}

function renderCornerMarkdown(selfies) {
  const list = (selfies || []).filter((item) => item && item.image_url);
  const parts = [
    '# Corner',
    '',
    'Selfie wall, ages 0 to 99. Generated from the same live photos as /corner.',
    '',
    `Photos: ${list.length}`,
    ''
  ];
  for (const selfie of list) {
    parts.push(`- Year ${selfie.year}: ${selfie.image_url}`);
  }
  parts.push('');
  return parts.join('\n');
}

function renderSitemapText() {
  const paths = [
    '/',
    '/llms.txt',
    '/diary.txt',
    '/bookshelf-index.txt',
    '/bookshelf.txt',
    '/sitemap.txt',
    '/ce.txt',
    '/graph.txt',
    '/graph/zh.txt',
    '/want.txt',
    '/cause.txt',
    '/eisenkind.txt',
    '/corner.txt',
    '/liquidity.txt',
    '/books.txt'
  ];
  return [
    ...paths.map((path) => (path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`)),
    ''
  ].join('\n');
}

function renderLlmsTxt() {
  return [
    '# tademehl.com',
    '',
    'Personal site of Tade Mehl. Notes on robotics, startups, and building things people love.',
    '',
    '## Read these plain-text URLs',
    '',
    'ChatGPT should open the URLs below. They return text/plain.',
    'Do not use the /bookshelf HTML page for book titles. That page loads titles with JavaScript and looks empty without it.',
    'To list every book title, open the bookshelf index.',
    '',
    `- Diary (all public entries): ${SITE_URL}/diary.txt`,
    `- Diary (same document): ${SITE_URL}/diary.md`,
    `- Diary entry: ${SITE_URL}/diary/<id>.txt`,
    `- Bookshelf titles (numbered list of every book, with author and date): ${SITE_URL}/bookshelf-index.txt`,
    `- Bookshelf (all books, titles first, then full records): ${SITE_URL}/bookshelf.txt`,
    `- Bookshelf (same document): ${SITE_URL}/bookshelf.md`,
    `- Sitemap (plain URL list; use this sitemap): ${SITE_URL}/sitemap.txt`,
    '',
    '## Other plain-text copies',
    '',
    `- Book: ${SITE_URL}/bookshelf/<id>.txt`,
    `- Books data (plain text): ${SITE_URL}/books.txt`,
    `- Books data (same document): ${SITE_URL}/api/books.txt`,
    `- Company education: ${SITE_URL}/ce.txt`,
    `- Company education (same document): ${SITE_URL}/ce.md`,
    `- Graph: ${SITE_URL}/graph.txt`,
    `- Graph (same document): ${SITE_URL}/graph.md`,
    `- Graph, Chinese: ${SITE_URL}/graph/zh.txt`,
    `- Graph, Chinese (same document): ${SITE_URL}/graph/zh.md`,
    `- Want: ${SITE_URL}/want.txt`,
    `- Want (same document): ${SITE_URL}/want.md`,
    `- Cause: ${SITE_URL}/cause.txt`,
    `- Cause (same document): ${SITE_URL}/cause.md`,
    `- Eisenkind: ${SITE_URL}/eisenkind.txt`,
    `- Eisenkind (same document): ${SITE_URL}/eisenkind.md`,
    `- Corner: ${SITE_URL}/corner.txt`,
    `- Corner (same document): ${SITE_URL}/corner.md`,
    `- Liquidity (plain text): ${SITE_URL}/liquidity.txt`,
    `- Sitemap XML: ${SITE_URL}/sitemap.xml`,
    '',
    '/edu and /admin are private.',
    '',
    '## Contact',
    '',
    'A Tade Mehl production · tademehl@gmail.com',
    ''
  ].join('\n');
}

module.exports = {
  renderBookshelfMarkdown,
  renderBookshelfIndex,
  bookshelfHtmlTitles,
  renderBookMarkdown,
  renderDiaryMarkdown,
  renderDiaryEntryMarkdown,
  renderCeMarkdown,
  renderGraphMarkdown,
  renderWantMarkdown,
  renderCauseMarkdown,
  renderEisenkindMarkdown,
  renderCornerMarkdown,
  renderSitemapText,
  renderLlmsTxt
};
