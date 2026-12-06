// MONUMENT — ancient Egypt at dusk. Procedural noise dunes under a low sun, distant pyramids, additive
// light shafts, drifting dust; every prop (coffin, stele, stakes, bricks, papyrus) is built from shapes,
// extrusions and canvas textures. One family, four sub-scenes picked by params.variant:
//
//   'mummy'    { ref, verse, armor, studied, saltCaption, openLabel, saltLabel }
//              An anthropoid sarcophagus in a shaft of light. "Open" slides the lid off to reveal the
//              preserved, linen-wrapped body; "Salt crystals" makes the sea-salt in its tissue glint.
//   'mourning' { ref, verse, belief, beliefSource, revealed, deciphered, sealed }
//              A great pyramid and the sky above it. Toggle between the pyramid-text belief (the sky weeps:
//              rain, clouds, shaking stars) and Quran 44:29 (a dry, unmoved sky). A year slider shows the
//              inscription staying unreadable until it is deciphered.
//   'stakes'   { items: [{label, value, html}] x3 (stake, cross, papyrus), word, ref, crossYear }
//              An upright palm-trunk stake and a Roman T-cross side by side, Papyrus Boulaq 18 between them.
//              Buttons dolly the camera to each, captioned with the lesson's facts; a timeline slider
//              shows the cross only appearing centuries later.
//   'haman'    { name, title, titleDe, source, ref, verse, courses, compare: [{label, value}] x2 }
//              A carved stele of procedural hieroglyphs whose name glyphs light up, and a tower of fired
//              clay bricks that builds course by course (bricks arrive kiln-hot and cool).
import { stars, glowTex, label, fbm3, rng, fmt } from './util.js';

export default function create(ctx) {
  const { THREE, scene, renderer, params: p, rig, mode } = ctx;
  const hero = mode === 'hero', V = p.variant || 'mummy';
  const root = new THREE.Group(); scene.add(root);
  const env = desert(ctx, root, V);
  const tweens = wallTweens(ctx); env.tw = tweens.to;
  const build = { mummy, mourning, stakes, haman }[V] || mummy;
  const inst = build(ctx, root, env) || {};
  // establishing shot: ease in from a wider, higher vantage to the scene's framing (lab only; skipped when reduced)
  if (mode === 'lab' && !ctx.reduced) { const R = rig.radius, P = rig.phi; rig.radius = R * 1.28; rig.phi = Math.max(rig.minPhi ?? .2, P - .16); env.tw(rig, { radius: R, phi: P }, { duration: 2.4, ease: 'power3.out' }); }
  let last = performance.now();
  return {
    update(t, dt) {
      const now = performance.now(), rdt = Math.min(0.5, (now - last) / 1000); last = now;
      const T = ctx.reduced ? 0 : now / 1000;
      tweens.step(rdt);
      env.update(T, ctx.reduced ? 0 : rdt);
      inst.update?.(T, ctx.reduced ? 0 : rdt, now);
    },
    dispose() {
      inst.dispose?.();
      root.traverse(o => { o.geometry?.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { ['map', 'emissiveMap', 'bumpMap'].forEach(k => x[k]?.dispose?.()); x.dispose(); }); });
      scene.remove(root); scene.fog = null; renderer.shadowMap.enabled = false;
    },
  };
}

/* ======================================================================= helpers */
/* wall-clock tweens: GSAP's lag smoothing stalls tweens when frames are >0.5 s apart (software GL),
   so scene reveals run on our own clock and always land. Same call shape as ctx.tween. */
const EASES = { none: t => t, 'power1.inOut': t => .5 - .5 * Math.cos(Math.PI * t), 'power2.inOut': t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, 'power3.inOut': t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, 'power2.out': t => 1 - (1 - t) * (1 - t), 'power3.out': t => 1 - Math.pow(1 - t, 3) };
function wallTweens(ctx) {
  let list = [];
  const to = (obj, props, o = {}) => new Promise(res => {
    // a newer tween on the same keys of the same object wins
    list = list.filter(w => !(w.obj === obj && Object.keys(props).some(k => k in w.to)));
    const dur = ctx.reduced ? 0 : (o.duration ?? 1.2);
    list.push({ obj, to: { ...props }, from: null, t: -(ctx.reduced ? 0 : (o.delay || 0)), dur, ease: EASES[o.ease] || EASES['power3.inOut'], res });
  });
  const step = rdt => {
    if (!list.length) return;
    for (const w of list) {
      w.t += rdt; if (w.t < 0) continue;
      if (!w.from) { w.from = {}; for (const k in w.to) w.from[k] = w.obj[k]; }
      const e = w.ease(w.dur > 0 ? Math.min(1, w.t / w.dur) : 1);
      for (const k in w.to) w.obj[k] = w.from[k] + (w.to[k] - w.from[k]) * e;
      if (w.t >= w.dur) w.done = true;
    }
    const fin = list.filter(w => w.done); list = list.filter(w => !w.done); fin.forEach(w => w.res());
  };
  return { to, step };
}
const lerpK = (k, rdt) => 1 - Math.pow(1 - k, rdt * 60);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function canvasTex(THREE, w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const glowSprite = (THREE, color, s, o = 1) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.scale.setScalar(s); return m; };

/* hieroglyph strokes, centred at (0,0) in a 100-unit box */
const GLYPHS = ['vulture', 'owl', 'eye', 'reed', 'water', 'loaf', 'mouth', 'sun', 'ankh', 'viper', 'arm', 'leg', 'basket', 'house', 'flax', 'man', 'feather', 'hand', 'reed2', 'bread'];
function glyph(g, type, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round';
  const F = () => g.fill(), S = () => g.stroke(); g.beginPath();
  switch (type) {
    case 'vulture': g.ellipse(-2, 2, 30, 17, -0.25, 0, 7); F(); g.beginPath(); g.arc(28, -26, 9, 0, 7); F(); g.beginPath(); g.moveTo(20, -8); g.lineTo(28, -22); g.moveTo(-28, 10); g.lineTo(-44, 22); g.moveTo(-4, 16); g.lineTo(-8, 44); g.moveTo(10, 14); g.lineTo(12, 44); S(); break;
    case 'owl': g.ellipse(0, 8, 20, 30, 0, 0, 7); F(); g.beginPath(); g.arc(4, -28, 15, 0, 7); F(); g.beginPath(); g.moveTo(-4, 36); g.lineTo(-8, 46); g.moveTo(8, 36); g.lineTo(12, 46); g.moveTo(-18, 20); g.lineTo(-30, 38); S(); break;
    case 'flax': for (let i = 0; i < 3; i++) { g.moveTo(14, -30 + i * 28); g.ellipse(0, -30 + i * 28, 14, 13, 0, 0, 7); } S(); break;
    case 'water': g.moveTo(-46, 0); for (let i = 0; i < 9; i++) g.lineTo(-46 + (i + .5) * 10.2, i % 2 ? 8 : -8); g.lineTo(46, 0); S(); break;
    case 'eye': g.ellipse(0, 0, 36, 14, 0, 0, 7); S(); g.beginPath(); g.arc(0, 0, 8, 0, 7); F(); g.beginPath(); g.moveTo(-8, 14); g.lineTo(-14, 36); g.moveTo(10, 14); g.quadraticCurveTo(26, 36, 34, 26); S(); break;
    case 'reed': g.moveTo(0, 46); g.lineTo(0, -20); S(); g.beginPath(); g.ellipse(10, -26, 8, 22, 0.4, 0, 7); F(); break;
    case 'reed2': g.moveTo(-10, 46); g.lineTo(-10, -20); g.moveTo(14, 46); g.lineTo(14, -20); S(); g.beginPath(); g.ellipse(-2, -26, 7, 20, 0.4, 0, 7); g.ellipse(22, -26, 7, 20, 0.4, 0, 7); F(); break;
    case 'loaf': g.arc(0, 18, 34, Math.PI, 0); g.closePath(); F(); break;
    case 'bread': g.moveTo(-14, 40); g.lineTo(0, -40); g.lineTo(14, 40); g.closePath(); F(); break;
    case 'mouth': g.ellipse(0, 0, 40, 13, 0, 0, 7); F(); break;
    case 'sun': g.arc(0, 0, 28, 0, 7); S(); g.beginPath(); g.arc(0, 0, 7, 0, 7); F(); break;
    case 'ankh': g.ellipse(0, -24, 13, 18, 0, 0, 7); g.moveTo(-26, -2); g.lineTo(26, -2); g.moveTo(0, -6); g.lineTo(0, 46); S(); break;
    case 'viper': g.moveTo(-44, 20); g.bezierCurveTo(-20, 0, -10, 30, 10, 14); g.bezierCurveTo(24, 2, 30, 10, 40, -4); S(); g.beginPath(); g.arc(40, -6, 7, 0, 7); F(); break;
    case 'arm': g.moveTo(-44, 4); g.lineTo(30, 4); S(); g.beginPath(); g.ellipse(36, -4, 12, 8, 0.5, 0, 7); F(); break;
    case 'leg': g.moveTo(-6, -44); g.lineTo(-2, 32); g.lineTo(30, 36); S(); break;
    case 'basket': g.arc(0, -6, 34, 0, Math.PI); g.closePath(); S(); g.beginPath(); g.moveTo(26, -6); g.quadraticCurveTo(40, -26, 20, -24); S(); break;
    case 'house': g.moveTo(-10, 34); g.lineTo(-34, 34); g.lineTo(-34, -30); g.lineTo(34, -30); g.lineTo(34, 34); g.lineTo(10, 34); S(); break;
    case 'man': g.arc(4, -34, 10, 0, 7); F(); g.beginPath(); g.moveTo(2, -22); g.lineTo(-2, 14); g.lineTo(28, 16); g.lineTo(26, 40); g.moveTo(-2, 14); g.lineTo(-18, 40); g.moveTo(0, -12); g.lineTo(22, -2); S(); break;
    case 'feather': g.ellipse(0, 0, 9, 44, 0.12, 0, 7); F(); break;
    case 'hand': g.moveTo(-40, 6); g.lineTo(26, 6); S(); g.beginPath(); g.ellipse(30, 2, 12, 9, 0, 0, 7); F(); break;
    case 'stake': // determinative: a figure bent over an upright stake
      g.moveTo(0, 46); g.lineTo(0, -16); S(); g.beginPath(); g.arc(-30, -2, 8, 0, 7); F(); g.beginPath(); g.moveTo(-24, -6); g.lineTo(0, -22); g.lineTo(26, -4); g.lineTo(32, 22); g.moveTo(-20, 2); g.lineTo(-24, 22); S(); break;
  }
  g.restore();
}
/* carved relief: shadow, highlight, then the ink */
function carve(g, type, x, y, s, ink = 'rgba(30,20,14,.85)') {
  g.fillStyle = g.strokeStyle = 'rgba(0,0,0,.55)'; glyph(g, type, x + s * .03, y + s * .03, s);
  g.fillStyle = g.strokeStyle = 'rgba(255,230,190,.16)'; glyph(g, type, x - s * .02, y - s * .02, s);
  g.fillStyle = g.strokeStyle = ink; glyph(g, type, x, y, s);
}
function stoneBg(g, w, h, base = '#5a4a3c', seed = 5) {
  g.fillStyle = base; g.fillRect(0, 0, w, h); const r = rng(seed);
  for (let i = 0; i < w * h / 60; i++) { g.fillStyle = r() < .5 ? `rgba(0,0,0,${r() * .12})` : `rgba(255,235,200,${r() * .07})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
  for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(0,0,0,${.05 + r() * .08})`; g.lineWidth = 1; g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - .5) * 60; y += (r() - .3) * 40; g.lineTo(x, y); } g.stroke(); }
}
/* a panel of glyph columns; `special` = { col, row, list: [types], title: [types] } replaces cells (and is mirrored on an emissive canvas) */
function glyphPanel(g, x0, y0, w, h, cols, rows, seed, special, eg, mirrorAll = false) {
  const put = (t, x, y, s) => { carve(g, t, x, y, s); if (mirrorAll && eg) { eg.fillStyle = eg.strokeStyle = 'rgba(255,255,255,.8)'; glyph(eg, t, x, y, s); } };
  const r = rng(seed), cw = w / cols, ch = h / rows;
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
  for (let c = 0; c <= cols; c++) { g.beginPath(); g.moveTo(x0 + c * cw, y0); g.lineTo(x0 + c * cw, y0 + h); g.stroke(); }
  for (let c = 0; c < cols; c++) for (let k = 0; k < rows; k++) {
    const cx = x0 + (c + .5) * cw, cy = y0 + (k + .5) * ch, s = Math.min(cw, ch) * .78;
    let sp = null;
    if (special && c === special.col) { const i = k - special.row; if (i >= 0 && i < special.list.length) sp = [special.list[i], 1]; else if (i >= special.list.length && i < special.list.length + special.title.length) sp = [special.title[i - special.list.length], .45]; }
    if (sp) { carve(g, sp[0], cx, cy, s); if (eg) { eg.fillStyle = eg.strokeStyle = `rgba(255,255,255,${sp[1]})`; glyph(eg, sp[0], cx, cy, s); } continue; }
    if (r() < .28) { put(GLYPHS[(r() * GLYPHS.length) | 0], cx - s * .24, cy, s * .5); put(GLYPHS[(r() * GLYPHS.length) | 0], cx + s * .24, cy, s * .5); }
    else put(GLYPHS[(r() * GLYPHS.length) | 0], cx, cy, s);
  }
  if (special && eg) { // the box Egyptologists drew around the name
    const bx = x0 + special.col * cw + 4, by = y0 + special.row * ch + 2;
    eg.strokeStyle = 'rgba(255,255,255,.9)'; eg.lineWidth = 5; eg.strokeRect(bx, by, cw - 8, ch * special.list.length - 4);
  }
}

/* mummiform outline, length L along x (head at +x), width W */
function mummyShape(THREE, L = 3, W = 1) {
  const s = new THREE.Shape(), hl = L / 2, hw = W / 2;
  s.moveTo(-hl, -hw * .45);
  s.quadraticCurveTo(-hl - .06, 0, -hl, hw * .45);
  s.bezierCurveTo(-hl * .3, hw * .72, hl * .2, hw * .95, hl * .45, hw * .95);
  s.quadraticCurveTo(hl * .62, hw * .95, hl * .64, hw * .62);
  s.bezierCurveTo(hl * .78, hw * .72, hl, hw * .62, hl, 0);
  s.bezierCurveTo(hl, -hw * .62, hl * .78, -hw * .72, hl * .64, -hw * .62);
  s.quadraticCurveTo(hl * .62, -hw * .95, hl * .45, -hw * .95);
  s.bezierCurveTo(hl * .2, -hw * .95, -hl * .3, -hw * .72, -hl, -hw * .45);
  return s;
}

/* ======================================================================= the desert */
function desert(ctx, root, V) {
  const { THREE, scene, renderer, mode } = ctx, hero = mode === 'hero';
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.fog = new THREE.FogExp2('#1a1219', V === 'mourning' ? 0.0085 : 0.011);
  const sunDir = new THREE.Vector3(0.58, 0.11, -0.8).normalize(); // sun to the right: the lab caption sits top-left

  /* sky: additive horizon glow + sun halo so the dark host gradient stays above */
  const skyU = { sun: { value: sunDir }, k: { value: 1 }, storm: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 48, 24), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; uniform float k; uniform float storm; varying vec3 vD;
      void main(){
        float h = max(vD.y, 0.);
        float s = max(dot(vD, sun), 0.);
        vec3 band = mix(vec3(.55,.22,.10), vec3(.16,.10,.22), smoothstep(0., .35, h)) * exp(-h*5.5);
        vec3 halo = vec3(1.,.55,.22) * (pow(s, 18.)*.9 + pow(s, 4.)*.22) * exp(-h*3.);
        vec3 c = (band + halo) * k;
        c = mix(c, vec3(.05,.07,.10)*exp(-h*3.), storm);
        float below = smoothstep(.02, -.08, vD.y);
        gl_FragColor = vec4(c*(1.-below), 1.);
      }`,
  }));
  root.add(sky);
  const starField = stars(1600, 220, 0.75); starField.material.fog = false; starField.material.opacity = .85; root.add(starField);
  const sun = glowSprite(THREE, '#ffb070', 46, .95); sun.position.copy(sunDir).multiplyScalar(240); root.add(sun);
  const sunCore = glowSprite(THREE, '#fff0d0', 12, 1); sunCore.position.copy(sun.position); root.add(sunCore);

  /* lights */
  const key = new THREE.DirectionalLight('#ffb27a', 2.1); key.position.copy(sunDir).multiplyScalar(40); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -6, near: 1, far: 90 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
  root.add(key, key.target);
  const hemi = new THREE.HemisphereLight('#6b5a8a', '#2b1a10', 0.75); root.add(hemi);
  const fill = new THREE.DirectionalLight('#8fa6d8', 0.45); fill.position.set(6, 5, 9); root.add(fill);
  // warm sky-bounce from the viewer's side: the sun sits behind every subject, so without this they read as silhouettes
  const bounce = new THREE.DirectionalLight('#c8927a', 0.95); bounce.position.set(-6, 8, 16); root.add(bounce);

  /* dunes: ridged noise, a flat plaza in the middle */
  const SZ = 280, SEG = 170, dg = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG); dg.rotateX(-Math.PI / 2);
  const dp = dg.attributes.position, dc = new Float32Array(dp.count * 3);
  const lo = new THREE.Color('#4a3322'), hi = new THREE.Color('#8a6440'), tmp = new THREE.Color();
  const H = (x, z) => {
    const d = Math.hypot(x, z * 1.2), m = smooth(11, 40, d);
    const ridge = 1 - Math.abs(fbm3(x * .016 + 3, 1.7, z * .028, 3) * 2.2);
    return m * (ridge * ridge * 9 + fbm3(x * .03, 4, z * .05, 3) * 4 + d * .02) + .12 * fbm3(x * .25, 2, z * .25, 2) - .05;
  };
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i), z = dp.getZ(i), y = H(x, z); dp.setY(i, y);
    tmp.copy(lo).lerp(hi, Math.min(1, Math.max(0, y / 9 + .25 + fbm3(x * .4, 9, z * .4, 2) * .4)));
    dc.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  dg.setAttribute('color', new THREE.BufferAttribute(dc, 3)); dg.computeVertexNormals();
  const sandMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const dunes = new THREE.Mesh(dg, sandMat); dunes.receiveShadow = true; root.add(dunes);

  /* distant pyramids */
  const courses = canvasTex(THREE, 256, 256, (g, w, h) => {
    stoneBg(g, w, h, '#86684a', 9); g.strokeStyle = 'rgba(30,18,10,.45)'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = (y / 16 % 2) * 20; x < w; x += 40) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); } }
  });
  courses.wrapS = courses.wrapT = THREE.RepeatWrapping; courses.repeat.set(6, 14);
  const pyrMat = new THREE.MeshStandardMaterial({ map: courses, color: '#b89a7a', roughness: .95, flatShading: true });
  const pyramid = (r, h, x, z, rot = 0) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4, 1), pyrMat); m.geometry.rotateY(Math.PI / 4 + rot);
    m.position.set(x, H(x, z) + h / 2 - .6, z); m.castShadow = true; m.receiveShadow = true; root.add(m); return m;
  };
  if (V !== 'mourning') { pyramid(16, 21, -34, -58); pyramid(12, 15, -6, -78, .2); pyramid(7, 9, 22, -60, .1); }
  else { pyramid(9, 11, -38, -70); pyramid(6, 7.5, 34, -60, .2); }

  /* dust motes */
  const N = hero ? 1400 : 1800, dpos = new Float32Array(N * 3), dvel = new Float32Array(N), r = rng(77);
  for (let i = 0; i < N; i++) { dpos.set([(r() - .5) * 40, r() * 9, (r() - .5) * 30], i * 3); dvel[i] = .2 + r() * .6; }
  const dustG = new THREE.BufferGeometry(); dustG.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dustG, new THREE.PointsMaterial({ size: .07, map: glowTex(), color: '#d9a46a', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
  root.add(dust);

  /* volumetric-looking shafts: additive open cones */
  const shaftMat = (color, k) => new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(color) }, k: { value: k }, time: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 c; uniform float k; uniform float time; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        float l = smoothstep(0., .25, vUv.y) * pow(1. - vUv.y, .6);
        float streak = .65 + .35*sin(vUv.x*62.8 + time*.4) * sin(vUv.x*23. - time*.25);
        float a = e*l*streak*k; gl_FragColor = vec4(c*a, a); }`,
  });
  const shafts = [];
  const shaft = (from, to, radius, color = '#ffc890', k = .22) => {
    const len = from.distanceTo(to), m = new THREE.Mesh(new THREE.ConeGeometry(radius, len, 40, 1, true), shaftMat(color, k));
    m.position.copy(from).add(to).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
    m.renderOrder = 5; root.add(m); shafts.push(m); return m;
  };

  return {
    THREE, sunDir, H, sky, skyU, starField, sun, sunCore, key, hemi, sandMat, dust, shaft, shafts, pyramid, pyrMat,
    wind: 1,
    update(T, rdt) {
      for (let i = 0; i < N; i++) {
        const j = i * 3; dpos[j] += dvel[i] * rdt * this.wind; dpos[j + 1] += Math.sin(T * .7 + i) * .06 * rdt; dpos[j + 2] += Math.cos(T * .3 + i * .7) * .08 * rdt;
        if (dpos[j] > 20) dpos[j] -= 40;
      }
      dustG.attributes.position.needsUpdate = rdt > 0;
      for (const s of shafts) s.material.uniforms.time.value = T;
    },
  };
}

/* ======================================================================= MUMMY (10:92) */
function mummy(ctx, root, env) {
  const { THREE, rig, ui, params: p, mode } = ctx, hero = mode === 'hero';
  rig.target.set(0, hero ? 2.1 : 1.05, 0); rig.radius = hero ? 9.5 : 7.4; rig.phi = hero ? 1.36 : 1.08; rig.theta = hero ? 0.35 : 0.55; rig.maxPhi = 1.5;
  rig.autoRotate = hero ? .035 : .015;
  const L = 3, W = 1.15, WALL = .85, BASE = .5;

  /* plinth */
  const stoneMat = new THREE.MeshStandardMaterial({ map: canvasTex(THREE, 256, 256, (g, w, h) => stoneBg(g, w, h, '#4a3c30', 3)), roughness: .9 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.6, BASE, 2.6), stoneMat); plinth.position.y = BASE / 2; plinth.castShadow = plinth.receiveShadow = true; root.add(plinth);
  const step = new THREE.Mesh(new THREE.BoxGeometry(5.4, .18, 3.4), stoneMat); step.position.y = .09; step.receiveShadow = true; root.add(step);

  /* coffin trough: mummiform wall with a hole, plus a floor */
  const band = canvasTex(THREE, 1024, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3b2a1c'); gr.addColorStop(1, '#2a1d14'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7a5a2a'; g.fillRect(0, 18, w, 10); g.fillRect(0, h - 28, w, 10);
    for (let i = 0; i < 26; i++) { const t = GLYPHS[(i * 7) % GLYPHS.length]; g.fillStyle = g.strokeStyle = '#a07c3c'; glyph(g, t, 20 + i * 39, h / 2, 52); }
  });
  band.wrapS = THREE.RepeatWrapping; band.repeat.set(.45, 1 / WALL);
  const outer = mummyShape(THREE, L, W), innerPts = mummyShape(THREE, L * .9, W * .8).getPoints(48).reverse();
  const ring = outer.clone(); ring.holes.push(new THREE.Path(innerPts));
  const wallG = new THREE.ExtrudeGeometry(ring, { depth: WALL, bevelEnabled: false, curveSegments: 36 }); wallG.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#5a4024', roughness: .6, metalness: .2 });
  const trough = new THREE.Mesh(wallG, [rimMat, new THREE.MeshStandardMaterial({ map: band, roughness: .75 })]);
  trough.position.y = BASE; trough.castShadow = trough.receiveShadow = true; root.add(trough);
  const floorG = new THREE.ExtrudeGeometry(outer, { depth: .1, bevelEnabled: false, curveSegments: 36 }); floorG.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorG, new THREE.MeshStandardMaterial({ color: '#21160f', roughness: 1 })); floor.position.y = BASE; floor.receiveShadow = true; root.add(floor);

  /* the preserved body: linen-wrapped, rounded */
  const linen = canvasTex(THREE, 512, 256, (g, w, h) => {
    g.fillStyle = '#6e5a40'; g.fillRect(0, 0, w, h); const r = rng(12);
    for (let i = 0; i < 90; i++) { const x = i * 7 + r() * 4; g.strokeStyle = `rgba(${r() < .5 ? '40,28,16' : '170,145,110'},${.25 + r() * .3})`; g.lineWidth = 2 + r() * 3; g.beginPath(); g.moveTo(x - 30, 0); g.lineTo(x + 30, h); g.stroke(); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(30,20,10,${.15 + r() * .2})`; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(r() * w, 0); g.lineTo(r() * w, h); g.stroke(); }
  });
  linen.wrapS = linen.wrapT = THREE.RepeatWrapping; linen.repeat.set(1.2, 2.5);
  const bodyG = new THREE.ExtrudeGeometry(mummyShape(THREE, L * .78, W * .62), { depth: .08, bevelEnabled: true, bevelThickness: .13, bevelSize: .1, bevelSegments: 6, curveSegments: 30 });
  bodyG.rotateX(-Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({ map: linen, color: '#b8a088', roughness: .95, emissive: new THREE.Color('#ffb070'), emissiveIntensity: 0 });
  const body = new THREE.Mesh(bodyG, bodyMat); body.position.set(.02, BASE + .1 + .13, 0); body.castShadow = body.receiveShadow = true; root.add(body);
  const bodyTop = body.position.y + .08 + .13;
  // head and feet mounds so the wrapped body has a silhouette, not a slab
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), bodyMat); head.scale.set(.3, .17, .25); head.position.set(L * .78 * .36, bodyTop - .04, 0); head.castShadow = true; root.add(head);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), bodyMat); chest.scale.set(.5, .1, .27); chest.position.set(L * .78 * .12, bodyTop - .02, 0); root.add(chest);
  const feet = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), bodyMat); feet.scale.set(.16, .12, .17); feet.position.set(-L * .78 * .42, bodyTop - .03, 0); root.add(feet);

  /* sea-salt crystals in the tissue */
  const NS = 180, salt = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }), NS);
  const sr = rng(5), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eul = new THREE.Euler(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const phase = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const x = (sr() - .5) * L * .72, hw = W * .27 * (x > L * .3 ? .7 : 1), z = (sr() - .5) * 2 * hw;
    pos.set(x, bodyTop - .02 + sr() * .03, z); eul.set(sr() * 3, sr() * 3, sr() * 3); q.setFromEuler(eul); sc.setScalar(.012 + sr() * .022);
    m4.compose(pos, q, sc); salt.setMatrixAt(i, m4); salt.setColorAt(i, new THREE.Color(.2, .2, .2)); phase[i] = sr() * 6.28;
  }
  root.add(salt);

  /* lid: domed gilded mummiform with a painted face, collar and glyph columns */
  const lidTex = canvasTex(THREE, 1024, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6a4c1c'); gr.addColorStop(.5, '#9a7430'); gr.addColorStop(1, '#6a4c1c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // nemes stripes at the head end (right)
    for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#1c3550' : '#a88438'; g.beginPath(); const a = -Math.PI / 2 + i * Math.PI / 13; g.moveTo(880, h / 2); g.arc(880, h / 2, 150, a, a + Math.PI / 13); g.fill(); }
    g.fillStyle = '#b48a3e'; g.beginPath(); g.ellipse(905, h / 2, 62, 74, 0, 0, 7); g.fill();
    g.fillStyle = '#1a1410'; g.fillRect(912, h / 2 - 34, 14, 22); g.fillRect(912, h / 2 + 12, 14, 22); // eyes
    // collar (wesekh) rings
    for (let i = 0; i < 6; i++) { g.strokeStyle = ['#1c3550', '#a83c24', '#c8a050', '#2c5a48'][i % 4]; g.lineWidth = 12; g.beginPath(); g.arc(800, h / 2, 110 + i * 14, Math.PI * .62, Math.PI * 1.38); g.stroke(); }
    // crossed arms
    g.strokeStyle = '#7a5520'; g.lineWidth = 26; g.beginPath(); g.moveTo(640, 90); g.lineTo(560, 260); g.moveTo(640, 294); g.lineTo(560, 124); g.stroke();
    // glyph columns down the legs
    g.fillStyle = '#1c3550'; g.fillRect(60, h / 2 - 40, 460, 80);
    for (let i = 0; i < 9; i++) { g.fillStyle = g.strokeStyle = '#d4ac58'; glyph(g, GLYPHS[(i * 5 + 3) % GLYPHS.length], 90 + i * 50, h / 2, 54); }
    g.strokeStyle = '#d4ac58'; g.lineWidth = 4; g.strokeRect(56, h / 2 - 44, 468, 88);
  });
  lidTex.repeat.set(1 / L, 1 / W); lidTex.offset.set(.5, .5);
  const lidG = new THREE.ExtrudeGeometry(mummyShape(THREE, L * .98, W * .96), { depth: .06, bevelEnabled: true, bevelThickness: .2, bevelSize: .06, bevelSegments: 8, curveSegments: 36 });
  lidG.rotateX(-Math.PI / 2);
  const gilt = new THREE.MeshStandardMaterial({ color: '#7a5a24', roughness: .4, metalness: .55 });
  const lid = new THREE.Mesh(lidG, [new THREE.MeshStandardMaterial({ map: lidTex, roughness: .5, metalness: .35 }), gilt]);
  const closed = new THREE.Vector3(0, BASE + WALL + .2, 0);
  lid.position.copy(closed); lid.castShadow = true; root.add(lid);
  const face = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ color: '#9a7a3a', roughness: .35, metalness: .5 }));
  face.scale.set(.2, .11, .2); face.position.set(L * .4, .26, 0); lid.add(face);

  /* light: a shaft falling on the coffin + matching spot */
  const spot = new THREE.SpotLight('#ffc890', hero ? 22 : 24, 16, .34, .6, 1.4); spot.position.set(-1.6, 9, -1.2); spot.target.position.set(0, BASE + .4, 0);
  spot.castShadow = true; spot.shadow.mapSize.set(512, 512); root.add(spot, spot.target);
  const sh = env.shaft(new THREE.Vector3(-1.6, 11, -1.2), new THREE.Vector3(0, BASE, 0), 1.9, '#ffc890', .2);
  env.shaft(new THREE.Vector3(-4.5, 12, -2.5), new THREE.Vector3(-2.4, 0, -.6), 1.1, '#ffb070', .12);
  env.shaft(new THREE.Vector3(1.2, 12, -3.8), new THREE.Vector3(2.6, 0, -1.2), .9, '#ffb070', .1);
  const halo = glowSprite(THREE, ctx.gold, 3.2, 0); halo.position.set(0, bodyTop + .25, 0); root.add(halo);

  const st = { salt: 0, saltT: 0, open: 0, reveal: 0 };
  const open = () => {
    env.tw(lid.position, { x: .3, y: BASE + .05, z: -2.05 }, { duration: hero ? 0 : 2.6, ease: 'power2.inOut' });
    env.tw(lid.rotation, { x: -.42, y: .08 }, { duration: hero ? 0 : 2.6, ease: 'power2.inOut' });
    env.tw(st, { reveal: 1 }, { duration: 2.4, delay: .6 });
    st.open = 1;
  };
  if (hero) { lid.position.set(.15, BASE + WALL + .05, -.95); lid.rotation.x = -.12; st.reveal = .7; }

  if (mode === 'lab') {
    const cap = ui.caption(`<b>${p.ref || '10:92'}</b> ${p.verse || ''}`);
    ui.readout('Armor', p.armor || 'copper, iron, stones · denser than water');
    const ro = ui.readout('Body', 'sealed');
    ui.button(p.openLabel || 'Open the sarcophagus', () => {
      if (st.open) return; open(); ro.set('preserved · a sign'); ctx.done();
      env.tw(rig, { radius: 5.0, phi: .78 }, { duration: 3 }); env.tw(rig.target, { y: .75 }, { duration: 3 });
      cap.set(`<b>“We will preserve your body”</b> the body the armor should have sunk is here, intact, <b>a sign for those after you</b> (${p.ref || '10:92'}).`);
    });
    ui.button(p.saltLabel || `Salt crystals · ${p.studied || 1975}`, () => {
      if (!st.open) { open(); env.tw(rig, { radius: 5.0, phi: .78 }, { duration: 3 }); env.tw(rig.target, { y: .75 }, { duration: 3 }); }
      env.tw(st, { salt: 1 }, { duration: 1.6, delay: st.open ? 0 : 1.6 }); ro.set(`sea-salt in tissue · ${p.studied || 1975}`);
      cap.set(p.saltCaption || ''); ctx.done();
    });
  }

  const col = new THREE.Color();
  return {
    update(T, rdt) {
      halo.material.opacity = st.reveal * (.32 + .06 * Math.sin(T * 1.3));
      bodyMat.emissiveIntensity = st.reveal * .05;
      sh.material.uniforms.k.value = (.2 + .02 * Math.sin(T * .8)) * (1 - st.reveal * .85); // thin the cone once we look down into it
      for (let i = 0; i < NS; i++) {
        const tw = Math.max(0, Math.sin(T * 2.2 + phase[i] * 3)) ** 6;
        const v = .03 * st.reveal + st.salt * (.35 + 2.6 * tw);
        col.setRGB(v * .9, v * .97, v); salt.setColorAt(i, col);
      }
      salt.instanceColor.needsUpdate = true;
    },
  };
}

/* ======================================================================= MOURNING (44:29) */
function mourning(ctx, root, env) {
  const { THREE, rig, ui, params: p, mode } = ctx, hero = mode === 'hero';
  rig.target.set(0, hero ? 7.5 : 5, 0); rig.radius = hero ? 30 : 27; rig.phi = hero ? 1.42 : 1.36; rig.theta = .3; rig.maxPhi = 1.52;
  rig.autoRotate = hero ? .025 : .012;
  env.skyU.k.value = .78; // keep the horizon glow from washing out the caption
  // a low front fill so the great pyramid's sunward-shadowed face still reads as stone, not a black cut-out
  const front = new THREE.DirectionalLight('#d8a27a', .7); front.position.set(10, 9, 30); root.add(front);

  /* the great pyramid with a gilded capstone */
  const pyr = env.pyramid(9, 11.5, 0, -6, 0);
  pyr.position.y = 11.5 / 2 - .15;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(.75, .95, 4, 1), new THREE.MeshStandardMaterial({ color: '#c9a050', metalness: .7, roughness: .3, emissive: ctx.gold, emissiveIntensity: .12 }));
  cap.geometry.rotateY(Math.PI / 4); cap.position.set(0, 11.5 - .15 - .45, -6); root.add(cap);
  // two small queen pyramids
  env.pyramid(3.4, 4.2, -11, -2, .1).position.y = 2.0; env.pyramid(2.6, 3.2, 10, 1, .3).position.y = 1.5;

  /* stele carrying the pyramid text: unreadable until deciphered */
  const eCanvas = document.createElement('canvas'); eCanvas.width = 256; eCanvas.height = 512; const eg = eCanvas.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, 256, 512);
  const steleTex = canvasTex(THREE, 256, 512, (g, w, h) => {
    stoneBg(g, w, h, '#5e4c3a', 21);
    g.fillStyle = g.strokeStyle = 'rgba(30,20,14,.85)'; glyph(g, 'sun', w / 2, 46, 60);
    glyphPanel(g, 18, 92, w - 36, h - 110, 4, 8, 31, null, eg, true);
  });
  const eTex = new THREE.CanvasTexture(eCanvas);
  const steleMat = new THREE.MeshStandardMaterial({ map: steleTex, roughness: .9, emissive: ctx.gold, emissiveMap: eTex, emissiveIntensity: 0 });
  const steleShape = new THREE.Shape(); steleShape.moveTo(-1, 0); steleShape.lineTo(1, 0); steleShape.lineTo(1, 3); steleShape.absarc(0, 3, 1, 0, Math.PI, false); steleShape.lineTo(-1, 0);
  const sg = new THREE.ExtrudeGeometry(steleShape, { depth: .3, bevelEnabled: true, bevelThickness: .04, bevelSize: .04, bevelSegments: 2, curveSegments: 24 });
  steleTex.repeat.set(.5, 1 / 4); steleTex.offset.set(.5, 0); eTex.repeat.copy(steleTex.repeat); eTex.offset.copy(steleTex.offset);
  const stele = new THREE.Mesh(sg, [steleMat, new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: .95 })]);
  stele.position.set(-6.2, 0, 8.5); stele.rotation.y = .5; stele.scale.setScalar(1.3); stele.castShadow = stele.receiveShadow = true; root.add(stele);

  /* shafts down through the dusk */
  const shs = [env.shaft(new THREE.Vector3(-6, 26, -16), new THREE.Vector3(-2, 0, -4), 4.5, '#ffbe80', .16), env.shaft(new THREE.Vector3(5, 28, -20), new THREE.Vector3(6, 0, -2), 3.2, '#ffbe80', .11)];

  /* the weeping sky: storm clouds, rain streaks, trembling stars */
  const cloudTex = canvasTex(THREE, 128, 128, (g) => { const r = rng(4); for (let i = 0; i < 40; i++) { const x = 30 + r() * 68, y = 34 + r() * 60, s = 12 + r() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } });
  const clouds = [], cr = rng(8);
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, color: '#252330', transparent: true, opacity: 0, depthWrite: false, fog: false }));
    const a = cr() * Math.PI * 2, d = 40 + cr() * 60; s.position.set(Math.cos(a) * d, 16 + cr() * 22, Math.sin(a) * d); s.scale.setScalar(36 + cr() * 40);
    s.userData.o = .55 + cr() * .4; root.add(s); clouds.push(s);
  }
  const NR = hero ? 2600 : 3200, rp = new Float32Array(NR * 6), rs = new Float32Array(NR), rr = rng(19);
  for (let i = 0; i < NR; i++) { const x = (rr() - .5) * 70, y = rr() * 34, z = (rr() - .5) * 60 + 4; rp.set([x, y, z, x - .12, y - .9, z], i * 6); rs[i] = 22 + rr() * 10; }
  const rainG = new THREE.BufferGeometry(); rainG.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rainG, new THREE.LineBasicMaterial({ color: '#8fb4e8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  rain.frustumCulled = false; root.add(rain);
  const flash = new THREE.PointLight('#bcd4ff', 0, 120, 1); flash.position.set(-10, 30, -20); root.add(flash);

  const st = { weep: hero ? 0 : 1, year: 610 };
  const weepTo = (w, d = 2.2) => env.tw(st, { weep: w }, { duration: d, ease: 'power2.inOut' });

  if (mode === 'lab') {
    const revealed = p.revealed ?? 610, dec = p.deciphered ?? 1822;
    const capt = ui.caption(`${p.beliefSource || 'Pyramid texts'}: <b>“${p.belief || 'The sky weeps, the stars shake'}”</b>`);
    const state = ui.readout('Sky', 'weeping (pyramid texts)');
    ui.button(`Quran ${p.ref || '44:29'} · the sky did not weep`, () => {
      weepTo(0); state.set('dry · unmoved'); ctx.done();
      capt.set(`<b>“${p.verse || 'Neither heaven nor earth wept over them'}”</b> (${p.ref || '44:29'}), a direct negation of the pyramid-text belief.`);
    });
    ui.button(`${p.beliefSource || 'Pyramid texts'} · “the sky weeps”`, () => {
      weepTo(1); state.set('weeping (pyramid texts)');
      capt.set(`${p.beliefSource || 'Pyramid texts'}: <b>“${p.belief}”</b>`);
    });
    const yr = ui.readout('Hieroglyphs', 'unreadable');
    ui.slider('Year CE', { min: 400, max: 2000, step: 1, value: revealed, format: v => String(v) }, v => {
      st.year = v; const open = v >= dec;
      yr.set(open ? `deciphered ${dec} · sealed ${fmt(p.sealed ?? 1200)}+ years` : v >= revealed ? `unreadable · Quran revealed ${revealed}` : 'unreadable');
      if (open !== st.open) {
        // dolly to the stele as it becomes readable, back out to the sky when it is sealed again
        const s = open ? { x: -5.6, y: 2.7, z: 8.4, r: 12.5, ph: 1.38, th: .42 } : { x: 0, y: 5, z: 0, r: 27, ph: 1.36, th: .3 };
        env.tw(rig.target, { x: s.x, y: s.y, z: s.z }, { duration: 2.6 }); env.tw(rig, { radius: s.r, phi: s.ph, theta: s.th }, { duration: 2.6 });
        rig.autoRotate = open ? 0 : .012;
        st.open = open; capt.set(open ? `${dec}: the hieroglyphs are read at last. The stele says <b>“${p.belief}”</b>, the very claim ${p.ref || '44:29'} had negated ${fmt(dec - revealed)} years earlier.` : `Before ${dec} no one could read this script.`); }
    });
  }

  let shake = 0, flashT = 0;
  return {
    update(T, rdt, now) {
      const w = st.weep;
      env.skyU.storm.value = w * .85; env.sun.material.opacity = .95 * (1 - w * .9); env.sunCore.material.opacity = 1 - w;
      env.key.intensity = 2.1 * (1 - w * .65); front.intensity = .7 * (1 - w * .55); env.hemi.color.set(w > .5 ? '#56627a' : '#6b5a8a');
      env.sandMat.roughness = 1 - w * .45; env.sandMat.color.setScalar(1 - w * .3);
      env.dust.material.opacity = .55 * (1 - w); env.wind = 1 + w * 3;
      for (const s of shs) s.material.uniforms.k.value = (s === shs[0] ? .16 : .11) * (1 - w * .9);
      for (const c of clouds) c.material.opacity = c.userData.o * w;
      rain.material.opacity = .5 * w; rain.visible = w > .01;
      if (rain.visible && rdt > 0) {
        for (let i = 0; i < NR; i++) {
          const j = i * 6, d = rs[i] * rdt; rp[j + 1] -= d; rp[j + 4] -= d; rp[j] -= d * .12; rp[j + 3] -= d * .12;
          if (rp[j + 4] < 0) { const y = 30 + Math.random() * 6, x = rp[j] + 3.6 + d * .12; rp[j + 1] = y; rp[j + 4] = y - .9; rp[j] = x; rp[j + 3] = x - .12; }
        }
        rainG.attributes.position.needsUpdate = true;
      }
      // stars shake while the sky weeps
      shake = w * (.5 + .5 * Math.sin(T * 9));
      env.starField.position.set((Math.random() - .5) * shake * .9, (Math.random() - .5) * shake * .9, 0);
      env.starField.material.opacity = .85 * (1 - w * .4 + (Math.random() - .5) * w * .5);
      if (w > .6 && rdt > 0 && Math.random() < rdt * .25) flashT = 1;
      flashT = Math.max(0, flashT - rdt * 3); flash.intensity = flashT * 60 * w;
      steleMat.emissiveIntensity += (((st.year >= (p.deciphered ?? 1822)) ? 1.3 + .15 * Math.sin(T * 2) : hero ? .35 + .2 * Math.sin(T) : 0) - steleMat.emissiveIntensity) * lerpK(.06, rdt || 1);
    },
  };
}

/* ======================================================================= STAKES (89:10) */
function stakes(ctx, root, env) {
  const { THREE, rig, ui, params: p, mode } = ctx, hero = mode === 'hero';
  const items = p.items || [];
  const home = { tx: 0, ty: hero ? 4.4 : 2.6, tz: 0, radius: hero ? 14 : 11.5, theta: 0.05, phi: hero ? 1.4 : 1.33 };
  rig.target.set(home.tx, home.ty, home.tz); rig.radius = home.radius; rig.theta = home.theta; rig.phi = home.phi; rig.maxPhi = 1.52;
  rig.autoRotate = hero ? .02 : 0;
  const SX = 2.9;

  /* the Egyptian stake: a sharpened palm trunk (20:71) */
  const palmTex = canvasTex(THREE, 256, 256, (g, w, h) => {
    g.fillStyle = '#4a3420'; g.fillRect(0, 0, w, h);
    for (let y = -16; y < h + 16; y += 22) for (let x = (y / 22 % 2) * 16; x < w + 32; x += 32) {
      g.fillStyle = '#5e4428'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16, y + 12); g.lineTo(x, y + 24); g.lineTo(x - 16, y + 12); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(20,12,6,.7)'; g.lineWidth = 3; g.stroke();
    }
  });
  palmTex.wrapS = palmTex.wrapT = THREE.RepeatWrapping; palmTex.repeat.set(3, 9);
  const prof = []; for (let i = 0; i <= 40; i++) { const y = i / 40 * 5.4; const r = y > 4.8 ? .25 * (1 - (y - 4.8) / .6) + .015 : .25 + .02 * Math.sin(y * 9) + (5.4 - y) * .012; prof.push(new THREE.Vector2(Math.max(.015, r), y)); }
  const stake = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), new THREE.MeshStandardMaterial({ map: palmTex, roughness: .95 }));
  stake.position.set(-SX, 0, 0); stake.castShadow = stake.receiveShadow = true; root.add(stake);
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(.55, .9, .3, 24), new THREE.MeshStandardMaterial({ color: '#3a2a1c', roughness: 1 })); mound.position.set(-SX, .12, 0); root.add(mound);

  /* the Roman cross: a T of squared beams */
  const woodTex = canvasTex(THREE, 128, 512, (g, w, h) => { g.fillStyle = '#4e3622'; g.fillRect(0, 0, w, h); const r = rng(6); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(${r() < .5 ? '25,15,8' : '110,80,50'},${.3 + r() * .4})`; g.lineWidth = 1 + r() * 2; const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - .5) * 20, h * .3, x + (r() - .5) * 20, h * .7, x + (r() - .5) * 10, h); g.stroke(); } });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .9, transparent: true, opacity: 1 });
  const cross = new THREE.Group(); cross.position.set(SX, 0, 0); root.add(cross);
  const up = new THREE.Mesh(new THREE.BoxGeometry(.3, 5.6, .3), woodMat); up.position.y = 2.8;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(3, .28, .28), woodMat); beam.position.y = 4.7;
  [up, beam].forEach(m => { m.castShadow = m.receiveShadow = true; cross.add(m); });
  const mound2 = mound.clone(); mound2.position.set(SX, .12, 0); root.add(mound2);

  /* hieroglyph determinative plaque beside the stake */
  const plaqueTex = canvasTex(THREE, 256, 256, (g, w, h) => { stoneBg(g, w, h, '#6a5640', 13); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20); carve(g, 'stake', w / 2, h / 2 + 6, 190); });
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, .14), [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: .95 })).concat([new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: .9, emissive: new THREE.Color('#ffcf98'), emissiveMap: plaqueTex, emissiveIntensity: 0 }), new THREE.MeshStandardMaterial({ color: '#4a3a2a' })]));
  plaque.position.set(-SX - 1.35, .75, .6); plaque.rotation.set(-.12, .35, 0); plaque.castShadow = true; root.add(plaque);

  /* Papyrus Boulaq 18 on a low lectern, its rubric line glowing */
  const pe = document.createElement('canvas'); pe.width = 512; pe.height = 320; const peg = pe.getContext('2d'); peg.fillStyle = '#000'; peg.fillRect(0, 0, 512, 320);
  const papTex = canvasTex(THREE, 512, 320, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#8a7048'); gr.addColorStop(.5, '#a48a5c'); gr.addColorStop(1, '#8a7048'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = rng(14); for (let i = 0; i < 80; i++) { g.strokeStyle = `rgba(60,40,20,${r() * .15})`; g.beginPath(); const y = r() * h; g.moveTo(0, y); g.lineTo(w, y + (r() - .5) * 6); g.stroke(); }
    for (let row = 0; row < 9; row++) {
      const y = 34 + row * 31, red = row === 5;
      const ctxs = red ? [g, peg] : [g];
      for (const c of ctxs) { c.strokeStyle = c === peg ? '#fff' : red ? '#9a2a1a' : 'rgba(30,20,12,.85)'; c.lineWidth = 3.2; c.lineCap = 'round'; }
      let x = w - 30; const rr = rng(100 + row);
      while (x > 36) { const sw = 10 + rr() * 22; for (const c of ctxs) { c.beginPath(); c.moveTo(x, y + (rr() - .5) * 8); c.bezierCurveTo(x - sw * .3, y - 12 * rr(), x - sw * .7, y + 12 * rr(), x - sw, y + (rr() - .5) * 8); if (rr() < .3) { c.moveTo(x - sw * .5, y - 10); c.lineTo(x - sw * .5 - 3, y + 8); } c.stroke(); } x -= sw + 6 + rr() * 8; }
    }
  });
  const papE = new THREE.CanvasTexture(pe);
  const papMat = new THREE.MeshStandardMaterial({ map: papTex, roughness: .95, side: THREE.DoubleSide, emissive: new THREE.Color('#ff3a20'), emissiveMap: papE, emissiveIntensity: .25 });
  const papyrus = new THREE.Group(); papyrus.position.set(0, 0, 2.3); root.add(papyrus);
  const lect = new THREE.Mesh(new THREE.BoxGeometry(1.9, .7, .9), new THREE.MeshStandardMaterial({ color: '#3d2f22', roughness: .9 })); lect.position.y = .35; lect.castShadow = lect.receiveShadow = true; papyrus.add(lect);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.12, 16, 1), papMat);
  { const g = sheet.geometry.attributes.position; for (let i = 0; i < g.count; i++) g.setZ(i, .03 * Math.sin(g.getX(i) * 6)); sheet.geometry.computeVertexNormals(); }
  sheet.position.set(0, .9, .05); sheet.rotation.x = -.95; sheet.receiveShadow = true; papyrus.add(sheet);
  for (const s of [-1, 1]) { const roll = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.16, 16), new THREE.MeshStandardMaterial({ color: '#7a6040', roughness: .9 })); roll.position.set(s * .92, 0, 0); sheet.add(roll); }

  /* lights + shafts */
  const spotA = new THREE.SpotLight('#ffc890', 22, 18, .3, .7, 1.3); spotA.position.set(-SX - 1, 10, -1.5); spotA.target.position.set(-SX, 2, 0); root.add(spotA, spotA.target);
  const spotB = new THREE.SpotLight('#ffc890', 22, 18, .3, .7, 1.3); spotB.position.set(SX + 1, 10, -1.5); spotB.target.position.set(SX, 2, 0); root.add(spotB, spotB.target);
  const shA = env.shaft(new THREE.Vector3(-SX - 1, 13, -2), new THREE.Vector3(-SX, 0, 0), 1.6, '#ffc890', .16);
  const shB = env.shaft(new THREE.Vector3(SX + 1, 13, -2), new THREE.Vector3(SX, 0, 0), 1.6, '#ffc890', .16);

  /* labels */
  const tags = [];
  if (!hero) {
    const mk = (txt, x, y, z, color) => { const s = label(txt, { size: .36, bg: 'rgba(7,8,12,.72)', color }); s.position.set(x, y, z); root.add(s); tags.push(s); return s; };
    mk(`${items[0]?.label || 'Egyptian stake'} · ${items[0]?.value || 'Upright post'}`, -SX, 6.15, 0, '#f6c98a');
    mk(`${items[1]?.label || 'Roman cross'} · ${items[1]?.value || 'T-shape'}`, SX, 6.15, 0);
    mk(`${items[2]?.label || 'Papyrus Boulaq 18'}`, 0, 1.75, 2.3, '#ffb0a0');
  }

  const st = { focus: -1, year: p.stakeYear ?? -1800, cross: 1 };
  if (mode === 'lab') {
    const cap = ui.caption(`<b>${p.ref || '89:10'}</b> “Pharaoh of the Stakes” <span dir="rtl" lang="ar">${p.word || 'الأوتاد'}</span>: stakes, not a cross.`);
    const shots = [
      { tx: -SX - .4, ty: 2.7, tz: 0, radius: 9, theta: -.4, phi: 1.32 },
      { tx: SX, ty: 2.9, tz: 0, radius: 9.4, theta: .4, phi: 1.32 },
      { tx: 0, ty: .9, tz: 2.3, radius: 4.2, theta: 0, phi: .78 },
    ];
    const go = (i) => {
      const s = i < 0 ? home : shots[i]; st.focus = i;
      env.tw(rig.target, { x: s.tx, y: s.ty, z: s.tz }, { duration: 2.2 }); env.tw(rig, { radius: s.radius, theta: s.theta, phi: s.phi }, { duration: 2.2 });
      if (i >= 0) { cap.set(`<b>${items[i]?.label} · ${items[i]?.value}</b> ${items[i]?.html || ''}`); ctx.done(); }
      else cap.set(`Upright stake (left) vs T-shaped cross (right). The Quran's word <span dir="rtl" lang="ar">${p.word || 'الأوتاد'}</span> means <b>stakes</b>.`);
    };
    ui.button(items[0]?.label || 'Egyptian stake', () => go(0));
    ui.button(items[1]?.label || 'Roman cross', () => go(1));
    ui.button(items[2]?.label || 'Papyrus', () => go(2));
    ui.button('Side by side', () => go(-1));
    const fy = y => y < 0 ? `${-y} BC` : `${y} AD`;
    const ro = ui.readout('In use', 'stake');
    ui.slider('Timeline', { min: -1800, max: -300, step: 10, value: -1800, format: fy }, v => {
      st.year = v; const crossOn = v >= (p.crossYear ?? -400);
      ro.set(crossOn ? 'stake · cross (adopted by Alexander, 4th c. BC)' : `stake only · ${fy(v)}`);
    });
    st.year = -1800;
  }

  return {
    update(T, rdt) {
      const k = lerpK(.05, rdt || 1);
      const crossOn = hero || st.year >= (p.crossYear ?? -400) ? 1 : .12;
      st.cross += (crossOn - st.cross) * k; woodMat.opacity = st.cross; woodMat.depthWrite = st.cross > .9;
      tags.forEach((tg, i) => { const want = (st.focus < 0 || st.focus === i ? 1 : 0) * (i === 1 ? .35 + .65 * st.cross : 1); tg.material.opacity += (want - tg.material.opacity) * k; });
      const fa = st.focus === 0 ? 1 : st.focus === 1 ? .25 : .6, fb = st.focus === 1 ? 1 : st.focus === 0 ? .25 : .6;
      shA.material.uniforms.k.value += ((.1 + .14 * fa + .015 * Math.sin(T)) - shA.material.uniforms.k.value) * k;
      shB.material.uniforms.k.value += ((.1 + .14 * fb * st.cross) - shB.material.uniforms.k.value) * k;
      spotA.intensity += (14 + 16 * fa - spotA.intensity) * k; spotB.intensity += ((14 + 16 * fb) * (.3 + .7 * st.cross) - spotB.intensity) * k;
      papMat.emissiveIntensity += ((st.focus === 2 ? 1.6 + .3 * Math.sin(T * 2.5) : .3) - papMat.emissiveIntensity) * k;
      plaque.material[4].emissiveIntensity += ((st.focus === 0 ? .55 : 0) - plaque.material[4].emissiveIntensity) * k;
    },
  };
}

/* ======================================================================= HAMAN (28:38) */
function haman(ctx, root, env) {
  const { THREE, rig, ui, params: p, mode } = ctx, hero = mode === 'hero';
  rig.target.set(hero ? 0 : 1.1, hero ? 4.4 : 2.1, hero ? 0 : .3); rig.radius = hero ? 15 : 13.6; rig.phi = hero ? 1.38 : 1.2; rig.theta = .12; rig.maxPhi = 1.5;
  rig.autoRotate = hero ? .025 : .008;

  /* stele: round-topped slab with carved columns; the name lights on an emissive layer */
  const SW = 2.2, SH = 3.4;
  const eCanvas = document.createElement('canvas'); eCanvas.width = 512; eCanvas.height = 1024; const eg = eCanvas.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, 512, 1024);
  const special = { col: 2, row: 1, list: ['flax', 'vulture', 'owl', 'water'], title: ['house', 'man', 'basket'] };
  const sTex = canvasTex(THREE, 512, 1024, (g, w, h) => {
    stoneBg(g, w, h, '#6a5844', 33);
    // lunette: winged sun disk
    g.fillStyle = g.strokeStyle = 'rgba(30,20,14,.85)'; glyph(g, 'sun', w / 2, 140, 90);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(w / 2 + s * (80 + i * 22), 140 + i * 4, 34 - i * 4, 9, s * .2, 0, 7); g.fill(); }
    g.fillRect(40, 220, w - 80, 6);
    glyphPanel(g, 40, 250, w - 80, h - 290, 6, 9, 55, special, eg);
    // stele frame
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 6; g.strokeRect(34, 244, w - 68, h - 278);
  });
  const eTex = new THREE.CanvasTexture(eCanvas);
  // shape spans x[-SW/2,SW/2], y[0, SH+SW/2]; map texture to it
  const TOP = SH + SW / 2;
  sTex.repeat.set(1 / SW, 1 / TOP); sTex.offset.set(.5, 0); eTex.repeat.copy(sTex.repeat); eTex.offset.copy(sTex.offset);
  const steleShape = new THREE.Shape(); steleShape.moveTo(-SW / 2, 0); steleShape.lineTo(SW / 2, 0); steleShape.lineTo(SW / 2, SH); steleShape.absarc(0, SH, SW / 2, 0, Math.PI, false); steleShape.lineTo(-SW / 2, 0);
  const sg = new THREE.ExtrudeGeometry(steleShape, { depth: .4, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 2, curveSegments: 32 });
  const faceMat = new THREE.MeshStandardMaterial({ map: sTex, bumpMap: sTex, bumpScale: 1.2, roughness: .9, emissive: ctx.gold, emissiveMap: eTex, emissiveIntensity: 0 });
  const stele = new THREE.Mesh(sg, [faceMat, new THREE.MeshStandardMaterial({ color: '#54442f', roughness: .95 })]);
  stele.position.set(-2.4, .32, .2); stele.rotation.y = .28; stele.castShadow = stele.receiveShadow = true; root.add(stele);
  const base = new THREE.Mesh(new THREE.BoxGeometry(SW + .7, .34, 1.1), new THREE.MeshStandardMaterial({ color: '#3e3226', roughness: .95 }));
  base.position.set(-2.4, .17, .4); base.rotation.y = .28; base.castShadow = base.receiveShadow = true; root.add(base);
  // name glow sprite in front of the glyph column
  const nameGlow = glowSprite(THREE, ctx.gold, 1.6, 0);
  { const u = 40 + (special.col + .5) * (512 - 80) / 6, v = 250 + (special.row + 2) * (1024 - 290) / 9; const lp = new THREE.Vector3(u / 512 * SW - SW / 2, (1 - v / 1024) * TOP, .5); nameGlow.position.copy(lp); stele.add(nameGlow); nameGlow.scale.set(.9, 1.7, 1); }

  /* the tower of fired clay bricks */
  const C = p.courses || 34, BL = .34, BH = .15, BD = .17, G = .02;
  const mats = []; const tx = 2.3, tz = -.6;
  for (let c = 0; c < C; c++) {
    const side = 2.3 - c * .028, n = Math.max(3, Math.floor(side / (BL + G))), span = n * (BL + G), y = .3 + c * (BH + .012) + BH / 2, off = (c % 2) * (BL + G) / 2;
    for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) {
      const a = -span / 2 + (i + .5) * (BL + G) + off - (c % 2 ? (BL + G) / 2 : 0), e = span / 2 - BD / 2;
      const P = [[a, e], [e, -a], [-a, -e], [-e, a]][s];
      mats.push({ x: tx + P[0], y, z: tz + P[1], ry: s % 2 ? Math.PI / 2 : 0, c });
    }
  }
  const NB = mats.length;
  const brickG = new THREE.BoxGeometry(BL, BH, BD);
  const heat = new Float32Array(NB); brickG.setAttribute('heat', new THREE.InstancedBufferAttribute(heat, 1));
  const brickTex = canvasTex(THREE, 128, 64, (g, w, h) => { g.fillStyle = '#8a5434'; g.fillRect(0, 0, w, h); const r = rng(2); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${r() < .5 ? '40,20,10' : '200,140,100'},${r() * .25})`; g.fillRect(r() * w, r() * h, 2, 2); } g.strokeStyle = 'rgba(30,15,8,.5)'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2); });
  const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: .92 });
  brickMat.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float heat; varying float vHeat;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vHeat = heat;');
    sh.fragmentShader = 'varying float vHeat;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0,.26,.04)*vHeat*vHeat*1.1;');
  };
  const bricks = new THREE.InstancedMesh(brickG, brickMat, NB); bricks.castShadow = bricks.receiveShadow = true; bricks.count = 0; root.add(bricks);
  const br = rng(9), tint = new THREE.Color(); for (let i = 0; i < NB; i++) { tint.setHSL(.06 + br() * .02, .45, .38 + br() * .14); bricks.setColorAt(i, tint); }
  const placed = new Float64Array(NB).fill(-1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const setBrick = (i, drop) => { const b = mats[i]; q.setFromAxisAngle(Y, b.ry); pv.set(b.x, b.y + drop, b.z); m4.compose(pv, q, one); bricks.setMatrixAt(i, m4); };
  for (let i = 0; i < NB; i++) setBrick(i, 0);
  const footing = new THREE.Mesh(new THREE.BoxGeometry(2.8, .3, 2.8), new THREE.MeshStandardMaterial({ color: '#3a2c20', roughness: 1 })); footing.position.set(tx, .15, tz); footing.receiveShadow = true; root.add(footing);

  /* kiln: domed clay oven with fire, embers rising */
  const kiln = new THREE.Group(); kiln.position.set(tx + 1.95, 0, tz + 1.3); root.add(kiln);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.75, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5a3a24', roughness: 1, side: THREE.DoubleSide })); dome.scale.y = 1.1; dome.castShadow = true; kiln.add(dome);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(.28, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a2a').multiplyScalar(1.6) })); mouth.position.set(-.35, 0, .62); mouth.rotation.y = -.5; kiln.add(mouth);
  const fireGlow = glowSprite(THREE, '#ff7a2a', 2.2, .7); fireGlow.position.set(-.38, .25, .75); kiln.add(fireGlow);
  const fireL = new THREE.PointLight('#ff7a30', 6, 7, 1.6); fireL.position.set(-.5, .5, 1.1); kiln.add(fireL);
  const NE = 160, ep = new Float32Array(NE * 3), ev = new Float32Array(NE), er = rng(3);
  for (let i = 0; i < NE; i++) { ep.set([(er() - .5) * .4, .8 + er() * 3, (er() - .5) * .4], i * 3); ev[i] = .4 + er() * .8; }
  const emG = new THREE.BufferGeometry(); emG.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  const embers = new THREE.Points(emG, new THREE.PointsMaterial({ size: .09, map: glowTex(), color: new THREE.Color('#ff9a40').multiplyScalar(1.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  kiln.add(embers);

  /* light */
  const spot = new THREE.SpotLight('#ffc890', 20, 16, .34, .7, 1.3); spot.position.set(-3.5, 9, 4); spot.target.position.set(-2.4, 2, 0); root.add(spot, spot.target);
  const shS = env.shaft(new THREE.Vector3(-4.6, 13, -2.5), new THREE.Vector3(-2.4, 0, .3), 1.9, '#ffc890', .15);
  env.shaft(new THREE.Vector3(1, 14, -4), new THREE.Vector3(2.3, 0, -.6), 2.2, '#ffb070', .1);

  const st = { target: hero ? NB * .55 : Math.round(NB * .12), shown: 0, name: 0 };
  if (hero) st.shown = NB * .45;
  if (mode === 'lab') {
    const cap = ui.caption(`<b>${p.ref || '28:38'}</b> ${p.verse || ''}`);
    const nameRo = ui.readout('Stele', 'unread');
    const towerView = () => { if (st.view === 'tower') return; st.view = 'tower'; env.tw(rig.target, { x: 1.6, y: 3.0, z: 0 }, { duration: 2.4 }); env.tw(rig, { radius: 15.2, theta: .05, phi: 1.24 }, { duration: 2.4 }); };
    const sl = ui.slider('Courses of fired clay', { min: 0, max: C, step: 1, value: Math.round(C * .12), format: v => `${v} / ${C}` }, v => { st.target = v / C * NB; towerView(); });
    ui.button(`Find the name on the stele`, () => {
      env.tw(st, { name: 1 }, { duration: 2 }); nameRo.set(`${p.name || 'Haman'} · ${p.title || 'Overseer of the stone-quarry workers'}`); ctx.done();
      st.view = 'stele'; env.tw(rig.target, { x: -2.2, y: 2.4, z: .2 }, { duration: 2.4 }); env.tw(rig, { radius: 6.6, theta: .28, phi: 1.36 }, { duration: 2.4 });
      cap.set(`The name <b>${p.name || 'Haman'}</b> with the title <b>“${p.title}”</b> (<i>${p.titleDe || ''}</i>) ${p.source ? '· ' + p.source : ''}. ${p.compare ? `${p.compare[0].label}: ${p.compare[0].value}. ${p.compare[1].label}: <b>${p.compare[1].value}</b>.` : ''}`);
    });
    ui.button(`Bake clay &amp; build the tower`, () => {
      st.target = NB; sl.set(C); st.view = null; towerView();
      cap.set(`“${p.bake || 'Light me a fire to bake clay and build me a tower'}” (${p.ref || '28:38'}) the very order ${/^[aeiou]/i.test(p.title || 'c') ? 'an' : 'a'} <b>${(p.title || 'construction overseer').toLowerCase()}</b> would receive.`);
    });
  }

  return {
    update(T, rdt, now) {
      // build: add bricks at a steady wall-clock rate, each dropping in kiln-hot and cooling
      const before = Math.floor(st.shown);
      if (hero && st.shown >= st.target - .5 && st.target < NB) st.target = Math.min(NB, st.target + rdt * 30);
      if (ctx.reduced) st.shown = st.target;
      else if (st.shown < st.target) st.shown = Math.min(st.target, st.shown + rdt * (hero ? 30 : 140));
      else if (st.shown > st.target) st.shown = Math.max(st.target, st.shown - rdt * 300);
      const cnt = Math.floor(st.shown);
      for (let i = before; i < cnt; i++) placed[i] = now;
      bricks.count = cnt;
      if (mode === 'lab' && cnt >= NB) ctx.done(); // the full tower stands
      let dirty = false;
      for (let i = 0; i < cnt; i++) {
        if (placed[i] < 0) continue;
        const age = (now - placed[i]) / 1000;
        if (age < 7) { const drop = Math.max(0, 1 - age / .45); setBrick(i, drop * drop * .9); heat[i] = Math.exp(-age / 1.4); }
        else { heat[i] = 0; setBrick(i, 0); placed[i] = -1; }
        dirty = true;
      }
      if (dirty) { bricks.instanceMatrix.needsUpdate = true; brickG.attributes.heat.needsUpdate = true; }
      const fl = .8 + .2 * Math.sin(T * 13) * Math.sin(T * 7.3);
      fireGlow.material.opacity = .65 * fl; fireL.intensity = 6 * fl;
      for (let i = 0; i < NE; i++) { const j = i * 3; ep[j + 1] += ev[i] * rdt; ep[j] += Math.sin(T * 2 + i) * .1 * rdt; if (ep[j + 1] > 4.5) { ep[j + 1] = .8; ep[j] = (Math.random() - .5) * .4; } }
      emG.attributes.position.needsUpdate = rdt > 0;
      const nameV = hero ? .55 + .35 * Math.sin(T * .9) : st.name * (1.5 + .25 * Math.sin(T * 2.2));
      faceMat.emissiveIntensity = nameV; nameGlow.material.opacity = nameV * .28;
      shS.material.uniforms.k.value = .15 + st.name * .08;
    },
  };
}
