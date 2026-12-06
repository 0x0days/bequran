// BRAIN — anatomy of the head. A translucent procedural brain (two noise-folded hemispheres, cerebellum,
// brainstem) with neural sparks racing along white-matter tracts; plus an inner-ear and a skin cross-section
// sub-world, all sharing one tissue shader (headlight shading, fresnel rim, glowing "spots", travelling bands, burns).
// params:
//   variant: 'functions' | 'brainstem' | 'ear' | 'reading' | 'skin'
//   caption: intro caption (lab)
//   functions: { regions: [{ key: 'prefrontal'|'orbitofrontal'|'occipital'|..., label, html, color: 'accent'|'gold'|'#hex' }],
//                scan: { button, levels: { key: 0..1 }, focus: key, result },     // "deception scan" sweep
//                vision: { button, html },                                        // old belief: forehead = vision
//                matter: { label, min, max, html } }                              // extra white matter slider (%)
//   brainstem: { states: { awake|sleep|death: { button, html, breathing, heart, mind } } }
//   reading:   { word, read: { button, html }, newborn: { button, html, readout }, labels: { visual, vwfa, language } }
//   ear:       { labels: { cochlea, canals, nerve, drum }, sound: { button, html }, turn: { button, html },
//                strike: { button, html, reset } }
//   skin:      { labels: { epi, dermis, hypo, nerve }, burn: { initial, label }, regrow: { button, html }, memory: { html } }
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { stars, glowTex, label, noise3, rng, clamp } from './util.js';

const VERT = `
attribute float aAO;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW; varying vec2 vUv; varying float vAO;
void main(){
  vP = position; vUv = uv; vAO = aAO;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz);
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform vec3 uBase; uniform vec3 uDeep; uniform vec3 uRim; uniform vec3 uTint; uniform vec3 uBandC; uniform vec3 uChar;
uniform float uAlpha; uniform float uRimK; uniform float uDim; uniform float uTime; uniform float uProg; uniform float uBand;
uniform vec4 uSpot[6]; uniform float uGlow[6]; uniform vec3 uGC[6];
uniform vec4 uBurn;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW; varying vec2 vUv; varying float vAO;
void main(){
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV);
  vec3 L = normalize(vec3(-0.45, 0.65, 0.6));
  float lam = 0.2 + 0.8 * max(dot(n, L), 0.0);
  float fr = pow(1.0 - abs(dot(n, v)), 2.4);
  vec3 col = mix(uBase, uDeep, vAO) * lam;
  col += pow(max(dot(n, normalize(L + v)), 0.0), 36.0) * 0.16 * (1.0 - vAO);
  col *= uTint * uDim;
  vec3 g = vec3(0.0);
  for (int i = 0; i < 6; i++) { float d = distance(vP, uSpot[i].xyz); g += uGC[i] * uGlow[i] * (1.0 - smoothstep(uSpot[i].w * 0.25, uSpot[i].w, d)); }
  float pul = 0.82 + 0.18 * sin(uTime * 2.6 - length(vP) * 5.0);
  col += g * pul * (1.0 - 0.55 * vAO);
  float b = exp(-pow((vUv.x - uProg) / max(uBand, 0.001), 2.0));
  col += uBandC * b;
  col += uRim * fr * uRimK * uDim;
  float a = uAlpha + fr * 0.3 + dot(g, vec3(0.15)) + b * length(uBandC) * 0.3;
  if (uBurn.w > 0.5) {
    float prof = 1.0 - smoothstep(uBurn.z * 0.55, uBurn.z, length(vW.xz * vec2(0.8, 1.0)));
    float dep = uBurn.x * prof;
    float by = uBurn.y - dep;
    float on = step(0.002, dep);
    float charred = step(by, vW.y) * on;
    col = mix(col, uChar * (0.5 + 0.5 * lam), charred * 0.94);
    col += vec3(1.0, 0.36, 0.07) * exp(-pow((vW.y - by) / 0.03, 2.0)) * on * 1.5;
    a = mix(a, 0.97, charred);
  }
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;

// regions in brain space (front = +z, top = +y, anatomical LEFT hemisphere = +x)
const SPOTS = {
  prefrontal: [0, 0.32, 1.05, 0.8], orbitofrontal: [0, -0.32, 1.08, 0.55], occipital: [0, 0.02, -1.32, 0.66],
  brainstem: [0, -1.05, -0.5, 0.8], vwfa: [0.72, -0.52, -0.6, 0.42], broca: [0.82, -0.06, 0.6, 0.42],
  wernicke: [0.86, 0.06, -0.28, 0.42], motor: [0, 0.88, 0.1, 0.5], visual: [0.35, 0.02, -1.3, 0.5],
};

function makeTweener(reduced) {
  const list = [], E = { inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, out: t => 1 - Math.pow(1 - t, 3), lin: t => t };
  const tw = (obj, props, o = {}) => new Promise(res => {
    for (const a of list) if (a.obj === obj) for (const k in props) delete a.to[k];
    list.push({ obj, to: { ...props }, from: null, t0: performance.now() / 1000 + (reduced ? 0 : (o.delay || 0)), dur: reduced ? 0 : (o.duration ?? 1.2), ease: E[o.ease] || E.inOut, res });
  });
  tw.step = () => {
    const now = performance.now() / 1000;
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i]; if (now < a.t0) continue;
      if (!a.from) { a.from = {}; for (const k in a.to) a.from[k] = a.obj[k]; }
      const q = a.dur ? Math.min(1, (now - a.t0) / a.dur) : 1, e = a.ease(q);
      for (const k in a.to) a.obj[k] = a.from[k] + (a.to[k] - a.from[k]) * e;
      if (q >= 1) { list.splice(i, 1); a.res(); }
    }
  };
  return tw;
}
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode } = ctx;
  const hero = mode === 'hero', lab = !hero, RM = ctx.reduced;
  const V = p.variant || 'functions';
  const R = rng(29);
  const tw = makeTweener(RM);
  const mats = [], updaters = [];
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const C = s => s === 'accent' || !s ? ctx.accent.clone() : s === 'gold' ? ctx.gold.clone() : new THREE.Color(s);
  const K = (k, rdt) => RM ? 1 : 1 - Math.pow(1 - k, rdt * 60);
  let wall = performance.now() / 1000, clock = 0;

  scene.add(stars(1600, 140, 0.5));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.5); key.position.set(-4, 6, 6); scene.add(key);
  const rimL = new THREE.DirectionalLight(ctx.accent, 1.0); rimL.position.set(5, -2, -6); scene.add(rimL);
  scene.add(new THREE.AmbientLight(0x404660, 0.8));

  /* ---------------- shared building blocks ---------------- */
  function tissue(o = {}) {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color(o.base || '#4a3a48') }, uDeep: { value: new THREE.Color(o.deep || '#0e080e') },
        uRim: { value: new THREE.Color(o.rim || '#8fb4ff') }, uTint: { value: new THREE.Color(1, 1, 1) },
        uBandC: { value: new THREE.Color(0, 0, 0) }, uChar: { value: new THREE.Color('#140906') },
        uAlpha: { value: o.alpha ?? 0.8 }, uRimK: { value: o.rimK ?? 0.6 }, uDim: { value: 1 }, uTime: { value: 0 },
        uProg: { value: -1 }, uBand: { value: o.band ?? 0.06 },
        uSpot: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -99, 0, 0.01)) },
        uGlow: { value: [0, 0, 0, 0, 0, 0] }, uGC: { value: Array.from({ length: 6 }, () => new THREE.Color(0, 0, 0)) },
        uBurn: { value: new THREE.Vector4(0, 0, 1, 0) },
      },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true,
      depthWrite: o.depthWrite ?? true, side: o.side ?? THREE.FrontSide,
    });
    mats.push(m); return m;
  }
  function pathOf(points, n = 44, color = '#9fc4ff', w = 1) {
    const cv = new THREE.CatmullRomCurve3(points), a = new Float32Array(n * 3), t = new THREE.Vector3();
    for (let i = 0; i < n; i++) { cv.getPointAt(i / (n - 1), t); a[i * 3] = t.x; a[i * 3 + 1] = t.y; a[i * 3 + 2] = t.z; }
    return { pts: a, n, color: C(color), w, on: 1, speed: 1, curve: cv };
  }
  function fibers(paths, color, opacity) {
    let cnt = 0; for (const q of paths) cnt += (q.n - 1) * 2;
    const a = new Float32Array(cnt * 3); let o = 0;
    for (const q of paths) for (let i = 0; i < q.n - 1; i++) { for (let k = 0; k < 6; k++) a[o + k] = q.pts[i * 3 + k]; o += 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: C(color), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    l.userData.segPerPath = (paths[0]?.n - 1) * 2 || 0; l.renderOrder = 0; return l;
  }
  function sparks(paths, { count = 240, tail = 6, size = 0.075, step = 0.02 } = {}) {
    const N = count * tail, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; pts.renderOrder = 1;
    const pi = new Int32Array(count).fill(-1), u = new Float32Array(count), sp = new Float32Array(count);
    for (let s = 0; s < count; s++) sp[s] = 0.3 + R() * 0.45;
    const pick = () => {
      let tot = 0; for (const q of paths) if (q.on > 0.02) tot += q.w; if (tot <= 0) return -1;
      let r = R() * tot; for (let k = 0; k < paths.length; k++) { const q = paths[k]; if (q.on > 0.02) { r -= q.w; if (r <= 0) return k; } } return -1;
    };
    const st = { act: 1 };
    st.points = pts;
    st.update = (rdt, first) => {
      for (let s = 0; s < count; s++) {
        let k = pi[s];
        if (k < 0 || u[s] > 1 + tail * step) { k = pi[s] = pick(); u[s] = first ? R() : -R() * 0.5; }
        if (k < 0) { for (let j = 0; j < tail; j++) { const o = (s * tail + j) * 3; col[o] = col[o + 1] = col[o + 2] = 0; } continue; }
        const q = paths[k], n = q.n, P = q.pts, c = q.color, b = q.on * st.act;
        u[s] += sp[s] * q.speed * rdt * Math.max(st.act, 0);
        for (let j = 0; j < tail; j++) {
          const o = (s * tail + j) * 3, uu = u[s] - j * step;
          if (uu < 0 || uu > 1) { col[o] = col[o + 1] = col[o + 2] = 0; continue; }
          const f = uu * (n - 1), i0 = Math.min(n - 2, f | 0), fr = f - i0, i3 = i0 * 3;
          pos[o] = P[i3] + (P[i3 + 3] - P[i3]) * fr; pos[o + 1] = P[i3 + 1] + (P[i3 + 4] - P[i3 + 1]) * fr; pos[o + 2] = P[i3 + 2] + (P[i3 + 5] - P[i3 + 2]) * fr;
          const e = Math.pow(1 - j / tail, 1.6) * b * Math.min(1, Math.sin(Math.PI * uu) * 4);
          col[o] = c.r * e; col[o + 1] = c.g * e; col[o + 2] = c.b * e;
        }
      }
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    };
    return st;
  }
  function setSpots(mat, list) { // list: [{c:[x,y,z,r], color}]
    list.forEach((s, i) => { mat.uniforms.uSpot.value[i].set(...s.c); mat.uniforms.uGC.value[i].copy(s.color); });
  }
  function tag(text, o = {}) {
    const s = label(text, { size: o.size ?? 0.26, bg: 'rgba(7,8,14,.62)', color: o.color || '#ece6da', font: '500 40px Inter, sans-serif' });
    s.material.depthTest = false; s.material.opacity = o.opacity ?? 0.85; return s;
  }
  function wordSprite(text, color = '#f3d79a') {
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 240; const g = cv.getContext('2d');
    const FONT = '400 150px Amiri, "Noto Naskh Arabic", "Scheherazade New", "Traditional Arabic", serif';
    const amiri = () => { try { return document.fonts?.check?.('150px Amiri', text); } catch { return false; } };
    const draw = () => {
      // alef wasla (U+0671) is missing from most system fonts: fall back to plain alef unless Amiri is ready
      const s = amiri() ? text : text.replace(/ٱ/g, 'ا');
      g.clearRect(0, 0, cv.width, cv.height);
      g.font = FONT; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = color; g.shadowBlur = 22; g.fillStyle = color; g.fillText(s, 320, 130);
    };
    draw();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    document.fonts?.load?.('150px Amiri', text).then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.set(2.4, 0.9, 1); return s;
  }

  // hover micro-feedback: the specimen leans gently toward the cursor (lab only, off for reduced motion)
  function hoverTilt(obj, amt = 0.1) {
    if (!lab || RM) return; const h = { x: 0, y: 0 };
    ctx.onPointer((x, y, down) => { if (!down) { h.x = x; h.y = y; } });
    updaters.push((t, rdt) => { const k = K(0.04, rdt); obj.rotation.y += (h.x * amt - obj.rotation.y) * k; obj.rotation.x += (-h.y * amt * 0.6 - obj.rotation.x) * k; });
  }
  // expanding glow ring (shockwave) used to punctuate key moments
  function shock(parent, color, at, o = {}) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(at); if (o.rot) m.rotation.copy(o.rot); m.visible = false; parent.add(m);
    const s = { k: 1 };
    updaters.push(() => { m.visible = s.k < 1; const e = s.k; m.scale.setScalar(0.05 + e * (o.size ?? 2.2)); m.material.opacity = (1 - e) * (1 - e) * (o.alpha ?? 0.7); if (o.face) m.quaternion.copy(ctx.camera.quaternion); });
    return () => { if (RM) return; s.k = 0; tw(s, { k: 1 }, { duration: o.dur ?? 1.4, ease: 'out' }); };
  }

  /* ---------------- the brain ---------------- */
  function buildBrain() {
    const grp = new THREE.Group();
    const mat = tissue({ base: '#56424f', deep: '#120910', rim: p.rim || '#8fb0ff', alpha: 0.8, rimK: 0.5 });
    const surf = [], parts = [], v = new THREE.Vector3();
    const det = hero ? 44 : 56;
    for (const side of [1, -1]) {
      let geo = new THREE.IcosahedronGeometry(1, det); geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); geo = mergeVertices(geo);
      const pos = geo.attributes.position, ao = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const inner = v.x * side < 0, lat = Math.max(0, v.x * side);
        let x = v.x * (inner ? 0.3 : 0.8), y = v.y * (v.y < 0 ? 0.64 : 0.9), z = v.z * 1.3;
        y -= Math.max(0, v.z) ** 2 * 0.1 * (v.y > 0 ? 1 : 0.3);
        const tl = Math.exp(-((v.z - 0.2) ** 2) / 0.16 - ((v.y + 0.5) ** 2) / 0.09) * lat;
        y -= tl * 0.2; x += side * tl * 0.05;
        const sy = Math.exp(-((v.y - (-0.12 + 0.32 * v.z)) ** 2) / 0.0035) * lat * sstep(-0.45, -0.05, v.z) * (1 - sstep(0.75, 0.95, v.z));
        const f = 3.0;
        const n1 = noise3(x * f + side * 5.3, y * f * 1.1, z * f * 0.85);
        const n2 = noise3(x * f * 2.2 + 11, y * f * 2.2, z * f * 2.2 + side * 3);
        let gr = Math.max(1 - sstep(0, 0.12, Math.abs(n1)), (1 - sstep(0, 0.08, Math.abs(n2))) * 0.65);
        const cs = Math.exp(-((v.z - 0.05 + 0.12 * v.y) ** 2) / 0.003) * sstep(0.2, 0.6, v.y); // central sulcus
        gr = Math.max(gr, cs);
        if (inner) gr *= 0.35;
        const disp = -0.06 * gr - 0.1 * sy + 0.018 * (1 - gr);
        const len = Math.hypot(x, y, z);
        x += x / len * disp; y += y / len * disp; z += z / len * disp;
        ao[i] = clamp(gr * 0.9 + sy, 0, 1);
        pos.setXYZ(i, x + side * 0.32, y, z);
        if (i % 9 === 0 && !inner && y > -0.55) surf.push(v3(x + side * 0.32, y, z));
      }
      geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.renderOrder = 2; grp.add(m); parts.push(m);
    }
    { // cerebellum with fine folia
      let geo = new THREE.IcosahedronGeometry(1, hero ? 28 : 36); geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); geo = mergeVertices(geo);
      const pos = geo.attributes.position, ao = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        let x = v.x * 0.92, y = v.y * 0.4, z = v.z * 0.55;
        const gr = 1 - sstep(0, 0.4, Math.abs(Math.sin(v.y * 15 + noise3(v.x * 2, v.y * 2, v.z * 2) * 2.5)));
        const vm = Math.exp(-(v.x * v.x) / 0.01) * 0.6; // vermis notch
        const d = -0.025 * gr - 0.05 * vm, l = Math.hypot(x, y, z);
        x += x / l * d; y += y / l * d; z += z / l * d;
        ao[i] = clamp(gr * 0.8 + vm, 0, 1);
        pos.setXYZ(i, x, y - 0.6, z - 0.88);
      }
      geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.renderOrder = 2; grp.add(m); parts.push(m);
    }
    { // brainstem + top of spinal cord
      const prof = [[0.001, 0.08], [0.17, 0.05], [0.24, -0.15], [0.29, -0.38], [0.27, -0.52], [0.19, -0.68], [0.17, -0.88], [0.13, -1.08], [0.115, -1.5], [0.11, -2.0], [0.001, -2.04]].map(([r, y]) => new THREE.Vector2(r, y));
      const geo = new THREE.LatheGeometry(prof, 40);
      geo.applyMatrix4(new THREE.Matrix4().makeRotationX(0.22)); geo.translate(0, -0.3, -0.32);
      const m = new THREE.Mesh(geo, mat); m.renderOrder = 2; grp.add(m); parts.push(m);
    }
    // white-matter tracts + sparks
    const paths = [];
    const surfNear = (c, r) => surf.filter(q => q.distanceTo(c) < r);
    const arc = (a, b, color, w = 1) => pathOf([a.clone().multiplyScalar(0.96), a.clone().add(b).multiplyScalar(0.5).multiplyScalar(0.3), b.clone().multiplyScalar(0.96)], 40, color, w);
    for (let i = 0; i < (hero ? 110 : 150); i++) paths.push(arc(surf[(R() * surf.length) | 0], surf[(R() * surf.length) | 0], '#7fa6ff'));
    const net = fibers(paths, '#5d7fd0', 0.05); grp.add(net);
    return { grp, mat, parts, surf, paths, surfNear, arc };
  }
  function eyes(grp) { // eyes + optic tracts back to the occipital lobe
    // sclera: faintly veined, slightly translucent like the brain tissue; iris: fibrous radial texture with a
    // dark limbal ring and pupil; cornea: an additive specular-only dome = the wet highlight
    const mkTex = (w, draw) => { const cv = document.createElement('canvas'); cv.width = cv.height = w; draw(cv.getContext('2d'), w); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const scTex = mkTex(256, (g, w) => {
      g.fillStyle = '#d8d2ca'; g.fillRect(0, 0, w, w);
      g.strokeStyle = 'rgba(170,60,60,.35)'; g.lineWidth = 1;
      for (let k = 0; k < 26; k++) { let x = R() * w, y = w * (0.62 + R() * 0.38); g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 7; j++) { x += (R() - 0.5) * 22; y -= 6 + R() * 10; g.lineTo(x, y); } g.stroke(); }
    });
    const irTex = mkTex(256, (g, w) => {
      const c = w / 2; g.clearRect(0, 0, w, w);
      const base = g.createRadialGradient(c, c, 0, c, c, c);
      base.addColorStop(0, '#000'); base.addColorStop(0.3, '#000'); base.addColorStop(0.33, '#3a2a14'); base.addColorStop(0.55, '#6b4f24'); base.addColorStop(0.82, '#3f5a52'); base.addColorStop(0.93, '#16120c'); base.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = base; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
      for (let k = 0; k < 220; k++) { const a = R() * 6.283, r0 = c * (0.33 + R() * 0.1), r1 = c * (0.7 + R() * 0.22); g.strokeStyle = R() < 0.5 ? 'rgba(220,170,90,.22)' : 'rgba(20,14,8,.35)'; g.lineWidth = 0.6 + R() * 1.2; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a + (R() - 0.5) * 0.08) * r1, c + Math.sin(a + (R() - 0.5) * 0.08) * r1); g.stroke(); }
      g.strokeStyle = 'rgba(230,180,90,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * 0.42, 0, 7); g.stroke(); // collarette
    });
    const em = new THREE.MeshStandardMaterial({ map: scTex, color: '#dcd6cf', roughness: 0.28, emissive: '#2a2730', emissiveMap: scTex, transparent: true, opacity: 0.93 });
    const im = new THREE.MeshBasicMaterial({ map: irTex, transparent: true, depthWrite: false, color: '#c4b6a8' });
    const cm = new THREE.MeshPhongMaterial({ color: 0x000000, specular: 0xbfd6ff, shininess: 160, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const tracts = [], eyeGs = [];
    const eyeL = new THREE.PointLight(0xfff0e2, 2.2, 2.6, 1.5); eyeL.position.set(0.9, 0.1, 2.5); grp.add(eyeL); // only the standard-material eyes respond (brain is a shader)
    for (const s of [1, -1]) {
      const eg = new THREE.Group(); eg.position.set(s * 0.36, -0.44, 1.56); grp.add(eg); eyeGs.push(eg);
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.16, 40, 28), em); e.rotation.x = Math.PI; eg.add(e); // veins toward the back/edges
      // iris as a cap hugging the front of the globe (planar-projected UVs so the radial texture stays round)
      const ig = new THREE.SphereGeometry(0.1615, 40, 10, 0, Math.PI * 2, 0, Math.asin(0.085 / 0.16)); ig.rotateX(Math.PI / 2);
      { const pa = ig.attributes.position, uv = ig.attributes.uv; for (let k = 0; k < pa.count; k++) uv.setXY(k, 0.5 + pa.getX(k) / 0.17, 0.5 + pa.getY(k) / 0.17); }
      const iris = new THREE.Mesh(ig, im); iris.renderOrder = 1; eg.add(iris);
      const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.168, 32, 12, 0, Math.PI * 2, 0, 0.75), cm); cornea.rotation.x = Math.PI / 2; cornea.position.z = 0.006; eg.add(cornea);
      tracts.push([v3(s * 0.36, -0.44, 1.42), v3(s * 0.2, -0.52, 1.0), v3(0, -0.56, 0.72), v3(s * 0.3, -0.42, 0.0), v3(s * 0.34, -0.2, -0.7), v3(s * 0.3, 0.0, -1.18)]);
      tracts.push([v3(s * 0.36, -0.44, 1.42), v3(s * 0.2, -0.52, 1.0), v3(0, -0.56, 0.72), v3(-s * 0.3, -0.42, 0.0), v3(-s * 0.34, -0.2, -0.7), v3(-s * 0.3, 0.0, -1.18)]);
    }
    const tm = new THREE.MeshBasicMaterial({ color: '#7aa2ff', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
    const paths = tracts.map(pts => { const q = pathOf(pts, 50, '#a9c4ff', 1); grp.add(new THREE.Mesh(new THREE.TubeGeometry(q.curve, 60, 0.022, 6), tm)); return q; });
    // the eyes follow the pointer, with small saccades when idle
    const look = { x: 0, y: 0, sx: 0, sy: 0, next: 0, idle: 0 }, camL = new THREE.Vector3();
    if (lab) ctx.onPointer((x, y) => { look.x = clamp(x * 0.6, -0.45, 0.45); look.y = clamp(y * 0.5, -0.3, 0.3); look.idle = clock; });
    updaters.push((t, rdt) => {
      if (!RM && clock > look.next) { look.next = clock + 0.8 + R() * 1.6; const far = clock - look.idle > 3; look.sx = (R() - 0.5) * (far ? 0.5 : 0.08); look.sy = (R() - 0.5) * (far ? 0.25 : 0.05); }
      const k = K(0.25, rdt);
      // gaze: drawn toward the viewer (so the iris reads from any orbit angle), plus pointer and saccades
      camL.copy(ctx.camera.position); grp.worldToLocal(camL);
      eyeGs.forEach(eg => {
        const dx = camL.x - eg.position.x, dy = camL.y - eg.position.y, dz = camL.z - eg.position.z;
        const gy = clamp(Math.atan2(dx, dz) * 0.6, -0.8, 0.8), gx = clamp(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.5, -0.4, 0.4);
        eg.rotation.y += (gy + look.x * 0.5 + look.sx - eg.rotation.y) * k; eg.rotation.x += (gx - (look.y * 0.5 + look.sy) - eg.rotation.x) * k;
      });
    });
    return { paths, tm };
  }

  /* ================= VARIANT: functions (forelock / prefrontal) ================= */
  function vFunctions() {
    const F = p.functions || {};
    const B = buildBrain(); scene.add(B.grp);
    const E = eyes(B.grp); hoverTilt(B.grp, 0.06);
    const regions = (F.regions || [{ key: 'prefrontal', label: 'Prefrontal cortex' }]).slice(0, 6);
    regions.forEach(r => { r.c = r.spot || SPOTS[r.key]; r.color = C(r.color); r.glow = 0; r.target = 0.14; });
    setSpots(B.mat, regions);
    // region tracts (prefrontal white matter density is slider-driven)
    const pf = regions.findIndex(r => r.key === 'prefrontal');
    // prefrontal white matter: corona-radiata projection fibres fanning forward & up from the deep frontal
    // white matter of each hemisphere to the frontal cortex, plus short U-fibres arching under neighbouring gyri
    const pfSurf = B.surf.filter(q => q.z > 0.42 && q.y > -0.34);
    const pick = arr => arr[(R() * arr.length) | 0];
    const frontalFibre = (i, color) => {
      const b = pick(pfSurf), s = Math.sign(b.x) || 1;
      if (i % 3 === 2) { // U-fibre to a nearby gyrus in the same hemisphere
        let c = pick(pfSurf); for (let k = 0; k < 40; k++) { const d = c.distanceTo(b); if (d > 0.16 && d < 0.48 && Math.sign(c.x) === s) break; c = pick(pfSurf); }
        const m = b.clone().add(c).multiplyScalar(0.5).multiplyScalar(0.84);
        const q = pathOf([b.clone().multiplyScalar(0.97), m, c.clone().multiplyScalar(0.97)], 40, color, 1); q.u = 1; return q;
      }
      const root = v3(s * (0.22 + R() * 0.26), -0.28 + R() * 0.24, 0.06 + R() * 0.3), tip = b.clone().multiplyScalar(0.97);
      const m1 = root.clone().lerp(tip, 0.38).add(v3(s * 0.06, 0.1 + R() * 0.06, 0.02)), m2 = root.clone().lerp(tip, 0.74).multiplyScalar(0.97);
      return pathOf([root, m1, m2, tip], 40, color, 1);
    };
    const rPaths = regions.map((r, ri) => {
      if (ri === pf) return Array.from({ length: 136 }, (_, i) => { const q = frontalFibre(i, r.color); q.on = 0; return q; });
      const near = B.surfNear(v3(r.c[0], r.c[1], r.c[2]), r.c[3]);
      return Array.from({ length: 24 }, () => { const q = B.arc(near[(R() * near.length) | 0] || B.surf[0], B.surf[(R() * B.surf.length) | 0], r.color, 1); q.on = 0; return q; });
    });
    const pfLines = pf >= 0 ? fibers(rPaths[pf], regions[pf].color, 0.0) : null;
    if (pfLines) { // per-vertex gradient: dim in the deep white matter, brightening toward the cortex
      pfLines.material.depthTest = false; pfLines.renderOrder = 4; B.grp.add(pfLines);
      const pc = regions[pf].color, ca = new Float32Array(pfLines.geometry.attributes.position.count * 3); let o = 0;
      for (const q of rPaths[pf]) for (let i = 0; i < q.n - 1; i++) for (const j of [i, i + 1]) { const t = j / (q.n - 1), k = q.u ? 0.75 + 0.25 * Math.sin(Math.PI * t) : 0.18 + 0.82 * t * t; ca[o++] = pc.r * k; ca[o++] = pc.g * k; ca[o++] = pc.b * k; }
      pfLines.geometry.setAttribute('color', new THREE.BufferAttribute(ca, 3)); pfLines.material.vertexColors = true; pfLines.material.color.setRGB(1, 1, 1);
    }
    const allPaths = [...B.paths, ...rPaths.flat(), ...E.paths];
    E.paths.forEach(q => q.on = 0);
    const sp = sparks(allPaths, { count: hero ? 220 : 300 }); B.grp.add(sp.points);
    const st = { matter: 0, vision: 0, scanZ: -9, scanning: 0, sel: -1, hover: -1, pulse: 0, mv: 0 };
    const labels = regions.map(r => {
      const s = tag(r.label, { size: 0.24 }); const c = v3(r.c[0], r.c[1], r.c[2]); const d = c.clone().normalize();
      s.position.copy(c.clone().add(d.multiplyScalar(0.85)).add(v3(0, c.y < -0.1 ? -0.42 : 0.25, 0))); s.material.opacity = 0; if (lab) B.grp.add(s); return s;
    });
    // scan plane
    const scanMat = new THREE.MeshBasicMaterial({ color: ctx.accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const scan = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.4), scanMat); B.grp.add(scan);
    const scanEdge = new THREE.LineSegments(new THREE.EdgesGeometry(scan.geometry), new THREE.LineBasicMaterial({ color: ctx.accent, transparent: true, opacity: 0 })); scan.add(scanEdge);

    if (hero) { rig.radius = 7.4; rig.theta = 0.85; rig.phi = 1.32; rig.target.set(0, 0.75, 0); rig.autoRotate = 0.06; regions.forEach(r => r.target = r.key === 'prefrontal' ? 0.9 : 0.05); }
    else { rig.radius = 6.4; rig.theta = 0.95; rig.phi = 1.25; rig.target.set(0.1, -0.3, 0); }

    let cap;
    const select = (i, html) => {
      st.sel = i; regions.forEach((r, k) => r.target = k === i ? 1.25 : 0.1);
      labels.forEach((l, k) => l.userData.t = k === i ? 1 : 0.45);
      rPaths.forEach((ps, k) => ps.forEach(q => q.on = k === i ? 1.2 : 0));
      if (cap && (html || regions[i]?.html)) cap.set(html || regions[i].html);
    };
    if (lab) {
      labels.forEach(l => l.userData.t = 0.6);
      cap = ui.caption(p.caption || 'Drag to turn the head. Tap a glowing region.');
      ui.button(F.scan?.button || 'Run deception scan', async () => {
        st.vision = 0; E.paths.forEach(q => q.on = 0);
        regions.forEach(r => r.target = 0); st.scanning = 1; st.scanZ = -1.8;
        cap.set(F.scan?.html || 'Scanning from the back of the head to the forehead…');
        tw(rig, { theta: 1.25, radius: 6.0 }, { duration: 2.6 });
        await tw(st, { scanZ: 1.9 }, { duration: 2.6, ease: 'lin' });
        st.scanning = 0;
        const fi = Math.max(0, regions.findIndex(r => r.key === (F.scan?.focus || 'prefrontal')));
        select(fi, F.scan?.result); ctx.done();
      });
      if (F.vision) ui.button(F.vision.button, () => {
        const oi = regions.findIndex(r => r.key === 'occipital'); st.vision = 1; E.paths.forEach(q => q.on = 1.4);
        select(oi, F.vision.html); tw(rig, { theta: 2.3, radius: 6.6 }, { duration: 1.8 }); ctx.done();
      });
      if (F.matter && pf >= 0) {
        ui.slider(F.matter.label || 'Extra white matter', { min: 0, max: F.matter.max ?? 36, step: 1, value: 0, format: x => `+${x}%` }, x => {
          st.matter = x; if (st.sel !== pf) select(pf);
          if (x >= (F.matter.min ?? 23)) cap.set(F.matter.html);
        });
      }
      const rc = new THREE.Raycaster(); let lastHover = 0;
      const regionAt = (x, y) => {
        rc.setFromCamera(new THREE.Vector2(x, y), ctx.camera);
        const hit = rc.intersectObjects(B.parts, false)[0]; if (!hit) return -1;
        const lp = B.grp.worldToLocal(hit.point.clone());
        let best = -1, bd = 1e9; regions.forEach((r, k) => { const d = lp.distanceTo(v3(r.c[0], r.c[1], r.c[2])) / r.c[3]; if (d < 1 && d < bd) { bd = d; best = k; } });
        return best;
      };
      ctx.onPointer((x, y, down) => {
        if (st.scanning) return;
        if (!down) { // hover: the region under the cursor brightens and its label lifts (throttled raycast)
          const now = performance.now(); if (now - lastHover < 90) return; lastHover = now;
          st.hover = regionAt(x, y); ctx.renderer.domElement.style.cursor = st.hover >= 0 ? 'pointer' : 'grab'; return;
        }
        const best = regionAt(x, y);
        if (best >= 0) {
          if (regions[best].key === 'occipital' && F.vision) { st.vision = 1; E.paths.forEach(q => q.on = 1.4); }
          select(best); st.pulse = 1; tw(st, { pulse: 0 }, { duration: 1.1, ease: 'out' });
          const c = regions[best].c; tw(rig.target, { x: 0.1 + c[0] * 0.25, y: -0.3 + c[1] * 0.3, z: c[2] * 0.3 }, { duration: 1.4 }); tw(rig, { radius: 5.7 }, { duration: 1.4 });
          ctx.done();
        }
      });
    }
    updaters.push((t, rdt, first) => {
      regions.forEach((r, i) => {
        if (st.scanning) r.target = r.c[2] < st.scanZ ? (F.scan?.levels?.[r.key] ?? 0.2) * 1.3 : 0;
        const tg = r.target + (i === pf && st.sel === pf ? st.matter / 36 * 0.35 : 0) + (st.hover === i ? 0.35 : 0); r.glow += (tg - r.glow) * K(0.06, rdt); B.mat.uniforms.uGlow.value[i] = r.glow + (st.sel === i ? st.pulse * 0.9 : 0);
      });
      labels.forEach((l, i) => { const tg = Math.min(1, (l.userData.t ?? 0) + (st.hover === i ? 0.4 : 0)); l.material.opacity += (tg - l.material.opacity) * K(0.1, rdt); const sc = l.userData.s0 || (l.userData.s0 = l.scale.clone()); const z = 1 + (st.hover === i ? 0.12 : 0) + (st.sel === i ? st.pulse * 0.15 : 0); l.scale.set(sc.x * z, sc.y * z, 1); });
      scan.position.z = st.scanZ; const so = st.scanning ? 1 : 0; scanMat.opacity += (so * 0.09 - scanMat.opacity) * K(0.15, rdt); scanEdge.material.opacity = scanMat.opacity * 8;
      E.tm.opacity += ((st.vision ? 0.55 : 0.1) - E.tm.opacity) * K(0.08, rdt);
      st.mv += (st.matter - st.mv) * K(0.07, rdt); // fibres grow in smoothly as the slider moves
      if (pfLines) { const n = Math.round(100 + st.mv); pfLines.geometry.setDrawRange(0, n * pfLines.userData.segPerPath); const tgt = st.sel === pf ? 0.12 + st.mv / 36 * 0.3 : 0.02; pfLines.material.opacity += (tgt - pfLines.material.opacity) * K(0.08, rdt); rPaths[pf].forEach((q, k) => { if (st.sel === pf) q.on = k < n ? 1.2 : 0; }); }
      sp.update(rdt, first);
    });
  }

  /* ================= VARIANT: brainstem (sleep vs death) ================= */
  function vBrainstem() {
    const S = p.brainstem?.states || {};
    const B = buildBrain(); scene.add(B.grp);
    const stemC = C(p.brainstem?.color || 'accent');
    setSpots(B.mat, [{ c: [0, -1.3, -0.58, 0.6], color: stemC }, { c: [0, -1.95, -0.72, 0.5], color: stemC }]); // two spots along the stalk keep the glow off the cerebrum's underside
    // rhythmic signals up and down the stem (breathing, heart) + tracts from stem to cortex
    const stemPaths = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, r = 0.07;
      const bot = v3(Math.cos(a) * r, -2.1, -0.75 + Math.sin(a) * r), top = v3(Math.cos(a) * r * 1.5, -0.4, -0.38 + Math.sin(a) * r);
      const q = pathOf(i % 2 ? [top, v3(top.x, -1.1, -0.55), bot] : [bot, v3(bot.x, -1.1, -0.55), top], 40, stemC.clone().multiplyScalar(1.4), 2.5); stemPaths.push(q);
    }
    const upPaths = Array.from({ length: 30 }, () => { const b = B.surf[(R() * B.surf.length) | 0]; const q = pathOf([v3(0, -0.6, -0.42), v3(b.x * 0.4, 0.0, b.z * 0.4), b.clone().multiplyScalar(0.96)], 40, '#c7b6ff', 1.2); return q; });
    const sp = sparks([...B.paths, ...stemPaths, ...upPaths], { count: hero ? 220 : 300 }); B.grp.add(sp.points);
    // the soul: a gold wisp that is taken in sleep (and returned) and in death (and retained)
    const SN = 700, home = new Float32Array(SN * 3), sp3 = new Float32Array(SN * 3), sc = new Float32Array(SN * 3), seed = new Float32Array(SN * 3);
    for (let i = 0; i < SN; i++) { const u = R() * 2 - 1, th = R() * 6.283, rr = Math.cbrt(R()) * 0.55, s = Math.sqrt(1 - u * u); home.set([s * Math.cos(th) * rr * 1.2, u * rr * 0.9 + 0.1, s * Math.sin(th) * rr * 1.6], i * 3); seed.set([R() * 6.283, R() * 2 - 1, 0.25 + R() * 0.6], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp3, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    const soul = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.05, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); soul.frustumCulled = false; B.grp.add(soul);
    const threadG = new THREE.BufferGeometry().setFromPoints([v3(0, 0.85, 0.1), v3(0, 2.4, 0.1)]);
    const thread = new THREE.Line(threadG, new THREE.LineBasicMaterial({ color: ctx.gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending })); B.grp.add(thread);
    const stemTag = tag(p.brainstem?.label || 'Brainstem', { size: 0.26 }); stemTag.position.set(0.85, -1.35, -0.4); if (lab) B.grp.add(stemTag);
    const STATES = {
      awake: { dim: 1, tint: [1, 1, 1], stem: 0.55, act: 1, stemAct: 1, out: 0, gone: 0 },
      sleep: { dim: 0.55, tint: [0.62, 0.72, 1.1], stem: 1.25, act: 0.3, stemAct: 0.75, out: 1, gone: 0 },
      death: { dim: 0.28, tint: [0.75, 0.75, 0.78], stem: 0, act: 0, stemAct: 0, out: 1, gone: 1 },
    };
    const cur = { dim: 1, stem: 0.55, act: 1, stemAct: 1, out: 0, gone: 0, tr: 1, tg: 1, tb: 1 };
    let state = hero ? 'sleep' : 'awake';
    if (hero) { rig.radius = 8; rig.theta = 1.45; rig.phi = 1.38; rig.target.set(0, 0.2, 0); rig.autoRotate = 0.05; }
    else { rig.radius = 7.6; rig.theta = 1.35; rig.phi = 1.35; rig.target.set(0, -0.15, 0); }
    let cap, ro;
    hoverTilt(B.grp, 0.08);
    const boom = shock(B.grp, stemC, v3(0, -1.2, -0.55), { face: true, size: 2.6, dur: 1.6 });
    const CAM = { awake: { radius: 7.6, phi: 1.35, ty: -0.15 }, sleep: { radius: 8.3, phi: 1.3, ty: 0.35 }, death: { radius: 9.4, phi: 1.22, ty: 0.95 } };
    const set = s => {
      if (lab && s !== state) { const c = CAM[s]; boom(); tw(rig, { radius: c.radius, phi: c.phi }, { duration: 2.4 }); tw(rig.target, { y: c.ty }, { duration: 2.4 }); }
      state = s; const T = STATES[s];
      tw(cur, { dim: T.dim, stem: T.stem, act: T.act, stemAct: T.stemAct, tr: T.tint[0], tg: T.tint[1], tb: T.tint[2] }, { duration: 1.6 });
      tw(cur, { out: T.out }, { duration: 2.4 }); tw(cur, { gone: T.gone }, { duration: 3.0, delay: T.gone ? 0.9 : 0 });
      if (cap && S[s]?.html) cap.set(S[s].html);
      if (ro) { ro.b.set(S[s]?.breathing || ''); ro.h.set(S[s]?.heart || ''); ro.m.set(S[s]?.mind || ''); }
    };
    if (lab) {
      cap = ui.caption(p.caption || '');
      for (const s of ['sleep', 'death', 'awake']) if (S[s]) ui.button(S[s].button, () => { set(s); if (s !== 'awake') ctx.done(); });
      ro = { b: ui.readout('Breathing', S.awake?.breathing || ''), h: ui.readout('Heart', S.awake?.heart || ''), m: ui.readout('Consciousness', S.awake?.mind || '') };
    } else set('sleep');
    const stemBase = stemC.clone();
    updaters.push((t, rdt, first) => {
      const breath = 0.5 + 0.5 * Math.sin(clock * 1.6), beat = Math.pow(Math.max(0, Math.sin(clock * 7.2)), 12);
      B.mat.uniforms.uDim.value = cur.dim; B.mat.uniforms.uTint.value.setRGB(cur.tr, cur.tg, cur.tb);
      B.mat.uniforms.uGlow.value[0] = cur.stem * (0.7 + 0.3 * breath + 0.35 * beat);
      B.mat.uniforms.uGlow.value[1] = cur.stem * (0.6 + 0.4 * (0.5 + 0.5 * Math.sin(clock * 1.6 - 1.2)));
      B.mat.uniforms.uGC.value[0].copy(stemBase); B.mat.uniforms.uGC.value[1].copy(stemBase);
      B.paths.forEach(q => q.on = cur.act); stemPaths.forEach(q => q.on = cur.stemAct * 1.2); upPaths.forEach(q => q.on = cur.act * 0.8);
      sp.act = Math.max(cur.act, cur.stemAct); sp.update(rdt, first);
      // soul wisp
      const cy = (hero ? 2.3 : 1.5) + cur.gone * 2.6, fade = 1 - cur.gone;
      for (let i = 0; i < SN; i++) {
        // flame-shaped wisp: wide, slow base; narrow, flickering tip
        const i3 = i * 3, h = (seed[i3 + 1] + 1) * 0.5, hh = (h + clock * 0.12 * (0.5 + seed[i3 + 2])) % 1;
        const a = seed[i3] + clock * (0.35 + seed[i3 + 2] * 0.3), rr = seed[i3 + 2] * 0.62 * Math.sqrt(Math.sin(Math.PI * hh)) * (1 - hh * 0.45) * (0.6 + cur.gone * 0.8) + 0.02;
        const ox = Math.cos(a) * rr + Math.sin(clock * 1.7 + hh * 5) * 0.08 * hh, oz = Math.sin(a) * rr * 0.8, oy = hh * 0.8 - 0.25 + Math.sin(a * 2 + i) * 0.03;
        const k = cur.out;
        sp3[i3] = home[i3] + (ox - home[i3]) * k; sp3[i3 + 1] = home[i3 + 1] + (cy + oy - home[i3 + 1]) * k; sp3[i3 + 2] = home[i3 + 2] + (oz - home[i3 + 2]) * k;
        const b = (0.25 + 0.75 * k) * fade * (0.6 + 0.4 * Math.sin(clock * 2 + i)) * (1 - hh * hh * 0.7);
        sc[i3] = ctx.gold.r * b; sc[i3 + 1] = ctx.gold.g * b; sc[i3 + 2] = ctx.gold.b * b;
      }
      sg.attributes.position.needsUpdate = true; sg.attributes.color.needsUpdate = true;
      threadG.attributes.position.setY(1, cy - 0.3); threadG.attributes.position.needsUpdate = true;
      thread.material.opacity = cur.out * (1 - Math.min(1, cur.gone * 3)) * 0.55;
    });
  }

  /* ================= VARIANT: reading (VWFA) ================= */
  function vReading() {
    const P = p.reading || {}, Lb = P.labels || {};
    const B = buildBrain(); scene.add(B.grp);
    const E = eyes(B.grp);
    const cV = C('#7aa2ff'), cW = C(P.color || 'accent'), cL = C('gold');
    setSpots(B.mat, [{ c: SPOTS.visual, color: cV }, { c: SPOTS.vwfa, color: cW }, { c: SPOTS.broca, color: cL }, { c: SPOTS.wernicke, color: cL }]);
    const sv = v3(...SPOTS.visual), sw = v3(...SPOTS.vwfa), sb = v3(...SPOTS.broca), sr = v3(...SPOTS.wernicke);
    const lift = (a, b, k = 0.75) => a.clone().add(b).multiplyScalar(0.5).multiplyScalar(k);
    const vis2w = Array.from({ length: 8 }, (_, i) => pathOf([sv.clone().add(v3(0, (i - 4) * 0.03, 0)), lift(sv, sw, 0.8), sw.clone().add(v3(0, 0, (i - 4) * 0.03))], 40, cW.clone().multiplyScalar(1.3), 1.5));
    const w2lang = [];
    for (let i = 0; i < 8; i++) { w2lang.push(pathOf([sw, lift(sw, sr, 0.8).add(v3(0, 0.15, 0)), sr.clone().add(v3(0, (i - 4) * 0.03, 0))], 40, cL.clone().multiplyScalar(1.3), 1.5)); w2lang.push(pathOf([sw, v3(0.62, -0.3, 0.05), sb.clone().add(v3(0, (i - 4) * 0.03, 0))], 44, cL.clone().multiplyScalar(1.3), 1.5)); }
    [...vis2w, ...w2lang, ...E.paths].forEach(q => q.on = 0);
    B.paths.forEach(q => q.on = 0.45);
    const sp = sparks([...B.paths, ...E.paths, ...vis2w, ...w2lang], { count: hero ? 220 : 300 }); B.grp.add(sp.points);
    // prewired highway VWFA <-> language network
    const hwMat = new THREE.MeshBasicMaterial({ color: ctx.gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    [w2lang[0], w2lang[1]].forEach(q => B.grp.add(new THREE.Mesh(new THREE.TubeGeometry(q.curve, 50, 0.03, 8), hwMat)));
    // the word in front of the eyes
    const word = wordSprite(P.word || p.text || 'اقرأ'); word.position.set(0, -0.2, 3.1); word.material.opacity = hero ? 0.5 : 0.9; B.grp.add(word);
    const WN = 260, wp = new Float32Array(WN * 3), wc = new Float32Array(WN * 3), ws = new Float32Array(WN * 3);
    for (let i = 0; i < WN; i++) ws.set([(R() - 0.5) * 1.6, (R() - 0.5) * 0.4, R()], i * 3);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
    const wpts = new THREE.Points(wg, new THREE.PointsMaterial({ size: 0.05, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); wpts.frustumCulled = false; B.grp.add(wpts);
    const tags = [];
    if (lab) {
      [[Lb.visual || 'Visual cortex', v3(0.75, 0.45, -1.55)], [Lb.vwfa || 'Visual Word Form Area', v3(1.45, -0.95, -0.7)], [Lb.language || 'Language network', v3(1.45, 0.45, 0.25)]].forEach(([t, at]) => { const s = tag(t, { size: 0.24 }); s.position.copy(at); s.material.opacity = 0; B.grp.add(s); tags.push(s); });
    }
    const st = { rp: hero ? 1 : 0, reading: hero ? 1 : 0, newborn: 0, gV: 0, gW: 0, gL: 0, wordK: 0 };
    hoverTilt(B.grp, 0.06);
    const hwBoom = shock(B.grp, ctx.gold, sw, { face: true, size: 1.6, dur: 1.3 });
    if (hero) { rig.radius = 7.6; rig.theta = 1.05; rig.phi = 1.5; rig.target.set(0, 0.55, 0.3); rig.autoRotate = 0.04; }
    else { rig.radius = 6.9; rig.theta = 1.2; rig.phi = 1.55; rig.target.set(0.2, -0.35, 0.3); }
    if (lab) {
      const cap = ui.caption(p.caption || '');
      const roC = P.newborn ? ui.readout(P.newborn.readoutLabel || 'VWFA ↔ language', '—') : null;
      ui.button(P.read?.button || 'Read', async () => {
        st.reading = 1; st.rp = 0; cap.set(P.read?.html || ''); st.wordK = 1; tw(st, { wordK: 0 }, { duration: 0.9, ease: 'out' });
        // camera follows the signal: eyes -> visual cortex (back) -> VWFA / language (side)
        tw(rig, { theta: 0.55, radius: 6.6 }, { duration: 0.8 }).then(() => tw(rig, { theta: 1.95, radius: 7.0 }, { duration: 1.2 })).then(() => tw(rig, { theta: 1.3, radius: 6.7 }, { duration: 1.0, ease: 'out' }));
        await tw(st, { rp: 1 }, { duration: 3.0, ease: 'lin' }); ctx.done();
      });
      if (P.newborn) ui.toggle(P.newborn.button, false, on => {
        st.newborn = on ? 1 : 0; if (on) { cap.set(P.newborn.html); roC?.set(P.newborn.readout); hwBoom(); tw(rig, { theta: 1.5, radius: 6.4, phi: 1.45 }, { duration: 1.6 }); ctx.done(); } else roC?.set('—');
      });
    }
    updaters.push((t, rdt, first) => {
      const r = st.rp, on = st.reading;
      const tV = on * sstep(0.15, 0.35, r), tW = Math.max(on * sstep(0.4, 0.6, r), st.newborn * 0.7), tL = Math.max(on * sstep(0.62, 0.85, r), st.newborn * 0.6);
      st.gV += (tV * 0.9 - st.gV) * K(0.1, rdt); st.gW += (tW * 1.1 - st.gW) * K(0.1, rdt); st.gL += (tL * 1.1 - st.gL) * K(0.1, rdt);
      const u = B.mat.uniforms.uGlow.value; u[0] = st.gV + 0.05; u[1] = st.gW + 0.12; u[2] = u[3] = st.gL + 0.05;
      E.paths.forEach(q => q.on = on * sstep(0.05, 0.2, r) * 1.2); vis2w.forEach(q => q.on = on * sstep(0.35, 0.5, r) * 1.4); w2lang.forEach(q => q.on = Math.max(on * sstep(0.6, 0.75, r), st.newborn * 0.8) * 1.4);
      E.tm.opacity = 0.1 + st.gV * 0.3;
      hwMat.opacity += (st.newborn * 0.6 - hwMat.opacity) * K(0.08, rdt);
      tags.forEach((s, i) => { const g = [st.gV, st.gW, st.gL][i]; s.material.opacity += (clamp(0.35 + g, 0, 1) - s.material.opacity) * K(0.1, rdt); });
      // word particles streaming into the eyes
      const flow = on * (1 - sstep(0.75, 1, r) * 0.6);
      for (let i = 0; i < WN; i++) {
        const i3 = i * 3; let k = (ws[i3 + 2] + clock * 0.45) % 1; const side = i % 2 ? 1 : -1;
        const sx = word.position.x + ws[i3], sy = word.position.y + ws[i3 + 1], sz = word.position.z;
        const ex = side * 0.36, ey = -0.44, ez = 1.62; const kk = k * k * (3 - 2 * k);
        wp[i3] = sx + (ex - sx) * kk; wp[i3 + 1] = sy + (ey - sy) * kk + Math.sin(k * 3.14) * 0.15; wp[i3 + 2] = sz + (ez - sz) * kk;
        const b = flow * Math.sin(k * Math.PI) * 1.2; wc[i3] = ctx.gold.r * b; wc[i3 + 1] = ctx.gold.g * b; wc[i3 + 2] = ctx.gold.b * b;
      }
      wg.attributes.position.needsUpdate = true; wg.attributes.color.needsUpdate = true;
      word.material.opacity = (hero ? 0.45 : 0.75) + 0.25 * Math.sin(clock * 1.5) + st.wordK * 0.3; word.scale.set(2.4 * (1 + st.wordK * 0.18), 0.9 * (1 + st.wordK * 0.18), 1);
      sp.update(rdt, first);
    });
  }

  /* ================= VARIANT: inner ear ================= */
  function vEar() {
    const P = p.ear || {}, Lb = P.labels || {};
    const grp = new THREE.Group(); scene.add(grp);
    const ear = new THREE.Group(); grp.add(ear);
    const Vc = v3(0.35, 0.1, 0);
    const boneM = tissue({ base: '#6e6058', deep: '#1a1210', rim: '#ffe2c4', alpha: 0.72, rimK: 0.7, band: 0.05 });
    // cochlea: tapered 2.6-turn spiral
    const w = v3(0.25, -0.35, 1).normalize(), u = new THREE.Vector3().crossVectors(w, v3(0, 1, 0)).normalize(), vv = new THREE.Vector3().crossVectors(w, u);
    const Cc = Vc.clone().add(v3(0.25, -0.9, 0.95));
    const sp0 = [Vc.clone().add(v3(0.1, -0.15, 0.15))];
    for (let i = 0; i <= 90; i++) { const s = i / 90, a = s * 2.6 * Math.PI * 2 + 2.2, r = 0.82 * (1 - 0.72 * s); sp0.push(Cc.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(vv, Math.sin(a) * r).addScaledVector(w, s * 0.6)); }
    const cCurve = new THREE.CatmullRomCurve3(sp0);
    const TS = hero ? 260 : 360, RS = 14;
    const cGeo = new THREE.TubeGeometry(cCurve, TS, 0.2, RS);
    { const pa = cGeo.attributes.position, c0 = new THREE.Vector3(), q = new THREE.Vector3();
      for (let i = 0; i <= TS; i++) { const s = i / TS; cCurve.getPointAt(s, c0); const tp = s < 0.05 ? 1.25 : 1 - 0.62 * s; for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j; q.fromBufferAttribute(pa, k).sub(c0).multiplyScalar(tp).add(c0); pa.setXYZ(k, q.x, q.y, q.z); } }
      cGeo.computeVertexNormals(); }
    const cochMat = tissue({ base: '#6e6058', deep: '#1a1210', rim: '#ffe2c4', alpha: 0.72, rimK: 0.7, band: 0.07 });
    const coch = new THREE.Mesh(cGeo, cochMat); coch.renderOrder = 2; ear.add(coch);
    const vest = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 24), boneM); vest.scale.set(1.3, 1, 1.1); vest.position.copy(Vc); vest.renderOrder = 2; ear.add(vest);
    // three semicircular canals in three orthogonal planes
    const canalDefs = [
      { name: 'Anterior', c: Vc.clone().add(v3(0.05, 0.95, 0.4)), r: 0.62, rot: new THREE.Euler(0, Math.PI / 4, -0.9) },
      { name: 'Posterior', c: Vc.clone().add(v3(0.0, 0.85, -0.6)), r: 0.6, rot: new THREE.Euler(0, 3 * Math.PI / 4, -0.9) },
      { name: 'Lateral', c: Vc.clone().add(v3(0.75, 0.3, -0.2)), r: 0.52, rot: new THREE.Euler(Math.PI / 2, 0, 2.4) },
    ];
    const canals = canalDefs.map(d => {
      const m = tissue({ base: '#6e6058', deep: '#1a1210', rim: '#ffe2c4', alpha: 0.7, rimK: 0.7, band: 0.1 });
      const g = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.075, 12, 96, Math.PI * 1.62), m);
      g.position.copy(d.c); g.rotation.copy(d.rot); g.renderOrder = 2; ear.add(g); g.updateMatrixWorld(true);
      const e0 = v3(d.r, 0, 0).applyMatrix4(g.matrix), e1 = v3(Math.cos(Math.PI * 1.62) * d.r, Math.sin(Math.PI * 1.62) * d.r, 0).applyMatrix4(g.matrix);
      const amp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), m); amp.position.copy(e0); ear.add(amp);
      for (const e of [e0, e1]) { const cv = new THREE.CatmullRomCurve3([e, e.clone().lerp(Vc, 0.5).add(v3(0, 0.05, 0)), Vc]); const tb = new THREE.Mesh(new THREE.TubeGeometry(cv, 20, 0.075, 10), m); tb.renderOrder = 2; ear.add(tb); }
      const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 1.62; pts.push(v3(Math.cos(a) * d.r, Math.sin(a) * d.r, 0).applyMatrix4(g.matrix)); }
      const q = pathOf(pts, 50, ctx.accent.clone().multiplyScalar(1.5), 1.2); q.on = 0;
      return { ...d, m, q, lvl: 0, tgt: 0, ph: R() };
    });
    // cranial nerve VIII
    const nM = new THREE.MeshStandardMaterial({ color: '#8a7740', emissive: '#2a200a', roughness: 0.6 });
    const N0 = v3(-0.9, -0.25, 0.3), Nend = v3(-3.6, 0.0, 0.25);
    const nerveC = [new THREE.CatmullRomCurve3([Cc, Cc.clone().lerp(N0, 0.5).add(v3(0, -0.1, 0)), N0, Nend]), new THREE.CatmullRomCurve3([Vc, Vc.clone().lerp(N0, 0.5), N0, Nend.clone().add(v3(0, 0.12, 0))])];
    nerveC.forEach(cv => ear.add(new THREE.Mesh(new THREE.TubeGeometry(cv, 60, 0.07, 10), nM)));
    const nPaths = nerveC.flatMap(cv => [0, 1, 2].map(() => { const q = pathOf(cv.getPoints(30), 44, '#ffe2a0', 1); q.on = 0; return q; }));
    const cPath = pathOf(cCurve.getPoints(120), 80, ctx.accent.clone().multiplyScalar(1.4), 1.5); cPath.on = 0;
    // outer & middle ear: canal, eardrum, ossicles
    const canalM = tissue({ base: '#3a2e30', deep: '#0a0608', rim: '#c9a0a0', alpha: 0.03, rimK: 0.3, side: THREE.DoubleSide, depthWrite: false });
    const eCanal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 3.4, 40, 1, true), canalM); eCanal.rotation.z = Math.PI / 2; eCanal.position.set(4.1, 0.1, 0); eCanal.renderOrder = 3; grp.add(eCanal);
    const drumM = tissue({ base: '#7a5a58', deep: '#2a1414', rim: '#ffd0c0', alpha: 0.5, rimK: 0.8, side: THREE.DoubleSide });
    const drum = new THREE.Mesh(new THREE.CircleGeometry(0.55, 40), drumM); drum.rotation.y = Math.PI / 2; drum.position.set(2.4, 0.1, 0); grp.add(drum);
    const boneSM = new THREE.MeshStandardMaterial({ color: '#b9ab98', roughness: 0.5, emissive: '#1c1712' });
    const oss = [[v3(2.35, 0.3, 0), v3(1.95, 0.5, 0)], [v3(1.95, 0.5, 0), v3(1.45, 0.38, 0.05)], [v3(1.45, 0.38, 0.05), v3(0.82, 0.12, 0)]].map(([a, b], i) => {
      const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.CapsuleGeometry(0.06 - i * 0.012, len, 6, 12), boneSM);
      m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize()); grp.add(m); return m;
    });
    // sound waves
    const waveM = new THREE.MeshBasicMaterial({ color: ctx.accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const waves = Array.from({ length: 7 }, () => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 6, 64), waveM.clone()); m.rotation.y = Math.PI / 2; grp.add(m); return m; });
    const sp = sparks([cPath, ...canals.map(c => c.q), ...nPaths], { count: hero ? 120 : 160, size: 0.08 }); ear.add(sp.points);
    if (lab) {
      [[Lb.cochlea || 'Cochlea · hearing', Cc.clone().add(v3(0.4, -0.85, 0.5))], [Lb.canals || '3 semicircular canals · balance', Vc.clone().add(v3(0.4, 1.85, 0))], [Lb.nerve || 'Cranial nerve VIII', v3(-2.6, -0.4, 0.3)], [Lb.drum || 'Eardrum', v3(2.5, -0.75, 0)]]
        .forEach(([t, at]) => { const s = tag(t, { size: 0.26 }); s.position.copy(at); grp.add(s); });
    }
    const st = { sound: hero ? 0.6 : 0, turn: 0, ko: 0, prog: 0, flash: 0, which: -1 };
    if (hero) { rig.radius = 9.2; rig.theta = 0.55; rig.phi = 1.3; rig.target.set(0.6, 1.0, 0.2); rig.autoRotate = 0.05; }
    else { rig.radius = 8.6; rig.theta = 0.5; rig.phi = 1.25; rig.target.set(0.6, 0.05, 0.2); }
    let ro;
    if (lab) {
      const cap = ui.caption(p.caption || '');
      ro = { h: ui.readout('Hearing', '—'), b: ui.readout('Balance', '—'), c: ui.readout('Consciousness', 'awake') };
      hoverTilt(grp, 0.07);
      const strikeBoom = shock(grp, '#ffd6b0', v3(2.4, 0.1, 0), { rot: new THREE.Euler(0, Math.PI / 2, 0), size: 3.2, dur: 1.2, alpha: 0.9 });
      ui.button(P.sound?.button || 'Play a sound', () => { if (!st.sound) { st.sound = 0.001; tw(st, { sound: 1 }, { duration: 1.0, ease: 'out' }); } tw(rig, { theta: 0.32, radius: 7.9 }, { duration: 1.8 }); tw(rig.target, { x: 1.0, y: -0.1 }, { duration: 1.8 }); cap.set(st.ko ? (P.strike?.html || '') : (P.sound?.html || '')); ro.h.set(st.ko ? 'no response' : 'cochlea → nerve VIII'); ctx.done(); });
      ui.button(P.turn?.button || 'Turn the head', async () => {
        cap.set(P.turn?.html || ''); ro.b.set(st.ko ? 'lost' : '3 canals · 3 axes');
        tw(rig, { theta: 0.75, radius: 7.6 }, { duration: 1.4 }); tw(rig.target, { x: 0.4, y: 0.6 }, { duration: 1.4 });
        const axes = [['y', 0.8], ['x', 0.5], ['z', 0.5]];
        for (let i = 0; i < 3; i++) {
          st.which = [2, 0, 1][i]; const o = {}; o[axes[i][0]] = axes[i][1];
          await tw(ear.rotation, o, { duration: 0.9 }); const b = {}; b[axes[i][0]] = 0; await tw(ear.rotation, b, { duration: 0.9 });
        }
        st.which = -1; ctx.done();
      });
      const sb = ui.button(P.strike?.button || 'Strike the ear', () => {
        if (st.ko) { st.ko = 0; tw(st, { ko: 0 }, { duration: 1.2 }); sb.innerHTML = P.strike?.button || 'Strike the ear'; cap.set(P.caption || ''); ro.c.set('awake'); ro.h.set('—'); ro.b.set('—'); return; }
        st.flash = 1; tw(st, { flash: 0 }, { duration: 1.4, ease: 'out' }); tw(st, { ko: 1 }, { duration: 1.5 }); strikeBoom();
        const r0 = rig.radius; rig.radius = r0 - 0.5; tw(rig, { radius: r0 + 0.3 }, { duration: 1.6, ease: 'out' });
        st.sound = 1; cap.set(P.strike?.html || ''); ro.c.set('lost'); ro.h.set('no response'); ro.b.set('lost');
        sb.innerHTML = P.strike?.reset || 'Revive'; ctx.done();
      });
    }
    let wavePh = 0;
    updaters.push((t, rdt, first) => {
      const alive = 1 - st.ko;
      // waves always arrive when sound plays; only an awake ear responds
      wavePh = (wavePh + rdt * 0.45 * (st.sound > 0 ? 1 : 0)) % 1;
      waves.forEach((m, i) => {
        const k = (wavePh + i / waves.length) % 1, x = 7.2 - k * 4.8;
        m.position.set(x, 0.1, 0); m.scale.setScalar(0.45 + Math.max(0, x - 5.6) * 0.55);
        m.material.opacity = st.sound * Math.sin(k * Math.PI) * 0.8;
      });
      drum.position.x = 2.4 + Math.sin(clock * 40) * 0.025 * st.sound;
      oss.forEach((o, i) => o.position.x += Math.sin(clock * 40 + i) * 0.0015 * st.sound);
      st.prog = (st.prog + rdt * 0.55) % 1.25;
      const hear = st.sound * alive;
      cochMat.uniforms.uProg.value = st.prog; cochMat.uniforms.uBandC.value.copy(ctx.accent).multiplyScalar(1.0 * hear);
      cPath.on = hear * 1.2;
      canals.forEach((c, i) => {
        c.tgt = (st.which === i ? 1.4 : hero ? 0.35 : 0) * alive; c.lvl += (c.tgt - c.lvl) * K(0.1, rdt);
        c.m.uniforms.uProg.value = (clock * 0.6 + c.ph) % 1; c.m.uniforms.uBandC.value.copy(ctx.gold).multiplyScalar(c.lvl);
        c.q.on = c.lvl;
      });
      nPaths.forEach(q => q.on = Math.max(hear, ...canals.map(c => c.lvl)) * 1.1);
      const dim = 1 - st.ko * 0.6;
      [boneM, cochMat, drumM, ...canals.map(c => c.m)].forEach(m => { m.uniforms.uDim.value = dim + st.flash * 2.5; }); canalM.uniforms.uDim.value = 0.5 * dim + st.flash;
      ear.position.x = Math.sin(clock * 60) * 0.06 * st.flash;
      if (ctx.bloom) ctx.bloom.strength = (hero ? 0.7 : 0.55) + st.flash * 1.2;
      sp.update(rdt, first);
    });
  }

  /* ================= VARIANT: skin (layers, receptors, burn, regrowth, memory) ================= */
  function vSkin() {
    const P = p.skin || {}, Lb = P.labels || {};
    const grp = new THREE.Group(); scene.add(grp);
    const W = 4.4, D = 2.6, TOP = 1.2, EP = 0.95, HB = -0.9;
    const pap = (x, z) => 0.06 * Math.sin(x * 6.5) * Math.sin(z * 6.5 + 1);
    const bump = (x, z) => 0.025 * noise3(x * 3, 0.5, z * 3) + 0.008 * noise3(x * 14, 2, z * 14);
    function layer(y0, y1, bot, top, mat) {
      const g = new THREE.BoxGeometry(W, 1, D, 110, 3, 64), pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), t = y + 0.5; const yb = y0 + bot(x, z), yt = y1 + top(x, z); pa.setY(i, yb + (yt - yb) * t); }
      g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.renderOrder = 3; grp.add(m); return m;
    }
    const burnU = new THREE.Vector4(0, TOP + 0.04, 1.6, 1);
    const mk = o => { const m = tissue({ ...o, depthWrite: false }); m.uniforms.uBurn.value = burnU; return m; };
    const epiM = mk({ base: '#8a6050', deep: '#3a2018', rim: '#ffc8a8', alpha: 0.62, rimK: 0.5 });
    const derM = mk({ base: '#5c2a34', deep: '#200a10', rim: '#ff9aa8', alpha: 0.3, rimK: 0.45 });
    const hypM = mk({ base: '#5c4a22', deep: '#1e1608', rim: '#ffe09a', alpha: 0.26, rimK: 0.4 });
    layer(EP, TOP, pap, bump, epiM); layer(0, EP, () => 0, pap, derM); layer(HB, 0, () => 0, () => 0, hypM);
    setSpots(epiM, [{ c: [0, 1.1, 0, 1.5], color: ctx.gold }]);
    // fat lobules
    const fat = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#8a7234', roughness: 0.6, emissive: '#1a1404' }), 150);
    { const o = new THREE.Object3D(); for (let i = 0; i < 150; i++) { o.position.set((R() - 0.5) * (W - 0.4), HB + 0.15 + R() * 0.6, (R() - 0.5) * (D - 0.4)); o.scale.set(0.16 + R() * 0.08, 0.13 + R() * 0.06, 0.16 + R() * 0.08); o.updateMatrix(); fat.setMatrixAt(i, o.matrix); } }
    grp.add(fat);
    // blood vessels and hair follicles
    const vesM = [new THREE.MeshStandardMaterial({ color: '#7a1a24', emissive: '#1a0306', roughness: 0.4 }), new THREE.MeshStandardMaterial({ color: '#263c86', emissive: '#050a1c', roughness: 0.4 })];
    [[0.18, 0.55, 0], [0.12, -0.5, 1]].forEach(([y, z, k]) => { const pts = []; for (let i = 0; i <= 12; i++) { const x = -W / 2 + i / 12 * W; pts.push(v3(x, y + Math.sin(x * 2 + k) * 0.08, z + Math.cos(x * 1.5) * 0.12)); } grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.06, 10), vesM[k])); });
    const hairM = new THREE.MeshStandardMaterial({ color: '#9a7a5c', roughness: 0.35, metalness: 0.1, emissive: '#2a1c10' }), folM = new THREE.MeshStandardMaterial({ color: '#7a5040', roughness: 0.6, emissive: '#140806' });
    const hairs = [];
    [[-1.7, -0.6], [-0.9, 0.7], [0.4, -0.3], [1.3, 0.6], [1.9, -0.8], [-0.2, 0.95]].forEach(([x, z]) => {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.3, 12), folM); f.position.set(x, 0.3, z); f.rotation.z = 0.25; grp.add(f);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), folM); bulb.position.set(x + 0.16, -0.32, z); grp.add(bulb);
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.022, 0.6, 6), hairM); h.position.set(x - 0.22, 1.47, z); h.rotation.z = 0.35; grp.add(h); hairs.push(h);
    });
    // nerve trunks + free nerve endings (pain receptors)
    const trunkM = new THREE.MeshStandardMaterial({ color: '#9a8436', emissive: '#3a2c08', roughness: 0.5 });
    const trunks = [0.65, -0.45].map(z => { const cv = new THREE.CatmullRomCurve3([v3(-W / 2 - 0.05, -0.42, z), v3(-0.6, -0.36, z + 0.08), v3(0.8, -0.45, z - 0.06), v3(W / 2, -0.4, z)]); grp.add(new THREE.Mesh(new THREE.TubeGeometry(cv, 60, 0.07, 10), trunkM)); return cv; });
    const NE = 40, endings = [];
    const eGeoParts = [];
    for (let i = 0; i < NE; i++) {
      const ti = i % 2, z0 = ti ? -0.45 : 0.65, x0 = -2 + (i + R() * 0.8) / NE * 4;
      const deep = R() < 0.3, tip = v3(x0 + (R() - 0.5) * 0.5, deep ? 0.45 + R() * 0.35 : 0.98 + R() * 0.1, z0 + (R() - 0.5) * 0.7);
      const root = v3(x0, -0.4, z0);
      const pts = [root, v3((root.x + tip.x) / 2 + (R() - 0.5) * 0.2, 0.1, (root.z + tip.z) / 2), v3(tip.x, tip.y - 0.25, tip.z), tip];
      const cv = new THREE.CatmullRomCurve3(pts);
      const twigs = [0, 1, 2].map(() => new THREE.CatmullRomCurve3([cv.getPointAt(0.8), tip.clone().add(v3((R() - 0.5) * 0.25, (R() - 0.3) * 0.12, (R() - 0.5) * 0.2))]));
      const geos = [new THREE.TubeGeometry(cv, 24, 0.016, 5), ...twigs.map(c => new THREE.TubeGeometry(c, 6, 0.01, 4))];
      // pain path: tip -> root -> along trunk to the left (toward spine / brain)
      const tcv = trunks[ti], back = []; for (let k = 0; k <= 8; k++) { const s = 1 - k / 8; back.push(cv.getPointAt(s)); }
      const tp = []; const tx = clamp((root.x + W / 2) / W, 0, 1); for (let k = 1; k <= 10; k++) tp.push(tcv.getPointAt(tx * (1 - k / 10)));
      const q = pathOf([...back, ...tp], 60, '#ffd27a', 1);
      endings.push({ tip, geos, q, alive: 1, vis: 1 });
      eGeoParts.push(geos);
    }
    // merged ending geometry with per-vertex colours
    let tot = 0; eGeoParts.flat().forEach(g => tot += g.index.count);
    const ePos = [], eIdx = [], eOwner = [];
    let base = 0;
    eGeoParts.forEach((gs, ei) => gs.forEach(g => { const pa = g.attributes.position; for (let k = 0; k < pa.count; k++) { ePos.push(pa.getX(k), pa.getY(k), pa.getZ(k)); eOwner.push(ei); } for (let k = 0; k < g.index.count; k++) eIdx.push(g.index.getX(k) + base); base += pa.count; g.dispose(); }));
    const eGeo = new THREE.BufferGeometry(); eGeo.setAttribute('position', new THREE.Float32BufferAttribute(ePos, 3)); eGeo.setIndex(eIdx);
    const eCol = new Float32Array(ePos.length); eGeo.setAttribute('color', new THREE.BufferAttribute(eCol, 3));
    const eMesh = new THREE.Mesh(eGeo, new THREE.MeshBasicMaterial({ vertexColors: true })); eMesh.renderOrder = 0; grp.add(eMesh);
    const tipG = new THREE.BufferGeometry(); const tipP = new Float32Array(NE * 3), tipC = new Float32Array(NE * 3);
    endings.forEach((e, i) => tipP.set([e.tip.x, e.tip.y, e.tip.z], i * 3));
    tipG.setAttribute('position', new THREE.BufferAttribute(tipP, 3)); tipG.setAttribute('color', new THREE.BufferAttribute(tipC, 3));
    grp.add(new THREE.Points(tipG, new THREE.PointsMaterial({ size: 0.16, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    const sp = sparks(endings.map(e => e.q), { count: hero ? 90 : 130, size: 0.07, tail: 5, step: 0.018 }); grp.add(sp.points);
    // memory glints in the epidermis
    const MN = 400, mp = new Float32Array(MN * 3), mc = new Float32Array(MN * 3), mph = new Float32Array(MN);
    for (let i = 0; i < MN; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 1.3; const x = Math.cos(a) * r / 0.8, z = Math.sin(a) * r; mp.set([x, EP + pap(x, z) + 0.05 + R() * (TOP - EP - 0.05), clamp(z, -1.25, 1.25)], i * 3); mph[i] = R() * 6.283; }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('color', new THREE.BufferAttribute(mc, 3));
    const mPts = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.085, depthTest: false, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); mPts.frustumCulled = false; mPts.renderOrder = 6; grp.add(mPts);
    if (lab) {
      [[Lb.epi || 'Epidermis', v3(-W / 2 - 0.75, 1.08, D / 2)], [Lb.dermis || 'Dermis', v3(-W / 2 - 0.65, 0.48, D / 2)], [Lb.hypo || 'Hypodermis', v3(-W / 2 - 0.8, -0.45, D / 2)], [Lb.nerve || 'Pain receptors', v3(W / 2 + 0.95, 0.95, D / 2)]]
        .forEach(([t, at]) => { const s = tag(t, { size: 0.24 }); s.position.copy(at); grp.add(s); });
    }
    const st = { burn: hero ? 0 : (P.burn?.initial ?? 0.3), mem: hero ? 0.55 : 0, regrown: 0, sweep: -1, heat: 0 };
    hoverTilt(grp, 0.05);
    // embers and smoke rising off the wound: a burst when the burn deepens, a faint smoulder while it is open
    const EN = 160, ep = new Float32Array(EN * 3), ev = new Float32Array(EN * 3), ec = new Float32Array(EN * 3), el = new Float32Array(EN), eL = new Float32Array(EN).fill(1);
    const emg = new THREE.BufferGeometry(); emg.setAttribute('position', new THREE.BufferAttribute(ep, 3)); emg.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    const emb = new THREE.Points(emg, new THREE.PointsMaterial({ size: 0.07, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); emb.frustumCulled = false; emb.renderOrder = 7; grp.add(emb);
    let eAcc = 0, eNext = 0;
    updaters.push((t, rdt) => {
      st.heat = Math.max(0, st.heat - rdt * 0.6);
      const open = st.burn > 0.02 ? 1 : 0; eAcc += rdt * (st.heat * 90 + open * (8 + st.burn * 14)) * (RM ? 0 : 1);
      while (eAcc >= 1) { eAcc -= 1; const i = eNext; eNext = (eNext + 1) % EN; const a = R() * 6.283, r = Math.sqrt(R()) * 1.6 * 0.6; ep[i * 3] = Math.cos(a) * r / 0.8; ep[i * 3 + 1] = TOP + 0.06; ep[i * 3 + 2] = Math.sin(a) * r; ev[i * 3] = (R() - 0.5) * 0.25; ev[i * 3 + 1] = 0.35 + R() * 0.6; ev[i * 3 + 2] = (R() - 0.5) * 0.25; el[i] = 0; eL[i] = 1.1 + R() * 1.2; }
      for (let i = 0; i < EN; i++) {
        const i3 = i * 3; el[i] += rdt; const q = el[i] / eL[i];
        if (q >= 1) { ec[i3] = ec[i3 + 1] = ec[i3 + 2] = 0; continue; }
        ep[i3] += (ev[i3] + Math.sin(clock * 2.3 + i) * 0.08) * rdt; ep[i3 + 1] += ev[i3 + 1] * rdt; ep[i3 + 2] += ev[i3 + 2] * rdt;
        const b = Math.sin(Math.PI * Math.min(1, q * 1.4)) * (0.6 + 0.4 * Math.sin(clock * 17 + i * 3)) * 1.3;
        ec[i3] = 1.0 * b; ec[i3 + 1] = (0.45 - 0.3 * q) * b; ec[i3 + 2] = 0.08 * b;
      }
      emg.attributes.position.needsUpdate = true; emg.attributes.color.needsUpdate = true;
    });
    let shown = -1;
    const THICK = TOP + 0.04 - HB;
    const layerAt = d => { const y = TOP - d * THICK; return y > EP ? (Lb.epi || 'Epidermis') : y > 0 ? (Lb.dermis || 'Dermis') : (Lb.hypo || 'Hypodermis'); };
    const burnFront = (x, z) => { const r = Math.hypot(x * 0.8, z), prof = 1 - sstep(1.6 * 0.55, 1.6, r); const dep = st.burn * THICK * prof; return { y: TOP + 0.04 - dep, on: dep > 0.002, prof }; };
    let ro;
    function recolor() {
      let alive = 0;
      endings.forEach(e => { const b = burnFront(e.tip.x, e.tip.z); e.alive = b.on && b.y < e.tip.y ? 0 : 1; e.hurt = b.on && e.alive && b.prof > 0.05 ? 1 : 0; alive += e.alive; e.by = b; });
      for (let k = 0; k < eOwner.length; k++) {
        const e = endings[eOwner[k]], y = ePos[k * 3 + 1];
        const fr = burnFront(ePos[k * 3], ePos[k * 3 + 2]);
        let r, g, b;
        if (fr.on && y > fr.y) { r = 0.05; g = 0.035; b = 0.03; }
        else if (!e.alive) { r = 0.32; g = 0.25; b = 0.12; }
        else if (e.hurt) { r = 1.6; g = 0.75; b = 0.25; }
        else { r = 1.0; g = 0.78; b = 0.36; }
        eCol[k * 3] = r; eCol[k * 3 + 1] = g; eCol[k * 3 + 2] = b;
      }
      eGeo.attributes.color.needsUpdate = true;
      endings.forEach((e, i) => { const c = e.alive ? (e.hurt ? [2.2, 0.9, 0.3] : [1.2, 0.9, 0.4]) : [0, 0, 0]; tipC.set(c, i * 3); e.q.on = e.alive ? (e.hurt ? 2.2 : 0.5) : 0; e.q.speed = e.hurt ? 1.8 : 1; e.q.w = e.hurt ? 4 : 1; });
      tipG.attributes.color.needsUpdate = true;
      ro?.r.set(`${alive} / ${NE}`); ro?.l.set(st.burn > 0.005 ? layerAt(st.burn) : 'none');
    }
    if (hero) { rig.radius = 8.2; rig.theta = 0.45; rig.phi = 1.15; rig.target.set(0, 1.0, 0); rig.autoRotate = 0.04; }
    else { rig.radius = 7.6; rig.theta = 0.4; rig.phi = 1.2; rig.target.set(0.1, 0.25, 0); }
    if (lab) {
      const cap = ui.caption(p.caption || '');
      ro = { r: ui.readout(Lb.receptors || 'Pain receptors working', ''), l: ui.readout(P.burn?.label || 'Burn reaches', '') };
      ui.button(P.regrow?.button || 'Regrow the skin', async () => {
        cap.set(P.regrow?.html || ''); slider.set(0); st.heat = 0;
        tw(rig, { radius: 6.7, phi: 1.02, theta: 0.25 }, { duration: 2.8 }); tw(rig.target, { y: 0.75 }, { duration: 2.8 });
        await tw(st, { burn: 0 }, { duration: 2.6 }); st.regrown = 1;
        st.sweep = -0.15; tw(st, { sweep: 1.15 }, { duration: 2.2, ease: 'inOut' }); tw(st, { mem: 1 }, { duration: 1.2 }); cap.set(P.memory?.html || ''); ctx.done();
      });
      const slider = ui.slider(P.burn?.slider || 'Burn depth', { min: 0, max: 1, step: 0.01, value: st.burn, format: x => x < 0.005 ? 'none' : `${Math.round(x * 100)}% · ${layerAt(x)}` }, x => {
        if (x > st.burn + 0.005) st.heat = Math.min(1, st.heat + (x - st.burn) * 4 + 0.3);
        tw(st, { burn: x }, { duration: 0.6, ease: 'out' }); if (P.burn?.html) cap.set(P.burn.html);
      });
    }
    updaters.push((t, rdt, first) => {
      if (Math.abs(st.burn - shown) > 1e-4) { shown = st.burn; burnU.x = st.burn * THICK; recolor(); }
      epiM.uniforms.uGlow.value[0] = st.mem * (0.5 + 0.3 * Math.sin(clock * 1.8));
      // memory 'write' sweep across the regrown surface
      const sw = st.sweep > -0.1 && st.sweep < 1.1 ? 1 : 0; epiM.uniforms.uBand.value = 0.08; epiM.uniforms.uProg.value = st.sweep; epiM.uniforms.uBandC.value.copy(ctx.gold).multiplyScalar(0.7 * sw);
      for (let i = 0; i < MN; i++) { const x = mp[i * 3], z = mp[i * 3 + 2], b = burnFront(x, z); const tw_ = Math.pow(0.5 + 0.5 * Math.sin(clock * 2.2 + mph[i]), 6) * st.mem * (b.on && mp[i * 3 + 1] > b.y ? 0 : 1) * 1.6; mc[i * 3] = ctx.gold.r * tw_; mc[i * 3 + 1] = ctx.gold.g * tw_; mc[i * 3 + 2] = ctx.gold.b * tw_; }
      mg.attributes.color.needsUpdate = true;
      hairs.forEach((h, i) => { const b = burnFront(h.position.x, h.position.z); h.visible = !(b.on && b.y < TOP - 0.02); h.rotation.z = 0.35 + Math.sin(clock * 0.8 + i) * 0.04; });
      sp.update(rdt, first);
    });
  }

  ({ functions: vFunctions, brainstem: vBrainstem, reading: vReading, ear: vEar, skin: vSkin }[V] || vFunctions)();

  let first = true;
  return {
    update(t) {
      const nw = performance.now() / 1000, rdt = RM ? 0 : Math.min(0.5, nw - wall); wall = nw; clock += rdt;
      tw.step();
      for (const m of mats) m.uniforms.uTime.value = clock;
      for (const f of updaters) f(t, rdt, first);
      first = false;
    },
    dispose() {
      scene.traverse(o => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { x.map?.dispose?.(); x.dispose?.(); }); });
    },
  };
}
