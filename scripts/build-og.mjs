/**
 * build-og.mjs - render 1200x630 Open Graph share images into og/ with headless Chrome.
 *   og/home.jpg + og/<slug>.jpg for every lesson (hook, Arabic phrase, verse ref, accent colour).
 * Usage: CHROME=/path/to/chrome node scripts/build-og.mjs [slug ...]
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'fs';
import { loadLessons, esc } from './lib.mjs';

const chrome = process.env.CHROME;
if (!chrome) { console.error('Set CHROME=/path/to/chrome (e.g. via `npx @puppeteer/browsers install chrome-headless-shell@stable`)'); process.exit(2); }
mkdirSync('og', { recursive: true });

const all = loadLessons();
const only = process.argv.slice(2);
const FONTS = 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=Amiri:wght@700&family=DM+Sans:wght@500;700&display=block';

const card = ({ accent, kicker, hook, ar, ref, foot }) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${FONTS}"><style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#0b1622;color:#e2ddd4;font-family:'DM Sans',sans-serif;position:relative;overflow:hidden}
.glow{position:absolute;inset:0;background:radial-gradient(800px 520px at 88% 18%, ${accent}40, transparent 62%),radial-gradient(700px 500px at 0% 110%, #f59e0b22, transparent 60%)}
.dots{position:absolute;inset:0;opacity:.07;background-image:radial-gradient(circle,#fff 1.2px,transparent 1.3px);background-size:26px 26px}
.frame{position:absolute;inset:28px;border:1.5px solid ${accent}55;border-radius:28px}
.wrap{position:absolute;inset:0;padding:78px 88px;display:flex;flex-direction:column}
.kick{display:inline-flex;align-items:center;gap:12px;font-size:24px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${accent}}
.kick i{width:12px;height:12px;border-radius:50%;background:${accent};box-shadow:0 0 18px ${accent}}
.ar{font-family:'Amiri',serif;font-size:76px;line-height:1.35;color:#fcd34d;direction:rtl;text-align:right;margin-top:26px;max-height:210px;overflow:hidden;text-shadow:0 0 40px #f59e0b44}
h1{font-family:'Playfair Display',serif;font-weight:900;font-size:${'${SIZE}'}px;line-height:1.06;margin-top:auto;letter-spacing:-.01em;color:#fff}
.foot{display:flex;justify-content:space-between;align-items:center;margin-top:28px;font-size:26px;color:#9fb0c2}
.brand{display:flex;align-items:center;gap:14px;font-weight:700;color:#e2ddd4}
.logo{width:46px;height:46px;border-radius:12px;background:#0b1622;border:2px solid #f59e0b88;display:grid;place-items:center;font-family:'Playfair Display',serif;font-weight:900;color:#fcd34d;font-size:28px}
.ref{font-weight:700;color:${accent}}
</style></head><body><div class="glow"></div><div class="dots"></div><div class="frame"></div>
<div class="wrap"><div class="kick"><i></i>${esc(kicker)}</div>${ar ? `<div class="ar" lang="ar">${esc(ar)}</div>` : ''}
<h1>${esc(hook)}</h1>
<div class="foot"><div class="brand"><div class="logo">B</div>BeQuran</div><div>${ref ? `<span class="ref">${/^\d+:\d+/.test(ref) ? 'Quran ' : ''}${esc(ref)}</span> · ` : ''}${esc(foot)}</div></div></div></body></html>`;

const jobs = [];
if (!only.length || only.includes('home')) jobs.push({ out: 'og/home.jpg', accent: '#f59e0b', kicker: `${all.length} interactive discoveries`,
  hook: 'Predict. Reveal. Verify.', ar: 'سَنُرِيهِمْ ءَايَٰتِنَا فِى ٱلْءَافَاقِ', ref: '41:53', foot: 'Science & numerics in the Quran' });
for (const l of all) if (!only.length || only.includes(l.slug))
  jobs.push({ out: `og/${l.slug}.jpg`, accent: l.accent || '#f59e0b', kicker: `Lesson ${l.n} · ${l.catLabel}`, hook: l.hook, ar: l.ar, ref: l.title, foot: 'Interactive lesson' });

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
for (const j of jobs) {
  const size = j.hook.length > 26 ? 76 : j.hook.length > 16 ? 92 : 108;
  await page.setContent(card(j).replace('${SIZE}', size), { waitUntil: 'load', timeout: 60000 });
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 8000))]));
  await page.screenshot({ path: j.out, type: 'jpeg', quality: 84 });
}
await browser.close();
console.log(`build-og: wrote ${jobs.length} image(s) to og/`);
