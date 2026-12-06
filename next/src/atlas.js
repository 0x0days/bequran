// The Atlas: the whole Quran as one galaxy. 6,236 verses laid out as a 3D spiral galaxy, Al-Fatiha at
// the core and An-Nas at the rim, so each surah forms a ring. Type a word and watch every
// occurrence ignite across the book. Compare two words. Light up any lesson. Every view is a link.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { gsap } from 'gsap';
import { $, $$, esc, fmt, initChrome, reduced, share, toast } from './core.js';
import { ask, START, COUNTS } from './verify.js';
import { rng, glowTex, stars } from './scenes/util.js';

initChrome();
const D = JSON.parse($('#atlas-data').textContent);
const N = 6236, GOLD = '#e9c77f';
const cv = $('#atlas');
const tip = $('.atlas-tip');
const surahOf = new Uint8Array(N), ayahOf = new Uint16Array(N);
COUNTS.forEach((c, s) => { for (let a = 0; a < c; a++) { surahOf[START[s] + a] = s + 1; ayahOf[START[s] + a] = a + 1; } });
const idxOf = (s, a) => START[s - 1] + a - 1;
const light = () => document.documentElement.dataset.theme === 'light';
const PANEL = 420; // left glass panel footprint on wide screens

/* ---------- state ---------- */
const S = { a: null, b: null, lesson: null, hover: -1, pin: -1 };
// lit: Map verseIndex -> {c: color, n: count}
let lit = new Map();
let W = 0, H = 0;

/* ---------- geometry: a spiral galaxy ---------- */
// Radius follows the reading order (sqrt keeps density even), so each surah is an annulus (a ring);
// the golden angle spreads verses round the ring, and a density wave pulls them into two arms.
const RG = 10, GA = Math.PI * (3 - Math.sqrt(5));
const POS = new Float32Array(N * 3), COL = new Float32Array(N * 3), SIZE = new Float32Array(N), SUR = new Float32Array(N), IDX = new Float32Array(N);
{
  const r = rng(11), gauss = () => (r() + r() + r() - 1.5) / 1.5;
  const tilt = Array.from({ length: 115 }, (_, s) => [s * 2.399 + r() * .6, (.02 + r() * .05) * (s / 114 + .3)]);
  const hue = Array.from({ length: 115 }, () => (r() - .5) * .09);
  const c = new THREE.Color(), core = new THREE.Color('#ffd9a0'), rim = new THREE.Color('#b9cdfa');
  for (let i = 0; i < N; i++) {
    const s = surahOf[i], u = Math.sqrt((i + 3) / (N + 3)), rad = .35 + u * RG;
    // most verses ride one of two logarithmic arms; the rest fill the disc between them
    const th = r() < .72 ? (i & 1) * Math.PI + 2.1 * Math.log(1 + rad) + gauss() * (.32 + .5 / (1 + rad)) : i * GA + r() * .4;
    const thick = .07 + .75 * Math.exp(-rad * rad / 5);
    let x = Math.cos(th) * rad, z = Math.sin(th) * rad, y = gauss() * thick;
    const [ax, ang] = tilt[s]; y += ang * (-x * Math.sin(ax) + z * Math.cos(ax)); // gently tilted rings
    POS.set([x, y, z], i * 3);
    c.copy(core).lerp(rim, Math.min(1, u * 1.15)); c.offsetHSL(hue[s], .05, 0);
    if (s & 1) c.multiplyScalar(1.18);
    COL.set([c.r, c.g, c.b], i * 3);
    SIZE[i] = .13 + r() * .07; SUR[i] = s; IDX[i] = i;
  }
}

/* ---------- renderer ---------- */
let ok = true, renderer, composer, bloom, camera, scene, controls, galaxy, pts, mat, marker, wave, dust, bg, glow;
try {
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: true, powerPreference: 'high-performance' });
} catch { ok = false; }

const VERT = /* glsl */`
attribute vec3 color; attribute float aSize; attribute float aSurah; attribute float aIdx; attribute vec4 aLit; attribute float aBirth;
uniform float uTime, uDim, uHoverSurah, uHoverIdx, uPx, uLight;
varying vec3 vCol; varying float vLit; varying float vFlash;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  float size = aSize; vec3 col = color * mix(.42, .26, uDim);
  float hs = 1. - step(.5, abs(aSurah - uHoverSurah));
  col *= 1. + hs * 2.2; size *= 1. + hs * .5;
  vLit = 0.; vFlash = 0.;
  if (aBirth >= 0. && uTime >= aBirth) {
    float age = uTime - aBirth, k = clamp(age / .9, 0., 1.);
    float flash = (1. - k) * (1. - k);
    float tw = .86 + .14 * sin(uTime * 1.6 + aIdx * 7.31);
    vLit = 1.; vFlash = flash;
    col = mix(aLit.rgb * mix(2.3, 1., uLight) * tw, mix(vec3(3.2), aLit.rgb, uLight), flash * .7);
    size = (.24 + .07 * aLit.a) * (1. + flash * 2.4);
  }
  float hp = 1. - step(.5, abs(aIdx - uHoverIdx));
  size *= 1. + hp * .9; col *= 1. + hp * .6;
  vCol = col;
  gl_PointSize = min(size * uPx / -mv.z, 90.);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
uniform float uLight; varying vec3 vCol; varying float vLit; varying float vFlash;
void main(){
  float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
  float core = smoothstep(mix(.55, .32, vLit), 0., d);
  float halo = exp(-d * d * mix(9., 4.5, vLit)) * mix(.35, .75, vLit);
  float a = clamp(core + halo, 0., 1.);
  vec3 c = vCol + vec3(core) * vLit * mix(.9, .0, uLight); // white-hot centre on lit stars
  if (uLight > .5) gl_FragColor = vec4(vCol, a * mix(.75, 1., vLit));
  else gl_FragColor = vec4(c * a, 1.);
}`;

if (ok) {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, .05, 800);
  camera.position.set(0, 15, 21);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .8, .5, .5);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  galaxy = new THREE.Group(); galaxy.rotation.z = .08; scene.add(galaxy);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(POS, 3));
  g.setAttribute('color', new THREE.BufferAttribute(COL, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(SIZE, 1));
  g.setAttribute('aSurah', new THREE.BufferAttribute(SUR, 1));
  g.setAttribute('aIdx', new THREE.BufferAttribute(IDX, 1));
  g.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aBirth', new THREE.BufferAttribute(new Float32Array(N).fill(-1), 1).setUsage(THREE.DynamicDrawUsage));
  mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uDim: { value: 0 }, uHoverSurah: { value: -9 }, uHoverIdx: { value: -9 }, uPx: { value: 800 }, uLight: { value: 0 } },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  pts = new THREE.Points(g, mat); pts.frustumCulled = false; galaxy.add(pts);

  // interstellar dust: faint haze along the same arms (decorative, not interactive)
  {
    const r = rng(5), gauss = () => (r() + r() + r() - 1.5) / 1.5, M = 14000, p = new Float32Array(M * 3), c = new Float32Array(M * 3), col = new THREE.Color();
    for (let i = 0; i < M; i++) {
      const u = Math.sqrt(r()), rad = .2 + u * RG * 1.12; const th = r() < .8 ? (r() < .5 ? 0 : Math.PI) + 2.1 * Math.log(1 + rad) + gauss() * .45 : r() * 6.283;
      const sp = (r() - .5) * .9;
      p.set([Math.cos(th + sp / rad) * rad, (r() - .5) * (.12 + 1.4 * Math.exp(-rad * rad / 4)), Math.sin(th + sp / rad) * rad], i * 3);
      col.set(u < .35 ? '#ffcf8a' : r() < .5 ? '#7f9fe8' : '#c4a6ff').multiplyScalar(.05 + r() * .06);
      c.set([col.r, col.g, col.b], i * 3);
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(p, 3)); dg.setAttribute('color', new THREE.BufferAttribute(c, 3));
    dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .55, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    galaxy.add(dust);
  }
  glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color('#ffc98a').multiplyScalar(.55), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(7.5); galaxy.add(glow);
  bg = stars(2200, 140, .7); scene.add(bg);

  // ignition shockwave: a thin ring racing from the core to the rim
  wave = new THREE.Mesh(new THREE.PlaneGeometry(RG * 2.6, RG * 2.6), new THREE.ShaderMaterial({
    uniforms: { uR: { value: -1 }, uC: { value: new THREE.Color(GOLD) }, uA: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uR, uA; uniform vec3 uC; varying vec2 vP; void main(){ float d = abs(length(vP) - uR); float a = exp(-d*d*28.)*uA + exp(-d*d*1.5)*uA*.12; gl_FragColor = vec4(uC*a, 1.); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  wave.rotation.x = -Math.PI / 2; wave.visible = false; galaxy.add(wave);

  // hover/pin marker: a crisp ring around the chosen star
  marker = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), new THREE.ShaderMaterial({
    uniforms: { uPx: mat.uniforms.uPx, uC: { value: new THREE.Color('#ffffff') }, uT: mat.uniforms.uTime },
    vertexShader: 'uniform float uPx; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = clamp(1.1*uPx/-mv.z, 22., 70.); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uC; uniform float uT; void main(){ float d = length(gl_PointCoord-.5)*2.; float a = smoothstep(.1,0.,abs(d-.78)) + .25*smoothstep(.05,0.,abs(d-.95-.03*sin(uT*3.))); if(a<.01) discard; gl_FragColor = vec4(uC, a*.9); }',
    transparent: true, depthWrite: false, depthTest: false,
  }));
  marker.visible = false; marker.frustumCulled = false; marker.renderOrder = 5; galaxy.add(marker);

  controls = new OrbitControls(camera, cv);
  controls.enableDamping = true; controls.dampingFactor = .07; controls.enablePan = false;
  controls.minDistance = 2.2; controls.maxDistance = 60; controls.rotateSpeed = .6; controls.zoomSpeed = .8;
  controls.maxPolarAngle = Math.PI * .92;
  controls.addEventListener('start', () => { userMoved = true; gsap.killTweensOf(fly); });
}
let userMoved = false;
const fly = { t: 0 };
let dimTo = 0, waveT0 = -9;
gsap.ticker.lagSmoothing(0); // wall-clock tweens, even on slow GPUs

function frame() { // fit the galaxy into the area right of the panel
  if (!ok) return;
  const wide = W > 980, aw = wide ? W - PANEL : W;
  camera.aspect = W / H;
  if (wide) camera.setViewOffset(W, H, -PANEL / 2, 0, W, H); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  if (!userMoved) {
    const fit = RG * 1.08, vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(fit / vt * .8, fit / (vt * aw / H)) * 1.28;
    camera.position.copy(new THREE.Vector3(0, .58, .82).normalize().multiplyScalar(d)); controls.target.set(0, 0, 0); controls.update();
  }
}
function resize() {
  W = cv.clientWidth; H = cv.clientHeight; if (!ok || !W || !H) return;
  renderer.setSize(W, H, false); composer.setSize(W, H);
  bloom.resolution.set(W / 2, H / 2);
  mat.uniforms.uPx.value = H * renderer.getPixelRatio() * .5 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  frame();
}
function theme() {
  if (!ok) return;
  const L = light();
  mat.uniforms.uLight.value = L ? 1 : 0;
  mat.blending = L ? THREE.NormalBlending : THREE.AdditiveBlending; mat.needsUpdate = true;
  const base = L ? new THREE.Color('#5a4320') : null;
  const ca = pts.geometry.attributes.color;
  for (let i = 0; i < N; i++) {
    if (L) { const k = .55 + (surahOf[i] & 1) * .35; ca.array.set([base.r * k * 1.6, base.g * k * 1.6, base.b * k * 1.6], i * 3); }
    else ca.array.set(COL.subarray(i * 3, i * 3 + 3), i * 3);
  }
  ca.needsUpdate = true;
  dust.visible = bg.visible = glow.visible = !L;
  marker.material.uniforms.uC.value.set(L ? '#7a5718' : '#ffffff');
  marker.material.blending = THREE.NormalBlending;
  scene.background = L ? null : new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#07080c');
}

/* ---------- loop ---------- */
const T0 = performance.now(), now = () => (performance.now() - T0) / 1000;
let raf = 0, last = 0, ptr = null, ptrDirty = false;
const wp = new THREE.Vector3();
function loop() {
  raf = requestAnimationFrame(loop);
  const t = now(), dt = Math.min(.05, t - last); last = t;
  mat.uniforms.uTime.value = t;
  mat.uniforms.uDim.value += (dimTo - mat.uniforms.uDim.value) * Math.min(1, dt * 2.5);
  const wk = (t - waveT0) / 1.8; wave.visible = wk >= 0 && wk < 1.2; // shockwave, driven by wall clock
  if (wave.visible) { wave.material.uniforms.uR.value = .3 + wk * (RG + .3); wave.material.uniforms.uA.value = .9 * Math.max(0, 1 - wk / 1.2) ** 1.5; }
  if (!reduced() && S.hover < 0 && S.pin < 0) galaxy.rotation.y += dt * .035;
  if (ptrDirty) { ptrDirty = false; hoverAt(ptr); }
  controls.update();
  const h = S.pin >= 0 ? S.pin : S.hover;
  if (h >= 0) {
    marker.visible = true; marker.geometry.attributes.position.array.set(POS.subarray(h * 3, h * 3 + 3)); marker.geometry.attributes.position.needsUpdate = true;
    if (S.pin >= 0) { const [x, y] = screenOf(h); positionTip(x, y); }
  } else marker.visible = false;
  if (light()) renderer.render(scene, camera); else composer.render();
}
const start = () => { if (ok && !raf && !document.hidden) { last = now(); raf = requestAnimationFrame(loop); } };
const stop = () => { cancelAnimationFrame(raf); raf = 0; };
document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());

/* ---------- lighting ---------- */
function ignite(entries) { // entries: [[index, color, count]]
  const map = new Map();
  for (const [i, c, n] of entries) {
    const prev = map.get(i);
    if (prev) { prev.c = prev.c === c ? c : '#ffffff'; prev.n += n; continue; }
    map.set(i, { c, n });
  }
  lit = map;
  if (!ok) return;
  const t = now(), R = reduced(), A = pts.geometry.attributes.aLit, B = pts.geometry.attributes.aBirth, col = new THREE.Color();
  B.array.fill(-1);
  for (const [i, v] of map) {
    col.set(v.c); A.array.set([col.r, col.g, col.b, Math.min(v.n, 4)], i * 4);
    B.array[i] = R ? 0 : t + .25 + Math.sqrt(i / N) * 1.8; // the wave sweeps core → rim
  }
  A.needsUpdate = B.needsUpdate = true;
  dimTo = map.size ? 1 : 0; if (R) mat.uniforms.uDim.value = dimTo;
  if (map.size && !R) { wave.material.uniforms.uC.value.set(map.values().next().value.c); waveT0 = t + .25; }
}

const ui = { a: $('[name=a]'), b: $('[name=b]'), out: $('.atlas-out'), lessons: $('.atlas-lessons') };
async function runWords() {
  const a = ui.a.value.trim(), b = ui.b.value.trim();
  S.a = a || null; S.b = b || null; S.lesson = null;
  $$('.atlas-lessons button').forEach(x => x.setAttribute('aria-pressed', 'false'));
  if (!a && !b) { ignite([]); ui.out.innerHTML = ''; writeHash(); return; }
  ui.out.innerHTML = '<p class="v-status"><span class="pulse"></span>Searching all 6,236 verses…</p>';
  const [ra, rb] = await Promise.all([a ? ask({ op: 'positions', term: a }) : null, b ? ask({ op: 'positions', term: b }) : null]);
  const E = [];
  if (ra) for (let k = 0; k < ra.idx.length; k += 2) E.push([ra.idx[k], GOLD, ra.idx[k + 1]]);
  if (rb) for (let k = 0; k < rb.idx.length; k += 2) E.push([rb.idx[k], accent(), rb.idx[k + 1]]);
  ignite(E);
  const row = (term, r, c) => `<div class="atlas-stat" style="--c:${c}"><span class="ar" lang="ar">${esc(term)}</span><b>${fmt(r.words)}</b><small>${fmt(r.verses)} verses · ${r.surahs} surahs</small></div>`;
  let html = `<div class="atlas-stats">${ra ? row(a, ra, GOLD) : ''}${rb ? row(b, rb, accent()) : ''}</div>`;
  if (ra && rb && ra.words + rb.words > 0) {
    const pa = ra.words / (ra.words + rb.words) * 100;
    html += `<div class="ratio-cap"><span>Ratio in the text</span><span>${fmt(ra.words)} : ${fmt(rb.words)}</span></div>
      <div class="ratio-bar"><div style="width:${pa}%;background:${GOLD}">${fmt(pa, 1)}%</div><div style="width:${100 - pa}%;background:${accent()}">${fmt(100 - pa, 1)}%</div></div>`;
  }
  html += `<p class="atlas-note">Counts include prefixed and suffixed forms (و، ف، ب، ال، possessives). Hover a glowing star to read the verse; click to fly to it. Drag to orbit, scroll to zoom.</p>`;
  ui.out.innerHTML = html;
  writeHash();
}
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7dd3fc';

function showLesson(id) {
  const l = D.lessons.find(x => x.id === id); if (!l) return;
  S.lesson = id; S.a = S.b = null; ui.a.value = ui.b.value = '';
  document.documentElement.style.setProperty('--accent', l.accent);
  $$('.atlas-lessons button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.id === id)));
  const groups = l.groups.length ? l.groups : [{ refs: l.refs, color: l.accent }];
  ignite(groups.flatMap(g => g.refs.map(([s, a]) => [idxOf(s, a), (g.color && /^#[0-9a-f]{6}$/i.test(g.color)) ? g.color : l.accent, 1])).filter(([i]) => i >= 0 && i < N));
  const total = groups.reduce((n, g) => n + g.refs.length, 0);
  ui.out.innerHTML = `<div class="atlas-lesson" style="--c:${l.accent}"><span class="ar" lang="ar">${esc(l.ar)}</span><h3>${esc(l.hook)}</h3>
    <p>${fmt(total)} cited verse${total === 1 ? '' : 's'} lit across the book${groups.length > 1 ? ' · ' + groups.map(g => `<b style="color:${g.color}">${esc(g.label || '')}</b>`).join(' · ') : ''}.</p>
    <a class="btn" href="/${l.slug}.html">Open the lesson <span class="arrow">→</span></a></div>`;
  writeHash();
}

/* ---------- hover / pin: read the verse ---------- */
let tipReq = 0;
async function showTip(i, x, y) {
  const req = ++tipReq;
  tip.hidden = false; positionTip(x, y);
  tip.innerHTML = `<div class="ref">Surah ${surahOf[i]} · Verse ${ayahOf[i]}</div><div class="ar" lang="ar">…</div>`;
  const term = S.a || S.b;
  const v = await ask({ op: 'verse', i, term });
  if (req !== tipReq || !v) return;
  let hits = v.hits;
  if (S.a && S.b) { const v2 = await ask({ op: 'verse', i, term: S.b }); hits = [...new Set([...v.hits, ...v2.hits])]; }
  tip.innerHTML = `<div class="ref">Quran ${v.s}:${v.a} · Surah ${v.s}</div><div class="ar" lang="ar">${v.tokens.map((t, k) => hits.includes(k) ? `<span class="hit">${esc(t)}</span>` : esc(t)).join(' ')}</div>`;
}
function positionTip(x, y) {
  const w = tip.offsetWidth || 340, h = tip.offsetHeight || 120, ox = cv.offsetLeft, oy = cv.offsetTop;
  tip.style.left = ox + Math.max(12, Math.min(W - w - 12, x + 18)) + 'px';
  tip.style.top = oy + Math.max(70, Math.min(H - h - 12, y + 18)) + 'px';
}
const screenOf = i => { wp.fromArray(POS, i * 3); galaxy.localToWorld(wp).project(camera); return [(wp.x + 1) / 2 * W, (1 - wp.y) / 2 * H, wp.z]; };
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function nearest(mx, my) {
  if (!ok) return -1;
  // lit stars first: screen-space nearest with a generous hit area
  let best = -1, bd = 16 * 16;
  for (const i of lit.keys()) { const [x, y, z] = screenOf(i); if (z > 1) continue; const d = (x - mx) ** 2 + (y - my) ** 2; if (d < bd) { bd = d; best = i; } }
  if (best >= 0) return best;
  // any verse: raycast against the point cloud
  ndc.set(mx / W * 2 - 1, -(my / H) * 2 + 1); ray.setFromCamera(ndc, camera);
  ray.params.Points.threshold = .05 + camera.position.distanceTo(controls.target) * .006;
  let md = Infinity;
  for (const h of ray.intersectObject(pts, false)) if (h.distanceToRay < md) { md = h.distanceToRay; best = h.index; }
  return best;
}
function setHover(i) {
  if (!ok) return;
  mat.uniforms.uHoverIdx.value = i >= 0 ? i : -9;
  mat.uniforms.uHoverSurah.value = i >= 0 ? surahOf[i] : -9;
}
function hoverAt(p) {
  if (!p || S.pin >= 0) return;
  const i = nearest(p.x, p.y);
  if (i !== S.hover) { S.hover = i; setHover(i); i >= 0 ? showTip(i, p.x, p.y) : (tip.hidden = true); cv.style.cursor = i >= 0 ? 'pointer' : 'grab'; }
  else if (i >= 0) positionTip(p.x, p.y);
}
let down = null;
cv.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointermove', e => {
  if (e.buttons) return; // orbiting
  const r = cv.getBoundingClientRect(); ptr = { x: e.clientX - r.left, y: e.clientY - r.top }; ptrDirty = true;
});
cv.addEventListener('pointerleave', () => { ptr = null; if (S.pin < 0) { S.hover = -1; setHover(-1); tip.hidden = true; } });
function unpin() {
  S.pin = -1; S.hover = -1; setHover(-1); tip.hidden = true;
  if (ok) flyTo(new THREE.Vector3(), null);
}
function flyTo(target, dist) {
  gsap.killTweensOf(fly);
  const t0 = controls.target.clone(), off = camera.position.clone().sub(t0), d0 = off.length();
  const d1 = dist ?? d0; off.normalize();
  fly.t = 0;
  gsap.to(fly, { t: 1, duration: reduced() ? 0 : 1.6, ease: 'power3.inOut', onUpdate: () => {
    controls.target.lerpVectors(t0, target, fly.t);
    camera.position.copy(controls.target).addScaledVector(off, d0 + (d1 - d0) * fly.t);
  } });
}
cv.addEventListener('click', e => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; // that was a drag
  const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, i = nearest(mx, my);
  if (S.pin >= 0 && (i < 0 || i === S.pin)) { unpin(); return; }
  if (i < 0) return;
  S.pin = i; S.hover = i; setHover(i); showTip(i, mx, my);
  if (lit.has(i)) { userMoved = true; flyTo(galaxy.localToWorld(new THREE.Vector3().fromArray(POS, i * 3)), Math.min(9.5, camera.position.distanceTo(controls.target))); }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && (S.pin >= 0 || S.hover >= 0)) unpin(); });

/* ---------- links: every view is shareable ---------- */
function writeHash() {
  const p = new URLSearchParams();
  if (S.lesson) p.set('lesson', S.lesson); if (S.a) p.set('a', S.a); if (S.b) p.set('b', S.b);
  history.replaceState(null, '', p.toString() ? '#' + p : location.pathname);
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('lesson')) return showLesson(p.get('lesson'));
  ui.a.value = p.get('a') || ''; ui.b.value = p.get('b') || '';
  if (ui.a.value || ui.b.value) runWords();
}

/* ---------- wire up ---------- */
ui.lessons.innerHTML = D.lessons.map(l => `<button aria-pressed="false" data-id="${l.id}" style="--c:${l.accent}"><i></i>${esc(l.hook)}</button>`).join('');
ui.lessons.addEventListener('click', e => { const b = e.target.closest('button'); if (b) showLesson(b.dataset.id); });
$('.atlas-form').addEventListener('submit', e => { e.preventDefault(); document.documentElement.style.removeProperty('--accent'); runWords(); });
$$('[data-pair]').forEach(b => b.addEventListener('click', () => { const [a, c] = b.dataset.pair.split('|'); ui.a.value = a; ui.b.value = c; runWords(); }));
$('[data-copy]').addEventListener('click', () => share('The Quran Atlas · BeQuran'));
addEventListener('resize', resize); addEventListener('hashchange', readHash);
new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
if (!ok) { cv.hidden = true; toast('3D is unavailable on this device', '!'); }
resize(); theme(); readHash();
if (!location.hash) { const l = D.lessons[0]; showLesson(l.id); history.replaceState(null, '', location.pathname); }
cv.style.cursor = 'grab'; start();
window.__atlasLit = () => { for (const i of lit.keys()) { const [x, y] = screenOf(i); if (x > 500 && x < W - 50 && y > 100 && y < H - 100) return [x, y]; } };
// warm the text engine so the first search is instant
ask({ op: 'stats' }).catch(() => toast('Could not load the Quran text', '!'));
