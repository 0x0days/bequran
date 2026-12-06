// Home: living sky, personal dashboard (continue, progress, streak, recall), filterable library.
import { $, $$, esc, fmt, store, initChrome, onView } from './core.js';
import { mountSky } from './sky.js';
import { initMotion } from './motion.js';

initChrome();
initMotion();
const sky = $('canvas.sky');
const stopSky = sky && mountSky(sky, { accent: '#6b8cff', mode: 4 });
const h3 = $('[data-hero3d]');
if (h3) import('./engine3d.js').then(m => m.mountScene(h3, { scene: 'calligraphy', params: { text: 'اقْرَأْ', offsetX: innerWidth > 980 ? 3.6 : 0, scale: innerWidth > 980 ? 1 : .7 }, accent: '#6b8cff', mode: 'hero' })).then(s => {
  if (!s) return; h3.classList.add('on'); sky.classList.add('off'); $('.hero-word')?.classList.add('off'); setTimeout(() => stopSky?.(), 1600);
});
const H = JSON.parse($('#home-data')?.textContent || '{"lessons":[],"review":{}}');
const done = store.done(), byId = Object.fromEntries(H.lessons.map(l => [l.id, l]));

/* completed badges */
$$('.card').forEach(c => c.classList.toggle('done', done.has(c.dataset.id)));

/* cursor-follow glow on cards */
$$('.card').forEach(c => c.addEventListener('pointermove', e => {
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
  c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
}));

/* dashboard for returning readers */
const you = $('#you');
if (you && (done.size || store.profile().last)) {
  you.hidden = false;
  const last = byId[store.profile().last];
  const nextUp = last && !done.has(last.id) ? last : H.lessons.find(l => !done.has(l.id));
  const cont = $('[data-continue]');
  if (nextUp) { cont.href = `/${nextUp.slug}.html`; $('[data-continue-title]').textContent = nextUp.hook; const s = $('[data-start]'); if (s) { s.href = cont.href; s.firstChild.textContent = 'Continue: ' + nextUp.hook + ' '; } }
  else { $('[data-continue-title]').textContent = 'You have finished every lesson.'; cont.href = '#lessons'; }
  const pct = done.size / H.lessons.length, streak = store.streak();
  $('[data-meter-title]').textContent = `${done.size} of ${H.lessons.length} lessons`;
  $('[data-meter-sub]').textContent = `${fmt(store.xp())} XP${streak > 1 ? ` · ${streak}-day streak` : ''}`;
  onView($('[data-ring]'), r => r.style.strokeDashoffset = 213.6 * (1 - pct));

  /* spaced recall: pick a finished lesson, rotate daily */
  const pool = [...done].filter(id => H.review[id]);
  const rv = $('[data-review]');
  if (pool.length) {
    const day = Math.floor(Date.now() / 864e5), item = H.review[pool[day % pool.length]];
    $('[data-review-q]').textContent = item.q;
    $('[data-review-a]').innerHTML = `${esc(item.a)} <a class="chip" style="margin-left:8px" href="/${item.slug}.html">Revisit ${esc(item.hook)}</a>`;
    $('[data-review-show]').addEventListener('click', e => { rv.classList.add('open'); e.currentTarget.hidden = true; });
  } else rv.hidden = true;
}

/* filter + search */
const cards = $$('.card'), empty = $('.empty'), q = $('.search input');
let cat = '';
const apply = () => {
  const t = (q?.value || '').trim().toLowerCase(); let shown = 0;
  cards.forEach(c => { const ok = (!cat || c.dataset.cat === cat) && (!t || c.dataset.text.includes(t)); c.hidden = !ok; shown += ok; c.classList.toggle('feature', ok && !cat && !t && c === cards[0]); });
  if (empty) empty.hidden = shown > 0;
};
$$('.filters button').forEach(b => b.addEventListener('click', () => { cat = b.dataset.cat; $$('.filters button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); apply(); }));
q?.addEventListener('input', apply);
addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q?.focus(); q?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } });

/* atlas teaser: the whole book as a slowly turning spiral of 6,236 points */
const mini = $('.atlas-mini');
if (mini) {
  const g = mini.getContext('2d'), N = 6236, GA = Math.PI * (3 - Math.sqrt(5));
  let rot = 0, on = false;
  const draw = () => {
    const d = Math.min(devicePixelRatio || 1, 2), w = mini.clientWidth, h = mini.clientHeight;
    if (mini.width !== w * d) { mini.width = w * d; mini.height = h * d; }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    const R = Math.min(w, h) * .47, light = document.documentElement.dataset.theme === 'light';
    for (let i = 0; i < N; i++) {
      const r = Math.sqrt(i + 3) / Math.sqrt(N + 3) * R, t = i * GA + rot, x = w / 2 + Math.cos(t) * r, y = h / 2 + Math.sin(t) * r;
      const lit = (i * 2654435761 >>> 0) % 97 === 0;
      g.fillStyle = lit ? '#e9c77f' : light ? 'rgba(60,45,20,.28)' : 'rgba(236,230,218,.28)';
      const s = lit ? 3 : 1.4; g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    rot += .0012; if (on && !matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(draw);
  };
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) requestAnimationFrame(draw); }).observe(mini);
  draw();
}
