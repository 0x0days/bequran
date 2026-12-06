// SKY-LAYERS — Earth's atmosphere as a place you fly up through.
// params:
//   variant: 'climb' | 'karman' | 'storm'
//   climb:  { layers: [{ alt (m), mbar (number), value (display), label, note, color }], summit: 8849, summitLabel,
//             deathZone: 8000 }                     — a mountain under stacked pressure bands, a climber you raise
//   karman: { line: 100, iss: 400 }                   — curved Earth limb, wind streams below the Kármán line, ISS above
//   storm:  { items: [{ label, value, note }], odds }  — a storm cell; each strike you trigger reveals one "13"
//   caption, done: lab caption at start / at the key moment
import { stars, glowTex, label, fbm3, rng, fmt, clamp, atmosphere } from './util.js';

const TAU = Math.PI * 2;

function softPoints(THREE, renderer, pos, col, size, { min = 1, max = 18, opacity = 1, blending } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 320 * Math.min(2, renderer.getPixelRatio() || 1) }, uMin: { value: min }, uMax: { value: max }, uOpacity: { value: opacity } },
    vertexShader: 'attribute vec3 aColor; attribute float aSize; uniform float uScale; uniform float uMin; uniform float uMax; varying vec3 vC; void main(){ vC = aColor; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = clamp(aSize*uScale/-mv.z, uMin, uMax); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uOpacity; varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d); a *= a; gl_FragColor = vec4(vC, a*uOpacity); }',
    transparent: true, depthWrite: false, blending: blending ?? THREE.AdditiveBlending,
  });
  return new THREE.Points(g, mat);
}

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode, renderer } = ctx;
  const hero = mode === 'hero', lab = mode === 'lab';
  const variant = p.variant || 'climb';
  const tmp = new THREE.Vector3(), col = new THREE.Color();
  const cap = lab ? ui.caption(p.caption || '') : { set() {} };
  let realDt = 1 / 60, lastNow = performance.now();
  const K = k => 1 - Math.pow(1 - k, realDt * 60);
  const step = dt => ctx.reduced ? 0 : dt;
  const sky = stars(2600, 400, 2); scene.add(sky);
  // camera shake: decaying offset on the orbit target, removed before each tick so scene code never sees it
  const shakeOff = new THREE.Vector3(); let shakeAmp = 0;
  const shake = a => { if (!ctx.reduced) shakeAmp = Math.max(shakeAmp, a); };

  const tick = variant === 'karman' ? buildKarman() : variant === 'storm' ? buildStorm() : buildClimb();

  /* =============================== CLIMB: pressure falls, chest tightens =============================== */
  function buildClimb() {
    const c = p.climb || {};
    const layers = c.layers || [{ alt: 0, mbar: 1013, value: '1,013 mbar', label: 'Sea level', color: '#22c55e' }];
    const SUMMIT = c.summit || 8849, DZ = c.deathZone || 8000, U = 1000; // 1 unit = 1,000 m
    const pressure = h => { // piecewise log-linear through the lesson's points
      for (let i = 1; i < layers.length; i++) if (h <= layers[i].alt) { const a = layers[i - 1], b = layers[i], f = (h - a.alt) / (b.alt - a.alt); return a.mbar * Math.pow(b.mbar / a.mbar, f); }
      const a = layers[layers.length - 2], b = layers[layers.length - 1]; return b.mbar * Math.pow(b.mbar / a.mbar, (h - b.alt) / (b.alt - a.alt));
    };
    scene.add(new THREE.AmbientLight(0x3a4560, 0.7));
    const sunL = new THREE.DirectionalLight(0xffe2c0, 2.6); sunL.position.set(-12, 9, 8); scene.add(sunL);
    const rimL = new THREE.DirectionalLight(0x6f8cff, 0.35); rimL.position.set(10, 4, -10); scene.add(rimL);

    // mountain massif: ridged multifractal peaks, normalised so the highest point is exactly SUMMIT
    const ridge = (x, z, o) => { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { const n = 1 - Math.abs(fbm3(x * f + i * 3.1, z * f - i * 1.7, 2.3 + i, 2) * 2.2); s += a * n * n; f *= 2.1; a *= .5; } return s; };
    const raw = (x, z) => { const d = Math.hypot(x, z), e = Math.exp(-Math.pow(d / 5.2, 1.35)), e2 = Math.exp(-Math.pow(d / 13, 2));
      return 9 * e * (.62 + .5 * ridge(x * .16, z * .16, 4)) + 4.2 * e2 * ridge(x * .1 + 5, z * .1, 4) + .5 * fbm3(x * .15, z * .15, 8, 3) + .3; };
    const SEG = 200, SZ = 48, geo = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG); geo.rotateX(-Math.PI / 2);
    const pa = geo.attributes.position, cols = new Float32Array(pa.count * 3);
    let hmax = 0, sx = 0, sz = 0;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i), h = raw(x, z) * Math.max(0, 1 - Math.pow(Math.hypot(x, z) / 24, 6)); pa.setY(i, h); if (h > hmax) { hmax = h; sx = x; sz = z; } }
    const kH = SUMMIT / U / hmax;
    const rock = new THREE.Color('#5a5049'), rockD = new THREE.Color('#2b2724'), snow = new THREE.Color('#dfe7f1'), base = new THREE.Color('#2a3326');
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i), h = pa.getY(i) * kH, d = Math.hypot(x, z); pa.setY(i, h);
      const n = fbm3(x * .9, h * .9, z * .9, 3);
      if (h > 4.6 + n * 2) col.copy(snow).multiplyScalar(.85 + n * .3); else if (h < 1 + n) col.copy(base).lerp(rockD, clamp(h, 0, 1)); else col.copy(rockD).lerp(rock, clamp(.5 + n * 2.2, 0, 1));
      col.multiplyScalar(1 - clamp((d - 13) / 10, 0, 1) * .92);
      cols.set([col.r, col.g, col.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
    const hAt = (x, z) => { // bilinear sample of the built mesh
      const fx = (x + SZ / 2) / SZ * SEG, fz = (z + SZ / 2) / SZ * SEG, ix = clamp(Math.floor(fx), 0, SEG - 1), iz = clamp(Math.floor(fz), 0, SEG - 1), u = fx - ix, w = fz - iz;
      const g = (a, b) => pa.getY(b * (SEG + 1) + a);
      return (g(ix, iz) * (1 - u) + g(ix + 1, iz) * u) * (1 - w) + (g(ix, iz + 1) * (1 - u) + g(ix + 1, iz + 1) * u) * w; };
    const mtn = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, flatShading: true }));
    scene.add(mtn);

    // pressure bands: a glowing ring + faint curtain per level, labels kept on the camera's right
    const R = 11.5;
    const bands = layers.filter(l => l.alt > 0).map(l => {
      const y = l.alt / U, g = new THREE.Group(); g.position.y = y; scene.add(g);
      const cc = new THREE.Color(l.color), dz = l.alt >= DZ;
      const plate = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshBasicMaterial({ color: cc, transparent: true, opacity: dz ? .05 : .022, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      plate.rotation.x = -Math.PI / 2; g.add(plate);
      const edge = new THREE.Mesh(new THREE.TorusGeometry(R, dz ? .05 : .03, 6, 160), new THREE.MeshBasicMaterial({ color: cc.clone().multiplyScalar(dz ? 1.5 : .9), transparent: true, opacity: .9 }));
      edge.rotation.x = Math.PI / 2; g.add(edge);
      const lb = label(`${l.label}  ·  ${l.value}`, { size: .62, color: l.color, bg: 'rgba(7,8,12,.66)' }); lb.center.set(1, .5);
      if (lab) scene.add(lb);
      return { g, l, lb, y, edge, plate, pulse: 0, base: plate.material.opacity, crossed: false };
    });
    // death zone volume above DZ
    const dzMat = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color('#ef4444') }, t: { value: 0 } },
      vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float t; varying float vY; void main(){ float a = (1. - smoothstep(-1.5, 1.5, vY)) * .1 * (.8 + .2*sin(t*2.)); gl_FragColor = vec4(c, a); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const dzBase = dzMat.uniforms.c.value.clone();
    const dzVol = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 3, 96, 1, true), dzMat); dzVol.position.y = DZ / U + 1.5; scene.add(dzVol);

    // air: particle density follows pressure
    const NA = 7000, r = rng(4), ap = new Float32Array(NA * 3), ac = new Float32Array(NA * 3), as = new Float32Array(NA);
    let k = 0; while (k < NA) { const y = r() * 11.5, rr = Math.sqrt(r()) * R, a = r() * TAU; if (r() > pressure(y * U) / layers[0].mbar) continue; const x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (y < hAt(x, z)) continue; ap.set([x, y, z], k * 3); const b = .2 + r() * .22; ac.set([b * .6, b * .8, b], k * 3); as[k] = .05 + r() * .06; k++; }
    const air = softPoints(THREE, renderer, ap, ac, as, { min: 1, max: 4 }); scene.add(air);

    // climber + breathing ring, on a route that climbs to the true summit
    const climber = new THREE.Group(); scene.add(climber);
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); dot.scale.setScalar(1.3); climber.add(dot);
    const core = new THREE.Mesh(new THREE.SphereGeometry(.13, 16, 12), new THREE.MeshBasicMaterial({ color: ctx.gold.clone().multiplyScalar(2) })); climber.add(core);
    const lung = new THREE.Mesh(new THREE.TorusGeometry(1, .04, 8, 96), new THREE.MeshBasicMaterial({ color: ctx.accent, transparent: true, opacity: .95 })); lung.rotation.x = Math.PI / 2; climber.add(lung);
    const az = 0.7, route = [];
    for (let i = 0; i <= 260; i++) { const s = 1 - i / 260, rx = sx + Math.cos(az + s * 1.1) * s * 17, rz = sz + Math.sin(az + s * 1.1) * s * 17; route.push(new THREE.Vector3(rx, hAt(rx, rz), rz)); }
    route[route.length - 1].set(sx, SUMMIT / U, sz);
    let mx = 0; const routeMax = route.map(v => (mx = Math.max(mx, v.y)));
    const place = h => { const y = h / U; let i = routeMax.findIndex(v => v >= y); if (i < 0) i = route.length - 1; climber.position.set(route[i].x, Math.max(y, route[i].y) + .2, route[i].z); };
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(route.map(v => v.clone().setY(v.y + .07))), new THREE.LineDashedMaterial({ color: ctx.gold, transparent: true, opacity: .55, dashSize: .25, gapSize: .2 })).computeLineDistances());
    const sumL = label(c.summitLabel || `Everest summit · ${fmt(SUMMIT)} m`, { size: .55, color: '#f3dcae' }); sumL.position.set(sx, SUMMIT / U + 1.1, sz); if (lab) scene.add(sumL);

    let alt = hero ? SUMMIT * .55 : 0, run = null, zone = -1, breath = 0, dzBoost = 0;
    rig.radius = hero ? 33 : 30; rig.phi = hero ? 1.3 : 1.26; rig.theta = 0.9; rig.autoRotate = hero ? .03 : .015;
    rig.target.set(0, hero ? 7.8 : 4.2, 0);
    let aRO, pRO, bRO, slider;
    if (lab) {
      aRO = ui.readout('Altitude', '0 m'); pRO = ui.readout('Pressure', ''); bRO = ui.readout('Breathing', '');
      ui.button(`Ascend to ${fmt(SUMMIT)} m`, () => { const o = { a: alt >= SUMMIT - 1 ? 0 : alt }; run = o; ctx.tween(o, { a: SUMMIT }, { duration: 6, ease: 'power1.inOut' }).then(() => { if (run === o) run = null; });
        // camera: tighten in and spiral round the massif with the climber, then open up at the summit
        ctx.tween(rig, { radius: 21, phi: 1.36, theta: rig.theta + 1.1 }, { duration: 4.2, ease: 'power2.inOut' }).then(() => ctx.tween(rig, { radius: 27, phi: 1.2 }, { duration: 2.2, ease: 'power2.out' })); });
      slider = ui.slider('Altitude', { min: 0, max: SUMMIT, step: 1, value: alt, format: v => `${fmt(v)} m` }, v => { run = null; alt = v; });
    }
    let fr = 0;
    return (t, dt) => {
      if (run) alt = run.a; else if (hero) alt = SUMMIT * (.55 + .4 * Math.sin(t * .12));
      place(alt);
      const P = pressure(alt), f = P / layers[0].mbar;
      breath += realDt * (0.8 + 2.6 * (1 - f) * 1.6);
      lung.scale.setScalar(.35 + .75 * f * (1 + .12 * Math.sin(breath * TAU)));
      lung.material.color.copy(ctx.accent).lerp(col.set('#ef4444'), clamp((1 - f) * 1.7 - .4, 0, 1));
      air.rotation.y += step(dt) * .02;
      dzMat.uniforms.t.value = t;
      const rx = Math.cos(rig.theta), rz = -Math.sin(rig.theta);
      for (const b of bands) { // crossing a pressure level: the ring flares and a ripple runs out across it
        const isUp = alt / U >= b.y; if (isUp !== b.crossed) { b.crossed = isUp; if (isUp && lab) { b.pulse = 1; if (b.l.alt >= DZ) shake(.12); } }
        b.pulse = Math.max(0, b.pulse - realDt * .9); const e = b.pulse;
        b.edge.scale.setScalar(1 + (1 - e) * e * .25); b.edge.material.opacity = .9 * (1 - e * .2) + e * .1; b.edge.material.color.copy(col.set(b.l.color)).multiplyScalar((b.l.alt >= DZ ? 1.5 : .9) + e * 1.4);
        b.plate.material.opacity = b.base + e * e * .05; }
      dzMat.uniforms.c.value.copy(dzBase).multiplyScalar(1 + dzBoost * 3);
      dzBoost = Math.max(0, dzBoost - realDt * .5);
      for (const b of bands) { b.lb.position.set(rx * (R - .3), b.y + .5, rz * (R - .3)); b.lb.material.opacity = 1 - clamp((Math.abs(b.l.alt - alt) / U - 2.5), 0, .45); }
      // camera rises with the climber
      const ty = (hero ? 7.8 : 3.4) + (hero ? 0 : alt / U * .55);
      rig.target.y += (ty - rig.target.y) * K(.06);
      if (!lab) return;
      let z = 0; for (let i = 0; i < layers.length; i++) if (alt >= layers[i].alt) z = i;
      if (z !== zone) { zone = z; const L = layers[z]; bRO.set(L.note || L.label); if (z > 0 || run) cap.set(`<b>${L.label}</b>: ${L.value}. ${L.note || ''}`); if (L.alt >= DZ) { cap.set(p.done || `<b>Death Zone</b>: below ${L.value}. ${L.note || ''}`); dzBoost = 1; ctx.done(); } }
      if (++fr % 3 === 0) { aRO.set(`${fmt(alt)} m`); const exact = layers.find(l => Math.abs(l.alt - alt) < 30); pRO.set(exact ? exact.value : alt > DZ ? `< ${fmt(layers[layers.length - 1].mbar)} mbar` : `≈ ${fmt(P)} mbar`); if (run) slider.set(Math.round(alt)); }
    };
  }

  /* =============================== KARMAN: wind has a ceiling =============================== */
  function buildKarman() {
    const kp = p.karman || {}, LINE = kp.line || 100, ISS = kp.iss || 400, U = 10; // 1 unit = 10 km (vertical)
    const RE = 140, top = LINE / U, issH = ISS / U;
    const center = new THREE.Vector3(0, -RE, 0);
    scene.add(new THREE.AmbientLight(0x404a66, .5));
    const sunL = new THREE.DirectionalLight(0xfff0dc, 2.6); sunL.position.set(-60, 30, 50); scene.add(sunL);
    // Earth
    const eg = new THREE.IcosahedronGeometry(RE, 48), ep = eg.attributes.position, ec = new Float32Array(ep.count * 3), v = new THREE.Vector3();
    const deep = new THREE.Color('#06244a'), shallow = new THREE.Color('#0f5f9c'), land = new THREE.Color('#3d5b33'), dry = new THREE.Color('#8a7650'), ice = new THREE.Color('#e9eef4');
    for (let i = 0; i < ep.count; i++) { v.fromBufferAttribute(ep, i).normalize(); const n = fbm3(v.x * 3 + 5, v.y * 3, v.z * 3, 6);
      if (Math.abs(v.z) > .93) col.copy(ice); else if (n > .05) col.copy(land).lerp(dry, clamp((n - .05) * 5, 0, 1)); else col.copy(deep).lerp(shallow, clamp(1 + n * 4, 0, 1));
      ec.set([col.r, col.g, col.b], i * 3); }
    eg.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    const earth = new THREE.Mesh(eg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 })); earth.position.copy(center); scene.add(earth);
    // air shell (below the line) + limb glow
    const airShell = new THREE.Mesh(new THREE.SphereGeometry(RE + top, 128, 64), new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color('#4aa8ff') } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.-abs(dot(vN,vV)), 2.); gl_FragColor = vec4(c*(.18 + 1.1*f), .15 + .6*f); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    airShell.position.copy(center); scene.add(airShell);
    const glow = atmosphere(RE + top * 1.6, '#3f8cff', 4, 1.1); glow.position.copy(center); scene.add(glow);
    // Kármán line and ISS orbit rings in the view plane
    const kRing = new THREE.Mesh(new THREE.TorusGeometry(RE + top, .09, 6, 512), new THREE.MeshBasicMaterial({ color: ctx.accent.clone().multiplyScalar(1.5) })); kRing.position.copy(center); scene.add(kRing);
    const iRing = new THREE.Mesh(new THREE.TorusGeometry(RE + issH, .05, 6, 512), new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: .45 })); iRing.position.copy(center); scene.add(iRing);
    const kL = label(kp.lineLabel || `Kármán line · ${LINE} km`, { size: 2.2, color: '#9ff3e6', bg: 'rgba(7,8,12,.55)' }); kL.position.set(-17, top + 2.2, 0);
    const iL = label(kp.issLabel || `ISS · ~${ISS} km · silence`, { size: 2.2, color: '#cbd5e1', bg: 'rgba(7,8,12,.55)' });
    if (lab) scene.add(kL, iL);
    // ISS: truss + panels
    const iss = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: .6, roughness: .35 }), panel = new THREE.MeshStandardMaterial({ color: 0x24385e, metalness: .4, roughness: .3, emissive: 0x0b1430 });
    iss.add(new THREE.Mesh(new THREE.BoxGeometry(3.4, .14, .14), metal));
    for (const sx of [-1.4, -.8, .8, 1.4]) for (const sz of [-1, 1]) { const pn = new THREE.Mesh(new THREE.BoxGeometry(.5, .02, 1.3), panel); pn.position.set(sx, 0, sz * .78); iss.add(pn); }
    const mod = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, 1.4, 12), metal); mod.rotation.x = Math.PI / 2; iss.add(mod);
    iss.scale.setScalar(1.2); scene.add(iss);
    // wind: streaks circling the planet below the line
    const NW = 2600, r = rng(9), wA = new Float32Array(NW), wH = new Float32Array(NW), wZ = new Float32Array(NW), wS = new Float32Array(NW);
    for (let i = 0; i < NW; i++) { wA[i] = (r() - .5) * 1.1; wH[i] = Math.pow(r(), 2.2) * top * .97 + .08; wZ[i] = (r() - .5) * 50; wS[i] = (.012 + r() * .03) * (r() < .5 ? 1 : 1.3); }
    const wPos = new Float32Array(NW * 6), wCol = new Float32Array(NW * 6);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wPos, 3)); wg.setAttribute('color', new THREE.BufferAttribute(wCol, 3));
    const wind = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })); wind.frustumCulled = false; scene.add(wind);
    for (let i = 0; i < NW; i++) { const b = .55 * (1 - wH[i] / top * .7); wCol.set([b * .55, b * .85, b, 0, 0, 0], i * 6); }
    // clouds
    const NC = 900, cp = new Float32Array(NC * 3), cc = new Float32Array(NC * 3), cs = new Float32Array(NC);
    for (let i = 0; i < NC; i++) { const cl = (r() * 14) | 0, a = ((cl * 7.31) % 1.1) - .55 + (r() - .5) * .05, h = .35 + ((cl * 3.7) % 1) * .9 + r() * .3, z = ((cl * 13.3) % 50) - 25 + (r() - .5) * 5, rr = RE + h;
      cp.set([Math.sin(a) * rr, Math.cos(a) * rr - RE, z], i * 3); const b = .35 + r() * .15; cc.set([b, b, b * 1.05], i * 3); cs[i] = .5 + r() * .9; }
    const clouds = softPoints(THREE, renderer, cp, cc, cs, { min: 2, max: 40, opacity: .55, blending: THREE.NormalBlending }); scene.add(clouds);
    // probe
    const probe = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); probe.scale.setScalar(2.2); scene.add(probe);
    const pRing = new THREE.Mesh(new THREE.TorusGeometry(1.4, .06, 6, 64), new THREE.MeshBasicMaterial({ color: ctx.gold, transparent: true, opacity: .8 })); scene.add(pRing);

    let alt = hero ? 0 : 0, run = null, above = null, issA = -.25, flare = 0;
    const shock = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 96), new THREE.MeshBasicMaterial({ color: ctx.accent.clone().multiplyScalar(1.6), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(shock); const kCol = kRing.material.color.clone();
    // probe wake: a short ribbon of glowing points that lags behind the probe as it climbs
    const NWK = 40, wkP = new Float32Array(NWK * 3), wkC = new Float32Array(NWK * 3), wkG = new THREE.BufferGeometry();
    wkG.setAttribute('position', new THREE.BufferAttribute(wkP, 3)); wkG.setAttribute('color', new THREE.BufferAttribute(wkC, 3));
    const wake = new THREE.Points(wkG, new THREE.PointsMaterial({ size: 1.1, map: glowTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); wake.frustumCulled = false; scene.add(wake);
    rig.radius = hero ? 70 : 74; rig.phi = hero ? 1.45 : 1.42; rig.theta = 0; rig.autoRotate = 0; rig.minPhi = 1.0; rig.maxPhi = 1.75;
    rig.target.set(0, hero ? 14 : 15, 0);
    let aRO, wRO, slider;
    if (lab) {
      aRO = ui.readout('Altitude', '0 km'); wRO = ui.readout('Wind', '');
      ui.button(`Rise to the ISS · ${ISS} km`, () => { const o = { a: alt >= ISS - 1 ? 0 : alt }; run = o; ctx.tween(o, { a: ISS }, { duration: 6, ease: 'power1.inOut' }).then(() => { if (run === o) run = null; });
        ctx.tween(rig, { radius: 56, phi: 1.52 }, { duration: 2.6, ease: 'power2.inOut' }).then(() => ctx.tween(rig, { radius: 80, phi: 1.36 }, { duration: 3, ease: 'power2.inOut' })); });
      slider = ui.slider('Altitude', { min: 0, max: ISS, step: 1, value: 0, format: v => `${fmt(v)} km` }, v => { run = null; alt = v; });
    }
    let fr = 0;
    return (t, dt) => {
      if (run) alt = run.a; else if (hero) alt = (Math.sin(t * .15) * .5 + .5) * LINE * 1.6;
      const h = alt / U, pa = Math.sin(t * .08) * .02 - .02;
      probe.position.set(Math.sin(pa) * (RE + h), Math.cos(pa) * (RE + h) - RE, 6);
      pRing.position.copy(probe.position); pRing.rotation.y = t;
      { const f = realDt * 14; for (let i = NWK - 1; i > 0; i--) for (let c = 0; c < 3; c++) wkP[i * 3 + c] += (wkP[(i - 1) * 3 + c] - wkP[i * 3 + c]) * Math.min(1, f);
        wkP[0] = probe.position.x; wkP[1] = probe.position.y; wkP[2] = probe.position.z;
        for (let i = 0; i < NWK; i++) { const k = Math.pow(1 - i / NWK, 1.5) * .7; wkC[i * 3] = ctx.gold.r * k; wkC[i * 3 + 1] = ctx.gold.g * k; wkC[i * 3 + 2] = ctx.gold.b * k; }
        wkG.attributes.position.needsUpdate = true; wkG.attributes.color.needsUpdate = true; }
      flare = Math.max(0, flare - realDt * .7);
      kRing.material.color.copy(kCol).multiplyScalar(1 + flare * 2.5);
      shock.position.copy(probe.position); shock.lookAt(ctx.camera.position); shock.scale.setScalar(1 + (1 - flare) * 26); shock.material.opacity = flare > 0 ? flare * .8 : 0;
      issA += step(dt) * .03; if (issA > .5) issA = -.5;
      iss.position.set(Math.sin(issA) * (RE + issH), Math.cos(issA) * (RE + issH) - RE, 0); iss.rotation.z = -issA; iss.rotation.y = t * .1;
      iL.position.copy(iss.position).add(tmp.set(0, 3.4, 0));
      const s = step(dt) || 0;
      for (let i = 0; i < NW; i++) {
        wA[i] += wS[i] * s * (1 + wH[i] * .08); if (wA[i] > .55) wA[i] -= 1.1;
        const rr = RE + wH[i], a0 = wA[i], a1 = a0 - wS[i] * 3, z = wZ[i] + Math.sin(a0 * 30 + i) * .5;
        wPos[i * 6] = Math.sin(a0) * rr; wPos[i * 6 + 1] = Math.cos(a0) * rr - RE; wPos[i * 6 + 2] = z;
        wPos[i * 6 + 3] = Math.sin(a1) * rr; wPos[i * 6 + 4] = Math.cos(a1) * rr - RE; wPos[i * 6 + 5] = z;
      }
      wg.attributes.position.needsUpdate = true;
      clouds.rotation.z = -t * .002;
      const ty = (hero ? 14 : 15) + (hero ? 0 : Math.max(0, h - 12) * .9);
      rig.target.y += (ty - rig.target.y) * K(.06);
      if (!lab) return;
      const up = alt > LINE;
      if (up !== above) { above = up; wRO.set(up ? 'none: no air to move' : 'air moving'); if (up) { flare = 1; shake(.5); cap.set(p.done || `Above <b>${LINE} km</b> there is no air, so no wind.`); ctx.done(); } else if (alt > 0) cap.set(p.caption || ''); }
      if (++fr % 3 === 0) { aRO.set(`${fmt(alt)} km`); if (run) slider.set(Math.round(alt)); }
    };
  }

  /* =============================== STORM: five 13s =============================== */
  function buildStorm() {
    const sp = p.storm || {}, items = sp.items || [];
    scene.add(new THREE.AmbientLight(0x27304a, .6));
    const moonL = new THREE.DirectionalLight(0x8fa6d8, .9); moonL.position.set(10, 20, 12); scene.add(moonL);
    const flashL = new THREE.PointLight(0xcfe0ff, 0, 60, 1.4); scene.add(flashL);
    // ground and sea, fading into the dark at the edges
    const gg = new THREE.CircleGeometry(44, 128, 0, TAU); gg.rotateX(-Math.PI / 2);
    { const gp = gg.attributes.position, gc = new Float32Array(gp.count * 3), land = new THREE.Color('#1c2331'), seaC = new THREE.Color('#0c1626');
      for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i), d = Math.hypot(x, z), n = fbm3(x * .15, 0, z * .15, 3), isSea = z > 6 + n * 3;
        gp.setY(i, isSea ? -.1 : .18 * n); col.copy(isSea ? seaC : land).multiplyScalar((1 - clamp((d - 12) / 26, 0, 1)) * (isSea ? 1 : .9 + n)); gc.set([col.r, col.g, col.b], i * 3); }
      gg.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gg.computeVertexNormals(); }
    const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .3 })); scene.add(ground);
    // cloud: tower + anvil + base, soft particles lit by the flash
    const NC = 9000, r = rng(13), cp = new Float32Array(NC * 3), cs = new Float32Array(NC), cr = new Float32Array(NC);
    for (let i = 0; i < NC; i++) {
      const k = r(); let x, y, z;
      const a = r() * TAU, u = Math.sqrt(r());
      if (k < .38) { y = 6.5 + r() * 6; const rad = 4.2 - (y - 6.5) * .18; x = Math.cos(a) * u * rad; z = Math.sin(a) * u * rad; }
      else if (k < .75) { y = 12 + (r() - .5) * 1.6 * (1 - u * .6); x = Math.cos(a) * u * 12 + 2.5 * u; z = Math.sin(a) * u * 8; }
      else { y = 6 + r() * 1.4; x = Math.cos(a) * u * 8; z = Math.sin(a) * u * 7; }
      const n = fbm3(x * .3, y * .3, z * .3, 3); x += n * 1.5; y += n * 1.0;
      cp.set([x, y, z], i * 3); cs[i] = 1.2 + r() * 1.8; cr[i] = r();
    }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('aSize', new THREE.BufferAttribute(cs, 1)); cg.setAttribute('aR', new THREE.BufferAttribute(cr, 1));
    const cloudU = { uFlash: { value: 0 }, uFP: { value: new THREE.Vector3(0, 7, 0) }, uScale: { value: 320 * Math.min(2, renderer.getPixelRatio() || 1) }, uT: { value: 0 } };
    const cloud = new THREE.Points(cg, new THREE.ShaderMaterial({ uniforms: cloudU,
      vertexShader: `attribute float aSize; attribute float aR; uniform float uScale; uniform float uFlash; uniform vec3 uFP; uniform float uT; varying vec3 vC; varying float vA;
        void main(){ vec3 p = position + vec3(sin(uT*.2 + aR*6.)*.25, sin(uT*.15 + aR*9.)*.12, 0.);
          vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = clamp(aSize*uScale/-mv.z, 2., 90.);
          float top = smoothstep(5., 13.5, p.y);
          vec3 base = mix(vec3(.05,.06,.09), vec3(.16,.18,.26), top) * (.75 + .5*aR);
          float d = distance(p, uFP); vec3 fl = vec3(.75,.82,1.) * uFlash * exp(-d*.28) * 2.2;
          vC = base + fl; vA = .32; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .05, d); gl_FragColor = vec4(vC, a*a*vA); }',
      transparent: true, depthWrite: false }));
    scene.add(cloud);
    // rain
    const NR = 900, rp = new Float32Array(NR * 6), rS = new Float32Array(NR);
    for (let i = 0; i < NR; i++) { const a = r() * TAU, u = Math.sqrt(r()) * 7; rp[i * 6] = rp[i * 6 + 3] = Math.cos(a) * u; rp[i * 6 + 2] = rp[i * 6 + 5] = Math.sin(a) * u; rp[i * 6 + 1] = r() * 6; rS[i] = 7 + r() * 4; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x7f93b8, transparent: true, opacity: .16, depthWrite: false })); rain.frustumCulled = false; scene.add(rain);
    // lightning: branching midpoint-displacement bolt
    const MAXS = 2400, bPos = new Float32Array(MAXS * 6), bCol = new Float32Array(MAXS * 6);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bPos, 3)); bg.setAttribute('color', new THREE.BufferAttribute(bCol, 3)); bg.setDrawRange(0, 0);
    const boltMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const bolt = new THREE.LineSegments(bg, boltMat); bolt.frustumCulled = false; scene.add(bolt);
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    let coreMesh = null;
    const strikeAt = new THREE.Vector3(1.5, 0, 2.5);
    const impact = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xbfd4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); impact.scale.setScalar(6); scene.add(impact);
    const wave = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 96), new THREE.MeshBasicMaterial({ color: ctx.accent, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); wave.rotation.x = -Math.PI / 2; scene.add(wave);
    const big = label('13', { size: 3.4, color: '#f3dcae', font: '700 60px Inter, sans-serif' }); big.material.opacity = 0; big.position.set(-7.5, 9, 3); if (lab) scene.add(big);
    // ground splash: sparks thrown off the strike point
    const NS = 160, spP = new Float32Array(NS * 3), spV = new Float32Array(NS * 3), spL = new Float32Array(NS), spC = new Float32Array(NS * 3);
    const spG = new THREE.BufferGeometry(); spG.setAttribute('position', new THREE.BufferAttribute(spP, 3)); spG.setAttribute('color', new THREE.BufferAttribute(spC, 3));
    const splash = new THREE.Points(spG, new THREE.PointsMaterial({ size: .28, map: glowTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); splash.frustumCulled = false; scene.add(splash);
    let nSeg = 0;
    const br = rng(99);
    function addSeg(a, b, w) { if (nSeg >= MAXS) return; bPos.set([a.x, a.y, a.z, b.x, b.y, b.z], nSeg * 6); bCol.set([.75 * w, .85 * w, 1.6 * w, .75 * w, .85 * w, 1.6 * w], nSeg * 6); nSeg++; }
    function channel(a, b, rough, depth, w, main) {
      // midpoint displacement into a polyline
      let pts = [a.clone(), b.clone()];
      for (let d = 0; d < depth; d++) { const np = [pts[0]]; for (let i = 1; i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i], len = p0.distanceTo(p1); const m = p0.clone().add(p1).multiplyScalar(.5); m.x += (br() - .5) * len * rough; m.z += (br() - .5) * len * rough; m.y += (br() - .5) * len * rough * .3; np.push(m, p1); } pts = np; }
      for (let i = 1; i < pts.length; i++) { addSeg(pts[i - 1], pts[i], w); if (w > .25) { addSeg(tmp.copy(pts[i - 1]).addScalar(.025), pts[i].clone().addScalar(.025), w * .6); } }
      // forks
      if (w > .2) for (let i = 2; i < pts.length - 2; i++) if (br() < (main ? .09 : .05)) { const s = pts[i], dir = pts[i + 1].clone().sub(s).normalize(); dir.x += (br() - .5) * 1.6; dir.z += (br() - .5) * 1.6; dir.y = -Math.abs(dir.y) * (.4 + br() * .6); const e = s.clone().add(dir.normalize().multiplyScalar(1 + br() * (main ? 3.5 : 1.6))); channel(s, e, .5, 4, w * .45, false); }
      return pts;
    }
    let strikeT = -1e9, nStrikes = 0, mainSegs = 0, splashed = true, bigT = -1e9, bigSX = big.scale.x, bigSY = big.scale.y;
    const LEAD = 140; // ms of stepped leader before the return stroke
    function strike() {
      nSeg = 0;
      const start = new THREE.Vector3((br() - .5) * 4, 6.3, (br() - .5) * 3);
      // in-cloud spider branches
      const pts = channel(start, strikeAt, .55, 7, 1, true); mainSegs = nSeg; // main channel first: the stepped leader draws it top-down
      for (let k = 0; k < 3; k++) channel(start, start.clone().add(tmp.set((br() - .5) * 10, (br() - .2) * 2, (br() - .5) * 6)), .45, 5, .35, false);
      bg.setDrawRange(0, nSeg * 2); bg.attributes.position.needsUpdate = true; bg.attributes.color.needsUpdate = true;
      if (coreMesh) { scene.remove(coreMesh); coreMesh.geometry.dispose(); }
      coreMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, .045, 5, false), coreMat); scene.add(coreMesh);
      cloudU.uFP.value.copy(start); flashL.position.copy(start).add(tmp.set(0, -1.5, 0));
      impact.position.copy(strikeAt).add(tmp.set(0, .3, 0)); wave.position.copy(strikeAt).add(tmp.set(0, .05, 0));
      strikeT = performance.now(); splashed = false;
    }
    let flash = 0;
    const flashCurve = ms => { // leader + return strokes, then fade (wall clock)
      if (ms < 0) return 0;
      if (ms < 70) return 1; if (ms < 130) return .25; if (ms < 190) return .95; if (ms < 250) return .3; if (ms < 300) return .75;
      return Math.max(0, .75 * (1 - (ms - 300) / 500));
    };
    rig.radius = hero ? 34 : 30; rig.phi = hero ? 1.36 : 1.3; rig.theta = 0.25; rig.autoRotate = hero ? .025 : .012;
    rig.target.set(0, hero ? 9 : 6.6, 0);
    let cRO;
    const revealed = [];
    if (lab) {
      cRO = ui.readout('13s found', `0 / ${items.length || 5}`);
      ui.button('⚡ Strike', () => {
        strike(); nStrikes++;
        const it = items[(nStrikes - 1) % Math.max(1, items.length)];
        if (it) {
          if (!revealed.includes(it.label)) revealed.push(it.label);
          big.userData.setText(it.value); big.material.opacity = 0; bigT = -1e9; bigSX = big.scale.x; bigSY = big.scale.y;
          setTimeout(() => { bigT = performance.now(); ctx.tween(big.material, { opacity: 1 }, { duration: .4 }).then(() => ctx.tween(big.material, { opacity: 0 }, { duration: 1.4, delay: 1.8 })); }, 120);
          cRO.set(`${revealed.length} / ${items.length}`);
          if (revealed.length >= items.length) { cap.set(p.done || `Five 13s, one moment.`); ctx.done(); }
          else cap.set(`<b>${it.value}</b> · ${it.label}: ${it.note || ''}`);
        }
      });
    }
    let nextAuto = performance.now() + (hero ? 1500 : 2200), fr = 0;
    return (t, dt) => {
      const now = performance.now();
      if ((hero || nStrikes === 0) && now > nextAuto) { strike(); nextAuto = now + (hero ? 3800 : 4200) + Math.random() * 2000; }
      const msL = now - strikeT, ms = msL - LEAD; flash = flashCurve(ms);
      // stepped leader: the channel feels its way down before the return stroke lights everything
      if (msL >= 0 && ms < 0) { bg.setDrawRange(0, Math.max(2, Math.floor(mainSegs * Math.pow(msL / LEAD, 1.4)) * 2)); }
      else if (ms >= 0 && !splashed) { splashed = true; bg.setDrawRange(0, nSeg * 2); shake(lab ? .35 : .18);
        if (lab) { rig.radius -= 1.4; ctx.tween(rig, { radius: rig.radius + 1.4 }, { duration: 1.6, ease: 'power2.out' }); }
        for (let k = 0; k < NS; k++) { const a = Math.random() * TAU, v = 2 + Math.random() * 6; spV.set([Math.cos(a) * v, 3 + Math.random() * 6, Math.sin(a) * v], k * 3); spP.set([strikeAt.x, .15, strikeAt.z], k * 3); spL[k] = .5 + Math.random() * .9; } }
      for (let k = 0; k < NS; k++) { const j = k * 3; if (spL[k] <= 0) { spC[j] = spC[j + 1] = spC[j + 2] = 0; continue; } spL[k] -= realDt;
        spV[j + 1] -= 14 * realDt; spP[j] += spV[j] * realDt; spP[j + 1] = Math.max(.05, spP[j + 1] + spV[j + 1] * realDt); spP[j + 2] += spV[j + 2] * realDt;
        const e = Math.min(1, spL[k] * 1.6); spC[j] = .8 * e; spC[j + 1] = .9 * e; spC[j + 2] = 1.6 * e; }
      spG.attributes.position.needsUpdate = true; spG.attributes.color.needsUpdate = true;
      const lead = msL >= 0 && ms < 0 ? .55 + .3 * Math.random() : 0;
      { const e = Math.max(0, (now - bigT) / 1000), k = 1 + .45 * Math.exp(-e * 7) * Math.cos(e * 18); big.scale.set(bigSX * k, bigSY * k, 1); }
      const after = ms > 300 ? .22 * Math.max(0, 1 - (ms - 300) / 1800) : 0; // faint afterimage of the channel
      boltMat.opacity = Math.max(flash, after, lead); coreMat.opacity = Math.max(flash, after * 1.4); if (coreMesh) coreMesh.visible = coreMat.opacity > .01;
      cloudU.uFlash.value = Math.max(flash, lead * .15); cloudU.uT.value = t; flashL.intensity = flash * 90;
      impact.material.opacity = flash * .9;
      const wv = clamp((ms - 250) / 2200, 0, 1); wave.scale.setScalar(1 + wv * 22); wave.material.opacity = ms > 250 ? (1 - wv) * .7 : 0;
      const s = step(dt) || (ctx.reduced ? 0 : 0);
      for (let i = 0; i < NR; i++) { let y = rp[i * 6 + 1] - rS[i] * s; if (y < 0) y += 6; rp[i * 6 + 1] = y; rp[i * 6 + 4] = y + .45; }
      rg.attributes.position.needsUpdate = true;
      void fr;
    };
  }

  return {
    update(t, dt) { const now = performance.now(); realDt = Math.min(.5, (now - lastNow) / 1000); lastNow = now;
      rig.target.sub(shakeOff); tick(t, dt); sky.rotation.y = t * .002;
      shakeAmp *= Math.pow(.015, realDt); const w = now / 1000; shakeOff.set(Math.sin(w * 61) * shakeAmp, Math.sin(w * 43 + 1) * shakeAmp * .8, Math.sin(w * 57 + 2) * shakeAmp); rig.target.add(shakeOff); },
    dispose() { scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); } }); },
  };
}
