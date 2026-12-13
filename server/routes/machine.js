const express = require('express');
const router = express.Router();
const {
  getEntries,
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

router.get('/llms.txt', (req, res) => {
  sendText(res, machine.renderLlmsTxt());
});

router.get('/diary.md', async (req, res) => {
  try {
    const entries = await getEntries();
    sendMarkdown(res, machine.renderDiaryMarkdown(entries));
  } catch (error) {
    console.error('Error rendering diary markdown:', error);
    sendMarkdown(res, '# Diary\n\nFailed to load diary entries.\n', 500);
  }
});

router.get('/diary/:id.md', async (req, res) => {
  try {
    const entries = await getEntries();
    const id = String(req.params.id);
    const entry = entries.find((item) => String(item.id) === id);
    if (!entry) {
      return sendMarkdown(res, '# Not found\n\nNo public diary entry with that id.\n', 404);
    }
    sendMarkdown(res, machine.renderDiaryEntryMarkdown(entry));
  } catch (error) {
    console.error('Error rendering diary entry markdown:', error);
    sendMarkdown(res, '# Diary entry\n\nFailed to load diary entry.\n', 500);
  }
});

router.get('/bookshelf.md', async (req, res) => {
  try {
    const { books, connections, rereads } = await loadBooksWithRelations();
    sendMarkdown(res, machine.renderBookshelfMarkdown(books, rereads, connections));
  } catch (error) {
    console.error('Error rendering bookshelf markdown:', error);
    sendMarkdown(res, '# Bookshelf\n\nFailed to load books.\n', 500);
  }
});

router.get('/bookshelf/:id.md', async (req, res) => {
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
});

router.get('/ce.md', async (req, res) => {
  try {
    const categories = await getCeData();
    sendMarkdown(res, machine.renderCeMarkdown(categories));
  } catch (error) {
    console.error('Error rendering CE markdown:', error);
    sendMarkdown(res, '# Company education\n\nFailed to load videos.\n', 500);
  }
});

router.get(['/graph.md', '/graph/zh.md'], async (req, res) => {
  try {
    const { nodes, edges } = await getPeopleGraph();
    const lang = req.path === '/graph/zh.md' ? 'zh' : 'en';
    sendMarkdown(res, machine.renderGraphMarkdown(nodes, edges, lang));
  } catch (error) {
    console.error('Error rendering graph markdown:', error);
    sendMarkdown(res, '# Graph\n\nFailed to load graph.\n', 500);
  }
});

router.get('/want.md', (req, res) => {
  sendMarkdown(res, machine.renderWantMarkdown());
});

router.get('/cause.md', async (req, res) => {
  try {
    const graph = await getCauseGraph();
    sendMarkdown(res, machine.renderCauseMarkdown(graph));
  } catch (error) {
    console.error('Error rendering cause markdown:', error);
    sendMarkdown(res, '# Cause\n\nFailed to load cause map.\n', 500);
  }
});

router.get('/eisenkind.md', async (req, res) => {
  try {
    const notes = await getEisenkindNotes();
    sendMarkdown(res, machine.renderEisenkindMarkdown(notes));
  } catch (error) {
    console.error('Error rendering eisenkind markdown:', error);
    sendMarkdown(res, '# Eisenkind\n\nFailed to load story.\n', 500);
  }
});

router.get('/corner.md', async (req, res) => {
  try {
    const selfies = await getCornerSelfies();
    sendMarkdown(res, machine.renderCornerMarkdown(selfies));
  } catch (error) {
    console.error('Error rendering corner markdown:', error);
    sendMarkdown(res, '# Corner\n\nFailed to load photos.\n', 500);
  }
});

module.exports = router;
