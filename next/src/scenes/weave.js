// WEAVE — an orb web between two twigs at night. A procedural spider (female: banded abdomen, eight
// two-segment legs with analytic IK and alternating-tetrapod stepping) spins it strand by strand:
// frame → radials → capture spiral. Every web vertex is a Verlet particle tied by silk constraints, so
// the reader can grab and pluck threads, raise the wind until strands snap and tears propagate, or throw
// prey into it. Dew drops glint (anisotropic silk highlights + twinkling drops).
// params:
//   radials (int, default 28), turns (int, default 22)
//   silkMeters: number shown as the silk per rebuild (from the lesson)
//   rebuild:    text for the rebuild-frequency readout (e.g. "Nightly")
//   verb:       Arabic verb shown in the build button (e.g. "اتَّخَذَتْ")
//   captions:   { intro, building, built, torn }  (html)
//   labels:     { build, prey, wind, silk, intact }
import { glowTex, rng } from './util.js';

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode, camera } = ctx;
  const lab = mode === 'lab';
  const R = rng(17);
  const NR = p.radials || 28, TURNS = p.turns || 22;
  const L = p.labels || {}, C = p.captions || {};
  const silkM = p.silkMeters ?? 20;

  rig.radius = lab ? 9.6 : 10.5; rig.theta = 0.32; rig.phi = 1.5; rig.minPhi = 0.6; rig.maxPhi = 2.5;
  rig.autoRotate = 0; rig.target.set(lab ? -0.7 : 0, 0.1, 0);
  if (!lab) { rig.target.set(0, 1.7, 0); rig.theta = 0.25; rig.phi = 1.52; rig.radius = 10; }
  let baseTheta = rig.theta;

  /* ---------- night garden ambience ---------- */
  scene.add(new THREE.HemisphereLight(0x9fb4d8, 0x1a120c, 0.5));
  const moon = new THREE.DirectionalLight(0xdfe8ff, 1.6); moon.position.set(-5, 6, 7); scene.add(moon);
  const warm = new THREE.PointLight(ctx.gold, 8, 16, 1.6); warm.position.set(4, -2, 4); scene.add(warm);
  { // bokeh: soft out-of-focus lights far behind
    const N = 160, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color();
    for (let i = 0; i < N; i++) { pos.set([(R() - .5) * 46, (R() - .5) * 26, -14 - R() * 16], i * 3); c.setHSL(0.1 + R() * 0.5, 0.5, 0.18 + R() * 0.14); col.set([c.r, c.g, c.b], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 2.4, map: glowTex(), vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  /* ---------- twigs ---------- */
  const barkMat = new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.9 });
  const twigA = new THREE.CatmullRomCurve3([[-7, 5.9, -0.6], [-2.5, 5.2, 0], [1.5, 5.05, 0.1], [4.6, 4.2, 0], [5.4, 1.5, -0.2], [5.9, -2.5, -0.4]].map(a => new THREE.Vector3(...a)));
  const twigB = new THREE.CatmullRomCurve3([[-6.4, -6.5, 0.3], [-4.9, -3, 0], [-4.6, 0.5, 0.05], [-5.0, 3.4, -0.1], [-6.2, 6.4, -0.4]].map(a => new THREE.Vector3(...a)));
  [twigA, twigB].forEach((cv, k) => {
    const tg = new THREE.TubeGeometry(cv, 140, k ? 0.1 : 0.08, 10); const tp = tg.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) { v.fromBufferAttribute(tp, i); v.x += Math.sin(v.y * 7) * 0.015; tp.setXYZ(i, v.x, v.y, v.z); }
    tg.computeVertexNormals(); scene.add(new THREE.Mesh(tg, barkMat));
    for (let j = 0; j < 4; j++) { // small side shoots
      const u = 0.15 + j * 0.22, a = cv.getPoint(u), d = new THREE.Vector3((R() - .5) * 2, (R() - .2) * 1.4, -0.3);
      const sc = new THREE.CatmullRomCurve3([a, a.clone().add(d.clone().multiplyScalar(.5)), a.clone().add(d)]);
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(sc, 16, 0.035, 6), barkMat));
    }
  });

  /* ---------- web topology ---------- */
  const HUB = new THREE.Vector2(0, 0.25);
  const frameDeg = [[96, 3.55], [32, 3.6], [-28, 3.35], [-92, 3.7], [-152, 3.4], [152, 3.5]];
  const corners = frameDeg.map(([d, r]) => new THREE.Vector2(HUB.x + Math.cos(d * Math.PI / 180) * r, HUB.y + Math.sin(d * Math.PI / 180) * r));
  const rayPoly = ang => { // distance from hub along angle to the frame polygon
    const dx = Math.cos(ang), dy = Math.sin(ang); let best = 9;
    for (let i = 0; i < corners.length; i++) { const a = corners[i], b = corners[(i + 1) % corners.length];
      const ex = b.x - a.x, ey = b.y - a.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue;
      const t = ((a.x - HUB.x) * ey - (a.y - HUB.y) * ex) / den, u = ((a.x - HUB.x) * dy - (a.y - HUB.y) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t); }
    return best;
  };
  const px = [], py = [], pz = [], pin = [];
  const addN = (x, y, z = 0, pinned = 0) => { px.push(x); py.push(y); pz.push(z); pin.push(pinned); return px.length - 1; };
  const hub = addN(HUB.x, HUB.y);
  const angs = [...Array(NR)].map((_, i) => (i / NR) * Math.PI * 2 + (R() - .5) * 0.08);
  const lens = angs.map(rayPoly);
  const ring = angs.map(a => addN(HUB.x + Math.cos(a) * 0.2, HUB.y + Math.sin(a) * 0.2));
  const NSP = NR * TURNS, sp0 = px.length;
  for (let j = 0; j < NSP; j++) { const r = j % NR, f = j / (NSP - 1), rad = lens[r] * (0.93 - f * 0.62);
    addN(HUB.x + Math.cos(angs[r]) * rad, HUB.y + Math.sin(angs[r]) * rad, (R() - .5) * 0.02); }
  const outer = angs.map((a, r) => addN(HUB.x + Math.cos(a) * lens[r], HUB.y + Math.sin(a) * lens[r], 0, 1));
  const cornerN = corners.map(c => addN(c.x, c.y, 0, 1));
  // moorings: each corner to the nearest point on a twig
  const moorN = corners.map(c => { let best = null, bd = 1e9; for (const cv of [twigA, twigB]) for (let u = 0; u <= 1; u += 0.01) { const q = cv.getPoint(u); const d = Math.hypot(q.x - c.x, q.y - c.y) - (q.y > c.y ? 0.6 : 0); if (d < bd) { bd = d; best = q; } } return addN(best.x, best.y, best.z, 1); });

  const sA = [], sB = [], sT = [], t0 = [], t1 = [];
  const addS = (a, b, type, a0, a1) => { sA.push(a); sB.push(b); sT.push(type); t0.push(a0); t1.push(a1); };
  // phase timings (seconds of wall time)
  const TF = 1.6, TR = 5.0, TH = 0.5, TS = 8.0;
  // frame + moorings
  const ring2 = [...outer.map((n, r) => [angs[r], n]), ...cornerN.map((n, i) => [Math.atan2(corners[i].y - HUB.y, corners[i].x - HUB.x), n])]
    .map(([a, n]) => [(a + Math.PI * 4) % (Math.PI * 2), n]).sort((u, v) => u[0] - v[0]);
  cornerN.forEach((c, i) => addS(moorN[i], c, 0, 0, 0.35));
  ring2.forEach(([, n], i) => { const f = i / ring2.length; addS(n, ring2[(i + 1) % ring2.length][1], 0, 0.3 + f * (TF - 0.4), 0.3 + (f + 1 / ring2.length) * (TF - 0.4)); });
  // radials in an alternating order (opposite sides, like a real orb weaver balancing tension)
  const order = []; for (let i = 0; i < NR / 2; i++) { order.push(i); order.push((i + NR / 2) % NR); }
  const radialStart = [];
  order.forEach((r, q) => {
    const chain = [hub, ring[r]]; for (let k = TURNS - 1; k >= 0; k--) chain.push(sp0 + r + NR * k); chain.push(outer[r]);
    const a0 = TF + q * (TR / NR), dur = (TR / NR) * 1.6; radialStart[r] = a0;
    for (let m = 0; m < chain.length - 1; m++) addS(chain[m], chain[m + 1], 1, a0 + m / (chain.length - 1) * dur, a0 + (m + 1) / (chain.length - 1) * dur);
  });
  for (let r = 0; r < NR; r++) addS(ring[r], ring[(r + 1) % NR], 2, TF + TR + 0.1 + r / NR * TH * 0.8, TF + TR + 0.1 + (r + 1) / NR * TH * 0.8);
  const TS0 = TF + TR + TH + 0.2;
  for (let j = 0; j < NSP - 1; j++) addS(sp0 + j, sp0 + j + 1, 3, TS0 + j / (NSP - 1) * TS, TS0 + (j + 1) / (NSP - 1) * TS);
  const TEND = TS0 + TS;

  const NN = px.length, NS = sA.length;
  const P = new Float32Array(NN * 3), PP = new Float32Array(NN * 3), P0 = new Float32Array(NN * 3), inv = new Float32Array(NN);
  for (let i = 0; i < NN; i++) { P0[i * 3] = px[i]; P0[i * 3 + 1] = py[i]; P0[i * 3 + 2] = pz[i]; inv[i] = pin[i] ? 0 : 1; }
  const A = Uint16Array.from(sA), B = Uint16Array.from(sB), TY = Uint8Array.from(sT), T0 = Float32Array.from(t0), T1 = Float32Array.from(t1);
  const LEN0 = new Float32Array(NS), REST = new Float32Array(NS), STR = new Float32Array(NS), broken = new Uint8Array(NS);
  const deg = new Uint8Array(NN), damaged = new Float32Array(NN);
  let totalLen = 0;
  for (let s = 0; s < NS; s++) { const a = A[s] * 3, b = B[s] * 3; LEN0[s] = Math.hypot(P0[b] - P0[a], P0[b + 1] - P0[a + 1], P0[b + 2] - P0[a + 2]);
    REST[s] = LEN0[s] * (TY[s] === 0 ? 0.99 : 0.97); STR[s] = [1.6, 1.28, 1.3, 1.14][TY[s]] * (0.95 + R() * 0.1); totalLen += LEN0[s]; }
  const reset = () => { P.set(P0); PP.set(P0); broken.fill(0); damaged.fill(0); deg.fill(0); for (let s = 0; s < NS; s++) { deg[A[s]]++; deg[B[s]]++; } };
  reset();

  /* ---------- silk rendering: line segments with anisotropic glints ---------- */
  const lPos = new Float32Array(NS * 6), lCol = new Float32Array(NS * 6);
  const lGeo = new THREE.BufferGeometry(); lGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3)); lGeo.setAttribute('color', new THREE.BufferAttribute(lCol, 3));
  lGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
  const silk = new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(silk);

  /* ---------- dew drops ---------- */
  const ND = lab ? 520 : 420, dS = new Uint16Array(ND), dF = new Float32Array(ND);
  const dPos = new Float32Array(ND * 3), dVis = new Float32Array(ND), dSize = new Float32Array(ND), dPh = new Float32Array(ND);
  const spiralSegs = []; for (let s = 0; s < NS; s++) if (TY[s] === 3 || (TY[s] === 1 && R() < 0.3)) spiralSegs.push(s);
  for (let i = 0; i < ND; i++) { dS[i] = spiralSegs[(R() * spiralSegs.length) | 0]; dF[i] = R(); dSize[i] = 0.035 + Math.pow(R(), 3) * 0.09; dPh[i] = R() * 100; }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3)); dGeo.setAttribute('vis', new THREE.BufferAttribute(dVis, 1));
  dGeo.setAttribute('size', new THREE.BufferAttribute(dSize, 1)); dGeo.setAttribute('ph', new THREE.BufferAttribute(dPh, 1));
  dGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
  const dewMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 700 } },
    vertexShader: `attribute float vis; attribute float size; attribute float ph; uniform float uTime; uniform float uPx; varying float vG; varying float vV;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv;
        float g = pow(.5+.5*sin(uTime*1.7 + ph*6.283), 14.) + .5*pow(.5+.5*sin(uTime*.6 + ph*3.1 + position.x), 30.);
        vG = g; vV = vis; gl_PointSize = vis * size * uPx / -mv.z * (1. + 1.4*g); }`,
    fragmentShader: `varying float vG; varying float vV; void main(){ if (vV < .01) discard; vec2 c = gl_PointCoord - .5; float r = length(c);
      float core = smoothstep(.5, .12, r); float spark = max(0., 1. - abs(c.x)*16.) * max(0., 1. - abs(c.y)*2.2) + max(0., 1. - abs(c.y)*16.) * max(0., 1. - abs(c.x)*2.2);
      vec3 col = vec3(.42,.48,.58) * core * .45 + vec3(1.,.96,.88) * (core*core*.9 + spark*.7) * vG;
      gl_FragColor = vec4(col, 1.); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  scene.add(new THREE.Points(dGeo, dewMat));

  /* ---------- spider ---------- */
  const spider = new THREE.Group(); scene.add(spider);
  const SC = lab ? 0.85 : 0.75;
  const bandTex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const g = cv.getContext('2d');
    g.fillStyle = '#1a120c'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#c9a04a' : '#e7d6a6'; g.fillRect(0, 40 + i * 26, 64, 7 + (i % 2) * 4); }
    g.fillStyle = '#2a1b10'; g.fillRect(28, 0, 8, 256);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: bandTex, roughness: 0.35, metalness: 0.1, emissive: '#2a1a08', emissiveIntensity: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.45, metalness: 0.1, emissive: '#140c06' });
  // spider local frame: +y forward (head), +z up (away from web), +x right
  const abd = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), bodyMat); abd.scale.set(0.2 * SC, 0.3 * SC, 0.17 * SC); abd.position.set(0, -0.3 * SC, 0.1 * SC); abd.rotation.z = Math.PI; spider.add(abd);
  const ceph = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), darkMat); ceph.scale.set(0.12 * SC, 0.15 * SC, 0.09 * SC); ceph.position.set(0, 0.06 * SC, 0.06 * SC); spider.add(ceph);
  const eyeM = new THREE.MeshBasicMaterial({ color: ctx.accent.clone().multiplyScalar(1.6) });
  [-1, 1].forEach(s => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018 * SC, 8, 6), eyeM); e.position.set(s * 0.04 * SC, 0.19 * SC, 0.11 * SC); spider.add(e); });
  const LEG_A = [38, 72, 110, 148], L1 = 0.42 * SC, L2 = 0.5 * SC;
  const segGeo = new THREE.CylinderGeometry(0.018 * SC, 0.012 * SC, 1, 6); segGeo.translate(0, 0.5, 0);
  const legs = [];
  [-1, 1].forEach(side => LEG_A.forEach((deg, k) => {
    const a = deg * Math.PI / 180, dir = new THREE.Vector2(side * Math.sin(a), Math.cos(a));
    const reach = [0.78, 0.62, 0.58, 0.72][k] * SC;
    const femur = new THREE.Mesh(segGeo, darkMat), tibia = new THREE.Mesh(segGeo, darkMat);
    scene.add(femur, tibia);
    legs.push({ hip: new THREE.Vector3(dir.x * 0.08 * SC, 0.06 * SC + dir.y * 0.06 * SC, 0.07 * SC), rest: new THREE.Vector3(dir.x * reach, dir.y * reach + 0.02, 0), femur, tibia,
      foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), st: 1, grp: (k + (side > 0 ? 1 : 0)) % 2, init: false });
  }));
  const sp = { pos: new THREE.Vector3(HUB.x, HUB.y, 0), vel: new THREE.Vector3(), fwd: new THREE.Vector3(0, -1, 0), target: new THREE.Vector3(HUB.x, HUB.y, 0), tfwd: new THREE.Vector3(0, -1, 0) };
  const up = new THREE.Vector3(0, 0, 1), right = new THREE.Vector3(), m3 = new THREE.Matrix4();
  const mv = new THREE.Vector3(), dirV = new THREE.Vector3(), vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const toWorld = (local, out) => out.copy(right).multiplyScalar(local.x).addScaledVector(sp.fwd, local.y).addScaledVector(up, local.z).add(spider.position);
  const placeSeg = (mesh, a, b) => { vD.subVectors(b, a); const l = vD.length(); mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(Y, vD.multiplyScalar(1 / (l || 1))); mesh.scale.set(1, l, 1); };
  let groupTurn = 0, groupTimer = 0;
  function updateSpider(rdt) {
    // body: speed-limited chase of the target, heading slerp
    vA.subVectors(sp.target, sp.pos); const d = vA.length(), maxV = 2.6 * rdt;
    if (d > 1e-4) sp.pos.addScaledVector(vA, Math.min(1, maxV / d));
    mv.copy(vA).setZ(0); if (mv.lengthSq() > 1e-8) mv.normalize();
    const kf = 1 - Math.pow(1 - 0.12, rdt * 60);
    sp.fwd.lerp(sp.tfwd, kf).setZ(0).normalize();
    right.crossVectors(sp.fwd, up).normalize();
    spider.position.copy(sp.pos).addScaledVector(up, 0.05);
    m3.makeBasis(right, sp.fwd, up); spider.quaternion.setFromRotationMatrix(m3);
    abd.scale.z = 0.17 * SC * (1 + 0.04 * Math.sin(performance.now() / 400));
    // legs: plant feet, step when they lag; alternate tetrapod groups
    groupTimer -= rdt; if (groupTimer <= 0) { groupTurn ^= 1; groupTimer = 0.11; }
    for (const lg of legs) {
      toWorld(lg.rest, vB); vB.z = sp.pos.z;
      if (!lg.init) { lg.foot.copy(vB); lg.init = true; }
      if (lg.st >= 1) {
        if (lg.grp === groupTurn && lg.foot.distanceTo(vB) > 0.16 * SC * 1.6) { lg.from.copy(lg.foot); lg.to.copy(vB).addScaledVector(mv, Math.min(0.12 * SC, d)); lg.st = 0; }
      } else {
        lg.st = Math.min(1, lg.st + rdt / 0.1); lg.foot.lerpVectors(lg.from, lg.to, lg.st).addScaledVector(up, Math.sin(lg.st * Math.PI) * 0.1 * SC);
      }
      // 2-bone IK, knee bends away from the web and outward
      toWorld(lg.hip, vC);
      vD.subVectors(lg.foot, vC); let dist = vD.length(); const dir = dirV.copy(vD).multiplyScalar(1 / (dist || 1));
      dist = Math.min(dist, L1 + L2 - 1e-3);
      const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      vA.copy(up).multiplyScalar(1).addScaledVector(dir, 0.3); vA.addScaledVector(dir, -vA.dot(dir)).normalize();
      vB.copy(vC).addScaledVector(dir, a).addScaledVector(vA, h);
      placeSeg(lg.femur, vC, vB); placeSeg(lg.tibia, vB, lg.foot);
    }
  }

  /* ---------- prey (lab) ---------- */
  const flies = [];
  const flyMat = new THREE.MeshStandardMaterial({ color: '#2a2a30', roughness: 0.3, metalness: 0.4 });
  const wingMat = new THREE.MeshBasicMaterial({ color: '#9fb6d6', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const makeFly = () => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), flyMat); b.scale.set(1, 1.6, 1); g.add(b);
    [-1, 1].forEach(s => { const w = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), wingMat); w.scale.set(0.6, 1.3, 1); w.position.set(s * 0.07, 0.02, 0.03); w.rotation.z = s * 0.4; g.add(w); });
    g.visible = false; scene.add(g); return { g, node: -1, t: 0, from: new THREE.Vector3(), to: new THREE.Vector3() }; };

  /* ---------- state ---------- */
  let buildStart = -1e9, buildT = 1e9; // wall-clock build progress; 1e9 = finished
  let wind = lab ? 0 : 0.12, grabbed = -1, grabTheta = 0, grabPhi = 0, brokeCount = 0, wasTorn = false;
  const startBuild = () => { reset(); buildStart = performance.now(); buildT = 0; flies.forEach(f => { f.g.visible = false; f.node = -1; }); wasTorn = false; brokeCount = 0; };
  const frac = s => (buildT >= 1e8 ? 1 : Math.max(0, Math.min(1, (buildT - T0[s]) / Math.max(1e-3, T1[s] - T0[s]))));

  /* ---------- particle life: snap sparks, impact flash, hover glow ---------- */
  const NK = 360, kPos = new Float32Array(NK * 3), kVel = new Float32Array(NK * 3), kLife = new Float32Array(NK), kVis = new Float32Array(NK);
  let kHead = 0;
  const kGeo = new THREE.BufferGeometry(), kCol = new Float32Array(NK * 3);
  kGeo.setAttribute('position', new THREE.BufferAttribute(kPos, 3)); kGeo.setAttribute('color', new THREE.BufferAttribute(kCol, 3));
  kGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 14);
  scene.add(new THREE.Points(kGeo, new THREE.PointsMaterial({ size: 0.05, map: glowTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const emit = (x, y, z, n, sp) => { if (ctx.reduced) return; for (let k = 0; k < n; k++) { const i = kHead = (kHead + 1) % NK, j = i * 3;
    kPos[j] = x; kPos[j + 1] = y; kPos[j + 2] = z; kVel[j] = (R() - .5) * sp; kVel[j + 1] = (R() - .3) * sp; kVel[j + 2] = (R() - .2) * sp; kLife[i] = 0.6 + R() * 0.7; } };
  const flashS = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#cfe0ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  flashS.scale.setScalar(1.6); scene.add(flashS);
  const hoverS = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#9fb6e8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  hoverS.scale.setScalar(1.3); scene.add(hoverS);
  const hov = { x: 0, y: 0, on: 0, k: 0 };
  let flashAt = -1e9, finishAt = -1e9, camF = 0;
  const baseTarget = rig.target.clone(), baseRadius = rig.radius;

  const breakSeg = s => { if (broken[s]) return; broken[s] = 1; deg[A[s]]--; deg[B[s]]--; damaged[A[s]] = damaged[B[s]] = 1; brokeCount++;
    if (brokeCount < 300 && R() < 0.5) emit((P[A[s] * 3] + P[B[s] * 3]) / 2, (P[A[s] * 3 + 1] + P[B[s] * 3 + 1]) / 2, (P[A[s] * 3 + 2] + P[B[s] * 3 + 2]) / 2, 3, 1.4); };

  let cap, roSilk, roIntact, capState = '';
  const setCap = (key, html) => { if (capState !== key) { capState = key; cap?.set(html); } };
  if (lab) {
    cap = ui.caption('');
    ui.button(L.build || `<span lang="ar" dir="rtl">${p.verb || 'اتَّخَذَتْ'}</span>&nbsp; She builds a house`, () => startBuild());
    ui.slider(L.wind || 'Wind', { min: 0, max: 1, step: 0.01, value: 0, format: v => v < 0.05 ? 'Calm' : v < 0.35 ? 'Breeze' : v < 0.7 ? 'Gusty' : 'Storm' }, v => { wind = v; });
    ui.button(L.prey || 'Throw in prey', () => {
      let f = flies.find(f => f.node < 0 && !f.g.visible) || (flies.length < 6 ? (flies.push(makeFly()), flies[flies.length - 1]) : flies[0]);
      // pick an intact spiral node
      let n = -1; for (let tries = 0; tries < 40 && n < 0; tries++) { const j = sp0 + ((R() * NSP * 0.85) | 0); if (deg[j] > 2 && Math.hypot(P[j * 3] - HUB.x, P[j * 3 + 1] - HUB.y) > 0.8) n = j; }
      if (n < 0) return;
      f.node = n; f.t = 0; f.to.set(P[n * 3], P[n * 3 + 1], P[n * 3 + 2]); f.from.copy(f.to).add(new THREE.Vector3((R() - .5) * 6, 2 + R() * 2, 6)); f.g.visible = true; f.hit = false;
    });
    roSilk = ui.readout(L.silk || 'Silk per rebuild', '');
    roIntact = ui.readout(L.intact || 'Strands intact', '100%');
  }

  /* ---------- pointer: grab & pluck threads ---------- */
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), pv = new THREE.Vector3();
  const canvas = ctx.renderer.domElement;
  const release = () => { grabbed = -1; };
  if (lab) {
    canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
    const hp = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    ctx.onPointer((x, y, down) => {
      if (!down) { grabbed = -1;
        ndc.set(x, y); ray.setFromCamera(ndc, camera);
        if (ray.ray.intersectPlane(hp, hit) && Math.hypot(hit.x - HUB.x, hit.y - HUB.y) < 3.8) { hov.x = hit.x; hov.y = hit.y; hov.on = 1; } else hov.on = 0;
        return; }
      hov.on = 0;
      ndc.set(x, y);
      if (grabbed < 0) {
        let best = -1, bd = 0.0035;
        const asp = camera.aspect;
        for (let i = 0; i < NN; i++) { if (!inv[i] || !deg[i]) continue; pv.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).project(camera); const dx = (pv.x - x) * asp, dy = pv.y - y, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = i; } }
        if (best < 0) return;
        let visible = false; for (let s = 0; s < NS && !visible; s++) if (!broken[s] && (A[s] === best || B[s] === best) && frac(s) >= 1) visible = true;
        if (!visible) return;
        grabbed = best; grabTheta = rig.theta; grabPhi = rig.phi;
        camera.getWorldDirection(pv); plane.setFromNormalAndCoplanarPoint(pv, vA.set(P[best * 3], P[best * 3 + 1], P[best * 3 + 2]));
        PP[best * 3 + 2] -= 0.08; // pluck
        emit(P[best * 3], P[best * 3 + 1], P[best * 3 + 2], 8, 0.9); flashAt = performance.now(); flashS.position.set(P[best * 3], P[best * 3 + 1], P[best * 3 + 2] + 0.05); flashS.scale.setScalar(0.9);
      }
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, hit)) {
        const i = grabbed * 3; vA.set(P0[i], P0[i + 1], P0[i + 2]); hit.sub(vA); if (hit.length() > 1.7) hit.setLength(1.7); hit.add(vA);
        P[i] = hit.x; P[i + 1] = hit.y; P[i + 2] = hit.z; PP[i] = hit.x; PP[i + 1] = hit.y; PP[i + 2] = hit.z;
      }
    });
  }

  /* ---------- simulation ---------- */
  const H = 1 / 60, H2 = H * H;
  function step(simT, rdt) {
    for (let i = 0; i < NN; i++) {
      if (!inv[i] || i === grabbed) continue;
      const j = i * 3, x = P[j], y = P[j + 1], z = P[j + 2];
      const free = deg[i] === 0;
      const g = wind * (0.55 + 0.45 * Math.sin(simT * 1.9 + x * 0.7) * Math.sin(simT * 1.1 + y * 0.6 + 1.3));
      let ax = g * 2.5, ay = -0.6 - (free ? 2.5 : 0), az = g * 11 + (free ? wind * 4 : 0);
      if (hov.k > 0.01) { const hx = x - hov.x, hy = y - hov.y, h2 = hx * hx + hy * hy; if (h2 < 0.8) az -= (0.8 - h2) * 9 * hov.k; }
      if (!free) { const k = 9; ax += (P0[j] - x) * k * 0.3; ay += (P0[j + 1] - y) * k * 0.3; az += (P0[j + 2] - z) * k * 0.12; }
      const damp = free ? 0.99 : 0.975;
      const vx = (x - PP[j]) * damp, vy = (y - PP[j + 1]) * damp, vz = (z - PP[j + 2]) * damp;
      PP[j] = x; PP[j + 1] = y; PP[j + 2] = z;
      P[j] = x + vx + ax * H2; P[j + 1] = y + vy + ay * H2; P[j + 2] = z + vz + az * H2;
    }
    for (let it = 0; it < 4; it++) for (let s = 0; s < NS; s++) {
      if (broken[s]) continue;
      const a = A[s] * 3, b = B[s] * 3, wa = A[s] === grabbed ? 0 : inv[A[s]], wb = B[s] === grabbed ? 0 : inv[B[s]], w = wa + wb; if (!w) continue;
      const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= REST[s]) continue;
      const c = (d - REST[s]) / (d * w) * 0.9;
      P[a] += dx * c * wa; P[a + 1] += dy * c * wa; P[a + 2] += dz * c * wa; P[b] -= dx * c * wb; P[b + 1] -= dy * c * wb; P[b + 2] -= dz * c * wb;
    }
  }
  function tear(rdt) {
    if (!lab) return;
    const wr = Math.max(0, (wind - 0.3) / 0.7), wr2 = wr * wr;
    for (let s = 0; s < NS; s++) {
      if (broken[s] || frac(s) < 1) continue;
      const a = A[s] * 3, b = B[s] * 3, d = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
      if (d > LEN0[s] * STR[s]) { breakSeg(s); continue; }
      if (wr2 > 0) { const rate = (TY[s] === 3 ? 0.05 : TY[s] === 0 ? 0.002 : 0.008) * wr2 * (damaged[A[s]] || damaged[B[s]] ? 14 : 1); if (R() < rate * rdt) breakSeg(s); }
    }
  }

  /* ---------- per-frame ---------- */
  const L_DIR = new THREE.Vector3(-5, 6, 7).normalize(), Hv = new THREE.Vector3(), camDir = new THREE.Vector3();
  const silkBase = ctx.light ? 0.3 : 0.17;
  let simT = 0, lastNow = performance.now();
  if (!lab) buildT = 1e9;

  return {
    update(t) {
      const now = performance.now(), rdt = Math.min(0.5, (now - lastNow) / 1000); lastNow = now;
      dewMat.uniforms.uTime.value = now / 1000;
      dewMat.uniforms.uPx.value = ctx.renderer.domElement.height * 0.9;
      if (buildT < 1e8) { buildT = (now - buildStart) / 1000; if (buildT > TEND + 0.2) { buildT = 1e9; finishAt = now; } }
      if (ctx.reduced && buildT < 1e8) buildT = 1e9;

      // camera lock while a thread is held, so dragging plucks instead of orbiting
      if (grabbed >= 0) {
        rig.theta = grabTheta; rig.phi = grabPhi;
        const th = rig.theta, ph = rig.phi;
        camera.position.set(rig.target.x + rig.radius * Math.sin(ph) * Math.sin(th), rig.target.y + rig.radius * Math.cos(ph), rig.target.z + rig.radius * Math.sin(ph) * Math.cos(th));
        camera.lookAt(rig.target);
      }
      if (!lab) { rig.theta = baseTheta + Math.sin(now / 1000 * 0.07) * 0.25; }
      else if (!ctx.reduced && grabbed < 0) {
        const kc = 1 - Math.pow(1 - 0.025, rdt * 60);
        camF += ((buildT < 1e8 ? 1 : 0) - camF) * kc;
        const fa = (now - finishAt) / 1000, rev = fa > 0 && fa < 4 ? Math.sin(Math.min(1, fa / 4) * Math.PI) : 0; // reveal: slight pull-back past rest, then settle
        const kt = 1 - Math.pow(1 - 0.06, rdt * 60);
        rig.target.x += (baseTarget.x + (sp.pos.x - baseTarget.x) * 0.3 * camF - rig.target.x) * kt;
        rig.target.y += (baseTarget.y + (sp.pos.y - baseTarget.y) * 0.3 * camF - rig.target.y) * kt;
        rig.radius = baseRadius - 1.5 * camF + 0.8 * rev;
      }

      // physics
      if (!ctx.reduced) { const n = Math.min(8, Math.max(1, Math.round(rdt / H))); for (let k = 0; k < n; k++) { simT += H; step(simT, rdt); } tear(rdt); }
      for (let i = 0; i < NN; i++) { const j = i * 3; if (Math.abs(P[j + 1]) > 14 || Math.abs(P[j + 2]) > 14) { P[j + 1] = PP[j + 1] = -20; } }

      // silk lines + glints
      camDir.copy(camera.position).normalize(); Hv.copy(L_DIR).add(camDir).normalize();
      let laid = 0, intact = 0, built = 0;
      const fa2 = (now - finishAt) / 1000, ripR = fa2 > 0 && fa2 < 2.2 && !ctx.reduced ? fa2 * 2.4 : -1, ripA = Math.max(0, 1 - fa2 / 2.2);
      hov.k += (hov.on - hov.k) * (1 - Math.pow(1 - 0.1, rdt * 60));
      hoverS.position.set(hov.x, hov.y, 0.05); hoverS.material.opacity = hov.k * (0.28 + 0.06 * Math.sin(now / 300));
      for (let s = 0; s < NS; s++) {
        const a = A[s] * 3, b = B[s] * 3, o = s * 6, f = frac(s);
        laid += LEN0[s] * f;
        if (f <= 0 || broken[s]) { lPos[o] = lPos[o + 3] = P[a]; lPos[o + 1] = lPos[o + 4] = P[a + 1]; lPos[o + 2] = lPos[o + 5] = P[a + 2]; continue; }
        built++; intact++;
        const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
        lPos[o] = P[a]; lPos[o + 1] = P[a + 1]; lPos[o + 2] = P[a + 2]; lPos[o + 3] = P[a] + dx * f; lPos[o + 4] = P[a + 1] + dy * f; lPos[o + 5] = P[a + 2] + dz * f;
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, th = (dx * Hv.x + dy * Hv.y + dz * Hv.z) / dl;
        const glint = Math.pow(Math.max(0, 1 - th * th), 60) * 0.9;
        const k = (TY[s] === 3 ? 1 : TY[s] === 0 ? 1.25 : 1.1) * silkBase, fresh = f < 1 ? 0.5 : 0;
        let extra = 0;
        if (hov.k > 0.01) { const mx = P[a] + dx * 0.5 - hov.x, my = P[a + 1] + dy * 0.5 - hov.y, m2 = mx * mx + my * my; if (m2 < 1.1) extra += (1.1 - m2) * 0.32 * hov.k; }
        if (ripR > 0) { const dr = Math.hypot(P[a] - HUB.x, P[a + 1] - HUB.y) - ripR; if (dr * dr < 0.25) extra += (1 - dr * dr * 4) * 0.55 * ripA; }
        const r = k + glint * 0.85 + fresh + extra, g = k * 1.04 + glint * 0.85 + fresh * 0.9 + extra, bl = k * 1.12 + glint * 0.8 + fresh * 0.7 + extra * 1.1;
        lCol[o] = lCol[o + 3] = r; lCol[o + 1] = lCol[o + 4] = g; lCol[o + 2] = lCol[o + 5] = bl;
      }
      lGeo.attributes.position.needsUpdate = true; lGeo.attributes.color.needsUpdate = true;

      // dew
      for (let i = 0; i < ND; i++) { const s = dS[i], f = frac(s), a = A[s] * 3, b = B[s] * 3, u = dF[i];
        const v = !broken[s] && f >= u ? 1 : 0; dVis[i] += (v - dVis[i]) * 0.3; if (dVis[i] < 0.02 && !v) dVis[i] = 0;
        dPos[i * 3] = P[a] + (P[b] - P[a]) * u; dPos[i * 3 + 1] = P[a + 1] + (P[b + 1] - P[a + 1]) * u - 0.015; dPos[i * 3 + 2] = P[a + 2] + (P[b + 2] - P[a + 2]) * u; }
      if (ripR > 0) for (let i = 0; i < ND; i++) { const dr = Math.hypot(dPos[i * 3] - HUB.x, dPos[i * 3 + 1] - HUB.y) - ripR; if (dr * dr < 0.2 && dVis[i] > 0.5) dVis[i] = 1 + (1 - dr * dr * 5) * 0.9 * ripA; }
      dGeo.attributes.position.needsUpdate = true; dGeo.attributes.vis.needsUpdate = true;
      for (let i = 0; i < NK; i++) { if (kLife[i] <= 0) { kVis[i] = 0; continue; } const j = i * 3; kLife[i] -= rdt;
        kVel[j + 1] -= 2.2 * rdt; const dmp = Math.pow(0.97, rdt * 60); kVel[j] *= dmp; kVel[j + 1] *= dmp; kVel[j + 2] *= dmp;
        kPos[j] += kVel[j] * rdt; kPos[j + 1] += kVel[j + 1] * rdt; kPos[j + 2] += kVel[j + 2] * rdt; kVis[i] = Math.min(1, kLife[i] * 2); }
      for (let i = 0; i < NK; i++) { const v = kVis[i]; kCol[i * 3] = 0.75 * v; kCol[i * 3 + 1] = 0.82 * v; kCol[i * 3 + 2] = 0.95 * v; }
      kGeo.attributes.position.needsUpdate = true; kGeo.attributes.color.needsUpdate = true;
      flashS.material.opacity = Math.max(0, 0.7 * (1 - (now - flashAt) / 450));

      // spider behaviour
      const bt = buildT;
      if (bt < 1e8) {
        if (bt < TF) { // walk the frame
          let cur = -1; for (let s = 0; s < NS; s++) if (TY[s] === 0 && T0[s] <= bt && T1[s] > bt) cur = s;
          if (cur >= 0) { const f = frac(cur), a = A[cur] * 3, b = B[cur] * 3; sp.target.set(P[a] + (P[b] - P[a]) * f, P[a + 1] + (P[b + 1] - P[a + 1]) * f, P[a + 2]); sp.tfwd.set(P[b] - P[a], P[b + 1] - P[a + 1], 0).normalize(); }
        } else if (bt < TS0) { // at the hub, turning to each radial as it is laid
          sp.target.set(P[hub * 3], P[hub * 3 + 1], P[hub * 3 + 2]);
          const q = Math.min(NR - 1, Math.floor((bt - TF) / (TR / NR))); const r = order[Math.max(0, q)]; sp.tfwd.set(Math.cos(angs[r]), Math.sin(angs[r]), 0);
        } else { // lay the capture spiral, riding its tip
          const j = Math.min(NSP - 2, Math.max(0, Math.floor((bt - TS0) / TS * (NSP - 1)))), s = NS - (NSP - 1) + j, f = frac(s), a = A[s] * 3, b = B[s] * 3;
          sp.target.set(P[a] + (P[b] - P[a]) * f, P[a + 1] + (P[b + 1] - P[a + 1]) * f, P[a + 2] + (P[b + 2] - P[a + 2]) * f);
          vC.set(P[b] - P[a], P[b + 1] - P[a + 1], 0); if (vC.lengthSq() > 1e-6) sp.tfwd.copy(vC.normalize());
        }
      } else {
        sp.target.set(P[hub * 3], P[hub * 3 + 1] - 0.05, P[hub * 3 + 2]); if (sp.pos.distanceTo(sp.target) < 0.05) sp.tfwd.set(0, -1, 0);
        else sp.tfwd.copy(vC.subVectors(sp.target, sp.pos).setZ(0).normalize());
      }
      updateSpider(rdt);

      // prey
      for (const f of flies) {
        if (!f.g.visible) continue;
        if (!f.hit) {
          f.t = Math.min(1, f.t + rdt / 0.7); const e = f.t * f.t; f.g.position.lerpVectors(f.from, f.to, e); f.g.lookAt(f.to);
          if (f.t >= 1) { f.hit = true; const n = f.node, cx = P[n * 3], cy = P[n * 3 + 1];
            emit(cx, cy, P[n * 3 + 2], 26, 2.2); flashAt = now; flashS.position.set(cx, cy, P[n * 3 + 2] + 0.1); flashS.scale.setScalar(2.2);
            for (let i = 0; i < NN; i++) { if (!inv[i]) continue; const d = Math.hypot(P[i * 3] - cx, P[i * 3 + 1] - cy); if (d < 0.7) PP[i * 3 + 2] += 0.12 * (1 - d / 0.7); }
            for (let s = 0; s < NS; s++) { if (broken[s] || frac(s) < 1) continue; const d = Math.hypot((P[A[s] * 3] + P[B[s] * 3]) / 2 - cx, (P[A[s] * 3 + 1] + P[B[s] * 3 + 1]) / 2 - cy); if (d < 0.32 && R() < 0.75) breakSeg(s); }
          }
        } else { const n = f.node; f.g.position.set(P[n * 3], P[n * 3 + 1], P[n * 3 + 2] + 0.05); f.g.children[1].rotation.y = Math.sin(now / 40) * 0.6; }
      }

      // readouts + captions
      if (lab) {
        const done = buildT >= 1e8;
        roSilk.set(`${(laid / totalLen * silkM).toFixed(1)} of ${silkM} m`);
        roIntact.set(`${Math.round((1 - brokeCount / NS) * 100)}%`);
        if (brokeCount >= 12) { wasTorn = true; ctx.done(); }
        if (!done) setCap(bt < TS0 ? 'b1' : 'b2', bt < TS0 ? (C.building || 'Frame, then radials, every one laid from the hub.') : (C.spiral || 'Now the capture spiral, round and round.'));
        else if (wasTorn) setCap('torn', C.torn || 'The most fragile of houses.');
        else setCap('intro', C.intro || '');
      }
    },
    dispose() { canvas.removeEventListener('pointerup', release); canvas.removeEventListener('pointercancel', release); lGeo.dispose(); dGeo.dispose(); },
  };
}
