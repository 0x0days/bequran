/**
 * serve.mjs - zero-dependency local preview server that mimics Netlify closely enough:
 * clean URLs (/quran-iron -> quran-iron.html), 404.html for misses, correct MIME types.
 * Usage: node scripts/serve.mjs [port]   (default 8080)
 */
import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { extname, join, normalize } from 'path';

const ROOT = process.cwd();
const PORT = Number(process.argv[2]) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };

createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (p.endsWith('/')) p += 'index.html';
  let f = normalize(join(ROOT, p));
  if (!f.startsWith(ROOT) || /[\\/](node_modules|scripts|\.git)([\\/]|$)/.test(f.slice(ROOT.length))) f = '';
  else if (!existsSync(f) && existsSync(f + '.html')) f += '.html';
  if (!f || !existsSync(f) || statSync(f).isDirectory()) {
    res.writeHead(404, { 'Content-Type': TYPES['.html'] });
    return res.end(readFileSync(join(ROOT, '404.html')));
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(readFileSync(f));
}).listen(PORT, () => console.log(`BeQuran preview: http://localhost:${PORT}/`));
