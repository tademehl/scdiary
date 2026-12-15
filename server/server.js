// Load environment variables
require('dotenv').config();

const express = require('express');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');

const { getSeoForPath, getCanonicalUrl, getPersonSchema, buildSitemapXml, SITE_URL, FAVICON_VERSION } = require('./utils/seo');
const { isOpenAiFetcher } = require('./utils/liquidity-fetch');
const machineReadable = require('./utils/machine-readable');
const { requireAdminApi } = require('./utils/admin-auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.locals.getCanonicalUrl = getCanonicalUrl;
app.locals.getPersonSchema = getPersonSchema;
app.locals.SITE_URL = SITE_URL;
app.locals.FAVICON_VERSION = FAVICON_VERSION;
app.use((req, res, next) => {
  res.locals.seo = getSeoForPath(req.path);
  next();
});


// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(cookieParser());

// ChatGPT reads text/plain reliably and has returned no readable content for application/json.
// OpenAI fetchers get the same JSON body as plain text. Browser requests keep application/json.
app.use((req, res, next) => {
  if (!isOpenAiFetcher(req)) return next();
  res.json = function jsonAsPlainText(body) {
    this.set('Content-Type', 'text/plain; charset=utf-8');
    this.set('X-Content-Type-Options', 'nosniff');
    this.set('Content-Disposition', 'inline');
    return this.send(JSON.stringify(body));
  };
  next();
});

const publicDir = path.join(__dirname, '../public');
const machineRoutes = require('./routes/machine');
app.get('/edu-episodes.json', (req, res) => {
  res.status(404).type('text/plain').send('Not found');
});
const faviconRoutes = [
  ['/favicon.ico', 'favicon-48.png', 'image/png'],
  ['/favicon-16.png', 'favicon-16.png', 'image/png'],
  ['/favicon-32.png', 'favicon-32.png', 'image/png'],
  ['/favicon-48.png', 'favicon-48.png', 'image/png'],
  ['/apple-touch-icon.png', 'apple-touch-icon.png', 'image/png']
];
for (const [route, fileName, mimeType] of faviconRoutes) {
  app.get(route, (req, res) => {
    res.type(mimeType);
    res.set('Cache-Control', 'public, max-age=604800');
    res.sendFile(path.join(publicDir, fileName));
  });
}

// Machine index must win over the static public/llms.txt file.
app.use('/', machineRoutes);
const servePublic = express.static(publicDir, {
  setHeaders(res, filePath) {
    if (path.basename(filePath) === 'llms.txt') {
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.set('CDN-Cache-Control', 'no-store');
      res.set('Vercel-CDN-Cache-Control', 'no-store');
    }
  }
});
app.use((req, res, next) => {
  if (req.path === '/llms.txt') return next();
  return servePublic(req, res, next);
});

// Eisenkind static site at /eisenkind
const eisenkindDir = path.join(__dirname, '../eisenkind');
app.get(['/eisenkind', '/eisenkind/'], async (req, res) => {
  const file = path.join(eisenkindDir, 'index.html');
  try {
    const html = fs.readFileSync(file, 'utf8');
    let notes = {};
    try {
      notes = await getEisenkindNotes();
    } catch (error) {
      console.error('Error loading eisenkind story for HTML:', error);
    }
    const snippet = machineReadable.renderAgentSourceHtml(
      'eisenkind-source',
      'Eisenkind',
      machineReadable.eisenkindHtmlLines(notes),
      'https://www.tademehl.com/eisenkind.txt'
    );
    res.type('html').send(machineReadable.injectBeforeBodyEnd(html, snippet));
  } catch (error) {
    console.error('Error rendering eisenkind HTML:', error);
    res.sendFile(file);
  }
});
app.use('/eisenkind', express.static(eisenkindDir));
app.get(['/tademehl/eisenkind', '/tademehl/eisenkind/'], (req, res) => {
  res.redirect(301, '/eisenkind');
});

// Cause effect map (Vite/React SPA) at /cause
const causeDir = path.join(__dirname, '../cause/dist');
const causeIndex = path.join(causeDir, 'index.html');
if (!fs.existsSync(causeIndex)) {
  console.warn('Cause app not built — run: npm run build:cause');
}
const sendCauseIndex = async (req, res) => {
  res.set('Cache-Control', 'no-cache');
  try {
    const html = fs.readFileSync(causeIndex, 'utf8');
    let graph = { points: [], edges: [] };
    try {
      graph = await getCauseGraph();
    } catch (error) {
      console.error('Error loading cause graph for HTML:', error);
    }
    const snippet = machineReadable.renderAgentSourceHtml(
      'cause-source',
      'Cause',
      machineReadable.causeHtmlLines(graph),
      'https://www.tademehl.com/cause.txt'
    );
    res.type('html').send(machineReadable.injectBeforeBodyEnd(html, snippet));
  } catch (error) {
    console.error('Error rendering cause HTML:', error);
    res.sendFile(causeIndex);
  }
};
app.get(['/cause', '/cause/'], sendCauseIndex);
app.use('/cause', express.static(causeDir, { index: false }));
app.get('/cause/*', (req, res, next) => {
  // Missing hashed assets must 404 — returning index.html breaks JS module loading.
  if (/\.[a-z0-9]+$/i.test(req.path)) {
    return res.status(404).send('Not found');
  }
  sendCauseIndex(req, res);
});
app.get(['/tademehl/cause', '/tademehl/cause/'], (req, res) => {
  res.redirect(301, '/cause');
});

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

// Import routes
const diaryRoutes = require('./routes/diary');
const adminRoutes = require('./routes/admin');

app.get('/sitemap.xml', (req, res) => {
  // A browser-like fetch sends Accept: text/html. ChatGPT rejects application/xml,
  // so that request gets an HTML page whose source lists the plain sitemap URLs.
  // Search crawlers that do not ask for HTML still receive the XML sitemap.
  if (machineReadable.acceptsHtml(req)) {
    res.type('html');
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.send(machineReadable.renderSitemapHtml());
  }
  res.type('application/xml');
  res.send(buildSitemapXml());
});

// Use routes
app.use('/', diaryRoutes);
app.use('/admin', adminRoutes);

const { getEisenkindNotes, getCauseGraph, saveCauseGraph, getCornerSelfies } = require('./db/supabase');
// getEisenkindNotes and getCauseGraph are also used when rendering /eisenkind and /cause.

// Corner route — selfies embedded so images can start loading with the page
app.get('/corner', async (req, res) => {
  let selfies = [];
  try {
    selfies = await getCornerSelfies();
  } catch (error) {
    console.error('Error loading corner selfies for page:', error);
  }
  const agentSourceHtml = machineReadable.renderAgentSourceHtml(
    'corner-source',
    'Corner',
    machineReadable.cornerHtmlLines(selfies),
    'https://www.tademehl.com/corner.txt'
  );
  res.render('trouble-corner', { goals: [], selfies, agentSourceHtml });
});

// Want route
app.get('/want', (req, res) => {
  const agentSourceHtml = machineReadable.renderAgentSourceHtml(
    'want-source',
    'Want',
    machineReadable.wantHtmlLines(),
    'https://www.tademehl.com/want.txt'
  );
  res.render('want', { agentSourceHtml });
});

// Eisenkind story (public read)
app.get('/api/eisenkind/notes', async (req, res) => {
  try {
    const notes = await getEisenkindNotes();
    res.json({
      success: true,
      story: notes.story,
      story_updated_at: notes.story_updated_at,
      updated_at: notes.updated_at
    });
  } catch (error) {
    console.error('Error loading eisenkind story:', error);
    res.status(500).json({ success: false, story: '', error: 'Failed to load story' });
  }
});

// Cause effect map graph (public read; admin-only write)
app.get('/api/cause/graph', async (req, res) => {
  try {
    const graph = await getCauseGraph();
    res.json({ success: true, graph });
  } catch (error) {
    console.error('Error loading cause graph:', error);
    res.status(500).json({ success: false, error: 'Failed to load cause graph' });
  }
});

app.put('/api/cause/graph', requireAdminApi, async (req, res) => {
  try {
    const { graph } = req.body || {};
    if (!graph || typeof graph !== 'object') {
      return res.status(400).json({ success: false, error: 'Missing graph payload' });
    }

    const result = await saveCauseGraph(graph);
    if (!result.success) {
      return res.status(500).json(result);
    }

    res.json(result);
  } catch (error) {
    console.error('Error saving cause graph:', error);
    res.status(500).json({ success: false, error: 'Failed to save cause graph' });
  }
});

// Corner selfie wall (public read)
app.get('/api/corner/selfies', async (req, res) => {
  try {
    const selfies = await getCornerSelfies();
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({ success: true, selfies });
  } catch (error) {
    console.error('Error loading corner selfies:', error);
    res.status(500).json({ success: false, selfies: [], error: 'Failed to load selfies' });
  }
});

// Start server locally; Vercel invokes the exported app directly.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🌟 Digital diary server running on http://localhost:${PORT}`);
    console.log(`📝 Admin panel available at http://localhost:${PORT}/admin`);
  });
}

module.exports = app;

