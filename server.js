const fs = require('fs');
const http = require('http');
const path = require('path');
const url = require('url');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'dictionary.json'), 'utf8'));

const byKey = new Map();
for (const term of data.terms) {
  byKey.set(term.id.toUpperCase(), term);
  byKey.set(term.term.toUpperCase(), term);
  for (const alias of term.aliases || []) byKey.set(alias.toUpperCase(), term);
}

const ready = data.terms.length > 0;

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function sendJson(res, status, payload) {
  send(res, status, JSON.stringify(payload), 'application/json; charset=utf-8');
}

function lookup(raw) {
  const key = raw.trim().toUpperCase();
  if (!key) return null;
  return byKey.get(key) || null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function serveStatic(res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) {
    send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      return;
    }
    send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
  });
}

const handler = (request, response) => {
  const u = url.parse(request.url);
  let pathname;  try {    pathname = decodeURIComponent(u.pathname || '/');  } catch {    return send(response, 400, 'Invalid URL', 'text/plain');  }  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {    response.setHeader('Allow', 'GET, HEAD, OPTIONS');    return send(response, 405, 'Method not allowed', 'text/plain');  }

  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept',
    });
    response.end();
    return;
  }

  if (pathname === '/readyz' || pathname === '/ready') {
    if (ready) send(response, 200, 'OK', 'text/plain; charset=utf-8');
    else send(response, 404, 'Not Loaded', 'text/plain; charset=utf-8');
    return;
  }

  if (pathname === '/api/terms') {
    sendJson(response, 200, data.terms);
    return;
  }

  if (pathname === '/api/graph') {
    sendJson(response, 200, {
      topic: data.topic,
      categories: {
        framework: 'Фреймворк и доступ к данным',
        runtime: 'Модель исполнения',
        'driver-async': 'Асинхронные драйверы',
        'driver-sync': 'Синхронные драйверы',
        architecture: 'Архитектура',
        metric: 'Критерии производительности',
        method: 'Методы измерения',
      },
      nodes: data.terms.map((term) => ({
        id: term.id,
        term: term.term,
        category: term.category,
      })),
      edges: data.edges,
    });
    return;
  }

  if (pathname.startsWith('/api/terms/')) {
    const term = lookup(pathname.slice('/api/terms/'.length));
    if (!term) {
      sendJson(response, 404, { error: 'not found' });
      return;
    }
    sendJson(response, 200, term);
    return;
  }

  if (
    pathname === '/' ||
    pathname === '/app.js' ||
    pathname === '/styles.css' ||
    pathname === '/favicon.svg'
  ) {
    serveStatic(response, pathname);
    return;
  }

  const term = lookup(pathname.slice(1));
  if (!term) {
    const key = pathname.slice(1).toUpperCase();
    send(response, 404, key + ' was not found', 'text/plain; charset=utf-8');
    return;
  }

  const accept = request.headers.accept || '';
  const wantsJson = accept.includes('application/json') && !accept.includes('text/html');
  if (wantsJson) sendJson(response, 200, term);
  else send(response, 200, term.definition, 'text/plain; charset=utf-8');
};

const port = Number(process.env.PORT || 8080);
const server = http.createServer(handler);
server.listen(port, '0.0.0.0', (err) => {
  if (err) {
    console.log('error starting server: ' + err);
    process.exit(1);
  }
  console.log('glossary ready, ' + data.terms.length + ' terms, listening on ' + port);
});
