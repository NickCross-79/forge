// Serves dist/ the way Vercel does (clean URLs, 404 page). For local use only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = new URL('dist/', import.meta.url).pathname;
const port = process.env.PORT || 4000;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain',
};

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  for (const file of [path, `${path}.html`, join(path, 'index.html')]) {
    if (!extname(file)) continue;
    try {
      const body = await readFile(join(root, file));
      return res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { /* try the next one */ }
  }
  res.writeHead(404, { 'content-type': types['.html'] }).end(await readFile(join(root, '404.html')));
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
