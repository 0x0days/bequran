// ORBITS — a 3D solar / stellar system world. A churning plasma Sun (shader), procedural planets,
// orbit rings, helical trails through the galaxy, and lesson-specific instruments.
// params:
//   variant: 'orbits' | 'venus' | 'calendar' | 'sirius' | 'giant' | 'sun'
//   facts:   [{label, value}]                       readouts shown in the lab (from the lesson)
//   orbits:   { earthDays, moonDays, galaxyYears, galaxyLy }            (variant 'orbits')
//   venus:    { planetWord, starWord }                                  (variant 'venus')
//   calendar: { solar: {days, parts}, hijri: {days, parts}, month: {days, avg, parts} }  parts = "274 + 75 + 16"
//   sirius:   { ly, err, letters, words }                               (variant 'sirius')
//   giant:    { startGyr, engulfGyr, factor, todayMkm, giantMkm, earthMkm }   (variant 'giant')
//   sun:      { kelvin, from, to, surahs }                              (variant 'sun')
//   caption, done: strings for the lab caption at start / at the key moment
import { stars, glowTex, label, fbm3, rng, fmt, clamp } from './util.js';

const TAU = Math.PI * 2;

/* ---------------- shared GLSL noise ---------------- */
const NOISE = `
float hash(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for(int i = 0; i < 5; i++){ s += a*noise(p); p *= 2.03; a *= .5; } return s; }
`;

/* blackbody colour (Tanner Helland approximation), returns linear THREE.Color */
function kelvinColor(THREE, T, out) {
  const t = T / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708 * Math.log(t) - 161.1196; } else { r = 329.699 * Math.pow(t - 60, -0.1332); g = 288.122 * Math.pow(t - 60, -0.0755); }
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177 * Math.log(t - 10) - 305.0448;
  return out.setRGB(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255, THREE.SRGBColorSpace);
}

function makeSun(THREE, r) {
  const uni = { uTime: { value: 0 }, uHot: { value: new THREE.Color(1, .82, .45) }, uCool: { value: new THREE.Color(.85, .22, .02) }, uGain: { value: 1.7 }, uScale: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: NOISE + `uniform float uTime; uniform vec3 uHot; uniform vec3 uCool; uniform float uGain; uniform float uScale; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){ vec3 p = normalize(vP) * uScale;
        float big = fbm(p*2.1 + vec3(0., uTime*.035, uTime*.02));
        float cells = 1. - abs(noise(p*10. + vec3(uTime*.13, 0., -uTime*.09) + big*1.8)*2. - 1.);
        cells = pow(cells, 2.6);
        float fine = noise(p*31. - uTime*.3);
        float heat = clamp(.62*big + .42*cells + .18*fine - .12, 0., 1.);
        float mu = max(dot(vN, vV), 0.);
        vec3 col = mix(uCool, uHot, smoothstep(.15, .85, heat));
        col *= (.38 + .62*pow(mu, .5)) * uGain;
        col += uHot * pow(1. - mu, 2.2) * .45 * uGain;
        gl_FragColor = vec4(col, 1.); }`,
  });
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat); g.add(mesh);
  const cor = (s, o) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffc070, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.setScalar(s); g.add(sp); return sp; };
  const c1 = cor(2.8, .8), c2 = cor(5.5, .2);
  g.scale.setScalar(r);
  return { group: g, mesh, uni, coronas: [c1, c2], setColor(hot, cool) { uni.uHot.value.copy(hot); uni.uCool.value.copy(cool); c1.material.color.copy(hot); c2.material.color.copy(cool).lerp(hot, .4); } };
}

/* procedural planet textures */
function planetTex(THREE, kind, seed = 1) {
  const W = 192, H = 96, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lat = (0.5 - y / H) * Math.PI, lon = x / W * TAU, cl = Math.cos(lat);
    const px = cl * Math.cos(lon), py = Math.sin(lat), pz = cl * Math.sin(lon);
    const n = fbm3(px * 1.8 + seed, py * 1.8, pz * 1.8 - seed, 5);
    let r, gg, b;
    if (kind === 'earth') {
      if (Math.abs(lat) > 1.2 + n * .3) { r = 235; gg = 240; b = 245; }
      else if (n > 0.04) { const k = clamp((n - .04) * 4, 0, 1); r = 60 + 90 * k; gg = 105 + 30 * k; b = 50 + 30 * k; }
      else { const k = clamp(1 + n * 3, 0, 1); r = 8 + 20 * k; gg = 40 + 70 * k; b = 90 + 90 * k; }
    } else if (kind === 'venus') {
      const v = 0.5 + 0.5 * Math.sin(lat * 7 + n * 5); r = 205 + 40 * v; gg = 170 + 45 * v; b = 105 + 40 * v;
    } else {
      const cr = fbm3(px * 6 + seed, py * 6, pz * 6, 3), v = 0.5 + n * .8 - (cr > .22 ? .25 : 0);
      r = gg = b = clamp(150 * v + 40, 30, 220); r += 6;
    }
    const i = (y * W + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function planet(THREE, kind, r, seed) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.MeshStandardMaterial({ map: planetTex(THREE, kind, seed), roughness: .85, metalness: 0 }));
  if (kind === 'earth') { const atm = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 32, 24), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false })); m.add(atm); }
  return m;
}
const orbitPos = (r, a, out) => out.set(Math.cos(a) * r, 0, -Math.sin(a) * r);
function ring(THREE, r, color, opacity, seg = 256) {
  const pts = []; for (let i = 0; i <= seg; i++) pts.push(orbitPos(r, i / seg * TAU, new THREE.Vector3()));
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}
function arc(THREE, r, a0, a1, color, opacity, y = 0) {
  const pts = [], n = 64; for (let i = 0; i <= n; i++) { const v = orbitPos(r, a0 + (a1 - a0) * i / n, new THREE.Vector3()); v.y = y; pts.push(v); }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}

/* soft additive points with per-point colour + size, screen-size clamped */
function softPoints(THREE, renderer, pos, col, size, { min = 1, max = 18, opacity = 1 } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 320 * Math.min(2, renderer.getPixelRatio() || 1) }, uMin: { value: min }, uMax: { value: max }, uOpacity: { value: opacity } },
    vertexShader: 'attribute vec3 aColor; attribute float aSize; uniform float uScale; uniform float uMin; uniform float uMax; varying vec3 vC; void main(){ vC = aColor; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = clamp(aSize*uScale/-mv.z, uMin, uMax); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uOpacity; varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d); a *= a; gl_FragColor = vec4(vC, a*uOpacity); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(g, mat);
}

/* analytic trail: re-sampled every frame from a position function, so the helix stays smooth at any frame rate.
   Alpha tapers from a soft head to a long, eased tail. */
function sampledTrail(THREE, n, color, gain = 1) {
  const pos = new Float32Array(n * 3), idx = new Float32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aI', new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
  const uni = { c: { value: new THREE.Color(color).multiplyScalar(gain) }, uN: { value: 1 } };
  const line = new THREE.Line(g, new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: 'attribute float aI; uniform float uN; varying float vF; void main(){ float u = aI/max(uN, 1.); vF = smoothstep(0., .015, u + .004) * pow(1. - clamp(u, 0., 1.), 2.2); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 c; varying float vF; void main(){ gl_FragColor = vec4(c, vF); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  line.frustumCulled = false;
  return { line, n, set(count, at) { const v = new THREE.Vector3(); for (let i = 0; i < count; i++) { at(i, v); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
    uni.uN.value = count; g.setDrawRange(0, count); g.attributes.position.needsUpdate = true; } };
}

/* spiral galaxy point cloud */
function galaxy(THREE, renderer, R = 100, N = 14000) {
  const r = rng(21), pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const gauss = () => (r() + r() + r() + r() - 2) / 2;
  for (let i = 0; i < N; i++) {
    let x, y, z, cr, cg, cb;
    if (i < N * 0.18) { // bulge
      const d = Math.abs(gauss()) * 14, a = r() * TAU, u = r() * 2 - 1, s = Math.sqrt(1 - u * u);
      x = d * s * Math.cos(a); y = d * u * .55; z = d * s * Math.sin(a); cr = 1; cg = .82; cb = .58;
    } else {
      const arm = i % 4, d = 6 + Math.pow(r(), 0.75) * R, th = arm * TAU / 4 + Math.log(d) * 2.4 + gauss() * 0.28;
      const sc = gauss() * d * 0.05;
      x = Math.cos(th) * d + sc; z = Math.sin(th) * d + gauss() * d * .05; y = gauss() * 1.6 * (1.2 - d / R);
      const hii = r() < 0.04; cr = hii ? 1 : .68 + r() * .2; cg = hii ? .45 : .78 + r() * .12; cb = hii ? .6 : 1;
    }
    pos.set([x, y, z], i * 3); const b = .35 + r() * .5; col.set([cr * b, cg * b, cb * b], i * 3); size[i] = 0.6 + r() * 1.6;
  }
  return softPoints(THREE, renderer, pos, col, size, { min: 0.8, max: 3.2, opacity: 1 });
}

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode, renderer, camera } = ctx;
  const hero = mode === 'hero', lab = mode === 'lab';
  const variant = p.variant || 'orbits';
  const step = dt => ctx.reduced ? 0 : Math.max(0, dt);
  const disposers = [];
  const sky = stars(3200, 700, 3.2); scene.add(sky);
  scene.add(new THREE.AmbientLight(0x30384a, 0.35));
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), col = new THREE.Color(), col2 = new THREE.Color();
  const cap = lab ? ui.caption(p.caption || '') : { set() {} };
  const facts = lab && p.facts ? p.facts.forEach(f => ui.readout(f.label, f.value)) : null; void facts;

  let realDt = 1 / 60, lastNow = performance.now();
  const K = k => 1 - Math.pow(1 - k, realDt * 60); // frame-rate independent lerp factor
  let tick = () => {};
  if (variant === 'orbits') tick = buildOrbits();
  else if (variant === 'venus') tick = buildVenus();
  else if (variant === 'calendar') tick = buildCalendar();
  else if (variant === 'sirius') tick = buildSirius();
  else if (variant === 'giant') tick = buildGiant();
  else tick = buildSunTemp();

  /* =============================== ORBITS: all swimming =============================== */
  function buildOrbits() {
    const o = p.orbits || {}, earthDays = o.earthDays || 365.25, moonDays = o.moonDays || 27;
    const RE = 6, RM = 0.95;
    const system = new THREE.Group(); scene.add(system);
    const sun = makeSun(THREE, 1.25); system.add(sun.group);
    const light = new THREE.PointLight(0xfff0d8, 3.2, 0, 0); system.add(light);
    const earth = planet(THREE, 'earth', 0.42, 3), moon = planet(THREE, 'rock', 0.14, 9);
    scene.add(earth, moon); earth.rotation.z = 0.41;
    const eRing = ring(THREE, RE, 0xbfd8ff, .28); system.add(eRing);
    const mRing = ring(THREE, RM, 0xece6da, .25, 96); scene.add(mRing);
    const gal = galaxy(THREE, renderer); scene.add(gal);
    gal.rotation.set(1.05, 0, 0.35); gal.updateMatrixWorld();
    const GR = 62, th0 = 2.2;
    const galLocal = (th, out) => out.set(Math.cos(th) * GR, 0, Math.sin(th) * GR);
    gal.position.copy(galLocal(th0, tmp).applyEuler(gal.rotation)).negate(); gal.updateMatrixWorld();
    const center = gal.position.clone();
    const gRing = ring(THREE, GR, ctx.gold, 0, 256); gRing.geometry.rotateY(0); gal.add(gRing);
    // galactic ring uses (cos, 0, -sin); match galLocal by mirroring z
    gRing.scale.z = -1;
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffd9a0, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })); core.scale.setScalar(36); gal.add(core);
    gal.material.uniforms.uOpacity.value = hero ? .55 : .45;
    // trails sampled every 0.2 days (≈135 points per lunar loop), 280 days long
    const TSTEP = 0.2, NT = 1400, tE = sampledTrail(THREE, NT, ctx.accent, 1.1), tM = sampledTrail(THREE, NT, 0xdfe6f0, .75); scene.add(tE.line, tM.line);
    let d0 = hero ? -NT * TSTEP : 0; const resetTrails = () => { d0 = days; };
    const lSun = label('Sun', { size: .5 }), lEarth = label('Earth', { size: .42 }), lMoon = label('Moon', { size: .34 });
    const lGal = label(`Galactic centre · ${o.galaxyLy || '26,000 light-years'} from the Sun`, { size: 9, color: '#f3dcae' });
    const lSunG = label(`Sun · one orbit = ${o.galaxyYears || '225 million years'}`, { size: 8, color: '#f3dcae' });
    lGal.position.copy(center).add(tmp.set(0, 16, 0)); lGal.material.opacity = 0; lSunG.material.opacity = 0;
    if (lab) scene.add(lSun, lEarth, lMoon, lGal, lSunG);
    let days = 0, speed = hero ? 9 : 14, swim = hero ? 1 : 0, wide = 0, th = th0;
    const sunPos = new THREE.Vector3(), ePos = new THREE.Vector3(), mPos = new THREE.Vector3();
    rig.radius = hero ? 30 : 23; rig.phi = hero ? 1.18 : 1.08; rig.theta = 0.5;
    if (hero) rig.autoRotate = 0.03;
    const view = { dy: hero ? 2.2 : -1.0 };
    if (lab) {
      const dayRO = ui.readout('Elapsed', '');
      ctx.__dayRO = dayRO;
      ui.toggle(`Show the Sun's own orbit`, false, on => {
        swim = on ? 1 : 0; resetTrails();
        ctx.tween(rig, { radius: on ? 36 : 23, phi: on ? 1.3 : 1.08 }, { duration: 2 });
        cap.set(on ? `The Sun is not still: it carries Earth and Moon through the Milky Way. Every body traces its own path, <b>كُلٌّ فِي فَلَكٍ يَسْبَحُونَ</b> · all swimming in an orbit.` : (p.caption || ''));
        if (on) ctx.done();
      });
      ui.toggle('Zoom out to the galaxy', false, on => {
        ctx.tween(view, { w: on ? 1 : 0 }, { duration: 3 });
        ctx.tween(rig, { radius: on ? 260 : (swim ? 36 : 23), phi: on ? 0.75 : 1.1 }, { duration: 3 });
        if (on) { if (!swim) resetTrails(); swim = 1; cap.set(`The Sun orbits the galactic centre, ${o.galaxyLy || '26,000 light-years'} away, once every <b>${o.galaxyYears || '225 million years'}</b>.`); ctx.done(); }
      });
      ui.slider('Time speed', { min: 1, max: 120, step: 1, value: speed, format: v => `${v} days / s` }, v => { speed = v; });
    }
    view.w = 0;
    return (t, dt) => {
      const sd = step(dt) * speed; days += sd;
      sun.uni.uTime.value = t;
      if (swim) th += sd * (0.72 / 365.25) / 8; // sun drifts along its galactic orbit (not to scale)
      galLocal(th, sunPos).applyMatrix4(gal.matrixWorld);
      system.position.copy(sunPos);
      const ea = days / earthDays * TAU; orbitPos(RE, ea, ePos).add(sunPos);
      const ma = days / moonDays * TAU; orbitPos(RM, ma, mPos).add(ePos);
      earth.position.copy(ePos); moon.position.copy(mPos); mRing.position.copy(ePos);
      earth.rotation.y += step(dt) * speed * 0.4;
      const showRings = 1 - swim;
      eRing.material.opacity += (showRings * .28 - eRing.material.opacity) * K(.05);
      mRing.material.opacity += (showRings * .25 - mRing.material.opacity) * K(.05);
      gRing.material.opacity += (view.w * .9 - gRing.material.opacity) * K(.05);
      gal.material.uniforms.uOpacity.value += ((hero ? .4 : .22) + view.w * .78 - gal.material.uniforms.uOpacity.value) * K(.05);
      if (swim) {
        const cnt = Math.min(NT, Math.max(0, Math.floor((days - d0) / TSTEP))), sP = tmp2, TH = (0.72 / 365.25) / 8;
        const at = (i, out, moonToo) => { const d = days - i * TSTEP; galLocal(th - (days - d) * TH, sP).applyMatrix4(gal.matrixWorld);
          orbitPos(RE, d / earthDays * TAU, out).add(sP); if (moonToo) out.add(orbitPos(RM, d / moonDays * TAU, tmp)); };
        tE.set(cnt, (i, out) => at(i, out, false)); tM.set(cnt, (i, out) => at(i, out, true));
      } else { tE.set(0, () => {}); tM.set(0, () => {}); }
      rig.target.lerpVectors(sunPos, center, view.w).y += view.dy * (1 - view.w);
      if (lab) {
        lSun.position.copy(sunPos).add(tmp.set(0, 2.0, 0)); lEarth.position.copy(ePos).add(tmp.set(0, .85, 0)); lMoon.position.copy(mPos).add(tmp.set(0, .5, 0));
        lSun.material.opacity = lEarth.material.opacity = lMoon.material.opacity = 1 - view.w;
        lGal.material.opacity = lSunG.material.opacity = view.w; lSunG.position.copy(sunPos).add(tmp.set(0, 12, 0));
        if ((t * 10 | 0) !== ctx.__lastT) { ctx.__lastT = t * 10 | 0; ctx.__dayRO.set(`${fmt(Math.floor(days / earthDays))} yr · ${fmt(days % earthDays | 0)} d · ${fmt(days / moonDays, 1)} moon orbits`); }
      }
    };
  }

  /* =============================== VENUS: morning & evening =============================== */
  function buildVenus() {
    const v = p.venus || {};
    const RE = 6, RV = 6 * 0.723, PE = 365.25, PV = 224.7;
    const sun = makeSun(THREE, 1.1); scene.add(sun.group);
    scene.add(new THREE.PointLight(0xfff0d8, 3.4, 0, 0));
    const earth = planet(THREE, 'earth', 0.42, 3), venus = planet(THREE, 'venus', 0.38, 5);
    earth.rotation.z = 0.41; scene.add(earth, venus);
    scene.add(ring(THREE, RE, 0xbfd8ff, .3), ring(THREE, RV, 0xf6dca0, .35));
    const vGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff0c0, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false })); vGlow.scale.setScalar(1.6); scene.add(vGlow);
    const sightGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    const sight = new THREE.LineSegments(sightGeo, new THREE.LineBasicMaterial({ color: ctx.accent, transparent: true, opacity: .8 }));
    scene.add(sight);
    // a true star, far away, for contrast: emits its own light
    const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xbfd6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); star.scale.setScalar(2.4); star.position.set(-16, 5, -14); scene.add(star);
    const lV = label(v.planetWord || 'kawkab · planet: reflects light', { size: .48, color: '#fde7a6' });
    const lS = label(v.starWord || 'najm · star: makes its own light', { size: .48, color: '#cfe0ff' }); lS.position.copy(star.position).add(tmp.set(0, 1.6, 0));
    const lE = label('Earth', { size: .4 });
    if (lab) scene.add(lV, lS, lE);
    const E = new THREE.Vector3(), V = new THREE.Vector3();
    const place = d => { orbitPos(RE, d / PE * TAU, E); orbitPos(RV, d / PV * TAU, V); };
    // signed angle Venus–Sun as seen from Earth (+ = east of the Sun = evening, − = west = morning)
    const elong = d => { place(d); const ls = Math.atan2(E.z, -E.x), lv = Math.atan2(-(V.z - E.z), V.x - E.x); return ((lv - ls + Math.PI) % TAU + TAU) % TAU - Math.PI; };
    // find the greatest eastern / western elongations in one cycle
    let dE = 0, dW = 0, mE = -9, mW = 9;
    for (let d = 0; d < 584; d += 0.5) { const a = elong(d); if (a > mE) { mE = a; dE = d; } if (a < mW) { mW = a; dW = d; } }
    let day = hero ? dW - 40 : dE - 120, auto = true, seenM = false, seenE = false, state = '';
    rig.radius = hero ? 19 : 15.5; rig.phi = hero ? 1.0 : 0.82; rig.theta = 0.3; rig.autoRotate = hero ? 0.03 : 0.012;
    rig.target.set(0, hero ? 1.5 : -0.8, 0);

    // "seen from Earth" inset: a small horizon view, drawn to a canvas sprite pinned to the camera
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 300; const g2 = cv.getContext('2d');
    const insetTex = new THREE.CanvasTexture(cv); insetTex.colorSpace = THREE.SRGBColorSpace;
    const inset = new THREE.Sprite(new THREE.SpriteMaterial({ map: insetTex, transparent: true, depthTest: false, depthWrite: false })); inset.renderOrder = 20;
    if (lab) { scene.add(camera); camera.add(inset); }
    let lastKey = '';
    function drawInset(a) {
      const morning = a < 0, deg = Math.abs(a) * 180 / Math.PI, glare = deg < 8;
      const key = `${morning}|${Math.round(deg * 2)}`; if (key === lastKey) return; lastKey = key;
      const W = 512, H = 300, hz = 220;
      g2.clearRect(0, 0, W, H);
      g2.save(); g2.beginPath(); g2.roundRect(4, 4, W - 8, H - 8, 26); g2.clip();
      const sk = g2.createLinearGradient(0, 0, 0, hz); sk.addColorStop(0, '#060912'); sk.addColorStop(.7, morning ? '#1b2448' : '#2a1c3a'); sk.addColorStop(1, morning ? '#c46a3a' : '#b4503a');
      g2.fillStyle = sk; g2.fillRect(0, 0, W, hz);
      const sunX = W / 2, sunY = hz + 34;
      const sg = g2.createRadialGradient(sunX, sunY, 0, sunX, sunY, 120); sg.addColorStop(0, 'rgba(255,200,120,.9)'); sg.addColorStop(1, 'rgba(255,150,80,0)'); g2.fillStyle = sg; g2.fillRect(0, 0, W, H);
      g2.fillStyle = '#05060a'; g2.beginPath(); g2.moveTo(0, hz); for (let x = 0; x <= W; x += 32) g2.lineTo(x, hz - 6 - 8 * Math.abs(Math.sin(x * .03))); g2.lineTo(W, H); g2.lineTo(0, H); g2.fill();
      // Venus: higher above the horizon the further it sits from the Sun
      const vx = sunX + (morning ? 1 : -1) * Math.min(180, deg * 3.2), vy = sunY - deg * 4.2;
      if (!glare) { const vg = g2.createRadialGradient(vx, vy, 0, vx, vy, 22); vg.addColorStop(0, 'rgba(255,250,225,1)'); vg.addColorStop(.3, 'rgba(255,240,200,.6)'); vg.addColorStop(1, 'rgba(255,240,200,0)'); g2.fillStyle = vg; g2.fillRect(vx - 24, vy - 24, 48, 48); }
      g2.fillStyle = 'rgba(236,230,218,.85)'; g2.font = '600 22px Inter, sans-serif'; g2.textAlign = 'left';
      g2.fillText('SEEN FROM EARTH', 24, 40);
      g2.font = '500 20px Inter, sans-serif'; g2.fillStyle = 'rgba(236,230,218,.7)';
      g2.fillText(glare ? 'Venus is lost in the Sun’s glare' : morning ? 'East, just before sunrise' : 'West, just after sunset', 24, 68);
      g2.fillStyle = 'rgba(236,230,218,.55)'; g2.font = '500 18px Inter, sans-serif'; g2.textAlign = 'center'; g2.fillText(morning ? 'EAST' : 'WEST', W / 2, H - 22);
      g2.restore();
      g2.strokeStyle = 'rgba(236,230,218,.25)'; g2.lineWidth = 2; g2.beginPath(); g2.roundRect(4, 4, W - 8, H - 8, 26); g2.stroke();
      insetTex.needsUpdate = true;
    }
    let stateRO, slider;
    if (lab) {
      stateRO = ui.readout('Venus', '');
      const jump = (d, html) => { auto = false; const o = { d: day }; const tgt = d + Math.round((day - d) / 583.9) * 583.9; ctx.tween(o, { d: tgt }, { duration: 2.2 }); const f = () => { day = o.d; if (Math.abs(o.d - tgt) > .01) requestAnimationFrame(f); }; f(); cap.set(html); };
      ui.button('Morning star', () => jump(dW, `West of the Sun, the planet <b>rises before sunrise</b>: the morning star. Like Abraham saw in 6:76, it rises, then sets.`));
      ui.button('Evening star', () => jump(dE, `East of the Sun, the same planet <b>sets after sunset</b>: the evening star. One body, a planet, not a star.`));
      slider = ui.slider('Time', { min: 0, max: 1168, step: 1, value: ((day % 1168) + 1168) % 1168, format: x => `day ${fmt(x)}` }, x => { auto = false; day = x; });
    }
    let fr = 0;
    return (t, dt) => {
      sun.uni.uTime.value = t;
      if (auto) day += step(dt) * (hero ? 10 : 14);
      place(day); earth.position.copy(E); venus.position.copy(V); vGlow.position.copy(V);
      earth.rotation.y += step(dt) * 2; venus.rotation.y += step(dt) * .1;
      const pa = sightGeo.attributes.position; pa.setXYZ(0, E.x, E.y, E.z); pa.setXYZ(1, V.x, V.y, V.z); pa.setXYZ(2, E.x, E.y, E.z); pa.setXYZ(3, 0, 0, 0); pa.needsUpdate = true;
      if (!lab) return;
      lV.position.copy(V).add(tmp.set(0, 1.0, 0)); lE.position.copy(E).add(tmp.set(0, .95, 0));
      const a = elong(day); place(day); const deg = Math.abs(a) * 180 / Math.PI;
      const s = deg < 8 ? 'glare' : a < 0 ? 'morning' : 'evening';
      if (s !== state) { state = s; stateRO.set(s === 'glare' ? 'beside the Sun' : s === 'morning' ? 'Morning star · rises first' : 'Evening star · sets last'); }
      if (!auto) { if (s === 'morning') seenM = true; if (s === 'evening') seenE = true; if (seenM && seenE) ctx.done(); }
      drawInset(a);
      // pin inset top-right of view
      const dist = 10, hh = Math.tan(camera.fov * Math.PI / 360) * dist, hw = hh * camera.aspect, w = hh * 0.62;
      inset.scale.set(w, w * 300 / 512, 1); inset.position.set(hw - w / 2 - hh * .06, hh - w * 300 / 512 / 2 - hh * .1, -dist);
      if (auto && ++fr % 8 === 0) slider.set(((day % 1168) + 1168) % 1168);
    };
  }

  /* =============================== CALENDAR: days, months, years =============================== */
  function buildCalendar() {
    const c = p.calendar || {};
    const solar = c.solar || { days: 365 }, hijri = c.hijri || { days: 354 }, month = c.month || { days: 29, avg: 29.5 };
    const avg = month.avg || 29.5, RE = 7, RM = 1.15, YEAR = 365.25;
    const sun = makeSun(THREE, 1.5); scene.add(sun.group);
    scene.add(new THREE.PointLight(0xfff0d8, 3.4, 0, 0));
    const earth = planet(THREE, 'earth', 0.48, 3), moon = planet(THREE, 'rock', 0.15, 9); earth.rotation.z = .41; scene.add(earth, moon);
    scene.add(ring(THREE, RE, 0xbfd8ff, .18));
    const mRing = ring(THREE, RM, 0xece6da, .25, 96); scene.add(mRing);
    // 365 day ticks around the orbit
    const N = 366, tp = new Float32Array(N * 3), tc = new Float32Array(N * 3), ts = new Float32Array(N).fill(0.16);
    for (let i = 0; i < N; i++) { orbitPos(RE, i / YEAR * TAU, tmp); tp.set([tmp.x, 0, tmp.z], i * 3); }
    const ticks = softPoints(THREE, renderer, tp, tc, ts, { min: 2.5, max: 10 }); scene.add(ticks);
    // new-moon markers
    const NM = 13, np = new Float32Array(NM * 3), nc = new Float32Array(NM * 3), ns = new Float32Array(NM).fill(0.7);
    for (let k = 0; k < NM; k++) { orbitPos(RE + 0.55, (k + 1) * avg / YEAR * TAU, tmp); np.set([tmp.x, 0, tmp.z], k * 3); }
    const moons = softPoints(THREE, renderer, np, nc, ns, { min: 5, max: 22 }); scene.add(moons);
    const gap = arc(THREE, RE, hijri.days / YEAR * TAU, solar.days / YEAR * TAU, ctx.gold, 0, 0.02); scene.add(gap);
    const gapL = label(`${solar.days - hijri.days} days`, { size: .55, color: '#f3dcae' }); orbitPos(RE + 1.2, (hijri.days + solar.days) / 2 / YEAR * TAU, gapL.position); gapL.material.opacity = 0;
    const lE = label('Earth', { size: .42 }), lM = label('Moon', { size: .32 });
    if (lab) scene.add(gapL, lE, lM);
    let day = hero ? 120 : 0, run = null, mode2 = 'solar', lastPaint = -1;
    const solarC = ctx.gold.clone(), hijriC = ctx.accent.clone(), dim = new THREE.Color(0x2a2f3a);
    function paint() {
      const n = Math.floor(day + 1e-6); if (n === lastPaint) return; lastPaint = n;
      const lit = mode2 === 'hijri' ? hijriC : solarC;
      for (let i = 0; i < N; i++) { const on = i < n && i < Math.max(solar.days, n); const k = on ? (i % 30 === 0 ? 1.4 : .9) : 1; (on ? col.copy(lit) : col.copy(dim)).multiplyScalar(on ? k * 1.3 : .6); tc.set([col.r, col.g, col.b], i * 3); ts[i] = on && i % 30 === 0 ? .3 : .16; }
      ticks.geometry.attributes.aColor.needsUpdate = true; ticks.geometry.attributes.aSize.needsUpdate = true;
      for (let k = 0; k < NM; k++) { const on = (k + 1) * avg <= day + 1e-6; (on ? col.copy(ctx.accent).multiplyScalar(1.6) : col.setRGB(.02, .02, .03)); nc.set([col.r, col.g, col.b], k * 3); }
      moons.geometry.attributes.aColor.needsUpdate = true;
    }
    rig.radius = hero ? 25 : 23; rig.phi = hero ? 0.9 : 0.66; rig.theta = 0.25; rig.autoRotate = hero ? 0.03 : 0.012;
    rig.target.set(0, hero ? 3 : -1.6, 0);
    let dayRO, monRO, slider;
    if (lab) {
      dayRO = ui.readout('Days', '0'); monRO = ui.readout(`New moons (every ${avg} d)`, '0');
      const go = (to, kind, html) => {
        mode2 = kind; lastPaint = -1; gap.material.opacity = 0; gapL.material.opacity = 0;
        const o = { d: 0 }; run = o; cap.set(html[0]);
        ctx.tween(o, { d: to }, { duration: Math.max(2.5, to / 60), ease: 'power1.inOut' }).then(() => {
          if (run !== o) return; run = null; cap.set(html[1]); ctx.done();
          if (kind === 'hijri') { ctx.tween(gap.material, { opacity: 1 }, { duration: 1 }); ctx.tween(gapL.material, { opacity: 1 }, { duration: 1 }); }
        });
      };
      ui.button(`Solar year · ${solar.days} days`, () => go(solar.days, 'solar', [`Earth sweeps once around the Sun…`, `<b>${solar.parts || ''} = ${solar.days}</b> forms of يوم · one solar year.`]));
      ui.button(`Hijri year · ${hijri.days} days`, () => go(hijri.days, 'hijri', [`Twelve lunar months…`, `<b>${hijri.parts || ''} = ${hijri.days}</b> · the Hijri year ends ${solar.days - hijri.days} days before the solar one.`]));
      ui.button(`Lunar month · ${month.days} days`, () => go(avg, 'hijri', [`The Moon laps the Earth once…`, `<b>${month.parts || ''} = ${month.days}</b> · one lunar month (average ${avg} days).`]));
      slider = ui.slider('Day', { min: 0, max: solar.days, step: 1, value: 0, format: x => fmt(x) }, x => {
        run = null; day = x;
        if (x >= solar.days && mode2 === 'solar') { cap.set(`<b>${solar.parts || ''} = ${solar.days}</b> forms of يوم · one solar year.`); ctx.done(); }
      });
    }
    let fr = 0;
    return (t, dt) => {
      sun.uni.uTime.value = t;
      if (run) day = run.d; else if (hero) { day += step(dt) * 8; if (day > solar.days + 20) { day = 0; lastPaint = -1; } }
      const ea = day / YEAR * TAU; orbitPos(RE, ea, tmp); earth.position.copy(tmp); mRing.position.copy(tmp);
      const ma = ea + Math.PI + day / avg * TAU; orbitPos(RM, ma, tmp2); moon.position.copy(tmp).add(tmp2);
      earth.rotation.y = day * TAU * .02;
      paint();
      if (lab) {
        lE.position.copy(earth.position).add(tmp.set(0, 1, 0)); lM.position.copy(moon.position).add(tmp.set(0, .5, 0));
        if (++fr % 3 === 0) { dayRO.set(fmt(Math.round(day))); monRO.set(fmt(day / avg, 2)); if (run) slider.set(Math.min(solar.days, Math.round(day))); }
      }
    };
  }

  /* =============================== SIRIUS: 8.6 light-years =============================== */
  function buildSirius() {
    const s = p.sirius || {}, LY = s.ly || 8.6, ERR = s.err || 0.04, LET = s.letters || 861, WOR = s.words || 86, U = 10; // 10 units per ly
    const dir = new THREE.Vector3(1, 0.1, -0.22).normalize();
    const sun = makeSun(THREE, 0.55); scene.add(sun.group);
    const siriusPos = dir.clone().multiplyScalar(LY * U);
    const sirius = makeSun(THREE, 0.9); sirius.group.position.copy(siriusPos); scene.add(sirius.group);
    sirius.setColor(new THREE.Color(0.85, 0.92, 1.25), new THREE.Color(0.35, 0.55, 1.0)); sirius.uni.uGain.value = 2.2; sirius.coronas[1].scale.setScalar(10);
    // letters (each 0.01 ly) and words (each 0.1 ly)
    const lp = new Float32Array(LET * 3), lc = new Float32Array(LET * 3), ls = new Float32Array(LET).fill(0.08);
    for (let i = 0; i < LET; i++) { tmp.copy(dir).multiplyScalar((i + 1) / 100 * U); lp.set([tmp.x, tmp.y, tmp.z], i * 3); }
    const letters = softPoints(THREE, renderer, lp, lc, ls, { min: 2, max: 7 }); scene.add(letters);
    const wp = new Float32Array(WOR * 3), wc = new Float32Array(WOR * 3), ws = new Float32Array(WOR).fill(0.32);
    for (let i = 0; i < WOR; i++) { tmp.copy(dir).multiplyScalar((i + 1) / 10 * U); wp.set([tmp.x, tmp.y + 0.45, tmp.z], i * 3); }
    const words = softPoints(THREE, renderer, wp, wc, ws, { min: 4.5, max: 16 }); scene.add(words);
    // measurement band 8.60 ± 0.04 ly
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, ERR * 2 * U, 64, 1, true), new THREE.MeshBasicMaterial({ color: ctx.accent, transparent: true, opacity: .14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    band.position.copy(siriusPos); band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); scene.add(band);
    const bandRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.02, 6, 96), new THREE.MeshBasicMaterial({ color: ctx.accent, transparent: true, opacity: .7 }));
    bandRing.position.copy(siriusPos); bandRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); scene.add(bandRing);
    const lSun = label('Earth · Sun', { size: .6 }); lSun.position.set(0, 1.4, 0);
    const lSir = label(s.name || 'Sirius', { size: .8, color: '#d8e6ff' }); lSir.position.copy(siriusPos).add(tmp.set(0, 2.2, 0));
    const lErr = label(`${fmt(LY, 2)} ± ${ERR} ly (Hipparcos)`, { size: .55, color: '#cfe8f5' }); lErr.position.copy(siriusPos).add(tmp.set(0, -2.0, 0));
    const labs = [lSun, lSir, lErr].map(l => [l, l.scale.clone()]);
    scene.add(lSun, lSir, lErr);
    const probe = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); probe.scale.setScalar(.9); scene.add(probe);
    let x = hero ? LY * .55 : 0, last = -1;
    const view = { w: 1 };
    const mid = dir.clone().multiplyScalar(LY * U / 2);
    rig.autoRotate = hero ? 0.012 : 0.004;
    rig.theta = 0.12; rig.phi = hero ? 1.38 : 1.34; rig.radius = hero ? 100 : 104;
    const dimL = ctx.accent.clone().multiplyScalar(.22), litL = ctx.accent.clone().multiplyScalar(1.1), dimW = ctx.gold.clone().multiplyScalar(.18), litW = ctx.gold.clone().multiplyScalar(1.3);
    function paint() {
      const n = Math.round(x * 100); if (n === last) return; last = n;
      for (let i = 0; i < LET; i++) { const c2 = i < n ? litL : dimL; lc.set([c2.r, c2.g, c2.b], i * 3); }
      for (let i = 0; i < WOR; i++) { const c2 = i < Math.floor(n / 10 + 1e-6) ? litW : dimW; wc.set([c2.r, c2.g, c2.b], i * 3); }
      letters.geometry.attributes.aColor.needsUpdate = true; words.geometry.attributes.aColor.needsUpdate = true;
    }
    let dRO, lRO, wRO, slider, run = null;
    if (lab) {
      dRO = ui.readout('Distance', '0 ly'); lRO = ui.readout('Letters', `0 / ${LET}`); wRO = ui.readout('Words', `0 / ${WOR}`);
      ui.button('Travel to Sirius', () => {
        const o = { x: 0 }; run = o; cap.set(`Each faint dot is one letter = <b>0.01 ly</b>. Each gold bead is one word = <b>0.1 ly</b>.`);
        ctx.tween(view, { w: 0 }, { duration: 1.5 }); ctx.tween(rig, { radius: 18, theta: 0.5, phi: 1.3 }, { duration: 1.5 });
        ctx.tween(o, { x: LET / 100 }, { duration: 7, ease: 'power2.inOut' }).then(() => {
          if (run !== o) return; run = null;
          ctx.tween(view, { w: 1 }, { duration: 2.5 }); ctx.tween(rig, { radius: 104, theta: 0.12, phi: 1.34 }, { duration: 2.5 });
          cap.set(`<b>${LET} letters = ${fmt(LET / 100, 2)} ly · ${WOR} words = ${fmt(WOR / 10, 1)} ly</b>. Measured: ${fmt(LY, 2)} ± ${ERR} ly.`); ctx.done();
        });
      });
      ui.toggle('Ride along', false, on => { ctx.tween(view, { w: on ? 0 : 1 }, { duration: 2 }); ctx.tween(rig, on ? { radius: 18, theta: 0.5, phi: 1.3 } : { radius: 104, theta: 0.12, phi: 1.34 }, { duration: 2 }); });
      slider = ui.slider('Distance from Earth', { min: 0, max: LET / 100, step: 0.01, value: 0, format: v => `${fmt(v, 2)} ly` }, v => {
        run = null; x = v;
        if (v >= LET / 100 - 1e-6) { cap.set(`<b>${LET} letters = ${fmt(LET / 100, 2)} ly · ${WOR} words = ${fmt(WOR / 10, 1)} ly</b>. Measured: ${fmt(LY, 2)} ± ${ERR} ly.`); ctx.done(); }
      });
    }
    let fr = 0;
    return (t, dt) => {
      sun.uni.uTime.value = t; sirius.uni.uTime.value = t * 1.3;
      if (run) x = run.x; else if (hero) { x += step(dt) * .25; if (x > LET / 100) x = 0; }
      paint();
      probe.position.copy(dir).multiplyScalar(x * U);
      rig.target.lerpVectors(probe.position, mid, view.w); rig.target.y += -1.2 * (1 - view.w) + (hero ? 10 : -6) * view.w;
      for (const [l, s0] of labs) l.scale.copy(s0).multiplyScalar(1 + 4 * view.w);
      bandRing.scale.setScalar(1 + .04 * Math.sin(t * 2));
      if (lab && ++fr % 3 === 0) { dRO.set(`${fmt(x, 2)} ly`); lRO.set(`${fmt(Math.min(LET, Math.round(x * 100)))} / ${LET}`); wRO.set(`${fmt(Math.min(WOR, Math.floor(x * 10 + 1e-6)))} / ${WOR}`); if (run) slider.set(x); }
    };
  }

  /* =============================== RED GIANT: the Sun swells =============================== */
  function buildGiant() {
    const gp = p.giant || {}, START = gp.startGyr ?? 5, ENG = gp.engulfGyr ?? 7.5, FACT = gp.factor ?? 200, TODAY = gp.todayMkm ?? 1.4, GIANT = gp.giantMkm ?? 280, EARTH = gp.earthMkm ?? 150;
    const END = 8, U = 10; // 1 unit = 10 million km
    const k = Math.log((EARTH - TODAY / 2) / (GIANT - TODAY / 2)) / Math.log((ENG - START) / (END - START));
    const reachAt = t => t <= START ? TODAY / 2 : TODAY / 2 + (GIANT - TODAY / 2) * Math.pow((t - START) / (END - START), k);
    const sun = makeSun(THREE, 1); scene.add(sun.group);
    scene.add(new THREE.PointLight(0xfff0d8, 3.4, 0, 0));
    const bodies = [
      { name: 'Mercury', r: 5.8, R: .22, kind: 'rock', P: 88, seed: 2 },
      { name: 'Venus', r: 10.8, R: .32, kind: 'venus', P: 225, seed: 5 },
      { name: 'Earth', r: EARTH / U, R: .38, kind: 'earth', P: 365, seed: 3 },
    ].map(b => { const m = planet(THREE, b.kind, b.R, b.seed); scene.add(m); const rl = ring(THREE, b.r, b.name === 'Earth' ? 0x7fc4ff : 0xbfc6d4, b.name === 'Earth' ? .5 : .25); scene.add(rl);
      const lb = label(b.name, { size: .9 }); if (lab) scene.add(lb); return { ...b, m, rl, lb, a: rng(b.seed * 7)() * TAU, gone: false }; });
    const moon = planet(THREE, 'rock', .12, 9); scene.add(moon);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffe0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); scene.add(flash);
    const yellowHot = new THREE.Color(1, .82, .45), yellowCool = new THREE.Color(.85, .22, .02), redHot = new THREE.Color(1, .28, .06), redCool = new THREE.Color(.22, .015, .005);
    let T = hero ? 7.2 : 0, run = null, rad = 1;
    rig.radius = hero ? 64 : 52; rig.phi = hero ? 1.12 : 0.95; rig.theta = .4; rig.autoRotate = hero ? .02 : .01;
    let tRO, sRO, rRO, slider, earthGone = false;
    if (lab) {
      tRO = ui.readout('Sun', '1× today'); rRO = ui.readout('Surface reaches', ''); sRO = ui.readout('Swallowed', 'none');
      ui.button('Swell to a red giant', () => { const o = { t: T < END - .01 ? Math.max(T, START - .3) : START - .3 }; run = o; ctx.tween(o, { t: END }, { duration: 6, ease: 'power1.inOut' }).then(() => { if (run === o) run = null; }); });
      slider = ui.slider('Billion years from now', { min: 0, max: END, step: 0.01, value: T, format: v => `${fmt(v, 2)} bn` }, v => { run = null; T = v; });
    }
    let fr = 0;
    return (t, dt) => {
      if (run) T = run.t;
      const reach = reachAt(T), sz = 1 + (FACT - 1) * (reach - TODAY / 2) / (GIANT - TODAY / 2);
      const r = Math.max(0.9, reach / U * 1.0); rad += (r - rad) * K(.2);
      sun.group.scale.setScalar(rad);
      const g = clamp((reach - 2) / 60, 0, 1);
      col.copy(yellowHot).lerp(redHot, g); col2.copy(yellowCool).lerp(redCool, g); sun.setColor(col, col2);
      sun.uni.uGain.value = 1.7 - g * 0.75; sun.uni.uTime.value = t * (1 - g * .6);
      sun.coronas[1].material.opacity = .28 - g * .12;
      const desired = (hero ? 64 : 52) + Math.max(0, rad - 6) * 3.6;
      rig.radius += (desired - rig.radius) * K(.04);
      rig.target.set(0, hero ? Math.max(4, rad * .35) : -2 - rad * .12, 0);
      const swallowed = [];
      for (const b of bodies) {
        b.a += step(dt) * 40 / b.P; orbitPos(b.r, b.a, b.m.position);
        const inside = rad >= b.r;
        if (inside && !b.gone) { b.gone = true; flash.position.copy(b.m.position); flash.material.opacity = 1; flash.scale.setScalar(6); ctx.tween(flash.material, { opacity: 0 }, { duration: 1.6 }); ctx.tween(flash.scale, { x: 14, y: 14 }, { duration: 1.6 }); }
        if (!inside) b.gone = false;
        b.m.visible = !inside; b.rl.material.depthTest = !inside; b.rl.material.opacity = inside ? (b.name === 'Earth' ? .55 : .2) : (b.name === 'Earth' ? .5 : .25); b.rl.renderOrder = inside ? 5 : 0;
        if (inside) swallowed.push(b.name);
        b.lb.position.copy(b.m.position).add(tmp.set(0, 1.4, 0)); b.lb.material.opacity = inside ? .35 : 1;
        b.m.rotation.y += step(dt) * .3;
      }
      const E = bodies[2]; tmp.set(Math.cos(t * 1.2) * 1.0, 0, Math.sin(t * 1.2) * 1.0); moon.position.copy(E.m.position).add(tmp); moon.visible = E.m.visible;
      if (lab && ++fr % 3 === 0) {
        tRO.set(`${fmt(sz, 0)}× today`); rRO.set(`${fmt(reach, reach < 10 ? 1 : 0)} million km`);
        sRO.set(swallowed.length ? swallowed.join(', ') + (E.m.visible ? '' : ' + Moon') : 'none');
        if (run) slider.set(T);
        const nowGone = !E.m.visible;
        if (nowGone && !earthGone) { cap.set(p.done || `Earth's orbit (${EARTH} million km) is inside the Sun. Sun and Moon, <b>joined together</b> (75:9).`); ctx.done(); }
        if (!nowGone && earthGone) cap.set(p.caption || '');
        earthGone = nowGone;
      }
    };
  }

  /* =============================== SUN: 5,778 =============================== */
  function buildSunTemp() {
    const sp = p.sun || {}, K = sp.kelvin || 5778;
    const R = 3;
    const sun = makeSun(THREE, R); scene.add(sun.group);
    // prominence arcs: particles streaming along magnetic loops
    const NA = 16, PER = 160, NP = NA * PER, rr = rng(5);
    const arcs = []; for (let i = 0; i < NA; i++) { const a = new THREE.Vector3(rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1).normalize(); const t2 = new THREE.Vector3(rr() - .5, rr() - .5, rr() - .5).cross(a).normalize(); const b = a.clone().applyAxisAngle(t2, .18 + rr() * .25); arcs.push({ a, b, h: .18 + rr() * .4 }); }
    const ppos = new Float32Array(NP * 3), pcol = new Float32Array(NP * 3), psz = new Float32Array(NP), pS = new Float32Array(NP), pV = new Float32Array(NP);
    for (let i = 0; i < NP; i++) { pS[i] = rr(); pV[i] = .08 + rr() * .15; psz[i] = .05 + rr() * .07; }
    const prom = softPoints(THREE, renderer, ppos, pcol, psz, { min: 1, max: 10 }); scene.add(prom);
    const q = new THREE.Vector3();
    // surah ring: 114 segments, the span 2 → 91 lights up as the count runs
    const seg = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.32, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9 }), 114);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), RR = R * 1.42;
    for (let i = 0; i < 114; i++) { const a = Math.PI / 2 - (i + .5) / 114 * TAU; qq.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2); m4.compose(tmp.set(Math.cos(a) * RR, Math.sin(a) * RR, 0), qq, sc); seg.setMatrixAt(i, m4); seg.setColorAt(i, col.setRGB(.02, .02, .025)); }
    const ringG = new THREE.Group(); ringG.add(seg); scene.add(ringG); ringG.rotation.x = -0.25;
    const lA = label(sp.from || '2:258', { size: .45, color: '#f3dcae' }), lB = label(sp.to || '91:1', { size: .45, color: '#f3dcae' });
    const ang = i => Math.PI / 2 - (i + .5) / 114 * TAU;
    lA.position.set(Math.cos(ang(1)) * (RR + .7), Math.sin(ang(1)) * (RR + .7), 0); lB.position.set(Math.cos(ang(90)) * (RR + .7), Math.sin(ang(90)) * (RR + .7), 0);
    if (lab) ringG.add(lA, lB);
    let count = hero ? K : 0, run = null, last = -1;
    rig.radius = hero ? 14 : 15.5; rig.phi = hero ? 1.42 : 1.48; rig.theta = 0; rig.autoRotate = hero ? .02 : 0.008;
    rig.target.set(0, hero ? 2.4 : -0.9, 0);
    if (hero) ringG.visible = false;
    const lit = ctx.gold.clone().multiplyScalar(1.6), hotC = new THREE.Color(), coolC = new THREE.Color();
    function apply() {
      const T = Math.max(1600, count), f0 = count / K;
      kelvinColor(THREE, T, hotC); kelvinColor(THREE, T * .62, coolC); coolC.multiplyScalar(.12 + .5 * f0);
      sun.setColor(hotC.clone().multiplyScalar(1.05), coolC);
      sun.uni.uGain.value = 0.55 + 1.25 * Math.pow(f0, 1.3);
      sun.coronas[0].material.opacity = .2 + .65 * count / K; sun.coronas[1].material.opacity = .05 + .25 * count / K;
      const n = Math.round(count / K * 89); // surah 2 → surah 91
      if (n !== last) { last = n; for (let i = 0; i < 114; i++) { const on = i >= 1 && i <= 1 + n; seg.setColorAt(i, on ? col.copy(lit) : (i === 0 || i > 90) ? col.setRGB(.012, .012, .016) : col.setRGB(.05, .045, .04)); } seg.instanceColor.needsUpdate = true; }
    }
    let cRO, kRO, slider;
    if (lab) {
      cRO = ui.readout(`Verses ${sp.from || '2:258'} → ${sp.to || '91:1'}`, '0'); kRO = ui.readout('Sun', '');
      ui.button(`Count the verses`, () => {
        const o = { c: 0 }; run = o; cap.set(`Counting every verse after the first الشمس (${sp.from || '2:258'})…`);
        ctx.tween(rig, { radius: 12 }, { duration: 7 });
        ctx.tween(o, { c: K }, { duration: 7, ease: 'power2.inOut' }).then(() => { if (run !== o) return; run = null; cap.set(p.done || `<b>${fmt(K)} verses = ${fmt(K)} K</b>, the Sun's effective surface temperature.`); ctx.done(); ctx.tween(rig, { radius: 15.5 }, { duration: 3 }); });
      });
      slider = ui.slider('Verses counted', { min: 0, max: K, step: 1, value: 0, format: v => fmt(v) }, v => { run = null; count = v; if (v >= K) ctx.done(); });
    }
    let fr = 0;
    return (t, dt) => {
      if (run) count = run.c;
      apply();
      sun.uni.uTime.value = t; sun.mesh.rotation.y = t * .02;
      const heat = count / K;
      for (let i = 0; i < NP; i++) {
        const A = arcs[i % NA]; pS[i] = (pS[i] + step(dt) * pV[i]) % 1; const s2 = pS[i];
        q.copy(A.a).lerp(A.b, s2).normalize().multiplyScalar(1 + A.h * Math.sin(Math.PI * s2) * (0.6 + 0.4 * Math.sin(t * .3 + i % NA)));
        ppos[i * 3] = q.x * R; ppos[i * 3 + 1] = q.y * R; ppos[i * 3 + 2] = q.z * R;
        const f = Math.sin(Math.PI * s2) * heat; pcol[i * 3] = hotC.r * f; pcol[i * 3 + 1] = hotC.g * f * .55; pcol[i * 3 + 2] = hotC.b * f * .25;
      }
      prom.geometry.attributes.position.needsUpdate = true; prom.geometry.attributes.aColor.needsUpdate = true;
      prom.rotation.y = sun.mesh.rotation.y;
      if (lab && ++fr % 3 === 0) { cRO.set(fmt(Math.round(count))); kRO.set(`${fmt(Math.round(count))} K`); if (run) slider.set(Math.round(count)); }
    };
  }

  return {
    update(t, dt) { const now = performance.now(); realDt = Math.min(0.5, (now - lastNow) / 1000); lastNow = now; tick(t, dt); sky.rotation.y = t * 0.002; },
    dispose() { disposers.forEach(f => f()); scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); } }); if (camera.parent === scene) scene.remove(camera); },
  };
}
