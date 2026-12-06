// Share cards: turns a finished lesson (plus the reader's own prediction) into a 1080×1350 image,
// drawn on canvas with the site's type, ready for the native share sheet or download.
import { $, esc, store } from './core.js';

const wrap = (cx, text, maxW) => {
  const words = String(text).split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (cx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
};
const strip = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ');

export async function renderCard(D) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const cx = c.getContext('2d');
  await Promise.all(['400 200px Amiri', '500 80px Fraunces', 'italic 400 40px Fraunces', '500 30px Inter', '600 26px Inter']
    .map(f => document.fonts?.load(f).catch(() => {})));
  // sky
  cx.fillStyle = '#07080c'; cx.fillRect(0, 0, W, H);
  const g1 = cx.createRadialGradient(W * .78, H * .12, 0, W * .78, H * .12, W * .9); g1.addColorStop(0, D.accent + '66'); g1.addColorStop(1, D.accent + '00');
  cx.fillStyle = g1; cx.fillRect(0, 0, W, H);
  const g2 = cx.createRadialGradient(W * .1, H * .95, 0, W * .1, H * .95, W * .8); g2.addColorStop(0, '#d9b56c44'); g2.addColorStop(1, '#d9b56c00');
  cx.fillStyle = g2; cx.fillRect(0, 0, W, H);
  // stars, deterministic per lesson
  let seed = [...D.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 220; i++) { cx.fillStyle = `rgba(236,230,218,${rnd() * .5})`; const r = rnd() * 1.8; cx.beginPath(); cx.arc(rnd() * W, rnd() * H, r, 0, 7); cx.fill(); }
  // frame (manuscript corners)
  cx.strokeStyle = '#d9b56c88'; cx.lineWidth = 2;
  [[60, 60, 1, 1], [W - 60, 60, -1, 1], [60, H - 60, 1, -1], [W - 60, H - 60, -1, -1]].forEach(([x, y, sx, sy]) => { cx.beginPath(); cx.moveTo(x, y + sy * 90); cx.lineTo(x, y); cx.lineTo(x + sx * 90, y); cx.stroke(); });
  // header
  cx.fillStyle = '#d9b56c'; cx.font = '600 26px Inter'; cx.textAlign = 'left';
  cx.fillText(`BEQURAN  ·  LESSON ${String(D.n).padStart(2, '0')}`, 110, 150);
  if (D.ref) { cx.textAlign = 'right'; cx.fillText(`QURAN ${D.ref}`, W - 110, 150); }
  // arabic
  cx.textAlign = 'center'; cx.direction = 'rtl';
  let size = 230; cx.font = `400 ${size}px Amiri`;
  while (cx.measureText(D.ar || '').width > W - 220 && size > 90) { size -= 10; cx.font = `400 ${size}px Amiri`; }
  cx.shadowColor = '#d9b56c'; cx.shadowBlur = 60; cx.fillStyle = '#f3d99b';
  cx.fillText(D.ar || '', W / 2, 470); cx.shadowBlur = 0; cx.direction = 'ltr';
  // title + verdict
  cx.fillStyle = '#ece6da'; cx.font = '500 84px Fraunces';
  cx.fillText(D.hook, W / 2, 620);
  cx.font = 'italic 400 42px Fraunces'; cx.fillStyle = '#b9b2a5';
  let y = 710; for (const ln of wrap(cx, strip(D.verdictTitle), W - 260).slice(0, 3)) { cx.fillText(ln, W / 2, y); y += 58; }
  // prediction panel
  const pr = store.profile().predictions[D.id], P = D.predict;
  const py = 930;
  if (pr && P) {
    const fmtv = v => (P.inputType === 'slider' ? `${Number(v).toLocaleString('en-US')}${P.unit === '%' ? '%' : ''}` : String(v));
    [[`MY GUESS`, fmtv(pr.guess), '#ece6da', 110], [`THE ANSWER`, P.correctLabel || fmtv(P.correct), D.accent, W / 2 + 15]].forEach(([k, v, col, x]) => {
      cx.fillStyle = 'rgba(236,230,218,.06)'; cx.strokeStyle = 'rgba(236,230,218,.14)'; cx.lineWidth = 2;
      cx.beginPath(); cx.roundRect(x, py, W / 2 - 125, 190, 28); cx.fill(); cx.stroke();
      cx.textAlign = 'left'; cx.font = '600 22px Inter'; cx.fillStyle = '#7f7a70'; cx.fillText(k, x + 36, py + 56);
      let fs = 76; cx.font = `400 ${fs}px Fraunces`; while (cx.measureText(v).width > W / 2 - 200 && fs > 30) { fs -= 4; cx.font = `400 ${fs}px Fraunces`; }
      cx.fillStyle = col; cx.fillText(v, x + 36, py + 140);
    });
  } else {
    cx.font = '500 30px Inter'; cx.fillStyle = '#b9b2a5'; cx.textAlign = 'center';
    cx.fillText('Predict it. Read it. Count it yourself.', W / 2, py + 100);
  }
  // footer
  cx.textAlign = 'center'; cx.font = '500 28px Inter'; cx.fillStyle = '#ece6da';
  cx.fillText(`Verify every word yourself → ${location.host}/${D.slug}`, W / 2, H - 140);
  return c;
}

export async function openShareCard(D) {
  const modal = document.createElement('div');
  modal.className = 'card-modal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-label', 'Share card');
  modal.innerHTML = `<div class="card-modal-in"><div class="card-modal-img"><div class="v-status"><span class="pulse"></span>Drawing your card…</div></div>
    <div class="end-actions"><button class="btn" data-s disabled>Share image</button><a class="btn ghost" data-d>Download</a><button class="btn ghost" data-x>Close</button></div></div>`;
  document.body.append(modal);
  const close = () => modal.remove();
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-x]')) close(); });
  addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); removeEventListener('keydown', k); } });
  const canvas = await renderCard(D);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const url = URL.createObjectURL(blob), file = new File([blob], `bequran-${D.id}.png`, { type: 'image/png' });
  $('.card-modal-img', modal).innerHTML = `<img src="${url}" alt="Share card for ${esc(D.hook)}">`;
  const dl = $('[data-d]', modal); dl.href = url; dl.download = file.name;
  const sb = $('[data-s]', modal);
  if (navigator.canShare?.({ files: [file] })) { sb.disabled = false; sb.addEventListener('click', () => navigator.share({ files: [file], title: D.hook, url: location.href }).catch(() => {})); }
  else sb.remove();
}
