// Shared runtime: theme, progress, motion helpers, toasts. Used by every page.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmt = (v, d = 0) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const sleep = ms => new Promise(r => setTimeout(r, reduced() ? 0 : ms));

/* ---------- theme ---------- */
const THEME_KEY = 'qn_theme';
export function applyTheme(t = localStorage.getItem(THEME_KEY) || 'system') {
  const dark = t === 'dark' || (t === 'system' && !matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  dispatchEvent(new Event('themechange'));
}
export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  applyTheme(next);
}

/* ---------- progress (keeps the v1 keys so existing visitors keep their history) ---------- */
const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const store = {
  done: () => new Set(read('qn_done', [])),
  xp: () => +read('qn_xp', 0) || 0,
  profile: () => read('qn2_profile', { predictions: {}, last: null, days: [] }),
  complete(id, xp = 30) {
    const d = this.done(); const fresh = !d.has(id);
    if (fresh) { d.add(id); write('qn_done', [...d]); write('qn_xp', this.xp() + xp); }
    this.touch(id);
    return fresh;
  },
  addXp(n) { write('qn_xp', this.xp() + n); },
  touch(id) {
    const p = this.profile(); p.last = id;
    const today = new Date().toISOString().slice(0, 10);
    if (!p.days.includes(today)) p.days = [...p.days, today].slice(-60);
    write('qn2_profile', p);
  },
  predict(id, guess, truth) { const p = this.profile(); p.predictions[id] = { guess, truth, at: Date.now() }; write('qn2_profile', p); },
  streak() {
    const days = new Set(this.profile().days); let s = 0; const d = new Date();
    if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
    while (days.has(d.toISOString().slice(0, 10))) { s++; d.setDate(d.getDate() - 1); }
    return s;
  },
};

/* ---------- motion ---------- */
export const ease = t => 1 - Math.pow(1 - t, 4);
export function countUp(el, to, { from = 0, ms = 1600, decimals = 0, prefix = '', suffix = '' } = {}) {
  return new Promise(res => {
    if (reduced()) { el.textContent = prefix + fmt(to, decimals) + suffix; return res(); }
    const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / ms);
      el.textContent = prefix + fmt(from + (to - from) * ease(p), decimals) + suffix;
      p < 1 ? requestAnimationFrame(step) : res();
    };
    requestAnimationFrame(step);
  });
}
export function onView(els, fn, opts = { threshold: .25 }) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); } }), opts);
  [].concat(els).forEach(el => el && io.observe(el));
  return io;
}
export function revealOnScroll(root = document) {
  onView($$('[data-in]', root), el => el.classList.add('in'), { threshold: .12, rootMargin: '0px 0px -8% 0px' });
}

/* ---------- toast ---------- */
let toastEl, toastT;
export function toast(text, icon = '✦') {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
  toastEl.innerHTML = `<i>${esc(icon)}</i><span>${esc(text)}</span>`;
  requestAnimationFrame(() => toastEl.classList.add('show'));
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

/* ---------- chrome shared by all pages ---------- */
export function initChrome() {
  document.documentElement.classList.add('js');
  applyTheme();
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => applyTheme());
  const bar = $('.bar');
  const line = $('.progress-line');
  const onScroll = () => {
    bar?.classList.toggle('solid', scrollY > 40);
    if (line) { const h = document.documentElement.scrollHeight - innerHeight; line.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; }
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $$('[data-theme-toggle]').forEach(b => b.addEventListener('click', toggleTheme));
  $$('[data-xp]').forEach(el => el.textContent = fmt(store.xp()) + ' XP');
  revealOnScroll();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
}

export function share(title, url = location.href) {
  if (navigator.share) return navigator.share({ title, url }).catch(() => {});
  navigator.clipboard?.writeText(url).then(() => toast('Link copied', '⧉'));
}
