/**
 * check.mjs - fast static integrity checks (no browser needed). Exit code 1 on any error.
 *  - every local href/src in every HTML page resolves to a file
 *  - every lesson has: api/<slug>.json, og/<slug>.jpg, exactly one <h1>, meta description,
 *    canonical, valid JSON-LD, a sitemap entry
 *  - "next lesson" chain follows the canonical order in index.html
 *  - JSON files parse; JS files pass `node --check`
 *  - shared assets referenced with one consistent ?v= cache-buster
 */
import { readFileSync, existsSync, readdirSync } from 'fs';
import { execFileSync } from 'child_process';
import { loadLessons } from './lib.mjs';

const errors = [], warns = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const lessons = loadLessons();
const pages = ['index.html', '404.html', ...readdirSync('.').filter(f => /^quran-.*\.html$/.test(f))];
const sitemap = readFileSync('sitemap.xml', 'utf8');
const versions = new Map();

for (const f of pages) {
  const html = readFileSync(f, 'utf8');
  // strip inline scripts' string-built markup to avoid false positives like href="'+x+'"
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|tel:|data:|javascript:|#|\/\/)/.test(u) || u.includes("'+") || u.includes('${')) continue;
    const path = decodeURIComponent(u.split('#')[0].split('?')[0]).replace(/^\//, '') || 'index.html';
    if (!existsSync(path)) err(f, `broken link/asset: ${u}`);
    const v = u.match(/^([\w.-]+\.(?:js|css))\?v=([\w]+)/);
    if (v) { if (!versions.has(v[1])) versions.set(v[1], new Set()); versions.get(v[1]).add(v[2]); }
  }
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch (e) { err(f, 'invalid JSON-LD: ' + e.message); }
  }
}

lessons.forEach((l, i) => {
  const f = l.url;
  if (!existsSync(f)) return err('index.html', `lesson points to missing file ${f}`);
  const html = readFileSync(f, 'utf8');
  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) err(f, `expected 1 <h1>, found ${h1}`);
  if (!/<meta name="description"/.test(html)) err(f, 'missing meta description');
  if (!/<link rel="canonical"/.test(html)) err(f, 'missing canonical');
  if (!existsSync(`api/${l.slug}.json`)) err(f, `missing api/${l.slug}.json`);
  if (!existsSync(`og/${l.slug}.jpg`)) err(f, `missing og/${l.slug}.jpg (run npm run og)`);
  if (!sitemap.includes(`/${f}<`)) err(f, 'not in sitemap.xml (run npm run build)');
  const next = lessons[i + 1] ? lessons[i + 1].url : 'index.html';
  const prev = lessons[i - 1] ? lessons[i - 1].url : null;
  const lessonLinks = [...html.matchAll(/href="(quran-[a-z0-9-]+\.html)"/g)].map(m => m[1]).filter(u => u !== f && u !== prev);
  if (lessonLinks.length && !lessonLinks.includes(next)) warns.push(`${f}: links to ${[...new Set(lessonLinks)].join(', ')} but next lesson is ${next}`);
});

for (const f of ['manifest.json', ...readdirSync('api').map(f => 'api/' + f)]) {
  try { JSON.parse(readFileSync(f, 'utf8')); } catch (e) { err(f, 'invalid JSON: ' + e.message); }
}
for (const f of readdirSync('.').filter(f => /\.(js|mjs)$/.test(f)).concat(readdirSync('scripts').map(f => 'scripts/' + f))) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { err(f, 'syntax error: ' + String(e.stderr).split('\n').slice(0, 5).join(' ')); }
}
for (const [file, vs] of versions) if (vs.size > 1) warns.push(`${file} referenced with multiple ?v= versions: ${[...vs].join(', ')}`);

warns.forEach(w => console.log('warn  ' + w));
errors.forEach(e => console.log('ERROR ' + e));
console.log(`\ncheck: ${pages.length} pages, ${lessons.length} lessons - ${errors.length} error(s), ${warns.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
