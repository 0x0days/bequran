/**
 * smoke.mjs - load every page in headless Chrome and report runtime problems.
 * Usage: CHROME=/path/to/chrome node scripts/smoke.mjs [page.html ...]
 * Reports: uncaught exceptions, console.error, failed same-origin requests, missing <h1>.
 */
import puppeteer from 'puppeteer-core';
import { createServer } from 'http';
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { extname, join, normalize } from 'path';

const ROOT = process.cwd();
const PORT = 9978;
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp',
  '.svg':'image/svg+xml', '.ico':'image/x-icon', '.txt':'text/plain', '.xml':'application/xml', '.webmanifest':'application/manifest+json' };

const srv = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  let f = normalize(join(ROOT, p));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (!existsSync(f) && existsSync(f + '.html')) f += '.html';
  if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
}).listen(PORT);

const chrome = process.env.CHROME;
if (!chrome) { console.error('Set CHROME=/path/to/chrome'); process.exit(2); }
const pages = process.argv.slice(2).length ? process.argv.slice(2)
  : ['index.html', ...readdirSync(ROOT).filter(f => /^quran-.*\.html$/.test(f)).sort()];

const browser = await puppeteer.launch({ executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let problems = 0;
for (const name of pages) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const issues = [];
  page.on('pageerror', e => issues.push('EXCEPTION ' + (e.message || e).toString().split('\n')[0]));
  page.on('console', m => { if (m.type() === 'error') issues.push('CONSOLE ' + m.text().slice(0, 200)); });
  page.on('requestfailed', r => { if (r.url().includes('localhost')) issues.push('REQFAIL ' + r.url()); });
  page.on('response', r => { if (r.url().includes('localhost') && r.status() >= 400) issues.push('HTTP ' + r.status() + ' ' + r.url()); });
  try {
    await page.goto(`http://localhost:${PORT}/${name}`, { waitUntil: 'networkidle2', timeout: 30000 });
    await new Promise(r => setTimeout(r, 1200));
    // exercise: scroll to bottom to trigger lazy observers
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } });
    await new Promise(r => setTimeout(r, 400));
    const meta = await page.evaluate(() => ({
      h1: document.querySelectorAll('h1').length,
      title: document.title,
      desc: !!document.querySelector('meta[name=description]'),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    if (meta.h1 !== 1) issues.push('H1 count = ' + meta.h1);
    if (!meta.desc) issues.push('no meta description');
    if (meta.overflowX) issues.push('horizontal overflow at 1280px');
  } catch (e) { issues.push('LOAD ' + e.message); }
  if (issues.length) { problems += issues.length; console.log(`✗ ${name}`); [...new Set(issues)].forEach(i => console.log('   ' + i)); }
  else console.log(`✓ ${name}`);
  await page.close();
}
await browser.close(); srv.close();
console.log(problems ? `\n${problems} issue(s)` : '\nAll pages clean');
process.exit(problems ? 1 : 0);
