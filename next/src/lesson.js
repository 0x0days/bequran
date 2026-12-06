// Lesson engine: hydrates a prerendered lesson into a gated, cinematic journey.
// predict -> verse -> question -> lab -> question(s) -> verdict -> live verification -> next
import { $, $$, esc, fmt, countUp, onView, sleep, store, toast, share, initChrome, reduced } from './core.js';
import { mountSky } from './sky.js';
import { initMotion } from './motion.js';
import { mountLab } from './labs.js';
import { mountVerify } from './verify.js';

initChrome();
initMotion();
const D = JSON.parse($('#lesson-data').textContent);
const alreadyDone = store.done().has(D.id);
store.touch(D.id);

/* ---------- 3D: the lesson's own world, ambient in the hero and hands-on in the lab ---------- */
// Budget: at most two live WebGL stages per page (hero + lab), one on weak devices. A stage mounts as it nears the
// viewport and the engine stops its render loop whenever it is off screen (zero draw calls), so a parked stage
// costs memory only. The lab holds the reader's progress, so once mounted it is never evicted: only the hero
// (stateless, ambient) gives up its slot. If the GPU drops a context (memory pressure, driver reset) and does not
// hand it back, that stage is released, the budget shrinks to one, and it remounts when the reader returns to it.
const engine = () => import('./engine3d.js');
const hero3d = $('[data-hero3d]');
const skyCanvas = $('.hero canvas.sky');
const weakGPU = (navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2;
let budget = weakGPU ? 1 : 2;
const stages = [];
const liveCount = () => stages.filter(o => o.inst || o.busy).length;
const syncAll = () => stages.forEach(o => o.sync());
const stopSky = mountSky(skyCanvas, { accent: D.accent, category: D.category });
let skyGone = false;
function heroOn(ok) {
  if (!ok) return; skyCanvas.classList.add('off');
  if (!skyGone) { skyGone = true; setTimeout(() => stopSky?.(), 1600); }
}
function heroOff() {
  // the sky's own context is gone; leave a static glow (no GL) behind the hero instead of an empty band
  if (!skyGone) return;
  skyCanvas.style.background = `radial-gradient(80% 60% at 50% 30%, ${D.accent}33, transparent)`; skyCanvas.classList.remove('off');
}
function stage(host, mode, onMount) {
  const st = { host, mode, near: false, inst: null, busy: false, failed: false };
  const release = () => { st.inst?.dispose(); st.inst = null; if (mode === 'hero') heroOff(); };
  st.sync = async () => {
    if (st.busy || st.failed || !st.near || st.inst) return;
    if (liveCount() >= budget) {
      // make room by parking the hero if it is out of range; a lab is never evicted to make room
      const victim = stages.find(o => o !== st && o.inst && o.mode === 'hero' && (!o.near || mode === 'lab'));
      if (!victim) return; // wait: a slot frees up only through context loss
      victim.release();
    }
    st.busy = true;
    st.inst = await engine().then(m => m.mountScene(host, { ...D.scene3d, accent: D.accent, mode, weak: weakGPU, onLost })).catch(e => { console.warn('3d mount failed', e); return null; });
    st.busy = false;
    if (!st.inst) { st.failed = true; onMount(false); return syncAll(); }
    host.classList.add('on'); onMount(true);
    syncAll(); // state may have changed while loading
  };
  // the engine reports a lost context it could not get back: free the slot and tighten the budget
  const onLost = () => { budget = 1; release(); syncAll(); };
  st.release = release;
  new IntersectionObserver(([e]) => { st.near = e.isIntersecting; st.sync(); }, { rootMargin: '300px 0px' }).observe(host);
  stages.push(st);
}
if (hero3d && D.scene3d) stage(hero3d, 'hero', heroOn);
function mount3d(host) {
  if (D.scene3d) stage(host, 'lab', ok => { if (!ok) host.hidden = true; });
  else host.hidden = true;
}

/* ---------- gating: chapters after an unsolved gate stay hidden until it is solved ---------- */
const chapters = $$('.journey > .chapter');
const rail = $('.rail');
function relock() {
  let locked = false;
  chapters.forEach(c => {
    c.classList.toggle('locked', locked);
    $(`.rail a[data-for="${c.id}"]`)?.classList.toggle('lock', locked);
    if (!locked && c.hasAttribute('data-gate') && !c.dataset.solved) locked = true;
  });
}
function solve(ch, { scroll = true } = {}) {
  ch.dataset.solved = '1';
  $(`.rail a[data-for="${ch.id}"]`)?.classList.add('done');
  const before = new Set(chapters.filter(c => c.classList.contains('locked')));
  relock();
  const opened = chapters.filter(c => before.has(c) && !c.classList.contains('locked'));
  opened.forEach(c => { c.classList.add('reveal-in'); hydrate(c); });
  dispatchEvent(new Event('chapterunlock'));
  if (scroll && opened[0]) setTimeout(() => window.__lenis ? window.__lenis.scrollTo(opened[0], { offset: -60, duration: 1.8 }) : opened[0].scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }), 650);
}
if (!alreadyDone) relock();

/* chapter rail: highlight the chapter in view */
const railObs = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) $$('.rail a').forEach(a => a.classList.toggle('here', a.dataset.for === e.target.id));
}), { rootMargin: '-45% 0px -50% 0px' });
chapters.forEach(c => railObs.observe(c));
addEventListener('scroll', () => rail?.classList.toggle('on', scrollY > innerHeight * .6), { passive: true });

/* ---------- predict ---------- */
function mountPredict(root, P) {
  const ch = root.closest('.chapter');
  const truthLabel = P.correctLabel || String(P.correct);
  const finish = (guessLabel, close, extra = '') => {
    root.innerHTML = `<div class="predict-result">
      <div class="pr-compare"><div class="pr-cell"><small>Your guess</small><b>${esc(guessLabel)}</b></div><div class="pr-cell truth"><small>The answer</small><b>${esc(truthLabel)}</b></div></div>
      <p class="pr-verdict">${close}</p>${extra}<p class="pr-hint">${esc(P.reactionHint || '')}</p>
      <button class="btn" data-go>See what the Quran says <span class="arrow">↓</span></button></div>`;
    $('[data-go]', root).addEventListener('click', () => solve(ch));
  };
  if (P.inputType === 'slider') {
    const mid = Math.round(((+P.min + +P.max) / 2) / (+P.step || 1)) * (+P.step || 1);
    root.innerHTML = `<div class="dial"><div class="dial-value" data-v>${fmt(mid)}</div><div class="dial-unit">${esc(P.unit || '')}</div></div>
      <input class="slider" type="range" min="${P.min}" max="${P.max}" step="${P.step || 1}" value="${mid}" aria-label="${esc(P.question)}">
      <div class="ratio-cap"><span>${fmt(P.min)}</span><span>${fmt(P.max)}</span></div>
      <div class="predict-actions"><button class="btn" data-lock>Lock in my guess</button></div>`;
    const s = $('input', root), v = $('[data-v]', root);
    const upd = () => { v.textContent = fmt(+s.value, String(P.step).includes('.') ? String(P.step).split('.')[1].length : 0); s.style.setProperty('--p', ((s.value - P.min) / (P.max - P.min) * 100) + '%'); };
    s.addEventListener('input', upd); upd();
    $('[data-lock]', root).addEventListener('click', () => {
      const g = +s.value, err = Math.abs(g - P.correct) / Math.max(1e-9, P.max - P.min);
      store.predict(D.id, g, P.correct);
      const close = err < .02 ? 'Remarkably close. Most people miss by far more.' : err < .1 ? 'Close. You were within 10% of the full range.' : 'Most people guess wide of this one.';
      if (err < .02) store.addXp(10);
      finish(`${fmt(g, String(P.step).includes('.') ? 1 : 0)}${P.unit === '%' ? '%' : ''}`, close);
    });
  } else {
    root.innerHTML = `<div class="choices">${(P.choices || []).map((c, i) => `<button class="option" data-c="${esc(c)}"><kbd>${'ABCDEF'[i]}</kbd><span><b>${esc(c)}</b></span></button>`).join('')}</div>`;
    $$('.option', root).forEach(b => b.addEventListener('click', () => {
      const right = b.dataset.c === String(P.correct);
      store.predict(D.id, b.dataset.c, P.correct);
      if (right) store.addXp(10);
      finish(b.dataset.c, right ? 'You called it.' : 'Not this time, and that\'s exactly why it\'s worth a look.');
    }));
  }
}

/* ---------- questions ---------- */
function mountQuestion(box) {
  const k = +box.dataset.q, Q = D.questions[k], ch = box.closest('.chapter'), opts = $$('.option', box);
  let tries = 0;
  const pick = b => {
    if (box.classList.contains('solved')) return;
    const i = +b.dataset.i;
    if (i === Q.correct) {
      b.classList.add('right'); box.classList.add('solved');
      if (tries === 0) { store.addXp(5); toast('First try · +5 XP', '✓'); }
      const ex = $('[data-explain]', ch);
      ex.innerHTML = `<div class="explain" role="status"><div class="tick">✓</div><div><p>${esc(Q.explain)}</p><button class="btn" data-go>Continue <span class="arrow">↓</span></button></div></div>`;
      $('[data-go]', ex).addEventListener('click', () => solve(ch));
      $('[data-go]', ex).focus({ preventScroll: true });
    } else { tries++; b.classList.remove('wrong'); void b.offsetWidth; b.classList.add('wrong', 'tried'); }
  };
  opts.forEach(b => b.addEventListener('click', () => pick(b)));
  ch.addEventListener('keydown', e => { const i = 'abcdef'.indexOf(e.key.toLowerCase()); if (i >= 0 && opts[i]) pick(opts[i]); });
  ch.tabIndex = -1;
}

/* ---------- verse: words surface one by one ---------- */
function mountVerse(fig) {
  const ar = $('.verse-ar', fig);
  // wrap words (preserving <mark>) so they can be revealed in sequence
  const walk = node => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(w => { if (!w) return; if (/^\s+$/.test(w)) frag.append(w); else { const s = document.createElement('span'); s.className = 'w'; s.textContent = w; frag.append(s); } });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
  };
  walk(ar);
  const words = $$('.w', ar);
  words.forEach((w, i) => w.style.transitionDelay = (reduced() ? 0 : Math.min(i * 90, 2400)) + 'ms');
  onView(fig, () => fig.classList.add('lit'), { threshold: .35 });
}

/* ---------- verdict ---------- */
function mountVerdict(ch) {
  onView($('.verdict-head', ch), async () => {
    $('.seal', ch)?.classList.add('on');
    if (store.complete(D.id)) { await sleep(900); toast('Lesson complete · +30 XP', '★'); $$('[data-xp]').forEach(el => el.textContent = fmt(store.xp()) + ' XP'); }
  });
  $$('[data-stat]', ch).forEach(el => {
    const s = JSON.parse(el.dataset.stat), v = typeof s.value === 'number' ? s.value : parseFloat(String(s.value).replace(/,/g, ''));
    if (isNaN(v) || !/^[\d.,\s]+$/.test(String(s.value))) return;
    el.textContent = (s.prefix || '') + '0' + (s.suffix || '');
    onView(el, () => countUp(el, v, { decimals: s.decimals ?? (String(s.value).split('.')[1]?.length || 0), prefix: s.prefix || '', suffix: s.suffix || '', ms: 2000 }));
  });
  $$('[data-match]', ch).forEach(m => onView(m, () => m.classList.add('in')));
}

/* ---------- hydrate a chapter (once) ---------- */
const hydrated = new WeakSet();
function hydrate(ch) {
  if (hydrated.has(ch)) return; hydrated.add(ch);
  $$('[data-in]', ch).forEach(el => onView(el, e => e.classList.add('in'), { threshold: .1 }));
  if (ch.id === 'predict' && D.predict) mountPredict($('[data-predict]', ch), D.predict);
  $$('[data-verse]', ch).forEach(mountVerse);
  $$('[data-q]', ch).forEach(mountQuestion);
  $$('[data-stage3d]', ch).forEach(mount3d);
  const lab = $('[data-lab]', ch);
  if (lab && D.lab) mountLab(lab, D.lab, () => { const go = document.createElement('div'); go.className = 'lab-controls'; go.innerHTML = '<button class="btn">Continue <span class="arrow">↓</span></button>'; lab.append(go); go.firstChild.addEventListener('click', () => solve(ch)); });
  if (ch.id === 'verdict') mountVerdict(ch);
  const v = $('[data-verify]', ch); if (v && D.validator) mountVerify(v, D.validator);
  $('[data-share]', ch)?.addEventListener('click', () => share(document.title));
  $('[data-card]', ch)?.addEventListener('click', () => import('./share-card.js').then(m => m.openShareCard(D)));
}
chapters.forEach(c => { if (!c.classList.contains('locked')) hydrate(c); });
if (alreadyDone) chapters.forEach(c => { if (c.hasAttribute('data-gate')) { c.dataset.solved = '1'; $(`.rail a[data-for="${c.id}"]`)?.classList.add('done'); } });
