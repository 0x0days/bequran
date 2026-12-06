// BeQuran Next — static build.  Run from the repo root:  node next/scripts/build.mjs
// Content (next/content/lessons/*.json) + metadata (index.html lessons, api/*.json, prediction configs)
// -> fully prerendered pages in next/dist (readable without JS, crawlable), hydrated by /a/<hash>/*.js.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
import { loadLessons, esc } from '../../scripts/lib.mjs';
import * as esbuild from 'esbuild';

const ROOT = process.cwd(), NEXT = join(ROOT, 'next'), DIST = join(NEXT, 'dist');
const read = p => readFileSync(join(ROOT, p), 'utf8');
const json = p => JSON.parse(read(p));
const exists = p => existsSync(join(ROOT, p));

/* ---------- inputs ---------- */
const index = loadLessons();
const predictions = Object.fromEntries(json('tools/prediction-configs.json').map(p => [p.lessonId, p]));
const review = (() => { const m = read('review-data.js').match(/=\s*(\{[\s\S]*\})\s*;?\s*$/); return m ? JSON.parse(m[1]) : {}; })();
const lessons = index.map((m, i) => {
  const body = exists(`next/content/lessons/${m.id}.json`) ? json(`next/content/lessons/${m.id}.json`) : null;
  const api = exists(`api/${m.slug}.json`) ? json(`api/${m.slug}.json`) : {};
  return { ...m, body, api, predict: predictions[m.id], review: review[m.id], pos: i };
}).filter(l => l.body);
lessons.forEach((l, i) => { l.next = lessons[(i + 1) % lessons.length]; l.prev = lessons[(i - 1 + lessons.length) % lessons.length]; });

/* ---------- assets: content-hashed directory so they can be cached forever ---------- */
const SRC = join(NEXT, 'src');
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const hash = createHash('sha1').update(walk(SRC).sort().map(f => f + readFileSync(f)).join('') + read('package.json')).digest('hex').slice(0, 10);
const A = `/a/${hash}`;
rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'a', hash), { recursive: true });
// bundle: tree-shaken, minified ES modules with shared chunks; each lesson lazy-loads only its own 3D scene
await esbuild.build({
  entryPoints: ['lesson', 'home', 'atlas', 'verify-worker', 'scene-preview'].map(n => join(SRC, n + '.js')).filter(f => existsSync(f)),
  bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2020', outdir: join(DIST, 'a', hash),
  entryNames: '[name]', chunkNames: 'c/[name]-[hash]', legalComments: 'none', logLevel: 'warning',
  define: { __VERIFY_WORKER_URL__: JSON.stringify(`${A}/verify-worker.js`) },
});
cpSync(join(SRC, 'styles.css'), join(DIST, 'a', hash, 'styles.css'));
for (const p of ['book', 'og', 'pics', 'api', '.well-known', 'favicon.svg', 'favicon.ico', 'favicon-32.png', 'apple-touch-icon.png', 'browserconfig.xml',
  'manifest.json', 'robots.txt', 'sitemap.xml', 'llms.txt', 'humans.txt', 'googledd71b2c9dc406b03.html', '_redirects',
  ...readdirSync(ROOT).filter(f => /^embryo-.*\.(png|jpe?g|webp)$/.test(f))]) {
  if (exists(p)) cpSync(join(ROOT, p), join(DIST, p), { recursive: true });
}

/* ---------- html helpers ---------- */
const SITE = 'https://bequran.netlify.app';
const seoBlock = file => {
  const m = read(file).match(/<!-- seo:start[^>]*-->([\s\S]*?)<!-- seo:end -->/);
  return m ? m[1].replace(/(href|content)="(?!https?:|#|\/|data:)([^"]+\.(?:svg|png|ico|json|jpg))"/g, '$1="/$2"').trim() : '';
};
const FONTS = 'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,400&family=Inter:wght@400;500;600&display=swap';
const ICON = {
  moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  grid: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  atlas: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};
const MARK = `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="var(--gold)" stroke-width="1.6"><rect x="7" y="7" width="18" height="18" rx="2"/><rect x="7" y="7" width="18" height="18" rx="2" transform="rotate(45 16 16)"/></g><circle cx="16" cy="16" r="3.2" fill="var(--gold)"/></svg>`;

const page = ({ head, body, script, accent = '#d9b56c', title }) => `<!doctype html>
<html lang="en" data-theme="dark" style="--accent:${accent}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
${head}
<script>try{var t=localStorage.getItem('qn_theme')||'system';document.documentElement.dataset.theme=t==='light'||(t==='system'&&matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark'}catch(e){}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="${A}/styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="progress-line" aria-hidden="true"></div>
<header class="bar">
  <a class="brand" href="/">${MARK}<span>BeQuran</span></a>
  <span class="bar-title">${script === 'lesson.js' ? esc(title.split(' - ')[0]) : ''}</span>
  <span class="bar-spacer"></span>
  <span class="chip xp" data-xp title="Your XP">0 XP</span>
  <a class="chip" href="/atlas.html">${ICON.atlas}<span>Atlas</span></a>
  <a class="chip" href="/#lessons">${ICON.grid}<span>Lessons</span></a>
  <button class="chip icon-btn" data-theme-toggle aria-label="Toggle light or dark theme">${ICON.moon}</button>
</header>
${body}
<footer class="foot">BeQuran · Predict, read, verify. Every count on this site is re-checked live against the Uthmani Quran text in your browser.<br><a href="/api/lessons.json">Open data</a> · <a href="/llms.txt">llms.txt</a> · <a href="/sitemap.xml">Sitemap</a></footer>
<script type="module" src="${A}/${script}"></script>
</body>
</html>`;

/* ---------- lesson page ---------- */
const optionHTML = (o, i) => `<button class="option" data-i="${i}"><kbd>${'ABCDEF'[i]}</kbd><span><b>${o.text}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</span></button>`;
const chNum = (n, label) => `<div class="ch-num"><b>${String(n).padStart(2, '0')}</b><span></span><b>${esc(label)}</b></div>`;
const mins = l => Math.max(3, Math.round((JSON.stringify(l.body).length / 6) / 220));

function lessonPage(l) {
  const b = l.body, ref = l.title && /^\d+:\d+/.test(l.title) ? l.title : (b.verses?.[0]?.ref || '');
  const ch = []; let n = 0;
  const qs = b.questions || [];
  const [q1, ...qRest] = qs;

  if (l.predict && !l.predict.skip) ch.push({ id: 'predict', label: 'Predict', gate: true, html: `
    ${chNum(++n, 'Predict')}<h2 class="ch-title">Before you read anything, make a guess.</h2>
    <p class="ch-lede">Committing to an answer first makes the reveal mean something. There's no penalty for being wrong.</p>
    <div class="predict" data-in><p class="predict-q">${esc(l.predict.question)}</p><div data-predict></div></div>` });

  ch.push({ id: 'verse', label: 'The verse', html: `
    ${chNum(++n, 'The verse')}<h2 class="ch-title">${b.title ? esc(b.title) : esc(l.hook)}</h2>
    ${b.subtitle ? `<p class="ch-lede">${b.subtitle}</p>` : ''}
    ${(b.verses || []).map(v => `<figure class="verse" data-verse>
      <div class="verse-ref"><span>Quran ${esc(v.ref)}</span><span>${esc(v.surah || '')}</span></div>
      <p class="verse-ar" lang="ar" dir="rtl">${v.ar}</p>
      <figcaption class="verse-en">${v.en || ''}</figcaption></figure>`).join('')}
    ${b.claim ? `<div class="claim" data-in><small>${esc(b.claim.label || 'The claim')}</small><p>${b.claim.html}</p></div>` : ''}` });

  const qChapter = (q, k) => ({ id: `q${k + 1}`, label: `Question ${k + 1}`, gate: true, html: `
    ${chNum(++n, 'Question')}<p class="q-prompt">${q.prompt}</p>
    ${q.hint ? `<p class="ch-lede" style="margin-top:-14px">${q.hint}</p>` : ''}
    <div class="options choices" data-q="${k}">${q.options.map(optionHTML).join('')}</div><div data-explain></div>` });
  if (q1) ch.push(qChapter(q1, 0));

  if (b.lab) ch.push({ id: 'lab', label: 'The lab', gate: true, html: `
    ${chNum(++n, 'The lab')}<h2 class="ch-title">${b.lab.prompt || 'Run the experiment.'}</h2>
    ${b.lab.caption ? `<p class="ch-lede">${b.lab.caption}</p>` : ''}
    <div class="stage3d" data-stage3d aria-label="Interactive 3D model. Drag to rotate."></div>
    <div class="lab" data-lab><div class="lab-stage"></div>
      <div class="lab-controls"><button class="btn" data-run>Run it <span class="arrow">→</span></button></div>
      ${b.lab.result ? `<div class="lab-result" hidden><h3>${b.lab.result.title || ''}</h3><p>${b.lab.result.html || ''}</p></div>` : ''}</div>`, wide: true });

  if (!b.lab) ch.push({ id: 'explore', label: 'Explore', html: `
    ${chNum(++n, 'Explore')}<h2 class="ch-title">See it for yourself.</h2><p class="ch-lede">Drag to turn the model and use the controls to explore.</p>
    <div class="stage3d" data-stage3d aria-label="Interactive 3D model. Drag to rotate."></div>`, wide: true });
  qRest.forEach((q, k) => ch.push(qChapter(q, k + 1)));

  const v = b.verdict || {};
  const table = v.table?.rows?.length ? (() => {
    const cols = Math.max(v.table.head?.length || 0, ...v.table.rows.map(r => r.length));
    const two = cols === 2, tpl = two ? '' : ` style="grid-template-columns:repeat(${cols},1fr)"`;
    return `<div class="match" data-match>
      ${v.table.head?.length ? `<div class="match-head"${tpl}>${v.table.head.map(h => `<div>${h}</div>`).join('')}${two ? '<div></div>' : ''}</div>` : ''}
      ${v.table.rows.map((r, i) => `<div class="match-row" style="transition-delay:${i * 120}ms;${two ? '' : `grid-template-columns:repeat(${cols},1fr)`}">${r.map(c => `<div>${c ?? ''}</div>`).join('')}${two ? '<div class="chk">✓</div>' : ''}</div>`).join('')}</div>`;
  })() : '';
  const extras = (b.extras || []).map(x => x.kind === 'image' ? `<div class="extra" data-in><figure><img src="/${esc(x.src)}" alt="${esc(x.alt || '')}" loading="lazy">${x.caption ? `<figcaption>${x.caption}</figcaption>` : ''}</figure></div>`
    : x.kind === 'sources' ? `<div class="extra" data-in><h3>Sources</h3><ul>${(x.items || []).map(s => `<li>${s.url ? `<a href="${esc(s.url)}" rel="noopener">${s.label || s.url}</a>` : s.label}</li>`).join('')}</ul></div>`
    : `<div class="extra" data-in>${x.title ? `<h3>${x.title}</h3>` : ''}${x.html ? `<p>${x.html}</p>` : ''}</div>`).join('');
  ch.push({ id: 'verdict', label: 'Verdict', html: `
    <div class="verdict-head"><svg class="seal" viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="54" fill="none" stroke-width="2"/><circle class="fill" cx="60" cy="60" r="54" fill="none" stroke-width="3" stroke-linecap="round" transform="rotate(-90 60 60)"/><path d="M40 61l13 13 28-30" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      ${chNum(++n, 'Verdict').replace('class="ch-num"', 'class="ch-num" style="justify-content:center"')}
      <h2>${v.title || ''}</h2>${v.html ? `<p>${v.html}</p>` : ''}</div>
    ${v.stats?.length ? `<div class="stats">${v.stats.map(s => `<div class="stat" data-in><b data-stat="${esc(JSON.stringify(s))}">${esc((s.prefix || '') + (typeof s.value === 'number' ? s.value.toLocaleString('en-US') : s.value) + (s.suffix || ''))}</b><span>${s.label || ''}</span></div>`).join('')}</div>` : ''}
    ${table}
    ${v.takeaway ? `<div class="takeaway" data-in><h3>${v.takeaway.title || ''}</h3><p>${v.takeaway.html || ''}</p></div>` : ''}
    ${extras}` });

  if (b.validator?.groups?.length) ch.push({ id: 'verify', label: 'Verify it', html: `
    ${chNum(++n, 'Verify it yourself')}<h2 class="ch-title">Don't take our word for it.</h2>
    <p class="ch-lede">${b.validator.subtitle ? esc(b.validator.subtitle) + '. ' : ''}Every verse below is pulled live from the full Uthmani text, and the word is found and lit up in your browser. You can also count any Arabic word yourself.</p>
    <div class="verify" data-verify><noscript>Turn on JavaScript to run the live verifier.</noscript></div>`, wide: true });

  const nx = l.next, faqs = l.api.faqs || [];
  ch.push({ id: 'next', label: 'Next', html: `
    <a class="next-card" href="/${nx.slug}.html" style="--next:${nx.accent}"><div><small>Next lesson · ${String(nx.pos + 1).padStart(2, '0')}</small><h3>${esc(nx.hook)}</h3><p>${esc(nx.teaser || '')}</p></div><div class="ar" lang="ar">${esc(nx.ar || '')}</div></a>
    <div class="end-actions"><a class="btn ghost" href="/#lessons">All lessons</a><button class="btn gold" data-card>Make my share card</button><button class="btn ghost" data-share>Share link</button><a class="btn ghost" href="/atlas.html#lesson=${l.id}">See it in the Atlas</a></div>
    ${faqs.length ? `<div class="faq"><h2 class="ch-title" style="font-size:30px">Questions people ask</h2>${faqs.map(f => `<details><summary>${esc(f.q || f.question)}</summary><p>${esc(f.a || f.answer)}</p></details>`).join('')}</div>` : ''}` });

  const data = {
    id: l.id, n: l.pos + 1, hook: l.hook, accent: l.accent, category: l.cat, ar: l.ar || '', ref, slug: l.slug, verdictTitle: (b.verdict || {}).title || '',
    predict: l.predict && !l.predict.skip ? l.predict : null,
    questions: qs.map(q => ({ correct: q.options.findIndex(o => o.correct), explain: q.explain || '' })),
    lab: b.lab ? { kind: b.lab.kind, params: b.lab.params || {} } : null,
    validator: b.validator || null,
    scene3d: (() => { const f = `next/content/scenes/${l.id}.json`; const sc = exists(f) ? json(f) : { scene: 'calligraphy', params: {} }; sc.params = { text: l.ar || '', ...(sc.params || {}) }; return sc; })(),
  };
  const body = `
<nav class="rail" aria-label="Lesson chapters">${ch.map(c => `<a href="#${c.id}" data-for="${c.id}"><i></i><span>${esc(c.label)}</span></a>`).join('')}</nav>
<main id="main" class="journey">
  <section class="hero" aria-labelledby="h1">
    <canvas class="sky" aria-hidden="true"></canvas>
    <div class="hero3d" data-hero3d aria-hidden="true"></div>
    <div class="hero-inner">
      <div class="hero-ar" lang="ar" dir="rtl">${esc(l.ar || '')}</div>
      <div class="eyebrow">Lesson ${String(l.pos + 1).padStart(2, '0')} · ${esc(b.eyebrow || l.catLabel || '')}</div>
      <h1 id="h1">${esc(l.hook)}</h1>
      <p class="lede">${esc(l.teaser || '')}</p>
      <div class="hero-meta">
        <a class="btn" href="#${ch[0].id}" data-begin>Begin <span class="arrow">↓</span></a>
        ${ref ? `<span class="chip" style="cursor:default">Quran ${esc(ref)}</span>` : ''}
        <span class="chip" style="cursor:default">${mins(l)} min · interactive</span>
      </div>
    </div>
    <div class="scroll-cue" aria-hidden="true"></div>
  </section>
  ${ch.map(c => `<section class="chapter${c.wide ? ' wide' : ''}" id="${c.id}"${c.gate ? ' data-gate' : ''}><div class="wrap">${c.html}</div></section>`).join('\n  ')}
</main>
<script type="application/json" id="lesson-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  const seo = seoBlock(l.url);
  return page({ title: l.api.title || `${l.hook} - BeQuran`, head: seo, body, script: 'lesson.js', accent: l.accent });
}

/* ---------- home ---------- */
function homePage() {
  const cats = [...new Map(lessons.map(l => [l.cat, l.catLabel])).entries()];
  const occ = lessons.reduce((a, l) => a + (l.body.validator?.groups || []).reduce((s, g) => s + (g.occurrences?.length || 0), 0), 0);
  const cards = lessons.map((l, i) => `
    <a class="card${i === 0 ? ' feature' : ''}" href="/${l.slug}.html" data-id="${l.id}" data-cat="${l.cat}" data-text="${esc((l.hook + ' ' + l.teaser + ' ' + l.catLabel + ' ' + (l.title || '')).toLowerCase())}" style="--c:${l.accent}">
      <span class="num">${String(i + 1).padStart(2, '0')}</span><span class="cat">${esc(l.catLabel)}</span><span class="done-badge" aria-label="Completed">✓</span>
      <div class="ar" lang="ar" dir="rtl">${esc(l.ar || '')}</div>
      <h3>${esc(l.hook)}</h3>${/^\d+:\d+/.test(l.title || '') ? `<div class="ref">Quran ${esc(l.title)}</div>` : `<div class="ref">${esc(l.title || '')}</div>`}
      <p>${esc(l.teaser || '')}</p></a>`).join('');
  const reviewData = Object.fromEntries(lessons.filter(l => l.review).map(l => [l.id, { ...l.review, hook: l.hook, slug: l.slug }]));
  const body = `
<main id="main">
  <section class="home-hero">
    <canvas class="sky" aria-hidden="true"></canvas>
    <div class="hero3d" data-hero3d aria-hidden="true"></div>
    <div class="inner">
      <div class="hero-word" lang="ar" dir="rtl" aria-hidden="true">اقْرَأْ<small>Read · 96:1</small></div>
      <div class="eyebrow">${lessons.length} interactive lessons · Arabic text verified live</div>
      <h1>Read it. <em>Then check it yourself.</em></h1>
      <p class="lede">Scientific and numerical patterns in the Quran, taught the way they deserve: you predict first, read the verse in Arabic, run the experiment, then count every word against the full text in your own browser.</p>
      <div class="row"><a class="btn gold" href="/${lessons[0].slug}.html" data-start>Start lesson 01 <span class="arrow">→</span></a><a class="btn ghost" href="#lessons">Browse all ${lessons.length}</a></div>
      <div class="loop"><div><b>1 · Predict</b><span>Commit to a guess before you see a single verse.</span></div><div><b>2 · Discover</b><span>Read the Arabic, answer, run the lab.</span></div><div><b>3 · Verify</b><span>Every occurrence re-counted live from 6,236 verses.</span></div></div>
    </div>
  </section>
  <section class="section" id="you" hidden><div class="inner">
    <div class="dash">
      <div><a class="continue" href="/" data-continue><div><div class="eyebrow">Continue</div><h3 data-continue-title></h3></div><span class="btn">Resume <span class="arrow">→</span></span></a>
      <div class="journey-meter"><svg class="ring" viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke="var(--line-2)" stroke-width="6"/><circle data-ring cx="40" cy="40" r="34" fill="none" stroke="var(--gold)" stroke-width="6" stroke-linecap="round" stroke-dasharray="213.6" stroke-dashoffset="213.6" transform="rotate(-90 40 40)" style="transition:stroke-dashoffset 1.6s var(--ease)"/></svg><div><h3 data-meter-title></h3><p data-meter-sub></p></div></div></div>
      <div class="review" data-review><div class="eyebrow">Recall · 10 seconds</div><h3 data-review-q></h3><button class="btn ghost" data-review-show>Show answer</button><p class="answer" data-review-a></p></div>
    </div></div></section>
  <section class="section" id="lessons"><div class="inner">
    <div class="section-head"><div><div class="eyebrow">The library</div><h2>${lessons.length} lessons</h2></div></div>
    <div class="toolbar">
      <div class="filters" role="group" aria-label="Filter by subject"><button aria-pressed="true" data-cat="">All</button>${cats.map(([c, lbl]) => `<button aria-pressed="false" data-cat="${c}">${esc(lbl)}</button>`).join('')}</div>
      <label class="search">${ICON.search}<input type="search" placeholder="Search lessons…" aria-label="Search lessons"></label>
    </div>
    <div class="grid">${cards}</div><p class="empty" hidden>No lesson matches that search.</p>
  </div></section>
  <section class="section atlas-teaser"><div class="inner">
    <a class="atlas-cta" href="/atlas.html">
      <div><div class="eyebrow">New · The Atlas</div><h2>The whole Quran,<br><em>as one sky.</em></h2>
      <p>All 6,236 verses laid out as a spiral, one ring per surah. Type any Arabic word and watch every occurrence light up across the book. Compare two words. Hover any point to read the verse.</p>
      <span class="btn gold">Open the Atlas <span class="arrow">→</span></span></div>
      <canvas class="atlas-mini" aria-hidden="true"></canvas></a>
  </div></section>
  <section class="section"><div class="inner">
    <div class="section-head"><div><div class="eyebrow">Why trust it</div><h2>Nothing hidden.</h2></div></div>
    <div class="trust">
      <div><b>${occ.toLocaleString('en-US')}</b><span>word occurrences cited across the lessons. Each one is listed by verse and re-found in the Arabic text live.</span></div>
      <div><b>6,236</b><span>verses of the Uthmani text ship with the site, so you can count any word yourself with no server in between.</span></div>
      <div><b>${lessons.length}</b><span>lessons with the verse in Arabic, the claim, the evidence, and the method laid out step by step.</span></div>
    </div></div></section>
</main>
<script type="application/json" id="home-data">${JSON.stringify({ lessons: lessons.map(l => ({ id: l.id, slug: l.slug, hook: l.hook, accent: l.accent })), review: reviewData }).replace(/</g, '\\u003c')}</script>`;
  return page({ title: 'BeQuran - Interactive Scientific & Numerical Patterns in the Quran', head: seoBlock('index.html'), body, script: 'home.js' });
}

/* ---------- atlas ---------- */
const refsOf = l => {
  const out = [];
  for (const v of l.body.verses || []) {
    const m = String(v.ref || '').match(/^(\d+):(\d+)(?:\s*[–-]\s*(\d+))?/);
    if (m) for (let a = +m[2]; a <= +(m[3] || m[2]); a++) out.push([+m[1], a]);
  }
  return out;
};
function atlasPage() {
  const data = { lessons: lessons.map(l => ({ id: l.id, slug: l.slug, hook: l.hook, ar: l.ar || '', accent: l.accent,
    refs: refsOf(l), groups: (l.body.validator?.groups || []).filter(g => g.occurrences?.length).map(g => ({ label: g.label || '', color: g.color || l.accent, refs: g.occurrences.map(([s, a]) => [+s, +a]).filter(([s, a]) => s >= 1 && s <= 114 && a >= 1) })) })) };
  data.lessons.forEach(l => { if (!l.groups.length && !l.refs.length) l.empty = true; });
  data.lessons = data.lessons.filter(l => !l.empty);
  const pairs = [['البحر', 'البر'], ['الدنيا', 'الآخرة'], ['الملائكة', 'الشياطين'], ['الحياة', 'الموت'], ['الرجل', 'المرأة']];
  const body = `
<main id="main" class="atlas-page">
  <canvas id="atlas" aria-label="Map of all 6,236 verses of the Quran"></canvas>
  <div class="atlas-tip" hidden role="status"></div>
  <aside class="atlas-panel">
    <div class="eyebrow">The Atlas</div>
    <h1>The whole Quran, <em>as one sky.</em></h1>
    <p class="atlas-lede">Each point is one verse. Al-Fatiha sits at the centre and An-Nas at the rim, so every surah forms a ring. Search the real text, live in your browser.</p>
    <form class="atlas-form" autocomplete="off">
      <label><span style="--c:#e9c77f"></span><input name="a" lang="ar" dir="rtl" placeholder="كلمة أولى" aria-label="First Arabic word"></label>
      <label><span style="--c:var(--accent)"></span><input name="b" lang="ar" dir="rtl" placeholder="كلمة ثانية (اختياري)" aria-label="Second Arabic word, optional"></label>
      <button class="btn" type="submit">Light them up</button>
    </form>
    <div class="atlas-pairs">${pairs.map(([a, b]) => `<button class="chip" data-pair="${a}|${b}"><span lang="ar">${a}</span> · <span lang="ar">${b}</span></button>`).join('')}</div>
    <div class="atlas-out" aria-live="polite"></div>
    <div class="eyebrow" style="margin-top:22px">Light up a lesson</div>
    <div class="atlas-lessons"></div>
    <button class="chip" data-copy style="margin-top:16px">Share this view</button>
  </aside>
</main>
<script type="application/json" id="atlas-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  return page({ title: 'The Quran Atlas - every verse as one sky | BeQuran', head: `<meta name="description" content="An interactive map of all 6,236 verses of the Quran. Search any Arabic word and see every occurrence light up across the book, or compare two words."><link rel="canonical" href="${SITE}/atlas.html">`, body, script: 'atlas.js', accent: '#7dd3fc' });
}

/* ---------- write ---------- */
lessons.forEach(l => writeFileSync(join(DIST, `${l.slug}.html`), lessonPage(l)));
writeFileSync(join(DIST, 'index.html'), homePage());
writeFileSync(join(DIST, 'atlas.html'), atlasPage());
writeFileSync(join(DIST, '_scene.html'), page({ title: 'Scene preview', head: '<meta name="robots" content="noindex">', script: 'scene-preview.js',
  body: `<main id="main" style="padding:80px 20px"><div class="stage3d" data-stage3d style="max-width:1080px;margin:0 auto"></div><div class="hero" style="min-height:70vh;margin-top:30px"><div class="hero3d" data-hero3d></div></div></main><script type="application/json" id="scene-data">${JSON.stringify(Object.fromEntries(lessons.map(l => { const f = `next/content/scenes/${l.id}.json`; const sc = exists(f) ? json(f) : { scene: 'calligraphy', params: {} }; return [l.id, { ...sc, params: { text: l.ar || '', ...(sc.params || {}) }, accent: l.accent }]; }))).replace(/</g, '\\u003c')}</script>` }));
writeFileSync(join(DIST, '404.html'), page({ title: 'Not found - BeQuran', head: '<meta name="robots" content="noindex">', script: 'home.js',
  body: `<main id="main"><section class="home-hero"><canvas class="sky" aria-hidden="true"></canvas><div class="inner"><div class="eyebrow">404</div><h1>This page <em>isn't here.</em></h1><p class="lede">The lesson may have moved. Every lesson is in the library.</p><div class="row"><a class="btn gold" href="/#lessons">Open the library <span class="arrow">→</span></a></div></div></section></main>` }));
writeFileSync(join(DIST, 'sw.js'), readFileSync(join(NEXT, 'sw.js'), 'utf8').replace('__VERSION__', hash));
const themeJs = page({ head: '', body: '', script: '', title: '' }).match(/<script>([\s\S]*?)<\/script>/)[1];
writeFileSync(join(DIST, '_headers'), readFileSync(join(NEXT, '_headers'), 'utf8').replace('sha256-THEME', 'sha256-' + createHash('sha256').update(themeJs).digest('base64')));
console.log(`built ${lessons.length} lessons + home → next/dist (assets ${A})`);
