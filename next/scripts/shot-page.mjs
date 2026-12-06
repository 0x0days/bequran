// Screenshot a page at several scroll positions with real GPU emulation (3D + motion).
// CHROME=... node next/scripts/shot-page.mjs <path> <outPrefix> [scrollSelectors comma-separated]
import puppeteer from 'puppeteer-core';
import { server } from './serve.mjs';
const [path, out, sels = ''] = process.argv.slice(2);
const PORT = 8900 + Math.floor(Math.random() * 90);
const wait = ms => new Promise(r => setTimeout(r, ms));
await new Promise(r => server.listen(PORT, r));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await browser.newPage(); await p.setViewport({ width: 1280, height: 820 });
await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/fonts\.g/.test(m.text()) && errors.push(m.text()));
await p.goto(`http://localhost:${PORT}/${path}`, { waitUntil: 'load' }); await wait(6000);
await p.screenshot({ path: `${out}-0.png` });
let i = 1;
for (const s of sels.split(',').filter(Boolean)) {
  await p.evaluate(sel => { const el = document.querySelector(sel); if (!el) return; el.classList.remove('locked'); document.querySelectorAll('.chapter.locked').forEach(c => c.classList.remove('locked')); dispatchEvent(new Event('chapterunlock')); window.__lenis ? window.__lenis.scrollTo(el, { immediate: true, offset: -60 }) : el.scrollIntoView(); }, s);
  await wait(5000); await p.screenshot({ path: `${out}-${i++}.png` });
}
console.log(JSON.stringify({ errors }));
await browser.close(); server.close();
