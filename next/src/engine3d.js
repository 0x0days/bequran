// 3D stage engine. One renderer + bloom pipeline + camera rig per mounted scene.
// Scenes are small modules (src/scenes/*.js) with a shared contract, so every lesson gets a bespoke,
// interactive world while the engine handles sizing, pausing, input, theming and fallbacks.
//
// Scene contract:
//   export default function create(ctx) -> { update(t, dt), dispose?() }
//   ctx = {
//     THREE, scene, camera, renderer, mode: 'hero' | 'lab', params, accent (THREE.Color), gold (THREE.Color),
//     reduced (bool), light (bool, light theme),
//     rig: { target: Vector3, radius, theta, phi, autoRotate } — the camera orbits target; scenes may tween these,
//     ui: { slider(label, {min,max,step,value,format}, onInput) -> {set(v)}, button(label, onClick) -> el,
//           readout(label, value) -> {set(text)}, caption(html) -> {set(html)}, toggle(label, on, onChange) },
//     tween(obj, props, {duration, ease, delay}) -> Promise   (gsap),
//     onPointer(fn(ndcX, ndcY, isDown)),  done()  — scene can mark the interaction "complete"
//   }
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { gsap } from 'gsap';
import { SCENES } from './scenes/index.js';

// Wall-clock tweens: GSAP's default lag smoothing stalls ctx.tween reveals when frames are >0.5s apart
// (weak GPUs, headless SwiftShader). Also set by motion.js on full pages; repeated here for any engine host.
gsap.ticker.lagSmoothing(0);

const isLight = () => document.documentElement.dataset.theme === 'light';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// probe once and release the probe context immediately (browsers cap live contexts; weak GPUs feel each one)
let glOK;
export function webglOK() {
  if (glOK !== undefined) return glOK;
  try { const g = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl'); glOK = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); }
  catch { glOK = false; }
  return glOK;
}

// live stages, so a page can tell how many GL contexts it holds (QA hook: window.__s3dLive)
const live = new Set();
const track = () => { window.__s3dLive = live.size; };

function makeUI(root) {
  const bar = document.createElement('div'); bar.className = 's3d-ui'; root.append(bar);
  const cap = document.createElement('div'); cap.className = 's3d-caption'; root.append(cap);
  const row = () => { const d = document.createElement('div'); d.className = 's3d-row'; bar.append(d); return d; };
  return {
    slider(label, { min = 0, max = 1, step = 0.01, value = min, format = v => v } = {}, onInput) {
      const r = row(); r.innerHTML = `<label><span>${label}</span><b></b></label><input type="range" class="slider" min="${min}" max="${max}" step="${step}" value="${value}">`;
      const inp = r.querySelector('input'), out = r.querySelector('b');
      const sync = () => { out.textContent = format(+inp.value); inp.style.setProperty('--p', ((inp.value - min) / (max - min) * 100) + '%'); };
      inp.addEventListener('input', () => { sync(); onInput?.(+inp.value); }); sync();
      return { set(v) { inp.value = v; sync(); }, el: inp };
    },
    button(label, onClick) { const b = document.createElement('button'); b.className = 'chip s3d-btn'; b.innerHTML = label; b.addEventListener('click', onClick); row().append(b); return b; },
    toggle(label, on, onChange) {
      const b = this.button(label, () => { on = !on; b.setAttribute('aria-pressed', String(on)); onChange?.(on); });
      b.setAttribute('aria-pressed', String(on)); return b;
    },
    readout(label, value = '') { const r = row(); r.className = 's3d-row s3d-readout'; r.innerHTML = `<span>${label}</span><b>${value}</b>`; const b = r.querySelector('b'); return { set(t) { b.textContent = t; } }; },
    caption(html = '') { cap.innerHTML = html; return { set(h) { cap.innerHTML = h; cap.classList.remove('flash'); void cap.offsetWidth; cap.classList.add('flash'); } }; },
  };
}

// weak: low-memory device, render lighter. onLost: called if the GPU drops this stage's context and does not restore it.
export async function mountScene(host, { scene: name, params = {}, accent = '#7dd3fc', mode = 'lab', onDone, weak = false, onLost } = {}) {
  const load = SCENES[name];
  if (!load || !webglOK()) return null;
  const [mod] = await Promise.all([load().catch(e => { console.warn('scene load failed', name, e); return null; }), document.fonts?.load('400 200px Amiri').catch(() => {})]);
  if (!mod) return null;

  host.classList.add('s3d', `s3d-${mode}`);
  const canvas = document.createElement('canvas'); canvas.className = 's3d-canvas'; host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: mode === 'lab' && !weak, alpha: true, powerPreference: weak ? 'default' : 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), mode === 'hero' ? 0.7 : 0.55, 0.5, 0.62);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  const rig = { target: new THREE.Vector3(), radius: 10, theta: 0.6, phi: 1.15, autoRotate: mode === 'hero' ? 0.05 : 0.02, minPhi: 0.2, maxPhi: 2.9 };
  const pointerFns = [];
  const ui = mode === 'lab' ? makeUI(host) : { slider: () => ({ set() {} }), button: () => document.createElement('button'), toggle: () => document.createElement('button'), readout: () => ({ set() {} }), caption: () => ({ set() {} }) };
  let completed = false;
  const ctx = {
    THREE, scene, camera, renderer, mode, params, rig, ui,
    accent: new THREE.Color(accent), gold: new THREE.Color('#e9c77f'),
    reduced: reducedMotion(), light: isLight(), weak,
    tween: (obj, props, o = {}) => new Promise(res => gsap.to(obj, { ...props, duration: ctx.reduced ? 0 : (o.duration ?? 1.2), ease: o.ease || 'power3.inOut', delay: o.delay || 0, onComplete: res })),
    onPointer: fn => pointerFns.push(fn),
    done: () => { if (!completed) { completed = true; onDone?.(); } },
    bloom,
  };
  const inst = mod.default(ctx) || {};

  /* ---------- input: drag to orbit (lab), parallax (hero) ---------- */
  const ac = new AbortController();
  let drag = null, par = { x: 0, y: 0, tx: 0, ty: 0 }, lastInteract = 0;
  const ndc = e => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
  if (mode === 'lab') {
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, t: rig.theta, p: rig.phi }; canvas.setPointerCapture(e.pointerId); const [x, y] = ndc(e); pointerFns.forEach(f => f(x, y, true)); });
    canvas.addEventListener('pointermove', e => {
      const [x, y] = ndc(e); pointerFns.forEach(f => f(x, y, !!drag));
      if (!drag) return; lastInteract = performance.now();
      rig.theta = drag.t - (e.clientX - drag.x) * 0.006;
      rig.phi = Math.min(rig.maxPhi, Math.max(rig.minPhi, drag.p - (e.clientY - drag.y) * 0.005));
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.style.touchAction = 'pan-y'; canvas.style.cursor = 'grab';
  } else {
    addEventListener('pointermove', e => { par.tx = (e.clientX / innerWidth - .5); par.ty = (e.clientY / innerHeight - .5); }, { passive: true, signal: ac.signal });
  }

  /* ---------- sizing ---------- */
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, weak ? (mode === 'hero' ? 1 : 1.5) : (mode === 'hero' ? 1.5 : 2));
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
    bloom.resolution.set(w * dpr / 2, h * dpr / 2);
    camera.aspect = w / h; camera.fov = w < 640 ? 52 : 42; camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  /* ---------- loop: paused offscreen and in background tabs; exactly one rAF chain at a time ---------- */
  let visible = false, raf = 0, last = performance.now(), t = 0, dead = false, lost = false, lostTimer = 0;
  const frame = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += ctx.reduced ? 0 : dt;
    if (!drag && now - lastInteract > 2500 && !ctx.reduced) rig.theta += rig.autoRotate * dt;
    par.x += (par.tx - par.x) * 0.04; par.y += (par.ty - par.y) * 0.04;
    const th = rig.theta + par.x * 0.35, ph = Math.min(rig.maxPhi, Math.max(rig.minPhi, rig.phi + par.y * 0.2));
    camera.position.set(rig.target.x + rig.radius * Math.sin(ph) * Math.sin(th), rig.target.y + rig.radius * Math.cos(ph), rig.target.z + rig.radius * Math.sin(ph) * Math.cos(th));
    camera.lookAt(rig.target);
    ctx.light = isLight();
    inst.update?.(t, dt);
    composer.render();
    raf = visible && !document.hidden && !dead && !lost ? requestAnimationFrame(frame) : 0;
  };
  const kick = () => { cancelAnimationFrame(raf); raf = 0; if (visible && !document.hidden && !dead && !lost) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  /* ---------- context loss: pause, wait for the browser to hand the context back, else let the page release us ---------- */
  // three.js calls preventDefault() (which asks for a restore) and re-initialises its GL state on restore; GPU
  // resources re-upload lazily on the next render, so the scene (and the reader's lab state) survives a reset.
  canvas.addEventListener('webglcontextlost', () => {
    if (dead) return; lost = true; cancelAnimationFrame(raf); raf = 0; host.classList.add('s3d-lost');
    clearTimeout(lostTimer); lostTimer = setTimeout(() => { if (lost && !dead) onLost?.(); }, 3000);
  }, { signal: ac.signal });
  canvas.addEventListener('webglcontextrestored', () => {
    if (dead) return; lost = false; clearTimeout(lostTimer); host.classList.remove('s3d-lost'); resize(); kick();
  }, { signal: ac.signal });
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }, { rootMargin: '100px' });
  io.observe(host);
  document.addEventListener('visibilitychange', kick, { signal: ac.signal });
  raf = requestAnimationFrame(frame); // first frame even before intersection, so screenshots / reduced motion have a picture
  live.add(host); track();

  return {
    ctx,
    dispose() {
      if (dead) return; dead = true;
      cancelAnimationFrame(raf); clearTimeout(lostTimer); io.disconnect(); ro.disconnect(); ac.abort();
      try { inst.dispose?.(); } catch (e) { console.warn('scene dispose', e); }
      scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { Object.values(m).forEach(v => v?.isTexture && v.dispose()); m.dispose(); }); });
      composer.dispose?.(); renderer.dispose(); if (!lost) renderer.forceContextLoss(); canvas.remove();
      host.classList.remove('s3d', `s3d-${mode}`, 'on', 's3d-lost'); host.querySelectorAll(':scope > .s3d-ui, :scope > .s3d-caption').forEach(e => e.remove());
      live.delete(host); track();
    },
  };
}

/* ---------- shared helpers for scenes ---------- */
export const glowTexture = (() => {
  let tex;
  return THREE_ => {
    if (tex) return tex;
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); tex = new THREE_.CanvasTexture(c); return tex;
  };
})();

// Text → point cloud (used for Arabic calligraphy particles). Returns Float32Array of xy in [-1,1] range scaled by aspect.
export function textPoints(text, { font = '400 200px Amiri', count = 6000, rtl = true } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = font; const w = Math.ceil(g.measureText(text).width) + 40, h = 320;
  c.width = w; c.height = h; g.font = font; g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.fillText(text, w / 2, h / 2);
  const d = g.getImageData(0, 0, w, h).data, pts = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 128) pts.push(x, y);
  const out = new Float32Array(count * 2), s = 2 / Math.max(w, h);
  for (let i = 0; i < count; i++) { const k = (Math.random() * (pts.length / 2)) | 0; out[i * 2] = (pts[k * 2] - w / 2) * s; out[i * 2 + 1] = -(pts[k * 2 + 1] - h / 2) * s; }
  return { points: out, aspect: w / h };
}
