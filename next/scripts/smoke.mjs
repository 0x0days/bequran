// Loads every page in headless Chrome, fails on JS errors, and plays lessons end to end.
// CHROME=/path/to/chrome-headless-shell node next/scripts/smoke.mjs [lessonId|all] [shotsDir]
import puppeteer from 'puppeteer-core';
import { readdirSync } from 'fs';
import { server } from './serve.mjs';
const PORT = 8091, B = `http://localhost:${PORT}`;
const target = process.argv[2] || 'ants', SHOTS = process.argv[3];
const wait = ms => new Promise(r => setTimeout(r, ms));
await new Promise(r => server.listen(PORT, r));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
const pages = ['index.html', '404.html', ...readdirSync(new URL('../dist/', import.meta.url)).filter(f => /^quran-.*\.html$/.test(f))];
let bad = 0;
const open = async (url, w = 1280, h = 860) => {
  const p = await browser.newPage(); await p.setViewport({ width: w, height: h }); await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: process.env.THEME || 'dark' }]);
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/fonts\.g|404/.test(m.text()) && errs.push(m.text()));
  p.on('requestfailed', r => !/fonts\.g/.test(r.url()) && errs.push('FAILED ' + r.url()));
  await p.goto(B + '/' + url, { waitUntil: 'load', timeout: 20000 }).catch(e => errs.push(String(e))); await wait(500);
  return { p, errs };
};
for (const f of pages) {
  const { p, errs } = await open(f);
  if (errs.length) { bad++; console.log('✗', f, errs.slice(0, 3)); }
  await p.close();
}
console.log(`${pages.length - bad}/${pages.length} pages load clean`);

async function playLesson(id, shots) {
  const { p, errs } = await open(`quran-${id}.html`);
  const shot = async n => shots && p.screenshot({ path: `${shots}/${id}-${n}.png` });
  await shot('0-hero');
  const step = async () => {
    if (await p.$('#predict:not(.locked) [data-lock]')) { await p.click('#predict [data-lock]'); await wait(300); await p.$eval('#predict', e => e.scrollIntoView()); await shot('1-predict'); await p.click('#predict [data-go]'); return true; }
    if (await p.$('#predict:not(.locked) [data-predict] .option')) { await p.click('#predict .option'); await wait(200); await p.click('#predict [data-go]'); return true; }
    const qs = await p.$$('.chapter:not(.locked) .options:not(.solved)');
    if (qs.length) {
      const ch = await qs[0].evaluateHandle(e => e.closest('.chapter'));
      const k = await qs[0].evaluate(e => +e.dataset.q);
      const correct = await p.$eval('#lesson-data', (e, k) => JSON.parse(e.textContent).questions[k].correct, k);
      const opts = await qs[0].$$('.option');
      if (correct < 0) { errs.push(`question ${k} has no correct option`); return false; }
      await opts[(correct + 1) % opts.length].evaluate(e => e.click()); await wait(150); await opts[correct].evaluate(e => e.click());
      await wait(400); await ch.evaluate(e => e.scrollIntoView()); await shot('2-q' + k);
      await (await ch.$('[data-go]')).evaluate(e => e.click()); return true;
    }
    const run = await p.$('.chapter:not(.locked) [data-run]:not([hidden]):not([disabled])');
    if (run) { await run.evaluate(e => e.scrollIntoView({ block: 'center' })); await run.evaluate(e => e.click()); await wait(SHOTS ? 4500 : 2600); await shot('3-lab'); return true; }
    const labOpen = await p.$('#lab:not(.locked):not([data-solved])');
    const cont = labOpen && await p.waitForSelector('#lab [data-lab] > .lab-controls:last-child .btn:not([data-run]), #lab [data-run]:not([hidden]):not([disabled])', { timeout: 20000 }).catch(() => null);
    if (cont && await cont.evaluate(e => e.hasAttribute('data-run'))) return true;
    if (cont && !(await p.$eval('#lab', e => !!e.dataset.solved))) { await cont.evaluate(e => e.click()); return true; }
    return false;
  };
  for (let i = 0; i < 14 && await step(); i++) await wait(800);
  await p.$eval('#verdict', e => e.scrollIntoView()); await wait(2500); await shot('4-verdict');
  let verify = null;
  if (await p.$('#verify')) { await p.$eval('#verify', e => e.scrollIntoView()); await wait(3500); await shot('5-verify'); verify = await p.$eval('[data-status]', e => e.textContent).catch(() => 'verify not mounted'); }
  const state = await p.evaluate(() => ({ locked: [...document.querySelectorAll('.chapter.locked')].map(c => c.id), done: JSON.parse(localStorage.getItem('qn_done') || '[]') }));
  await p.close();
  return { id, locked: state.locked, completed: state.done.length > 0, verify, errs };
}

const ids = target === 'all' ? pages.filter(f => f.startsWith('quran-')).map(f => f.slice(6, -5)) : [target];
let fails = 0;
for (const id of ids) {
  const ctx = await browser.createBrowserContext();
  const r = await playLesson(id, SHOTS);
  const ok = !r.locked.length && r.completed && !r.errs.length;
  if (!ok) fails++;
  console.log(ok ? '✓' : '✗', id, ok ? (r.verify || 'no verifier').slice(0, 110) : JSON.stringify(r));
  await ctx.close();
}
if (SHOTS) {
  const { p: m } = await open('index.html', 390, 844); await m.screenshot({ path: `${SHOTS}/home-mobile.png` });
  const { p: h } = await open('index.html'); await h.screenshot({ path: `${SHOTS}/home.png` });
  await h.evaluate(() => document.querySelector('#lessons').scrollIntoView()); await wait(900); await h.screenshot({ path: `${SHOTS}/home-grid.png` });
}
await browser.close(); server.close();
process.exit(bad || fails ? 1 : 0);
