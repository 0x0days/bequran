// Tiny static server for next/dist (clean URLs + 404 like Netlify).  node next/scripts/serve.mjs [port]
import { createServer } from 'http';
import { readFile, stat } from 'fs/promises';
import { join, extname } from 'path';
const DIST = new URL('../dist/', import.meta.url).pathname, PORT = +process.argv[2] || 8090;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.xml': 'application/xml' };
const isFile = async p => { try { return (await stat(p)).isFile(); } catch { return false; } };
export const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = join(DIST, p.endsWith('/') ? p + 'index.html' : p);
  if (!f.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!(await isFile(f)) && await isFile(f + '.html')) f += '.html';
  const ok = await isFile(f);
  res.writeHead(ok ? 200 : 404, { 'Content-Type': T[extname(ok ? f : '.html')] || 'application/octet-stream' });
  res.end(await readFile(ok ? f : join(DIST, '404.html')));
});
if (process.argv[1] === new URL(import.meta.url).pathname) server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
