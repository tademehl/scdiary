const express = require('express');
const router = express.Router();
const {
  getEntries,
  getDiaryEntry,
  getBooks,
  getBookConnections,
  getAllBookRereads,
  getCeData,
  getPeopleGraph,
  getCauseGraph,
  getEisenkindNotes,
  getCornerSelfies
} = require('../db/supabase');
const machine = require('../utils/machine-readable');
const { sendArchive } = require('../utils/diary-response');
const { isOpenAiFetcher } = require('../utils/liquidity-fetch');
const { loadLiquidityGraph } = require('../utils/liquidity-graph');
const { buildLiquidityFetchView, emptyPayload, toPlainText } = require('../utils/liquidity-fetch');

function setMachineHeaders(res, contentType) {
  // ChatGPT's fetcher rejects text/markdown as an unsupported content type.
  // The body stays Markdown; text/plain is the type its reader accepts.
  res.set('Content-Type', contentType);
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.set('CDN-Cache-Control', 'no-store');
  res.set('Vercel-CDN-Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', 'inline');
}

function sendMarkdown(res, body, status = 200) {
  res.status(status);
  setMachineHeaders(res, 'text/plain; charset=utf-8');
  res.send(body);
}

function sendText(res, body, status = 200) {
  res.status(status);
  setMachineHeaders(res, 'text/plain; charset=utf-8');
  res.send(body);
}

async function loadBooksWithRelations() {
  const [books, connections, rereads] = await Promise.all([
    getBooks(),
    getBookConnections(),
    getAllBookRereads()
  ]);
  return { books, connections, rereads };
}

async function sendBookshelf(req, res) {
  try {
    const { books, connections, rereads } = await loadBooksWithRelations();
    sendMarkdown(res, machine.renderBookshelfMarkdown(books, rereads, connections));
  } catch (error) {
    console.error('Error rendering bookshelf markdown:', error);
    sendMarkdown(res, '# Bookshelf\n\nFailed to load books.\n', 500);
  }
}

async function sendBook(req, res) {
  try {
    const { books, connections, rereads } = await loadBooksWithRelations();
    const book = books.find((item) => String(item.id) === String(req.params.id));
    if (!book) {
      return sendMarkdown(res, '# Not found\n\nNo public book with that id.\n', 404);
    }
    sendMarkdown(res, machine.renderBookMarkdown(book, rereads, connections, books));
  } catch (error) {
    console.error('Error rendering book markdown:', error);
    sendMarkdown(res, '# Book\n\nFailed to load book.\n', 500);
  }
}

async function sendDiary(req, res) {
  try {
    const entries = await getEntries();
    setMachineHeaders(res, 'text/plain; charset=utf-8');
    sendArchive(res, machine.renderDiaryMarkdown(entries));
  } catch (error) {
    console.error('Error rendering diary markdown:', error);
    sendMarkdown(res, '# Diary\n\nFailed to load diary entries.\n', 500);
  }
}

async function sendDiaryEntry(req, res) {
  try {
    const entry = await getDiaryEntry(String(req.params.id));
    if (!entry) {
      return sendMarkdown(res, '# Not found\n\nNo public diary entry with that id.\n', 404);
    }
    sendMarkdown(res, machine.renderDiaryEntryMarkdown(entry));
  } catch (error) {
    console.error('Error rendering diary entry markdown:', error);
    sendMarkdown(res, '# Diary entry\n\nFailed to load diary entry.\n', 500);
  }
}

async function sendCe(req, res) {
  try {
    const categories = await getCeData();
    sendMarkdown(res, machine.renderCeMarkdown(categories));
  } catch (error) {
    console.error('Error rendering CE markdown:', error);
    sendMarkdown(res, '# Company education\n\nFailed to load videos.\n', 500);
  }
}

async function sendGraph(req, res) {
  try {
    const { nodes, edges } = await getPeopleGraph();
    const lang = req.path === '/graph/zh.md' || req.path === '/graph/zh.txt' ? 'zh' : 'en';
    sendMarkdown(res, machine.renderGraphMarkdown(nodes, edges, lang));
  } catch (error) {
    console.error('Error rendering graph markdown:', error);
    sendMarkdown(res, '# Graph\n\nFailed to load graph.\n', 500);
  }
}

async function sendCause(req, res) {
  try {
    const graph = await getCauseGraph();
    sendMarkdown(res, machine.renderCauseMarkdown(graph));
  } catch (error) {
    console.error('Error rendering cause markdown:', error);
    sendMarkdown(res, '# Cause\n\nFailed to load cause map.\n', 500);
  }
}

async function sendEisenkind(req, res) {
  try {
    const notes = await getEisenkindNotes();
    sendMarkdown(res, machine.renderEisenkindMarkdown(notes));
  } catch (error) {
    console.error('Error rendering eisenkind markdown:', error);
    sendMarkdown(res, '# Eisenkind\n\nFailed to load story.\n', 500);
  }
}

async function sendCorner(req, res) {
  try {
    const selfies = await getCornerSelfies();
    sendMarkdown(res, machine.renderCornerMarkdown(selfies));
  } catch (error) {
    console.error('Error rendering corner markdown:', error);
    sendMarkdown(res, '# Corner\n\nFailed to load photos.\n', 500);
  }
}

async function sendLiquidityText(req, res) {
  try {
    const graph = await loadLiquidityGraph();
    const payload = {
      success: true,
      series: graph.series,
      recurring: graph.recurring,
      runway: graph.runway,
      entries: graph.entries,
      pending: graph.pending,
      openLiabilities: graph.openLiabilities
    };
    sendText(res, toPlainText(buildLiquidityFetchView(payload)));
  } catch (error) {
    console.error('Error rendering liquidity text:', error);
    sendText(res, toPlainText(buildLiquidityFetchView(emptyPayload())));
  }
}

async function sendBooksText(req, res) {
  try {
    const { books, connections, rereads } = await loadBooksWithRelations();
    const rereadsByBook = {};
    for (const r of rereads || []) {
      if (!rereadsByBook[r.book_id]) rereadsByBook[r.book_id] = [];
      rereadsByBook[r.book_id].push({ date_read: r.date_read });
    }
    const booksWithRereads = (books || []).map((book) => ({
      ...book,
      rereads: rereadsByBook[book.id] || []
    }));
    sendText(res, JSON.stringify({
      success: true,
      books: booksWithRereads,
      connections
    }));
  } catch (error) {
    console.error('Error rendering books text:', error);
    sendText(res, JSON.stringify({
      success: false,
      error: 'Failed to fetch books',
      books: [],
      connections: []
    }), 500);
  }
}

router.get('/llms.txt', (req, res) => {
  sendText(res, machine.renderLlmsTxt());
});

router.get(['/diary.md', '/diary.txt'], sendDiary);
router.get(['/diary/:id.md', '/diary/:id.txt'], sendDiaryEntry);
async function sendBookshelfIndex(req, res) {
  try {
    const { books, rereads } = await loadBooksWithRelations();
    sendText(res, machine.renderBookshelfIndex(books, rereads));
  } catch (error) {
    console.error('Error rendering bookshelf index:', error);
    sendText(res, 'Bookshelf titles\n\nFailed to load books.\n', 500);
  }
}

router.get(['/bookshelf-index.txt', '/bookshelf-index.md'], sendBookshelfIndex);
router.get(['/bookshelf.md', '/bookshelf.txt'], sendBookshelf);
router.get(['/bookshelf/:id.md', '/bookshelf/:id.txt'], sendBook);
router.get(['/ce.md', '/ce.txt'], sendCe);
router.get(['/graph.md', '/graph.txt', '/graph/zh.md', '/graph/zh.txt'], sendGraph);
router.get(['/want.md', '/want.txt'], (req, res) => {
  sendMarkdown(res, machine.renderWantMarkdown());
});
router.get(['/cause.md', '/cause.txt'], sendCause);
router.get(['/eisenkind.md', '/eisenkind.txt'], sendEisenkind);
router.get(['/corner.md', '/corner.txt'], sendCorner);

// Same liquidity ledger as /liquidity.txt, with the headers ChatGPT already accepts on /llms.txt.
router.get('/liquidity.txt', sendLiquidityText);
router.get('/liquidity.md', sendLiquidityText);

// Plain-text copy of /api/books. The JSON route stays application/json for the bookshelf page.
router.get(['/api/books.txt', '/books.txt'], sendBooksText);

router.get('/sitemap.txt', (req, res) => {
  sendText(res, machine.renderSitemapText());
});

router.get(['/sitemap', '/sitemap/'], (req, res) => {
  sendText(res, machine.renderSitemapText());
});

// ChatGPT rejects application/xml, and an XML body can still fail after the type is text/plain.
// OpenAI fetchers get the plain URL list. Other clients, including search crawlers and browsers, keep application/xml.
router.get('/sitemap.xml', (req, res, next) => {
  if (!isOpenAiFetcher(req)) return next();
  sendText(res, machine.renderSitemapText());
});

module.exports = router;
