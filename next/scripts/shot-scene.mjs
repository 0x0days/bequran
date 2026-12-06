// Render one lesson's 3D scene in headless Chrome (GPU via SwiftShader) and save screenshots.
// CHROME=... node next/scripts/shot-scene.mjs <lessonId> [outDir] [clicks] [waitMs]
//   clicks: a button index ("2") or a comma-separated sequence ("0,2,1"); each click gets its own shot
// Prints JSON: { lab, hero, errors, done } and writes <out>/<id>-lab.png, <id>-lab-after.png (single click)
// or <id>-lab-after<k>.png (sequence), <id>-lab-slider.png, <id>-hero.png
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'fs';
import { server } from './serve.mjs';
const [id, out = '/tmp/bqscenes', click = '', waitMs = '3500'] = process.argv.slice(2);
const wait = ms => new Promise(r => setTimeout(r, ms));
// several agents may run this at once: pick a random port and retry if it is taken
let PORT;
for (let i = 0; ; i++) {
  PORT = 8100 + Math.floor(Math.random() * 1800);
  try { await new Promise((res, rej) => { server.once('error', rej); server.listen(PORT, () => { server.off('error', rej); res(); }); }); break; }
  catch (e) { if (e.code !== 'EADDRINUSE' || i > 20) throw e; }
}
const browser = await puppeteer.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await browser.newPage(); await p.setViewport({ width: 1200, height: 900 });
  await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/fonts\.g/.test(m.text()) && errors.push(m.text()));
  await p.goto(`http://localhost:${PORT}/_scene.html?id=${id}`, { waitUntil: 'load' });
  await wait(5000);
  mkdirSync(out, { recursive: true });
  const lab = await p.$('[data-stage3d]'); await lab.screenshot({ path: `${out}/${id}-lab.png` });
  const seq = String(click).split(',').map(s => s.trim()).filter(Boolean).map(Number);
  let btns = await p.$$('[data-stage3d] .s3d-btn');
  const n = btns.length;
  for (const [k, i] of (seq.length ? seq : [0]).entries()) {
    btns = await p.$$('[data-stage3d] .s3d-btn'); if (!btns.length) break;
    await btns[Math.min(i || 0, btns.length - 1)].click(); await wait(+waitMs);
    await lab.screenshot({ path: `${out}/${id}-lab-after${seq.length > 1 ? k : ''}.png` });
  }
  const sl = await p.$('[data-stage3d] input[type=range]');
  if (sl) { await sl.evaluate(e => { e.value = e.max; e.dispatchEvent(new Event('input')); }); await wait(2000); await lab.screenshot({ path: `${out}/${id}-lab-slider.png` }); }
  await (await p.$('[data-hero3d]')).screenshot({ path: `${out}/${id}-hero.png` });
  const st = await p.evaluate(() => window.__scene);
  console.log(JSON.stringify({ id, ...st, errors: [...errors, ...(st?.errors || [])], buttons: n, slider: !!sl }));
} finally { await browser.close(); server.close(); }
