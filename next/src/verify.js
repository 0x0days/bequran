// "Don't take our word for it": every count is re-derived live from the Quran text in the reader's
// own browser. Shows each verse, the matched word lit up, and where it falls across the 114 surahs.
import { $, $$, esc, countUp, onView } from './core.js';

const TOTAL_VERSES = 6236;
// verse index offsets per surah (verse counts) so a mark can be placed on a 0..1 axis through the book
export const COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
export const START = COUNTS.reduce((a, c, i) => (a.push((a[i - 1] || 0) + (COUNTS[i - 1] || 0)), a), []);
const pos = (s, a) => (START[s - 1] + a - 1) / TOTAL_VERSES;

let worker, seq = 0; const pending = new Map();
export function ask(msg) {
  if (!worker) {
    // The worker is its own esbuild entry; build.mjs injects its absolute URL (this module may land in a shared chunk)
    worker = new Worker(typeof __VERIFY_WORKER_URL__ === 'string' ? __VERIFY_WORKER_URL__ : new URL('verify-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => { const p = pending.get(data.id); if (!p) return; pending.delete(data.id); data.error ? p.rej(data.error) : p.res(data.out); };
    // a worker that fails to load must not leave the UI stuck on "Loading…"
    worker.onerror = e => { pending.forEach(p => p.rej(e.message || 'worker failed')); pending.clear(); worker = null; };
  }
  const id = ++seq;
  return new Promise((res, rej) => { pending.set(id, { res, rej }); worker.postMessage({ ...msg, id, url: '/book/quran-uthmani.txt' }); });
}

const verseHTML = (v, c) => `<div class="v-verse${v.missing || !v.hits?.length ? ' miss' : ''}" style="--c:${c}">
  <div class="ref">${v.s}:${v.a}</div>
  <div class="ar" lang="ar">${v.missing ? '—' : v.tokens.map((t, i) => v.hits.includes(i) ? `<span class="hit">${esc(t)}</span>` : esc(t)).join(' ')}</div></div>`;

export function mountVerify(root, cfg) {
  const groups = (cfg.groups || []).filter(g => g.arabic && g.occurrences?.length);
  if (!groups.length) { root.closest('.chapter')?.remove(); return; }
  root.innerHTML = `
    <div class="v-groups">${groups.map((g, i) => `
      <button class="v-group${i ? '' : ' on'}" style="--c:${g.color || 'var(--accent)'}" data-i="${i}">
        <div class="ar" lang="ar">${esc(g.arabic)}</div><b>${esc(g.label || '')}</b>
        <div class="v-n" data-n>0</div><small>listed occurrences</small></button>`).join('')}</div>
    <div class="v-status"><span class="pulse"></span><span data-status>Loading the full Quran text (6,236 verses)…</span></div>
    <div class="barcode" aria-hidden="true"></div>
    <div class="barcode-cap"><span>Al-Fatiha · 1</span><span>Where each occurrence sits in the Quran</span><span>An-Nas · 114</span></div>
    <div class="v-list" tabindex="0" aria-label="Verses"></div>
    <form class="v-search" autocomplete="off">
      <input name="q" lang="ar" dir="rtl" placeholder="ابحث عن كلمة…" aria-label="Search any Arabic word in the Quran">
      <button class="btn ghost" type="submit">Count it</button>
    </form>
    <div class="v-search-out" aria-live="polite">Try any Arabic word, e.g. <button type="button" class="chip" data-try="${esc(groups[0].arabic)}">${esc(groups[0].arabic)}</button></div>`;

  const results = [];
  const btns = $$('.v-group', root), bar = $('.barcode', root), list = $('.v-list', root), status = $('[data-status]', root);
  const show = i => {
    btns.forEach((b, j) => b.classList.toggle('on', i === j));
    const g = groups[i], c = g.color || 'var(--accent)', r = results[i];
    bar.innerHTML = g.occurrences.map(([s, a], k) => `<i style="left:${(pos(+s, +a) * 100).toFixed(2)}%;--c:${c};animation-delay:${Math.min(k * 12, 900)}ms"></i>`).join('');
    list.innerHTML = r ? r.map(v => verseHTML(v, c)).join('') : '';
  };
  btns.forEach(b => b.addEventListener('click', () => show(+b.dataset.i)));

  onView(root, async () => {
    btns.forEach((b, i) => countUp($('[data-n]', b), groups[i].occurrences.length, { ms: 1400 }));
    try {
      for (let i = 0; i < groups.length; i++) results[i] = await ask({ op: 'group', arabic: groups[i].arabic, forms: groups[i].forms, whole: groups[i].whole, occurrences: groups[i].occurrences });
      const found = results.flat().filter(v => v.hits?.length).length, total = results.flat().length;
      const words = results.flat().reduce((n, v) => n + (v.hits?.length || 0), 0);
      status.textContent = groups.every(g => g.whole) && found === total
        ? `Checked live against the Uthmani text: all ${total} listed verses found, ${words} words in all, shown below.`
        : found === total
        ? `Checked live against the Uthmani text: all ${total} listed verses contain the word, lit up below.`
        : `Checked live against the Uthmani text: ${found} of ${total} listed verses contain this exact form (lit up). The other ${total - found} are outlined: they use another form of the word (singular, plural, a different spelling) or belong to the same passage. Read them below and judge for yourself.`;
      status.parentElement.classList.add('ok');
      show(0);
    } catch { status.textContent = 'Could not load the Quran text. Check your connection and reload.'; }
  }, { threshold: .1 });

  const out = $('.v-search-out', root), form = $('form', root);
  const run = async term => {
    term = term.trim(); if (!term) return;
    out.textContent = 'Counting…';
    let r;
    try { r = await ask({ op: 'search', term }); } catch { out.textContent = 'Could not count that word. Check your connection and try again.'; return; }
    out.innerHTML = `<b>${r.words.toLocaleString()}</b> occurrences of <span lang="ar" class="ar">${esc(term)}</span> in ${r.verses.toLocaleString()} verses across ${r.surahs} surahs.`;
    bar.innerHTML = r.list.map(v => `<i style="left:${(pos(v.s, v.a) * 100).toFixed(2)}%;--c:var(--accent)"></i>`).join('');
    list.innerHTML = r.list.map(v => verseHTML(v, 'var(--accent)')).join('') + (r.verses > r.list.length ? `<p class="v-status">Showing the first ${r.list.length} verses.</p>` : '');
    btns.forEach(b => b.classList.remove('on'));
  };
  form.addEventListener('submit', e => { e.preventDefault(); run(form.q.value); });
  root.addEventListener('click', e => { const t = e.target.closest('[data-try]'); if (t) { form.q.value = t.dataset.try; run(t.dataset.try); } });
}
