// Local static + API preview. No mock login, database, or AI in this server.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_AUDIO_REQUEST_BYTES } from '../pronunciation-shared.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const handlers = Object.fromEntries(await Promise.all(['auth', 'batch', 'progress', 'generate', 'journal', 'journal-auth', 'pronunciation', 'learning'].map(async name => [name, (await import(`../api/${name}.js`)).default])));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript; charset=utf-8' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    req.query = Object.fromEntries(url.searchParams);
    if (url.pathname.startsWith('/api/')) {
      const handler = handlers[url.pathname.slice(5)];
      if (!handler) { res.writeHead(404); return res.end(); }
      const maxBytes = url.pathname === '/api/pronunciation' ? MAX_AUDIO_REQUEST_BYTES : url.pathname === '/api/learning' ? 1_500_000 : 20_000;
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > maxBytes) { res.writeHead(413); return res.end(); }
        chunks.push(chunk);
      }
      try { req.body = bytes ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; }
      catch { res.writeHead(400); return res.end('Invalid JSON'); }
      res.status = code => { res.statusCode = code; return res; };
      res.send = text => res.end(text);
      return await handler(req, res);
    }
    const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = resolve(root, `.${relative}`);
    const allowed = ['index.html', 'app.js', 'content.js', 'style.css', 'journal.js', 'journal.css', 'journal-shared.js',
      'pronunciation.js', 'pronunciation.css', 'pronunciation-audio.js', 'pronunciation-shared.js', 'learning.js'];
    if (!file.startsWith(root + sep) || !allowed.includes(relative.slice(1))) { res.writeHead(404); return res.end(); }
    const text = await readFile(file);
    const extension = file.slice(file.lastIndexOf('.'));
    res.writeHead(200, { 'Content-Type': types[extension] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(text);
  } catch { res.writeHead(503); res.end('Local service unavailable'); }
});
server.listen(Number(process.env.PORT) || 4173, '127.0.0.1', () => console.log(`Local: http://localhost:${server.address().port}`));
