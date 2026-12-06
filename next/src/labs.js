// Lab library: eight parametric, animated instruments. Each lesson picks one in data;
// the reader presses "Run" and watches the claim assemble itself.
import { $, $$, esc, fmt, countUp, sleep, reduced } from './core.js';

const num = v => (typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.\-]/g, '')));
const dec = v => { const s = String(v); return s.includes('.') ? Math.min(2, s.split('.')[1].length) : 0; };
const PALETTE = ['var(--accent)', 'var(--gold)', '#c084fc', '#5fd3a2', '#f472b6', '#fb923c'];

const LABS = {
  /* ---------- word counts: one dot per occurrence, then a ratio bar against reality ---------- */
  count(stage, p) {
    const items = p.items || [];
    const max = Math.max(...items.map(i => num(i.value) || 0), 1);
    const dotsCap = 160;
    stage.innerHTML = `<div class="tally">${items.map((it, i) => `
      <div class="tally-row" style="--c:${it.color || PALETTE[i]}">
        <div class="tally-label">${it.ar ? `<div class="ar" lang="ar">${esc(it.ar)}</div>` : ''}<b>${esc(it.label)}</b></div>
        <div class="dots" aria-hidden="true"></div>
        <div class="tally-num" data-n>0</div></div>`).join('')}</div><div class="ratio-wrap"></div>`;
    return async () => {
      const rows = $$('.tally-row', stage);
      const scale = max > dotsCap ? dotsCap / max : 1;
      await Promise.all(items.map(async (it, i) => {
        const n = num(it.value) || 0, dots = $('.dots', rows[i]), k = Math.round(n * scale);
        countUp($('[data-n]', rows[i]), n, { ms: 1800, decimals: dec(it.value) });
        for (let j = 0; j < k; j++) { dots.append(document.createElement('i')); if (j % Math.ceil(k / 40) === 0) await sleep(1800 / Math.min(k, 40)); }
      }));
      const wrap = $('.ratio-wrap', stage), total = items.reduce((a, i) => a + (num(i.value) || 0), 0);
      if (p.mode === 'equal' && items.length === 2 && num(items[0].value) === num(items[1].value)) {
        wrap.innerHTML = `<div class="equals">=</div>`; return;
      }
      if (p.mode !== 'total' && items.length >= 2 && total > 0 && items.every(i => num(i.value) > 0)) {
        const bar = (vals, cap) => `<div class="ratio-cap"><span>${cap}</span></div><div class="ratio-bar">${vals.map((v, i) =>
          `<div style="background:${items[i]?.color || PALETTE[i]}" data-w="${(v / vals.reduce((a, b) => a + b, 0) * 100).toFixed(2)}">${fmt(v / vals.reduce((a, b) => a + b, 0) * 100, 1)}%</div>`).join('')}</div>`;
        let html = bar(items.map(i => num(i.value) || 0), esc(p.caption || 'In the Quran'));
        const tv = p.target?.values?.map(num).filter(v => !isNaN(v));
        if (tv?.length >= 2) html += bar(tv, esc(p.target.label || 'Measured value'));
        else if (p.target?.label) html += `<div class="ratio-cap"><span>${esc(p.target.label)}${p.target.values ? ': ' + p.target.values.map(esc).join(' / ') + ' ' + esc(p.target.unit || '') : ''}</span></div>`;
        wrap.innerHTML = `<div class="ratio">${html}</div>`;
        await sleep(60); $$('[data-w]', wrap).forEach(d => d.style.width = d.dataset.w + '%');
      }
    };
  },

  /* ---------- equation: chips appear with operators, then Quran result meets the measured value ---------- */
  equation(stage, p) {
    stage.innerHTML = `<div class="eq-steps" aria-live="polite"></div><div class="eq-final" hidden>
      <div class="eq-card quran"><small>From the text</small><div class="big" data-r>0</div><p>${esc(p.result?.label || '')}</p></div>
      <div class="eq-link">=</div>
      <div class="eq-card sci"><small>Measured by science</small><div class="big" data-s>0</div><p>${esc(p.science?.label || '')}</p></div></div>`;
    return async () => {
      const steps = $('.eq-steps', stage);
      for (const [i, s] of (p.steps || []).entries()) {
        if (i && s.op !== '') steps.insertAdjacentHTML('beforeend', `<span class="eq-op">${esc(s.op || '+')}</span>`);
        steps.insertAdjacentHTML('beforeend', `<div class="eq-chip"><b>${esc(fmtVal(s.value))}</b><small>${esc(s.label || '')}</small></div>`);
        await sleep(520);
      }
      const fin = $('.eq-final', stage); fin.hidden = false; fin.style.animation = 'chapterIn .8s var(--ease) both';
      const rv = num(p.result?.value), sv = num(p.science?.value);
      const r = $('[data-r]', stage), s = $('[data-s]', stage);
      isNaN(rv) ? (r.textContent = p.result?.value ?? '') : countUp(r, rv, { decimals: dec(p.result.value), suffix: p.result.unit ? ' ' + p.result.unit : '' });
      await sleep(500);
      isNaN(sv) ? (s.textContent = p.science?.value ?? '') : await countUp(s, sv, { decimals: dec(p.science.value), suffix: p.science.unit ? ' ' + p.science.unit : '' });
    };
  },

  /* ---------- timeline: the gap between revelation and discovery, drawn to scale ---------- */
  timeline(stage, p) {
    const ev = (p.events || []).filter(e => !isNaN(num(e.year)));
    const ys = ev.map(e => num(e.year)), lo = Math.min(...ys), hi = Math.max(...ys), span = Math.max(1, hi - lo);
    const W = 1000, H = 300, X = y => 50 + (y - lo) / span * (W - 100);
    const q = ev.find(e => e.side === 'quran'), sci = ev.filter(e => e.side !== 'quran');
    const gap = q && sci.length ? Math.min(...sci.map(e => num(e.year))) - num(q.year) : null;
    stage.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Timeline">
      <line x1="50" x2="${W - 50}" y1="160" y2="160" stroke="var(--line-2)" stroke-width="2"/>
      <line class="tl-fill" x1="50" x2="${W - 50}" y1="160" y2="160" stroke="url(#tlg)" stroke-width="3" stroke-dasharray="${W}" stroke-dashoffset="${W}" style="transition:stroke-dashoffset 2.4s var(--ease)"/>
      <defs><linearGradient id="tlg"><stop offset="0" stop-color="var(--gold)"/><stop offset="1" stop-color="var(--accent)"/></linearGradient></defs>
      ${ev.map((e, i) => { const x = X(num(e.year)), up = i % 2 === 0, c = e.side === 'quran' ? 'var(--gold)' : 'var(--accent)';
        return `<g class="tl-ev" style="opacity:0;transition:opacity .6s ${0.4 + i * .35}s">
          <circle cx="${x}" cy="160" r="${e.side === 'quran' ? 10 : 7}" fill="${c}"/>
          <line x1="${x}" x2="${x}" y1="${up ? 148 : 172}" y2="${up ? 92 : 228}" stroke="${c}" stroke-opacity=".5"/>
          <text x="${x}" y="${up ? 66 : 254}" text-anchor="middle" style="font:600 26px var(--f-display);fill:${c}">${esc(e.year)}</text>
          <text x="${x}" y="${up ? 86 : 276}" text-anchor="middle" style="font-size:15px">${esc(trim(e.label, 28))}</text></g>`; }).join('')}
    </svg>${gap ? `<p style="text-align:center;margin:6px 0 0;color:var(--text-2)">Gap between the verse and the first discovery: <b class="big" style="display:block;color:var(--gold-2)" data-gap>0</b>years</p>` : ''}`;
    return async () => {
      $('.tl-fill', stage).style.strokeDashoffset = 0;
      $$('.tl-ev', stage).forEach(g => g.style.opacity = 1);
      if (gap) { await sleep(900); await countUp($('[data-gap]', stage), gap, { ms: 2000 }); }
    };
  },

  /* ---------- scale: magnitudes as bars, linear or log ---------- */
  scale(stage, p) {
    const items = (p.items || []).filter(i => !isNaN(num(i.value)));
    const f = p.log ? v => Math.log10(Math.max(1, Math.abs(v)) + 1) : v => Math.abs(v);
    const max = Math.max(...items.map(i => f(num(i.value))), 1e-9);
    stage.innerHTML = `<div class="layers">${items.map((it, i) => `
      <div class="layer in" style="--c:${it.color || PALETTE[i % 6]};transform:none;opacity:1;cursor:default;position:relative;overflow:hidden">
        <div style="position:absolute;inset:0 auto 0 0;width:0;background:color-mix(in srgb,var(--c) 45%,transparent);transition:width 1.6s ${i * .18}s var(--ease)" data-w="${(f(num(it.value)) / max * 100).toFixed(2)}"></div>
        <b style="position:relative">${esc(it.label)}</b><span style="position:relative" data-v="${num(it.value)}" data-d="${dec(it.value)}">0 ${esc(p.unit || it.unit || '')}</span></div>`).join('')}</div>
      ${p.marker ? `<p style="margin:18px 0 0;color:var(--text-2);text-align:center">◆ ${esc(p.marker.label || '')}${p.marker.value != null ? ': <b>' + esc(fmtVal(p.marker.value)) + ' ' + esc(p.unit || '') + '</b>' : ''}</p>` : ''}`;
    return async () => {
      $$('[data-w]', stage).forEach(d => d.style.width = d.dataset.w + '%');
      await Promise.all($$('[data-v]', stage).map(s => countUp(s, +s.dataset.v, { decimals: +s.dataset.d, suffix: ' ' + (p.unit || ''), ms: 1800 })));
    };
  },

  /* ---------- stages: a guided sequence ---------- */
  stages(stage, p) {
    const st = p.stages || []; let i = 0;
    stage.innerHTML = `<div class="stages-track">${st.map((_, k) => `<button aria-label="Stage ${k + 1}"></button>`).join('')}</div><div class="stage-view"></div>`;
    const view = $('.stage-view', stage), dots = $$('.stages-track button', stage);
    const render = () => {
      const s = st[i]; dots.forEach((d, k) => d.classList.toggle('on', k <= i));
      view.innerHTML = `<div class="stage-card${s.image ? '' : ' noimg'}">${s.image ? `<img src="/${esc(s.image)}" alt="${esc(s.name || s.en || '')}" loading="lazy">` : ''}
        <div>${s.ar ? `<div class="ar" lang="ar">${esc(s.ar)}</div>` : ''}<small class="eyebrow">Stage ${i + 1} of ${st.length}</small>
        <h3>${esc(s.name || s.en || '')}${s.name && s.en ? ` <span style="color:var(--muted);font-weight:400">· ${esc(s.en)}</span>` : ''}</h3><p>${s.html || ''}</p></div></div>`;
    };
    dots.forEach((d, k) => d.addEventListener('click', () => { i = k; render(); }));
    render();
    return async (ctl) => {
      if (i < st.length - 1) { i++; render(); if (i < st.length - 1) { ctl.again('Next stage →'); return false; } }
    };
  },

  /* ---------- layers: stacked structure, each band opens ---------- */
  layers(stage, p) {
    const L = p.layers || [];
    stage.innerHTML = `<div class="layers ${p.direction === 'up' ? 'up' : ''}">${L.map((l, i) => `
      <button class="layer" style="--c:${l.color || PALETTE[i % 6]}"><b>${esc(l.label)}</b><span>${esc(l.value || '')}</span>${l.html ? `<p>${l.html}</p>` : ''}</button>`).join('')}</div>`;
    $$('.layer', stage).forEach(b => b.addEventListener('click', () => b.classList.toggle('open')));
    return async () => { for (const b of $$('.layer', stage)) { b.classList.add('in'); await sleep(260); } };
  },

  /* ---------- orbit: bodies on paths, canvas ---------- */
  orbit(stage, p) {
    const B = p.bodies || [];
    stage.innerHTML = `<canvas style="width:100%;height:380px" aria-hidden="true"></canvas><div class="ratio-cap" style="justify-content:center;gap:18px">${B.map((b, i) => `<span style="color:${b.color || PALETTE[i % 6]}">● ${esc(b.label)}</span>`).join('')}</div>`;
    const cv = $('canvas', stage), cx = cv.getContext('2d');
    let run = false, t = 0, raf;
    const maxR = Math.max(...B.map(b => num(b.radius) || 0), 1);
    const draw = () => {
      const d = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
      cv.width = w * d; cv.height = h * d; cx.scale(d, d);
      const k = (Math.min(w, h) / 2 - 24) / maxR, ox = w / 2, oy = h / 2;
      const col = getComputedStyle(stage);
      B.forEach((b, i) => {
        const r = (num(b.radius) || 0) * k, c = resolve(b.color || PALETTE[i % 6], col);
        if (r) { cx.strokeStyle = 'rgba(160,150,130,.25)'; cx.setLineDash([3, 6]); cx.beginPath(); cx.arc(ox, oy, r, 0, 7); cx.stroke(); cx.setLineDash([]); }
        const a = (num(b.period) ? t / num(b.period) : 0) + i;
        const x = ox + Math.cos(a) * r, y = oy + Math.sin(a) * r, s = num(b.size) || 6;
        const g = cx.createRadialGradient(x, y, 0, x, y, s * 3); g.addColorStop(0, c); g.addColorStop(1, 'transparent');
        cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, s * 3, 0, 7); cx.fill();
        cx.fillStyle = c; cx.beginPath(); cx.arc(x, y, s, 0, 7); cx.fill();
      });
    };
    const loop = () => { t += .05; draw(); if (run) raf = requestAnimationFrame(loop); };
    requestAnimationFrame(draw);
    return async () => { if (reduced()) { t = 20; draw(); return; } run = true; loop(); };
  },

  /* ---------- facts: cards that flip in ---------- */
  facts(stage, p) {
    stage.innerHTML = `<div class="facts">${(p.items || []).map(f => `<div class="fact"><small>${esc(f.label || '')}</small>${f.value != null && f.value !== '' ? `<b>${esc(f.value)}</b>` : ''}${f.html ? `<p>${f.html}</p>` : ''}</div>`).join('')}</div>`;
    return async () => { for (const f of $$('.fact', stage)) { f.classList.add('in'); await sleep(220); } };
  },
};

const fmtVal = v => (typeof v === 'number' ? fmt(v, dec(v)) : String(v ?? ''));
const trim = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
function resolve(c, cs) { const m = /^var\((--[\w-]+)\)$/.exec(c); return m ? cs.getPropertyValue(m[1]).trim() || '#7dd3fc' : c; }

export function mountLab(root, lab, onDone) {
  const kind = LABS[lab.kind] ? lab.kind : 'facts';
  const stage = $('.lab-stage', root), btn = $('[data-run]', root), result = $('.lab-result', root);
  const run = LABS[kind](stage, lab.params || {});
  const ctl = { again(label) { if (label) { btn.innerHTML = label; btn.disabled = false; again = true; } } };
  let again = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true; again = false;
    const r = await run(ctl);
    if (again) return;
    if (r === false) return;
    btn.hidden = true;
    if (result) { result.hidden = false; }
    onDone?.();
  });
}
