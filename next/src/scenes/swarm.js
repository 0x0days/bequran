// SWARM — living creatures. Procedural bodies (merged primitives, vertex-coloured) drawn with
// InstancedMesh, driven by small per-agent state machines (trail following, foraging loops,
// flocking circles, docking). One module, five sub-worlds selected by params.variant.
//
// params:
//   variant: 'ants' | 'bees' | 'mosquito' | 'crows' | 'camel'
//   ants:     { workers: 100, males: 8, workerColor, maleColor, workerLabel, maleLabel, speech: 'قَالَتْ نَمْلَةٌ' }
//   bees:     { bees: 36, commands: [{ ar, tr, en }, x3], male: { ar, tr }, female: { ar, tr } }
//   mosquito: { hostLabel, hostAr, parasiteLabel, midges: 14, year: 1922, phrase: 'فَمَا فَوْقَهَا' }
//   crows:    { crows: 30, vigilance: 100, verse: '5:31' }
//   camel:    { liters: 200, minutes: 3, rate: 66.7, mass: 600, seconds: 9 }
// Every number shown in the UI comes from these params (taken from the lesson file).
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stars, glowTex, label, fbm3, rng, fmt, clamp } from './util.js';

export default function create(ctx) {
  const { THREE, scene } = ctx;
  const E = makeKit(ctx);
  const variant = ctx.params.variant || 'ants';
  const world = ({ ants, bees, mosquito, crows, camel }[variant] || ants)(ctx, E);
  // simulations run on wall-clock time (capped), so slow devices still see the colony move in real seconds
  let last = performance.now(), T = 0;
  return {
    update() { const now = performance.now(), rdt = Math.min(.25, (now - last) / 1000); last = now; T += rdt; world.update(T, rdt); },
    dispose() {
      scene.traverse(o => { o.geometry?.dispose(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { x.map?.dispose(); x.dispose(); }); });
    },
  };
}

/* =====================================================================================
   shared kit: geometry parts, instancing helpers
   ===================================================================================== */
function makeKit(ctx) {
  const { THREE } = ctx;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const prep = (geo, color) => {
    const g = geo.index ? geo.toNonIndexed() : geo; geo !== g && geo.dispose();
    if (g.attributes.uv) g.deleteAttribute('uv');
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  };
  // primitive placed by position / scale / euler
  const part = (geo, color, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) => {
    _m.compose(_v.set(...p), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(...s)); geo.applyMatrix4(_m); return prep(geo, color);
  };
  // tapered cylinder between two points
  const seg = (a, b, r0, r1, color, radial = 6) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1);
    _m.compose(A.clone().add(B).multiplyScalar(.5), _q.setFromUnitVectors(UP, d.normalize()), _s.set(1, 1, 1)); g.applyMatrix4(_m); return prep(g, color);
  };
  const sph = (color, p, s, w = 10, h = 8) => part(new THREE.SphereGeometry(1, w, h), color, p, s);
  const merge = parts => { const g = mergeGeometries(parts); parts.forEach(x => x.dispose()); g.computeBoundingSphere(); return g; };
  const dummy = new THREE.Object3D(); dummy.rotation.order = 'YXZ';
  const put = (mesh, i, x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) => {
    dummy.position.set(x, y, z); dummy.rotation.set(pitch, yaw, roll); dummy.scale.setScalar(s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); return dummy.matrix;
  };
  // wing pair attached to a body matrix
  const wl = new THREE.Matrix4(), wm = new THREE.Matrix4(), wq = new THREE.Quaternion(), we = new THREE.Euler(), wp = new THREE.Vector3(), ws = new THREE.Vector3();
  const wings = (mesh, i, body, ox, oy, oz, flap, sweep = 0, sx = 1) => {
    for (let k = 0; k < 2; k++) {
      const side = k ? -1 : 1;
      wl.compose(wp.set(ox * side, oy, oz), wq.setFromEuler(we.set(0, sweep * side, flap * side)), ws.set(side * sx, 1, sx));
      wm.multiplyMatrices(body, wl); mesh.setMatrixAt(i * 2 + k, wm);
    }
  };
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; return m; };
  // terrain plane with height fn and colour fn
  const terrain = (size, segs, H, colorFn) => {
    const g = new THREE.PlaneGeometry(size, size, segs, segs); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = H(x, z); pos.setY(i, y);
      colorFn(c, x, y, z); const fade = clamp(1.25 - Math.hypot(x, z) / (size * 0.5), 0, 1); c.multiplyScalar(fade * fade);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 }));
  };
  // glowing point cloud with per-point alpha attribute (aA) and size (aS)
  const glowPoints = (n, color, size = 1) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(color) }, uSize: { value: size * 40 * ctx.renderer.getPixelRatio() }, map: { value: glowTex() } },
      vertexShader: 'attribute float aA; attribute float aS; uniform float uSize; varying float vA; void main(){ vA=aA; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=uSize*aS/max(.1,-mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uC; uniform sampler2D map; varying float vA; void main(){ float a=texture2D(map,gl_PointCoord).a*vA; if(a<.004) discard; gl_FragColor=vec4(uC*a,a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; return pts;
  };
  const lights = (key = 0xfff1dc, k = 2, amb = 0x334466, ka = .5, rim = null) => {
    const s = new THREE.DirectionalLight(key, k); s.position.set(6, 9, 5); ctx.scene.add(s);
    ctx.scene.add(new THREE.HemisphereLight(amb, 0x120c08, ka));
    if (rim) { const r = new THREE.DirectionalLight(rim, 1.4); r.position.set(-6, 3, -8); ctx.scene.add(r); }
  };
  const tag = (text, o = {}) => label(text, { size: .32, bg: 'rgba(7,8,12,.68)', ...o });
  const arTag = (text, o = {}) => label(text, { size: .55, font: '400 56px Amiri, "Noto Naskh Arabic", serif', color: '#' + ctx.gold.getHexString(), ...o });
  return { part, seg, sph, merge, put, wings, inst, terrain, glowPoints, lights, tag, arTag, dummy };
}

const smooth = t => t * t * (3 - 2 * t);

/* =====================================================================================
   ANTS — a nest on terrain; female wingless workers stream out along pheromone trails
   ===================================================================================== */
function ants(ctx, E) {
  const { THREE, scene, rig, ui, mode } = ctx, P = ctx.params.ants || {}, lab = mode === 'lab';
  const R = rng(21), AS = lab ? 1.55 : 1; // ant scale (lab is viewed closer to the colony)
  rig.radius = lab ? 10 : 11.5; rig.phi = lab ? 0.88 : 1.12; rig.theta = 0.5;
  rig.target.set(0, lab ? -0.3 : 1.6, 0.6);
  E.lights(0xffe2b8, 2.3, 0x40507a, .55, 0x6a7cff);
  scene.add(stars(1500, 150, .6));
  scene.fog = new THREE.FogExp2(0x07080c, 0.035);

  const H = (x, z) => { const r2 = x * x + z * z; return 0.8 * Math.exp(-r2 / 2.4) - 0.6 * Math.exp(-r2 / 0.06) + 0.5 * fbm3(x * .16 + 3, 1.7, z * .16, 4) + 0.05 * fbm3(x * 1.4, 4, z * 1.4, 2); };
  const soil = new THREE.Color('#2e2116'), sand = new THREE.Color('#7a5f3d'), dug = new THREE.Color('#9a7848');
  scene.add(E.terrain(32, 200, H, (c, x, y, z) => {
    const r = Math.hypot(x, z), n = fbm3(x * .9, 2, z * .9, 3);
    c.copy(soil).lerp(sand, clamp(.35 + n * 1.4 + y * .25, 0, 1));
    if (r < 1.7) c.lerp(dug, (1 - r / 1.7) * .7);
    if (r < .32) c.multiplyScalar(r / .32 * .6);
  }));
  // pebbles
  const peb = E.inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#6d6152', roughness: .9, flatShading: true }), 160);
  for (let i = 0; i < 160; i++) { const a = R() * 6.28, d = 1.5 + R() * 12, x = Math.cos(a) * d, z = Math.sin(a) * d; E.put(peb, i, x, H(x, z), z, R() * 6, R(), R(), .03 + R() * R() * .14); }
  scene.add(peb);

  /* food sources + trails */
  const NF = 5, PS = 64, foods = [], paths = [];
  for (let k = 0; k < NF; k++) {
    const a = k / NF * Math.PI * 2 + .4 + (R() - .5) * .5, d = 3.9 + R() * 1.5;
    const fx = Math.cos(a) * d, fz = Math.sin(a) * d; foods.push([fx, fz]);
    const pts = new Float32Array(PS * 3), ph = R() * 6, amp = .5 + R() * .6;
    for (let j = 0; j < PS; j++) {
      const u = j / (PS - 1), bx = Math.cos(a) * (.18 + u * (d - .18)), bz = Math.sin(a) * (.18 + u * (d - .18));
      const off = Math.sin(u * Math.PI) * amp * (Math.sin(u * 6.5 + ph) + .35 * Math.sin(u * 17 + ph * 2));
      const x = bx - Math.sin(a) * off, z = bz + Math.cos(a) * off; pts.set([x, H(x, z) + .03, z], j * 3);
    }
    let L = 0; for (let j = 1; j < PS; j++) L += Math.hypot(pts[j * 3] - pts[j * 3 - 3], pts[j * 3 + 2] - pts[j * 3 - 1]);
    paths.push({ pts, L });
  }
  const seedMat = new THREE.MeshStandardMaterial({ color: '#f5c46a', emissive: ctx.gold, emissiveIntensity: .9, roughness: .5 });
  const seeds = E.inst(new THREE.SphereGeometry(1, 10, 8), seedMat, NF * 14);
  foods.forEach(([fx, fz], k) => { for (let j = 0; j < 14; j++) { const x = fx + (R() - .5) * .7, z = fz + (R() - .5) * .7; E.put(seeds, k * 14 + j, x, H(x, z) + .04, z, R() * 6, 0, 0, 1); seeds.setMatrixAt(k * 14 + j, new THREE.Matrix4().compose(new THREE.Vector3(x, H(x, z) + .04, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(R(), R() * 6, 0)), new THREE.Vector3(.05, .035, .08))); } });
  scene.add(seeds);
  const leafG = new THREE.CircleGeometry(1, 20); leafG.rotateX(-Math.PI / 2);
  const leaves = E.inst(leafG, new THREE.MeshStandardMaterial({ color: '#4c6b2f', roughness: .8, side: THREE.DoubleSide }), NF);
  foods.forEach(([fx, fz], k) => { leaves.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(fx + .5, H(fx + .5, fz) + .02, fz - .3), new THREE.Quaternion().setFromEuler(new THREE.Euler(.1, k, 0)), new THREE.Vector3(.7, 1, .35))); });
  scene.add(leaves);

  // pheromone particles along each trail
  const TP = 220, trail = E.glowPoints(NF * TP, ctx.accent, .9), tpos = trail.geometry.attributes.position.array, ta = trail.geometry.attributes.aA, tS = trail.geometry.attributes.aS.array;
  const tBase = new Float32Array(NF * TP), str = new Float32Array(NF);
  for (let k = 0; k < NF; k++) for (let j = 0; j < TP; j++) {
    const u = R(), q = u * (PS - 1), i0 = Math.floor(q), f = q - i0, p = paths[k].pts, i1 = Math.min(PS - 1, i0 + 1), idx = k * TP + j;
    tpos[idx * 3] = p[i0 * 3] + (p[i1 * 3] - p[i0 * 3]) * f + (R() - .5) * .12; tpos[idx * 3 + 1] = p[i0 * 3 + 1] + .02; tpos[idx * 3 + 2] = p[i0 * 3 + 2] + (p[i1 * 3 + 2] - p[i0 * 3 + 2]) * f + (R() - .5) * .12;
    tBase[idx] = R(); tS[idx] = .5 + R() * .8;
  }
  trail.geometry.attributes.position.needsUpdate = true; scene.add(trail);

  /* creature geometry (faces +z) */
  const antGeo = (body, dark) => E.merge([
    E.sph(body, [0, .055, -.11], [.065, .055, .095]), E.sph(dark, [0, .05, -.035], [.018, .018, .02]),
    E.sph(body, [0, .055, .02], [.035, .032, .06]), E.sph(body, [0, .06, .1], [.045, .04, .045]),
    E.seg([.02, .08, .13], [.07, .12, .22], .005, .003, dark, 4), E.seg([-.02, .08, .13], [-.07, .12, .22], .005, .003, dark, 4),
    E.seg([.012, .05, .14], [.0, .04, .165], .008, .002, dark, 4), E.seg([-.012, .05, .14], [.0, .04, .165], .008, .002, dark, 4),
    ...[-1, 1].flatMap(s => [[.04, -.06], [.0, .0], [-.03, .06]].flatMap(([z, dz]) => [
      E.seg([s * .02, .05, z], [s * .1, .07, z + dz * .6], .007, .006, dark, 4), E.seg([s * .1, .07, z + dz * .6], [s * .16, 0, z + dz * 1.5], .006, .004, dark, 4)])),
  ]);
  const wc = new THREE.Color(P.workerColor || '#fbbf24');
  const workerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .2, emissive: wc, emissiveIntensity: .18 });
  const maleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .1 });
  const NW = lab ? Math.min(400, P.workers || 100) : 160, NM = P.males ?? 8;
  const workers = E.inst(antGeo(wc.clone().multiplyScalar(.75).getStyle(), '#3a2410'), workerMat, NW); scene.add(workers);
  const males = E.inst(antGeo(P.maleColor || '#94a3b8', '#2a2f38'), maleMat, NM); scene.add(males);
  const wingG = new THREE.PlaneGeometry(.3, .09); wingG.translate(.13, 0, 0); wingG.rotateX(-Math.PI / 2);
  const maleWings = E.inst(wingG, new THREE.MeshStandardMaterial({ color: '#dfe8ff', transparent: true, opacity: .42, side: THREE.DoubleSide, emissive: '#7d8fb0', emissiveIntensity: .35, depthWrite: false }), NM * 2); scene.add(maleWings);
  const carry = E.inst(new THREE.SphereGeometry(1, 8, 6), seedMat, NW); scene.add(carry);

  /* agents */
  const st = new Uint8Array(NW), u = new Float32Array(NW), pk = new Uint8Array(NW), lat = new Float32Array(NW), spd = new Float32Array(NW), dep = new Float32Array(NW), tmr = new Float32Array(NW), cr = new Uint8Array(NW);
  // states: 0 idle near nest (hidden unless scout), 1 out, 2 at food, 3 back, 4 hidden inside
  for (let i = 0; i < NW; i++) { pk[i] = i % NF; lat[i] = (R() - .5) * .16; spd[i] = .7 + R() * .35; st[i] = 4; dep[i] = i * .07 + R() * .1; }
  const scouts = 5; for (let i = 0; i < scouts; i++) st[i] = 0;
  let released = !lab, recall = false, tRel = 0, speakerIdx = -1;
  if (!lab) for (let i = 0; i < NW; i++) { st[i] = R() < .5 ? 1 : 3; u[i] = R(); cr[i] = st[i] === 3 ? 1 : 0; }
  const mx = new Float32Array(NM), mz = new Float32Array(NM), mh = new Float32Array(NM);
  for (let i = 0; i < NM; i++) { const a = R() * 6.28, d = .5 + R() * .6; mx[i] = Math.cos(a) * d; mz[i] = Math.sin(a) * d; mh[i] = R() * 6.28; }
  const ix = new Float32Array(scouts), iz = new Float32Array(scouts), ih = new Float32Array(scouts);
  for (let i = 0; i < scouts; i++) { const a = R() * 6.28; ix[i] = Math.cos(a) * .6; iz[i] = Math.sin(a) * .6; ih[i] = a; }

  const pp = (k, uu, o) => { const p = paths[k].pts, q = clamp(uu, 0, 1) * (PS - 1), i0 = Math.min(PS - 2, Math.floor(q)), f = q - i0; for (let c = 0; c < 3; c++) o[c] = p[i0 * 3 + c] + (p[i0 * 3 + 3 + c] - p[i0 * 3 + c]) * f; o[3] = p[i0 * 3 + 3] - p[i0 * 3]; o[4] = p[i0 * 3 + 5] - p[i0 * 3 + 2]; return o; };
  const tmp = new Float32Array(5);

  /* UI */
  let roW, roM, cap, speech;
  const total = NW;
  if (lab) {
    roW = ui.readout(P.workerLabel || 'Female workers outside', `0 / ${total}`);
    roM = ui.readout(P.maleLabel || 'Winged males outside', '0');
    ui.button('Trigger the colony', () => {
      if (released && !recall) return; released = true; recall = false; tRel = tNow;
      for (let i = 0; i < NW; i++) { if (st[i] === 4 || st[i] === 0) { st[i] = 4; dep[i] = tNow + i * .028 + R() * .08; u[i] = 0; } }
      cap.set(`The colony stirs: <b>female worker ants</b> stream out along pheromone trails to the food. The winged males stay at the nest.`);
      ctx.tween(rig, { radius: 11.5, phi: .82, theta: rig.theta + .5 }, { duration: 3.5 });
      setTimeout(() => ctx.done(), 2600);
    });
    ui.button(`${P.speech || 'قَالَتْ نَمْلَةٌ'} · "Enter your homes"`, () => {
      if (!released) return; recall = true;
      let best = -1, bu = -1; for (let i = 0; i < NW; i++) if ((st[i] === 1 || st[i] === 2) && u[i] > bu) { bu = u[i]; best = i; }
      speakerIdx = best; speakT = tNow;
      for (let i = 0; i < NW; i++) if (st[i] === 1 || st[i] === 2) { st[i] = 3; }
      if (best >= 0) { pp(pk[best], u[best], tmp); ctx.tween(rig.target, { x: tmp[0] * .6, y: tmp[1] * .6 - .1, z: tmp[2] * .6 }, { duration: 2 }); ctx.tween(rig, { radius: 8.6, phi: .95 }, { duration: 2 }); }
      cap.set(`<span lang="ar" dir="rtl">${P.speech || 'قَالَتْ نَمْلَةٌ'}</span>, "a <b>female</b> ant said": the worker outside warns the colony, and the wingless workers walk home.`);
      ctx.done();
    });
    cap = ui.caption('Female workers forage; the winged males (grey) stay at the nest. Trigger the colony.');
    speech = E.arTag(P.speech || 'قَالَتْ نَمْلَةٌ', { size: .42 }); speech.visible = false; scene.add(speech);
    const mt = E.tag('♂ winged males stay', { size: .26 }); mt.position.set(0, 1.55, 0); scene.add(mt);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(.16, .2, 40), new THREE.MeshBasicMaterial({ color: ctx.gold, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);
  // dust kicked up at the nest mouth as workers emerge
  const DN = 120, dust = E.glowPoints(DN, '#c9a774', .55), dP = dust.geometry.attributes.position.array, dA = dust.geometry.attributes.aA.array, dV = new Float32Array(DN * 3), dL = new Float32Array(DN);
  let dNext = 0; scene.add(dust);
  const puff = (x, z, n = 2) => { if (ctx.reduced) return; for (let k = 0; k < n; k++) { const q = dNext; dNext = (dNext + 1) % DN; const a = R() * 6.28; dP.set([x, H(x, z) + .03, z], q * 3); dV.set([Math.cos(a) * (.2 + R() * .35), .25 + R() * .4, Math.sin(a) * (.2 + R() * .35)], q * 3); dL[q] = 1; } };
  // hover: workers sidestep the cursor on the ground
  const cur = new THREE.Vector3(0, -99, 0), rcA = new THREE.Raycaster(), gPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.35), push = new Float32Array(NW);
  let curOn = 0;
  if (lab) ctx.onPointer((x, y) => { rcA.setFromCamera(new THREE.Vector2(x, y), ctx.camera); curOn = rcA.ray.intersectPlane(gPlane, cur) ? 1 : 0; });
  let speakT = -9;

  let tNow = 0, lastW = -1, wLast = performance.now(), wT = 0;
  return {
    update(_t, _dt) {
      // own wall clock with a looser cap than the shared one, so the stream reads within seconds even at 1-3 fps
      const now = performance.now(), dt = Math.min(.6, (now - wLast) / 1000); wLast = now; wT += dt;
      const t = wT; tNow = t;
      const rush = released && !recall ? 1 + 1.2 * clamp(1 - (t - tRel) / 6, 0, 1) : 1;
      let out = 0;
      for (let i = 0; i < NW; i++) {
        let s = st[i];
        if (s === 4) { if (released && !recall && t > dep[i]) { st[i] = s = 1; u[i] = 0; cr[i] = 0; if (i % 2 === 0) puff(0, 0, 2); } }
        const k = pk[i], L = paths[k].L, v = spd[i] * (recall ? 2.4 : s === 1 ? rush : 1);
        if (s === 1) { u[i] += v * dt / L; str[k] = Math.min(1, str[k] + dt * .045); if (u[i] >= 1) { st[i] = s = 2; tmr[i] = .5 + R() * .8; } }
        else if (s === 2) { tmr[i] -= dt; if (tmr[i] <= 0) { st[i] = s = 3; cr[i] = 1; } }
        else if (s === 3) { u[i] -= v * dt / L; str[k] = Math.min(1, str[k] + dt * .02); if (u[i] <= 0) { if (released && !recall) { st[i] = s = 1; u[i] = 0; cr[i] = 0; } else { st[i] = s = 4; } } }
        if (s === 0) {
          ih[i] += Math.sin(t * 1.3 + i * 7) * dt * 2; ix[i] += Math.sin(ih[i]) * dt * .25; iz[i] += Math.cos(ih[i]) * dt * .25;
          const r = Math.hypot(ix[i], iz[i]); if (r > .9) { ih[i] = Math.atan2(-ix[i], -iz[i]); }
          if (released && !recall) { st[i] = 4; dep[i] = t + R() * .5; }
          E.put(workers, i, ix[i], H(ix[i], iz[i]) + .01, iz[i], ih[i], 0, 0, AS); E.put(carry, i, 0, -50, 0, 0, 0, 0, 0); continue;
        }
        if (s === 4) { E.put(workers, i, 0, -50, 0, 0, 0, 0, 0); E.put(carry, i, 0, -50, 0, 0, 0, 0, 0); continue; }
        out++;
        pp(k, u[i], tmp); const tl = Math.hypot(tmp[3], tmp[4]) || 1, nx = -tmp[4] / tl, nz = tmp[3] / tl;
        let pu = 0; if (curOn) { const ddx = tmp[0] - cur.x, ddz = tmp[2] - cur.z, dd = Math.hypot(ddx, ddz); if (dd < .9) pu = (1 - dd / .9) * .45 * Math.sign(ddx * nx + ddz * nz || 1); }
        push[i] += (pu - push[i]) * Math.min(1, dt * 6);
        const o = lat[i] + push[i] + Math.sin(t * 7 + i) * .012, x = tmp[0] + nx * o, z = tmp[2] + nz * o, y = H(x, z) + .005;
        const dir = s === 3 ? -1 : 1, yaw = Math.atan2(tmp[3] * dir, tmp[4] * dir) + (s === 2 ? Math.sin(t * 5 + i) * .8 : Math.sin(t * 9 + i) * .12);
        E.put(workers, i, x, y, z, yaw, 0, 0, AS * (i === speakerIdx ? 1.4 : 1));
        if (cr[i]) { E.put(carry, i, x + Math.sin(yaw) * .19 * AS, y + .07 * AS, z + Math.cos(yaw) * .19 * AS, yaw, 0, 0, .045 * AS); } else E.put(carry, i, 0, -50, 0, 0, 0, 0, 0);
        if (i === speakerIdx && speech) { const pk_ = smooth(clamp((t - speakT) / .7, 0, 1)), pop = 1 + .35 * Math.sin(pk_ * Math.PI); speech.visible = true; speech.material.opacity = pk_; speech.position.set(x, y + .45 + .3 * pk_, z); if (!speech.userData.s0) speech.userData.s0 = speech.scale.clone(); speech.scale.copy(speech.userData.s0).multiplyScalar(pk_ * pop); ring.visible = true; ring.position.set(x, y + .02, z); const rq = ((t - speakT) * 1.2) % 1; ring.scale.setScalar(1 + rq * 2.2); ring.material.opacity = 1 - rq; }
      }
      if (speakerIdx >= 0 && st[speakerIdx] === 4) { speakerIdx = -1; if (speech) speech.visible = false; ring.visible = false; }
      workers.instanceMatrix.needsUpdate = true; carry.instanceMatrix.needsUpdate = true;
      // males: winged, wander on the mound, never leave
      for (let i = 0; i < NM; i++) {
        mh[i] += Math.sin(t * .9 + i * 3) * dt * 1.5; mx[i] += Math.sin(mh[i]) * dt * .12; mz[i] += Math.cos(mh[i]) * dt * .12;
        const r = Math.hypot(mx[i], mz[i]); if (r > 1.15 || r < .35) mh[i] = Math.atan2(-mx[i], -mz[i]) + (r < .35 ? Math.PI : 0);
        const mm = E.put(males, i, mx[i], H(mx[i], mz[i]) + .01, mz[i], mh[i], 0, 0, 1.15 * AS);
        E.wings(maleWings, i, mm, .02, .1, -.02, .12 + .05 * Math.sin(t * 3 + i), -.55);
      }
      males.instanceMatrix.needsUpdate = true; maleWings.instanceMatrix.needsUpdate = true;
      // trails fade slowly, flicker
      for (let k = 0; k < NF; k++) str[k] = Math.max(0, str[k] - dt * .006);
      const a = ta.array; for (let k = 0; k < NF; k++) for (let j = 0; j < TP; j++) { const idx = k * TP + j; a[idx] = str[k] * (.35 + .65 * (.5 + .5 * Math.sin(t * 2.2 + tBase[idx] * 40))); }
      ta.needsUpdate = true;
      for (let q = 0; q < DN; q++) { if (dL[q] > 0) { dL[q] -= dt * .8; dV[q * 3 + 1] -= dt * .35; for (let c = 0; c < 3; c++) { dP[q * 3 + c] += dV[q * 3 + c] * dt; dV[q * 3 + c] *= 1 - Math.min(1, dt * 1.5); } dA[q] = Math.max(0, dL[q]) * .55; } else dA[q] = 0; }
      dust.geometry.attributes.position.needsUpdate = true; dust.geometry.attributes.aA.needsUpdate = true;
      if (lab && out !== lastW) { lastW = out; roW.set(`${out} / ${total}`); roM.set('0'); }
    },
  };
}

/* =====================================================================================
   BEES — combs hanging in a tree on a mountain flank; female workers fly to the flowers
   ===================================================================================== */
function bees(ctx, E) {
  const { THREE, scene, rig, ui, mode } = ctx, P = ctx.params.bees || {}, lab = mode === 'lab';
  const R = rng(5);
  rig.radius = lab ? 12 : 12; rig.phi = lab ? 1.2 : 1.32; rig.theta = 0.15; rig.target.set(lab ? -.4 : 0, lab ? 1.5 : 2.6, 0);
  E.lights(0xffe8c0, 2.4, 0x5a6aa0, .6, 0xffb347);
  scene.add(stars(1600, 150, .6));
  scene.fog = new THREE.FogExp2(0x07080c, 0.03);
  const H = (x, z) => .35 * fbm3(x * .15, 2, z * .15, 4) + Math.max(0, -x - 4) * .25;
  const g1 = new THREE.Color('#1f3a1c'), g2 = new THREE.Color('#4d6b2a'), rk = new THREE.Color('#5a5147');
  scene.add(E.terrain(34, 140, H, (c, x, y, z) => { c.copy(g1).lerp(g2, clamp(.5 + fbm3(x * .7, 1, z * .7, 3) * 1.5, 0, 1)); if (x < -4) c.lerp(rk, clamp((-x - 4) * .4, 0, 1)); }));
  // mountain behind
  const mg = new THREE.ConeGeometry(6, 8, 48, 24, true), mp = mg.attributes.position, mv = new THREE.Vector3();
  for (let i = 0; i < mp.count; i++) { mv.fromBufferAttribute(mp, i); const k = 1 + .25 * fbm3(mv.x * .4, mv.y * .4, mv.z * .4, 4); mp.setXYZ(i, mv.x * k, mv.y, mv.z * k); }
  mg.computeVertexNormals();
  const mountain = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: '#3a3530', roughness: 1, flatShading: true })); mountain.position.set(-8, 3, -7); scene.add(mountain);

  /* tree with hanging combs */
  const HIVE = new THREE.Vector3(-3.6, 2.6, .2);
  const bark = '#3b2a1e';
  const tree = new THREE.Mesh(E.merge([
    E.seg([-4.4, H(-4.4, 0), 0], [-4.3, 3.6, 0], .32, .22, bark, 9), E.seg([-4.3, 3.6, 0], [-2.2, 3.6, .2], .2, .08, bark, 8),
    E.seg([-4.3, 3.6, 0], [-4.8, 5.2, -.5], .2, .07, bark, 8), E.seg([-4.35, 3.3, 0], [-5.6, 4.4, .6], .15, .05, bark, 7),
    E.seg([-3, 3.6, .1], [-2.3, 4.6, -.2], .08, .03, bark, 6),
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })); scene.add(tree);
  const foliage = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#2c4a22', roughness: .9, flatShading: true }), 14);
  for (let i = 0; i < 14; i++) foliage.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(-4.2 + (R() - .5) * 3, 4.6 + R() * 1.4, (R() - .5) * 2.2), new THREE.Quaternion(), new THREE.Vector3().setScalar(.7 + R() * .6)));
  scene.add(foliage);
  // honeycomb texture
  const hexTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#7a4a10'; g.fillRect(0, 0, 256, 256);
    const r = 11, w = r * Math.sqrt(3); for (let y = -1; y < 18; y++) for (let x = -1; x < 14; x++) { const cx = x * w + (y & 1) * w / 2, cy = y * r * 1.5; g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; g.lineTo(cx + Math.cos(a) * (r - 1.6), cy + Math.sin(a) * (r - 1.6)); } g.closePath(); g.fillStyle = `hsl(${36 + Math.random() * 8},90%,${42 + Math.random() * 22}%)`; g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t; })();
  const combMat = new THREE.MeshStandardMaterial({ map: hexTex, emissiveMap: hexTex, emissive: '#ffffff', emissiveIntensity: .25, roughness: .45 });
  const combs = new THREE.Group(); combs.position.copy(HIVE); scene.add(combs);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), combMat); m.scale.set(.75 - i * .06, 1.05 - i * .1, .1); m.position.set(0, -.15 + i * .04, (i - 1.5) * .26); combs.add(m); }
  combs.position.y = 2.75;

  /* flowers */
  const NF = 34, flowers = [];
  const stemG = new THREE.CylinderGeometry(.015, .02, 1, 5); stemG.translate(0, .5, 0);
  const stems = E.inst(stemG, new THREE.MeshStandardMaterial({ color: '#3f6a2a' }), NF);
  const petalParts = []; for (let k = 0; k < 6; k++) { const g = E.sph('#ffffff', [.14, 0, 0], [.13, .025, .06], 12, 6); g.rotateY(k / 6 * Math.PI * 2); petalParts.push(g); }
  const petals = E.inst(E.merge(petalParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide }), NF);
  const centers = E.inst(new THREE.SphereGeometry(.07, 12, 8), new THREE.MeshStandardMaterial({ color: '#ffcf4a', emissive: ctx.gold, emissiveIntensity: 1.3 }), NF);
  const pal = ['#f472b6', '#c084fc', '#fb7185', '#fde68a', '#f9fafb', '#a78bfa'].map(c => new THREE.Color(c));
  for (let i = 0; i < NF; i++) {
    const x = .5 + R() * 5.5, z = (R() - .5) * 6, h = .5 + R() * .7, y = H(x, z);
    flowers.push(new THREE.Vector3(x, y + h + .04, z));
    stems.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - .5) * .2, 0, (R() - .5) * .2)), new THREE.Vector3(1, h, 1)));
    petals.setMatrixAt(i, new THREE.Matrix4().compose(flowers[i], new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - .5) * .4, R() * 6, (R() - .5) * .4)), new THREE.Vector3().setScalar(.9 + R() * .5)));
    centers.setMatrixAt(i, new THREE.Matrix4().makeTranslation(flowers[i].x, flowers[i].y + .02, flowers[i].z)); petals.setColorAt(i, pal[i % pal.length]);
  }
  scene.add(stems, petals, centers);

  /* bees */
  const beeParts = [];
  for (let k = 0; k < 7; k++) { const z = -.2 + k * .045, w = Math.sin((k + .5) / 7 * Math.PI) * .075 + .02; beeParts.push(E.sph(k % 2 ? '#1a1208' : '#f2b31c', [0, 0, z - .04], [w, w * .95, .03], 10, 6)); }
  beeParts.push(E.sph('#6b4a1a', [0, .005, .06], [.06, .055, .06]), E.sph('#1a1208', [0, 0, .13], [.045, .045, .04]),
    E.seg([.015, .03, .16], [.04, .07, .22], .004, .003, '#1a1208', 4), E.seg([-.015, .03, .16], [-.04, .07, .22], .004, .003, '#1a1208', 4));
  const NB = lab ? (P.bees || 36) : 48;
  const beeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, emissive: '#3a2400', emissiveIntensity: .5 });
  const beesM = E.inst(E.merge(beeParts), beeMat, NB); scene.add(beesM);
  const wg = new THREE.CircleGeometry(1, 16); wg.scale(.13, .05, 1); wg.translate(.12, 0, 0); wg.rotateX(-Math.PI / 2);
  const bw = E.inst(wg, new THREE.MeshBasicMaterial({ color: '#dbe8ff', transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false }), NB * 2); scene.add(bw);
  const nectar = E.glowPoints(NB * 6, ctx.gold, .6); scene.add(nectar);
  const nP = nectar.geometry.attributes.position.array, nA = nectar.geometry.attributes.aA.array;

  // paths (ways made easy): glowing curves hive->flower, drawn on "follow" command
  const ways = new THREE.Group(); scene.add(ways);
  const wayMat = new THREE.LineBasicMaterial({ color: ctx.gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const curves = flowers.map((f, i) => { const a = HIVE.clone().add(new THREE.Vector3(.5, -.4, 0)); const c = new THREE.CubicBezierCurve3(a, a.clone().add(new THREE.Vector3(1.5, 1.2 + (i % 5) * .3, (R() - .5) * 2)), f.clone().add(new THREE.Vector3(-1, 1.6, 0)), f.clone().add(new THREE.Vector3(0, .12, 0))); return c; });
  curves.forEach((c, i) => { if (i % 2) return; ways.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(c.getPoints(48)), wayMat)); });

  // agents: 0 at comb (crawl), 1 flying out, 2 at flower, 3 flying home
  const st = new Uint8Array(NB), u = new Float32Array(NB), fi = new Uint16Array(NB), tm = new Float32Array(NB), ph = new Float32Array(NB);
  for (let i = 0; i < NB; i++) { fi[i] = (R() * NF) | 0; ph[i] = R() * 6.28; st[i] = 0; tm[i] = R() * 3; }
  let foraging = !lab, combGlow = .25;
  if (!lab) for (let i = 0; i < NB; i++) { st[i] = 1 + ((R() * 3) | 0); u[i] = R(); }
  const cmds = P.commands || [{ ar: 'ٱتَّخِذِى', tr: 'ittakhidhī', en: 'Take houses' }, { ar: 'كُلِى', tr: 'kulī', en: 'Eat' }, { ar: 'فَٱسْلُكِى', tr: 'faslukī', en: 'Follow the ways' }];
  let roC, roG, roO, cap, arL;
  const issued = new Set(), btn = s => s.replace(/ٱ/g, 'ا');
  const startForage = () => { if (foraging) return; foraging = true; for (let i = 0; i < NB; i++) tm[i] = i * .14 + R() * .2; };
  if (lab) {
    roC = ui.readout('Command', '—'); roG = ui.readout('Grammar', '—'); roO = ui.readout('Female workers foraging', `0 / ${NB}`);
    arL = E.arTag('', { size: .8 }); arL.visible = false; scene.add(arL);
    const show = (i, at) => { const c = cmds[i]; arL.userData.setText(btn(c.ar)); arL.visible = true; arL.position.copy(at); arL.material.opacity = 0; ctx.tween(arL.material, { opacity: 1 }, { duration: .6 }); roC.set(`${btn(c.ar)} · ${c.tr}`); roG.set('feminine (-ī)'); issued.add(i); if (issued.has(1) || issued.size === 3) ctx.done(); };
    ui.button(`${btn(cmds[0].ar)} · ${cmds[0].en}`, () => {
      show(0, HIVE.clone().add(new THREE.Vector3(0, 1.4, 0)));
      ctx.tween(rig.target, { x: -2.6, y: 2.4, z: 0 }, { duration: 1.6 }); ctx.tween(rig, { radius: 6.5 }, { duration: 1.6 });
      const o = { v: .25 }; ctx.tween(o, { v: 1.1 }, { duration: 1.5 }); const tick = () => { combGlow = o.v; if (o.v < 1.09) requestAnimationFrame(tick); }; tick();
      cap.set(`"Take for yourself houses in the mountains and trees" (<span lang="ar">${cmds[0].ar}</span>, ${cmds[0].tr}): addressed to a <b>female</b> builder.`);
    });
    ui.button(`${btn(cmds[1].ar)} · ${cmds[1].en}`, () => {
      show(1, new THREE.Vector3(3, 3.4, 0)); startForage();
      ctx.tween(rig.target, { x: .5, y: 1.3, z: 0 }, { duration: 1.6 }); ctx.tween(rig, { radius: 11 }, { duration: 1.6 });
      cap.set(`Not <span lang="ar">${P.male?.ar || 'كُلْ'}</span> (${P.male?.tr || 'kul'}, masculine) but <span lang="ar">${cmds[1].ar}</span> (${cmds[1].tr}, <b>feminine</b>): the workers who leave the hive to feed on the flowers are females.`);
    });
    ui.button(`${btn(cmds[2].ar)} · ${cmds[2].en}`, () => {
      show(2, new THREE.Vector3(0, 4.3, 0)); startForage(); ctx.tween(wayMat, { opacity: .55 }, { duration: 1.4 });
      cap.set(`"Follow the ways of your Lord made easy" (<span lang="ar">${cmds[2].ar}</span>, ${cmds[2].tr}). All three commands carry the feminine <b>-ī</b>.`);
    });
    cap = ui.caption('Three commands are given to the bee in 16:68–69. Issue each one.');
  } else { wayMat.opacity = .25; combGlow = .7; }

  const pos = new THREE.Vector3(), prev = new THREE.Vector3(), hv = new THREE.Vector3();
  let lastO = -1;
  return {
    update(t, dt) {
      combMat.emissiveIntensity = combGlow * (.85 + .15 * Math.sin(t * 2));
      let out = 0, np = 0;
      for (let i = 0; i < NB; i++) {
        let s = st[i]; const c = curves[fi[i]], sp = .32 + (i % 7) * .02;
        if (s === 0) { tm[i] -= dt; if (foraging && tm[i] < 0) { st[i] = s = 1; u[i] = 0; } }
        if (s === 1) { u[i] += dt * sp; if (u[i] >= 1) { st[i] = s = 2; tm[i] = 1.2 + R() * 1.8; } }
        else if (s === 2) { tm[i] -= dt; if (tm[i] < 0) { st[i] = s = 3; u[i] = 1; } }
        else if (s === 3) { u[i] -= dt * sp; if (u[i] <= 0) { st[i] = s = 0; tm[i] = .5 + R() * 2; fi[i] = (R() * NF) | 0; } }
        let yaw, pitch = 0;
        if (s === 0) {
          const a = t * .5 + ph[i], cs = Math.cos(a), sn = Math.sin(a * 1.3);
          pos.set(HIVE.x + cs * .75, combs.position.y - .2 + sn * .65, HIVE.z + ((i % 4) - 1.5) * .26 + (i % 2 ? .07 : -.07));
          yaw = (i % 2 ? 0 : Math.PI) + Math.sin(t + i); pitch = -Math.PI / 2 * .8 * Math.sign(Math.cos(a * 1.3));
          prev.copy(pos);
        } else {
          c.getPoint(clamp(u[i], 0, 1), pos);
          const w = Math.sin(clamp(u[i], 0, 1) * Math.PI); pos.x += Math.sin(t * 3 + ph[i]) * .18 * w; pos.y += Math.sin(t * 4.3 + ph[i]) * .14 * w; pos.z += Math.cos(t * 2.7 + ph[i]) * .2 * w;
          if (s === 2) { pos.y += .05 + .03 * Math.sin(t * 9 + i); pos.x += Math.sin(t * 1.7 + ph[i]) * .05; }
          hv.subVectors(pos, prev); const hl = Math.hypot(hv.x, hv.z);
          yaw = hl > 1e-4 ? Math.atan2(hv.x, hv.z) : ph[i]; pitch = s === 2 ? .3 : -Math.atan2(hv.y, hl + 1e-4) * .5;
          if (hl > 1e-4) ph[i] = yaw; prev.copy(pos); out++;
          if (s === 2 && np < NB * 6) for (let k = 0; k < 2; k++) { const f = flowers[fi[i]], q = (t * 1.5 + k * .5 + i * .13) % 1; nP[np * 3] = f.x + (pos.x - f.x) * q; nP[np * 3 + 1] = f.y + (pos.y - f.y) * q + .02; nP[np * 3 + 2] = f.z + (pos.z - f.z) * q; nA[np] = Math.sin(q * Math.PI) * .9; np++; }
        }
        const m = E.put(beesM, i, pos.x, pos.y, pos.z, yaw, pitch, 0, lab ? .78 : 1);
        E.wings(bw, i, m, .03, .05, .04, s === 0 ? .15 + .1 * Math.sin(t * 30 + i) : .2 + .9 * Math.abs(Math.sin(t * 38 + i)), .15);
      }
      for (let k = np; k < NB * 6; k++) nA[k] = 0;
      nectar.geometry.attributes.position.needsUpdate = true; nectar.geometry.attributes.aA.needsUpdate = true;
      beesM.instanceMatrix.needsUpdate = true; bw.instanceMatrix.needsUpdate = true;
      if (lab && out !== lastO) { lastO = out; roO.set(`${out} / ${NB}`); }
      if (arL?.visible) arL.position.y += Math.sin(t * 1.5) * .0015;
    },
  };
}

/* =====================================================================================
   MOSQUITO — a female mosquito in close-up; midges dock on her back ("what is above it")
   ===================================================================================== */
function mosquito(ctx, E) {
  const { THREE, scene, rig, ui, mode } = ctx, P = ctx.params.mosquito || {}, lab = mode === 'lab';
  const R = rng(9);
  rig.radius = lab ? 8.2 : 8; rig.phi = lab ? 1.12 : 1.25; rig.theta = 1.05; rig.target.set(0, lab ? .25 : 1.2, 0);
  E.lights(0xfff1e0, 2.2, 0x3b4c7a, .7, 0x7dd3fc);
  const key2 = new THREE.PointLight(ctx.accent, 8, 12); key2.position.set(-2, 3, 3); scene.add(key2);
  // floating spores / bokeh
  const NS = 500, spores = E.glowPoints(NS, '#9fb8d8', 1.2), sp = spores.geometry.attributes.position.array, sa = spores.geometry.attributes.aA.array, ss = spores.geometry.attributes.aS.array;
  for (let i = 0; i < NS; i++) { sp.set([(R() - .5) * 26, (R() - .5) * 16, (R() - .5) * 26], i * 3); sa[i] = .05 + R() * .18; ss[i] = .5 + R() * 2.5; }
  spores.geometry.attributes.position.needsUpdate = true; scene.add(spores);

  /* host: female mosquito, built facing +z, length ~4.2 */
  const host = new THREE.Group(); scene.add(host);
  const cuticle = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, metalness: .1, clearcoat: .6, clearcoatRoughness: .4, sheen: .6, sheenColor: new THREE.Color('#8fa3c0') });
  const body = new THREE.Mesh(E.merge([
    E.sph('#3d3a35', [0, .15, .55], [.42, .42, .55], 24, 18), // thorax
    E.sph('#2b2925', [0, .25, .62], [.3, .28, .38], 18, 12), // scutum hump
    E.sph('#2a2724', [0, .02, 1.15], [.22, .22, .2], 18, 14), // head
    E.sph('#120f0d', [.13, .06, 1.25], [.11, .14, .11], 12, 10), E.sph('#120f0d', [-.13, .06, 1.25], [.11, .14, .11], 12, 10), // eyes
    E.seg([0, -.05, 1.3], [0, -.55, 2.65], .03, .008, '#1d1b18', 6), // proboscis
    E.seg([.04, 0, 1.3], [.07, -.25, 1.85], .022, .015, '#3a3630', 5), E.seg([-.04, 0, 1.3], [-.07, -.25, 1.85], .022, .015, '#3a3630', 5), // palps
    ...[-1, 1].flatMap(s => { const parts = [E.seg([s * .07, .12, 1.28], [s * .35, .55, 2.05], .012, .005, '#3a352e', 4)]; for (let k = 1; k < 9; k++) { const q = k / 9; parts.push(E.seg([s * (.07 + .28 * q), .12 + .43 * q, 1.28 + .77 * q], [s * (.07 + .28 * q + .06), .12 + .43 * q + .02, 1.28 + .77 * q - .03], .003, .001, '#6c6458', 3)); } return parts; }),
    E.sph('#d9d3c4', [.06, .5, .7], [.05, .02, .3]), E.sph('#d9d3c4', [-.06, .5, .7], [.05, .02, .3]), // scutum stripes (Aedes-like)
  ]), cuticle); host.add(body);
  // abdomen: 8 segments, engorged with blood (translucent shell + glowing core)
  const abd = new THREE.Group(); abd.position.set(0, .05, .05); abd.rotation.x = -.12; host.add(abd);
  const shellMat = new THREE.MeshPhysicalMaterial({ color: '#4a2a26', roughness: .3, transparent: true, opacity: .72, clearcoat: .8, emissive: '#5a0a0a', emissiveIntensity: .4 });
  const bandMat = new THREE.MeshStandardMaterial({ color: '#a39a86', roughness: .6 });
  const blood = new THREE.MeshBasicMaterial({ color: '#ff2a2a' });
  const segs = [];
  for (let k = 0; k < 8; k++) {
    const z = -k * .36, w = .36 * Math.sin((k + 1.2) / 9.2 * Math.PI) + .08;
    const sg = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), shellMat); sg.scale.set(w, w * .9, .24); sg.position.z = z; abd.add(sg); segs.push(sg);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1, .03, 6, 32), bandMat); band.scale.set(w * .96, w * .87, 1); band.position.z = z - .2; abd.add(band);
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), blood); core.scale.set(w * .62, w * .55, .18); core.position.z = z; abd.add(core);
  }
  // legs: 6 jointed, banded (stripe texture along tube)
  const stripe = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 4; const g = c.getContext('2d'); for (let x = 0; x < 128; x++) { g.fillStyle = (x % 16) < 4 ? '#e8e2d2' : '#24211d'; g.fillRect(x, 0, 1, 4); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const legMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: .5 });
  [[.55, .25, 1, 2.2], [.45, -.05, 1.2, .2], [.6, -.25, .8, -1.9]].forEach(([z0, , spread, reach]) => [-1, 1].forEach(s => {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * .25, -.05, z0), new THREE.Vector3(s * (.9 * spread), .9, z0 + reach * .25), new THREE.Vector3(s * (1.6 * spread), -.2, z0 + reach * .6), new THREE.Vector3(s * (2.0 * spread), -1.5, z0 + reach)]);
    host.add(new THREE.Mesh(new THREE.TubeGeometry(c, 48, .03, 6), legMat));
  }));
  // wings: veined, translucent, iridescent edges
  const vein = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.fillStyle = 'rgba(200,215,235,.18)'; g.beginPath(); g.ellipse(128, 32, 126, 30, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(230,240,255,.85)'; g.lineWidth = 1.5; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(4, 32); g.quadraticCurveTo(120, 30 + (k - 2.5) * 8, 250, 32 + (k - 2.5) * 9); g.stroke(); } g.strokeStyle = 'rgba(180,200,255,.6)'; g.lineWidth = 2; g.beginPath(); g.ellipse(128, 32, 125, 29, 0, 0, 7); g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const wingMat = new THREE.MeshBasicMaterial({ map: vein, transparent: true, side: THREE.DoubleSide, depthWrite: false, color: '#c9dcff' });
  const wingL = new THREE.Group(), wingR = new THREE.Group();
  [wingL, wingR].forEach((w, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .62), wingMat); m.position.x = 1.3; m.rotation.x = -Math.PI / 2; w.add(m); w.position.set(k ? -.2 : .2, .5, .7); host.add(w); });
  wingR.scale.x = -1;
  host.rotation.y = -.15;

  /* midges (Culicoides): small, hairy wings, docking points on the dorsal thorax/abdomen */
  const NM = P.midges || 14;
  const midgeGeo = E.merge([E.sph('#6b4f33', [0, 0, -.05], [.06, .05, .08], 10, 8), E.sph('#4a3622', [0, .025, .04], [.06, .065, .055], 10, 8), E.sph('#1c1410', [0, -.01, .1], [.035, .035, .035], 8, 6), E.seg([0, -.03, .12], [0, -.07, .16], .01, .004, '#1c1410', 4),
    E.seg([.02, .01, .13], [.05, .04, .19], .006, .003, '#2a2018', 3), E.seg([-.02, .01, .13], [-.05, .04, .19], .006, .003, '#2a2018', 3),
    ...[-1, 1].flatMap(s => [-.02, .03, .07].map(z => E.seg([s * .03, -.02, z], [s * .09, -.08, z + .02], .007, .005, '#3a2a1c', 4)))]);
  const midges = E.inst(midgeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, emissive: '#ff9a3c', emissiveIntensity: .12 }), NM); scene.add(midges);
  const mwg = new THREE.CircleGeometry(1, 14); mwg.scale(.1, .05, 1); mwg.translate(.085, 0, 0); mwg.rotateX(-Math.PI / 2);
  const mw = E.inst(mwg, new THREE.MeshBasicMaterial({ color: '#b9ad98', transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false }), NM * 2); scene.add(mw);
  const docks = [];
  for (let i = 0; i < NM; i++) {
    const onThorax = i % 3 === 0, k = onThorax ? 0 : 1 + (i % 6);
    const lp = onThorax ? new THREE.Vector3((R() - .5) * .35, .5, .5 + (R() - .5) * .3) : new THREE.Vector3((R() - .5) * .3 * segs[k].scale.x * 2.2, segs[k].scale.y * .92, segs[k].position.z + (R() - .5) * .14);
    const hostObj = onThorax ? host : abd; docks.push({ lp, obj: hostObj, yaw: R() * 6.28 });
  }
  const sipping = E.glowPoints(NM * 5, '#ff3b3b', .55); scene.add(sipping);
  const sP = sipping.geometry.attributes.position.array, sA = sipping.geometry.attributes.aA.array;
  const st = new Uint8Array(NM), from = Array.from({ length: NM }, () => new THREE.Vector3()), t0 = new Float32Array(NM), ph = new Float32Array(NM).map(() => R() * 6.28);
  const pos = Array.from({ length: NM }, () => new THREE.Vector3()), prev = Array.from({ length: NM }, () => new THREE.Vector3()), wp = new THREE.Vector3(), hv = new THREE.Vector3();
  const swarmPos = (i, t, o) => o.set(Math.cos(t * .6 + ph[i]) * (3.2 + Math.sin(i) * .8), 1.6 + Math.sin(t * .9 + ph[i] * 2) * .9, Math.sin(t * .6 + ph[i]) * (3.2 + Math.cos(i) * .8) - .4);
  let docked = 0, roD, roH, cap, zoomS, tNow = 0, zoomed = false, gulp = 0;
  // hover: she turns her head toward the cursor; landing midges make her blood meal flare
  const look = { x: 0, y: 0, cx: 0, cy: 0 };
  if (lab) ctx.onPointer((x, y, down) => { if (!down) { look.x = x; look.y = y; } });
  const shell0 = shellMat.emissiveIntensity, blood0 = blood.color.clone(), hot = new THREE.Color('#ff7a5a');
  const dock = () => { for (let i = 0; i < NM; i++) if (st[i] === 0) { st[i] = 1; from[i].copy(pos[i]); t0[i] = tNow + i * .12; } };
  if (!lab) setTimeout(dock, 4000);
  if (lab) {
    roH = ui.readout('Host', `${P.hostLabel || 'Female mosquito'} · ${P.hostAr || 'بَعُوضَة'}`);
    roD = ui.readout(`${P.parasiteLabel || 'Midges'} riding above her`, `0 / ${NM}`);
    ui.button('Release the midges', () => { dock(); if (zoomS && !zoomed) { ctx.tween(rig, { theta: rig.theta - .35, phi: 1.0 }, { duration: 3.2 }); }
      cap.set(`Biting midges (<i>Culicoides anophelis</i>) latch onto her dorsal abdomen and thorax and feed on her blood meal: <span lang="ar">${P.phrase || 'فَمَا فَوْقَهَا'}</span>, "and what is above it".`); });
    zoomS = ui.slider('Zoom in', { min: 0, max: 1, step: .01, value: 0, format: v => v < .5 ? 'whole host' : 'on her back' }, v => { zoomed = true; rig.radius = 8.2 - v * 5; rig.phi = 1.12 - v * .3; rig.target.set(0, .25 + v * .1, -v * 1.1); if (v > .8 && docked > 0) ctx.done(); });
    cap = ui.caption(`Only the <b>female</b> mosquito seeks blood; the noun <span lang="ar">${P.hostAr || 'بَعُوضَة'}</span> is feminine. Release the midges.`);
    const tg = E.tag(P.parasiteLabel || 'Culicoides', { size: .14, color: '#b8b2a6' }); tg.position.set(0, 1.0, -1.3); tg.visible = false; scene.add(tg); ctx.__mtag = tg;
  }
  return {
    update(t, dt) {
      tNow = t;
      const lk = ctx.reduced ? 1 : Math.min(1, dt * 2.5); look.cx += (look.x - look.cx) * lk; look.cy += (look.y - look.cy) * lk;
      host.position.y = Math.sin(t * 1.1) * .08; host.rotation.z = Math.sin(t * .7) * .03; host.rotation.y = -.15 + look.cx * .22; host.rotation.x = -look.cy * .08;
      gulp = Math.max(0, gulp - dt * 1.6); shellMat.emissiveIntensity = shell0 + gulp * .9 + .12 * Math.sin(t * 2.6); blood.color.copy(blood0).lerp(hot, gulp * .5);
      const flap = Math.sin(t * 44) * .5; wingL.rotation.set(0, -.5, .12 + flap * .12); wingR.rotation.set(0, .5, -(.12 + flap * .12));
      abd.rotation.x = -.12 + Math.sin(t * 2.2) * .02;
      segs.forEach((s, k) => { const b = 1 + .025 * Math.sin(t * 2.6 - k * .6); s.scale.z = .24 * b; });
      for (let i = 0; i < NS; i++) { sp[i * 3 + 1] += dt * .05 * ss[i]; if (sp[i * 3 + 1] > 8) sp[i * 3 + 1] = -8; }
      spores.geometry.attributes.position.needsUpdate = true;
      host.updateMatrixWorld(true);
      let d = 0, np = 0;
      for (let i = 0; i < NM; i++) {
        const p = pos[i]; prev[i].copy(p);
        if (st[i] === 0) swarmPos(i, t, p);
        else {
          const dk = docks[i]; wp.copy(dk.lp); dk.obj.localToWorld(wp);
          const k = clamp((t - t0[i]) / 2.2, 0, 1);
          if (k <= 0) swarmPos(i, t, p); else { const e = smooth(k); p.lerpVectors(from[i], wp, e); p.y += Math.sin(e * Math.PI) * .8; p.x += Math.sin(e * Math.PI * 2 + ph[i]) * .35 * (1 - e); if (k >= 1) { st[i] = 2; gulp = Math.min(1, gulp + .45); } }
          if (st[i] === 2) { p.copy(wp); d++; if (np < NM * 5) for (let j = 0; j < 4; j++) { const q = (t * .8 + j / 4 + i * .17) % 1; sP[np * 3] = wp.x; sP[np * 3 + 1] = wp.y - .12 + q * .2; sP[np * 3 + 2] = wp.z; sA[np] = Math.sin(q * Math.PI) * .9; np++; } }
        }
        hv.subVectors(p, prev[i]); const hl = Math.hypot(hv.x, hv.z);
        const yaw = st[i] === 2 ? docks[i].yaw + host.rotation.y : (hl > 1e-5 ? Math.atan2(hv.x, hv.z) : 0);
        const m = E.put(midges, i, p.x, p.y + (st[i] === 2 ? .04 : 0), p.z, yaw, st[i] === 2 ? .35 : 0, 0, 1);
        E.wings(mw, i, m, .02, .04, -.01, st[i] === 2 ? .05 : .2 + .8 * Math.abs(Math.sin(t * 40 + i)), st[i] === 2 ? -.6 : .1);
      }
      for (let k = np; k < NM * 5; k++) sA[k] = 0;
      sipping.geometry.attributes.position.needsUpdate = true; sipping.geometry.attributes.aA.needsUpdate = true;
      midges.instanceMatrix.needsUpdate = true; mw.instanceMatrix.needsUpdate = true;
      if (d !== docked) { docked = d; roD?.set(`${d} / ${NM}`); if (ctx.__mtag) ctx.__mtag.visible = d > 0; if (lab && d === NM) { ctx.done(); cap.set(`All ${NM} midges are riding <b>above</b> her, feeding from her blood meal. Zoom in on her back.`); } }
    },
  };
}

/* =====================================================================================
   CROWS — a flock circles and gathers around a fallen crow; one digs the ground (5:31)
   ===================================================================================== */
function crows(ctx, E) {
  const { THREE, scene, rig, ui, mode } = ctx, P = ctx.params.crows || {}, lab = mode === 'lab';
  const R = rng(13);
  rig.radius = lab ? 12 : 10; rig.phi = lab ? 1.0 : 1.3; rig.theta = lab ? .62 : .3; /* lab: look through the gap between two trees */ rig.target.set(0, lab ? 1.6 : 2.6, 0);
  E.lights(0xb9c6ff, 2.1, 0x5a6699, 1.0, 0x6e6270); // muted dusk rim (was saturated orange on wing undersides)
  const CS = lab ? 1.45 : 1.15; // crow scale
  const pool = new THREE.PointLight(0xffcfa8, lab ? 4.2 : 3.4, 10, 1.6); pool.position.set(.6, 3.4, 1.4); scene.add(pool);
  scene.add(stars(2200, 150, .7));
  scene.fog = new THREE.FogExp2(0x0a0a12, 0.028);
  // dusk glow behind the trees
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ff8a4a', transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(40, 14, 1); glow.position.set(-6, 1, -22); scene.add(glow);
  const H = (x, z) => .5 * fbm3(x * .12, 5, z * .12, 4) + .08 * fbm3(x, 1, z, 2);
  const a1 = new THREE.Color('#25291d'), a2 = new THREE.Color('#4a4a33'), dirt = new THREE.Color('#5a4330');
  scene.add(E.terrain(40, 160, H, (c, x, y, z) => { c.copy(a1).lerp(a2, clamp(.5 + fbm3(x * .5, 3, z * .5, 3) * 1.6, 0, 1)); const r = Math.hypot(x, z); if (r < 1.4) c.lerp(dirt, (1 - r / 1.4) * .8); }));
  // dead trees around
  const perches = [], treeParts = [];
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * 6.28 + .3 + R() * .4, d = 6.2 + R() * 1.8, x = Math.cos(a) * d, z = Math.sin(a) * d, y0 = H(x, z), h = 3 + R() * 1.5;
    treeParts.push(E.seg([x, y0 - .2, z], [x, y0 + h, z], .22, .1, '#1d1a17', 7));
    for (let b = 0; b < 5; b++) {
      const by = y0 + h * (.45 + b * .12), ba = R() * 6.28, bl = .9 + R() * 1.2, ex = x + Math.cos(ba) * bl, ez = z + Math.sin(ba) * bl, ey = by + .5 + R() * .6;
      treeParts.push(E.seg([x, by, z], [ex, ey, ez], .08, .03, '#1d1a17', 5));
      perches.push(new THREE.Vector3(x + (ex - x) * .7, by + (ey - by) * .7 + .12 * CS, z + (ez - z) * .7));
    }
  }
  scene.add(new THREE.Mesh(E.merge(treeParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));

  // crow geometry (+z forward), wings separate
  const crowGeo = E.merge([
    E.sph('#131419', [0, .2, 0], [.13, .13, .27], 14, 10), E.sph('#131419', [0, .3, .26], [.09, .09, .1], 12, 10),
    E.seg([0, .29, .33], [0, .27, .45], .035, .004, '#0c0c0e', 6), E.sph('#2b2e3a', [0, .18, -.33], [.1, .02, .18], 8, 6),
    E.seg([.05, .1, 0], [.05, 0, .02], .012, .01, '#0c0c0e', 4), E.seg([-.05, .1, 0], [-.05, 0, .02], .012, .01, '#0c0c0e', 4),
    E.sph('#9aa0b5', [.06, .33, .3], [.012, .012, .012], 6, 4), E.sph('#9aa0b5', [-.06, .33, .3], [.012, .012, .012], 6, 4),
  ]);
  const wingShape = new THREE.Shape(); wingShape.moveTo(0, .08); wingShape.lineTo(.45, .12); wingShape.lineTo(.62, .02); wingShape.lineTo(.55, -.08); wingShape.lineTo(.3, -.16); wingShape.lineTo(0, -.12); wingShape.closePath();
  const wingGeo = new THREE.ShapeGeometry(wingShape); wingGeo.rotateX(-Math.PI / 2);
  const crowMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, metalness: .15, sheen: .35, sheenColor: new THREE.Color('#3a4a8a'), clearcoat: .25 });
  const wingMat = new THREE.MeshPhysicalMaterial({ color: '#101117', roughness: .5, metalness: .15, sheen: .35, sheenColor: new THREE.Color('#3a4a8a'), side: THREE.DoubleSide });
  const N = lab ? (P.crows || 30) : 36;
  const flock = E.inst(crowGeo, crowMat, N), fw = E.inst(wingGeo, wingMat, N * 2); scene.add(flock, fw);
  // the fallen crow
  const fallen = new THREE.Group(); scene.add(fallen);
  const fb = new THREE.Mesh(crowGeo, crowMat); fb.rotation.z = Math.PI / 2 * .95; fb.position.y = .13; fallen.add(fb); fallen.scale.setScalar(CS);
  const fwm = new THREE.Mesh(wingGeo, wingMat); fwm.position.set(.05, .05, 0); fwm.rotation.set(0, .3, .05); fallen.add(fwm);
  fallen.position.set(0, H(0, 0), 0); fallen.rotation.y = .6;
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, 6.29, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4d3a28', roughness: 1, flatShading: true }));
  mound.position.copy(fallen.position); mound.position.x -= .15; mound.scale.set(.001, .001, .001); scene.add(mound);
  // alarm rings
  const rings = E.inst(new THREE.RingGeometry(.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), N);
  const rc = new THREE.Color(); for (let i = 0; i < N; i++) rings.setColorAt(i, rc.set(0, 0, 0)); scene.add(rings);
  const dirtP = E.glowPoints(240, '#c79a6a', .5), dP = dirtP.geometry.attributes.position.array, dA = dirtP.geometry.attributes.aA.array; scene.add(dirtP);
  const dV = new Float32Array(240 * 3), dL = new Float32Array(240), landed = new Uint8Array(lab ? (P.crows || 30) : 36);
  let dNext = 0; const kick = (x, y, z, n, up = .8) => { if (ctx.reduced) return; for (let j = 0; j < n; j++) { const q = dNext; dNext = (dNext + 1) % 240; const a = Math.random() * 6.28, r = .6 + Math.random() * .9; dP.set([x, y + .04, z], q * 3); dV.set([Math.cos(a) * r, up * (.4 + Math.random()), Math.sin(a) * r], q * 3); dL[q] = .8; } };

  // agents: 0 perched, 1 flying circle, 2 landing/ground, 3 digger
  const st = new Uint8Array(N), from = Array.from({ length: N }, () => new THREE.Vector3()), ts = new Float32Array(N), per = new Uint16Array(N), ph = new Float32Array(N), gp = [];
  const pos = Array.from({ length: N }, () => new THREE.Vector3()), prv = Array.from({ length: N }, () => new THREE.Vector3()), tgt = new THREE.Vector3(), hv = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    per[i] = i % perches.length; ph[i] = R() * 6.28; pos[i].copy(perches[per[i]]);
    const a = i / N * 6.28 + R() * .15, d = 1.5 + (i % 3) * .75 + R() * .3; gp.push(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)); gp[i].y = H(gp[i].x, gp[i].z);
  }
  const circle = (i, t, o) => { const a = t * (.55 + (i % 5) * .04) + ph[i], r = 3 + (i % 4) * .7 + Math.sin(t * .7 + i) * .4; return o.set(Math.cos(a) * r, 2.8 + (i % 3) * .6 + Math.sin(t * 1.3 + ph[i]) * .3, Math.sin(a) * r); };
  const Y = new THREE.Vector3(0, 1, 0);
  let tNow = 0, vig = 0, shown = -1, roV, roA, cap, digging = false, digT = 0;
  const go = (i, s) => { from[i].copy(pos[i]); st[i] = s; ts[i] = tNow; };
  const gather = () => { for (let i = 0; i < N; i++) if (st[i] === 0) { setTimeout(() => go(i, 1), i * 70); setTimeout(() => go(i, 2), 2000 + i * 75 + R() * 400); } };
  if (!lab) { for (let i = 0; i < N; i++) { if (i % 3) { st[i] = 1; from[i].copy(circle(i, 0, tgt)); ts[i] = -9; } else { st[i] = 2; from[i].copy(gp[i]); ts[i] = -9; } } }
  if (lab) {
    roV = ui.readout('Flock vigilance', '0%'); roA = ui.readout('Crows at the vigil', `0 / ${N}`);
    ui.button('A crow has fallen: gather', () => { gather(); ctx.tween(rig, { radius: 9.5, phi: 1.0 }, { duration: 3.5 }); ctx.tween(rig.target, { y: 1.1 }, { duration: 3.5 }); cap.set('Crows fly down from the surrounding trees, land around the dead peer and broadcast alarms: a <b>community risk assessment</b>.'); });
    ui.button(`The digging crow · ${P.verse || '5:31'}`, () => {
      if (digging) return; digging = true; digT = tNow; const i = 0; go(i, 3); ctx.tween(rig, { radius: 5.2, phi: 1.12 }, { duration: 2.5 }); ctx.tween(rig.target, { x: .3, y: .35 }, { duration: 2.5 });
      cap.set('"Then Allah sent a crow digging the ground to show him how to cover his brother\'s corpse." (5:31)');
      ctx.tween(mound.scale, { x: .75, y: .32, z: .6 }, { duration: 7, delay: 1.5, ease: 'power1.inOut' }).then(() => ctx.done());
    });
    cap = ui.caption('A crow lies dead in the field. Its flock is perched in the trees around.');
  }
  return {
    update(t, dt) {
      tNow = t; let atVigil = 0, np = 0;
      for (let i = 0; i < N; i++) {
        const p = pos[i]; prv[i].copy(p); const k = clamp((t - ts[i]) / (st[i] === 1 ? 1.6 : 2.2), 0, 1), e = smooth(k);
        let ground = false, flap = .1, pitch = 0;
        if (st[i] === 0) { p.copy(perches[per[i]]); pitch = Math.sin(t * 2 + ph[i]) > .9 ? .3 : 0; }
        else if (st[i] === 1) { circle(i, t, tgt); p.lerpVectors(from[i], tgt, e); flap = .3 + .7 * Math.sin(t * 9 + ph[i]); }
        else if (st[i] === 2 || st[i] === 3) {
          tgt.copy(st[i] === 3 ? hv.set(.55 * CS, 0, .3 * CS).applyAxisAngle(Y, fallen.rotation.y) : gp[i]); tgt.y = H(tgt.x, tgt.z);
          p.lerpVectors(from[i], tgt, e); p.y += Math.sin(e * Math.PI) * 1.2; ground = k >= 1; flap = ground ? 0 : .4 + .6 * Math.sin(t * 10 + ph[i]);
          if (!ground && e > .78) { const f = (e - .78) / .22; flap = flap * (1 - f) + .95 * f; pitch = -.55 * f; } // flare wings before touchdown
          if (ground && !landed[i]) { landed[i] = 1; kick(p.x, p.y, p.z, 5, .5); }
          if (!ground) landed[i] = 0;
          if (ground) atVigil++;
        }
        let yaw;
        if (ground || st[i] === 0) { yaw = st[i] === 0 ? ph[i] : Math.atan2(-p.x, -p.z); if (ground && st[i] === 2) pitch = Math.sin(t * 1.5 + ph[i]) > .7 ? -.25 : 0; }
        else { hv.subVectors(p, prv[i]); yaw = Math.atan2(hv.x, hv.z); pitch = pitch || -Math.atan2(hv.y, Math.hypot(hv.x, hv.z) + 1e-5) * .6; }
        if (st[i] === 3 && ground) { pitch = .5 + .4 * Math.sin((t - digT) * 9); if (np < 240 && Math.sin((t - digT) * 9) > .6) for (let j = 0; j < 3; j++) { const q = dNext; dNext = (dNext + 1) % 240; dP.set([p.x + Math.sin(yaw) * .4 * CS, p.y + .05, p.z + Math.cos(yaw) * .4 * CS], q * 3); dV.set([(R() - .5) * 1.4, 1 + R() * 1.4, (R() - .5) * 1.4], q * 3); dL[q] = 1; np++; } }
        const m = E.put(flock, i, p.x, p.y, p.z, yaw, pitch, ground || st[i] === 0 ? 0 : Math.sin(t + i) * .2, CS);
        E.wings(fw, i, m, .1, .25, .02, ground || st[i] === 0 ? -1.2 : flap * 1.1, ground || st[i] === 0 ? .25 : 0, ground || st[i] === 0 ? .55 : 1);
        // alarm call ring
        if (ground && st[i] === 2) { const q = ((t * .6 + ph[i]) % 1); E.put(rings, i, p.x, p.y + .05, p.z, 0, 0, 0, (.2 + q * 1.4) * CS); rings.setColorAt(i, rc.copy(ctx.accent).multiplyScalar((1 - q) * .8)); }
        else { E.put(rings, i, 0, -50, 0, 0, 0, 0, 0); }
      }
      for (let q = 0; q < 240; q++) if (dL[q] > 0) { dL[q] -= dt * .9; dV[q * 3 + 1] -= 6 * dt; for (let c = 0; c < 3; c++) dP[q * 3 + c] += dV[q * 3 + c] * dt; if (dP[q * 3 + 1] < 0) dV[q * 3 + 1] = 0; dA[q] = Math.max(0, dL[q]); } else dA[q] = 0;
      dirtP.geometry.attributes.position.needsUpdate = true; dirtP.geometry.attributes.aA.needsUpdate = true;
      flock.instanceMatrix.needsUpdate = true; fw.instanceMatrix.needsUpdate = true; rings.instanceMatrix.needsUpdate = true; rings.instanceColor.needsUpdate = true;
      const target = atVigil / N * (P.vigilance ?? 100); vig += (target - vig) * Math.min(1, dt * 2);
      if (lab) { const v = Math.round(vig); if (v !== shown) { shown = v; roV.set(`${v}%`); roA.set(`${atVigil} / ${N}`); if (atVigil === N && !digging) { ctx.done(); cap.set(`Up to <b>${P.vigilance ?? 100}% elevation</b> in flock vigilance: every crow is on watch, broadcasting danger to the community.`); } } }
    },
  };
}

/* =====================================================================================
   CAMEL — a thirsty camel at a trough; 200 L drained at the lesson's rate, with a timer
   ===================================================================================== */
function camel(ctx, E) {
  const { THREE, scene, rig, ui, mode } = ctx, P = ctx.params.camel || {}, lab = mode === 'lab';
  const LIT = P.liters ?? 200, MIN = P.minutes ?? 3, RATE = P.rate ?? 66.7, SEC = P.seconds ?? 9;
  rig.radius = lab ? 8.5 : 10; rig.phi = lab ? 1.2 : 1.33; rig.theta = 1.0; rig.target.set(1.1, lab ? 1.05 : 2.1, 0);
  E.lights(0xbfd0ff, 2.0, 0x50608a, .75, 0xffb070);
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#fff3d6', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); moon.scale.setScalar(5); moon.position.set(-14, 12, -24); scene.add(moon);
  scene.add(stars(2600, 150, .7));
  scene.fog = new THREE.FogExp2(0x0a0a10, 0.03);
  const H = (x, z) => { const d = .9 * Math.sin(x * .25 + z * .12) * Math.sin(z * .2 - .5) + .5 * fbm3(x * .1, 0, z * .1, 3); const r = Math.hypot(x - 1, z); return d * clamp((r - 3) / 6, 0, 1); };
  const s1 = new THREE.Color('#5a4127'), s2 = new THREE.Color('#b08856');
  scene.add(E.terrain(46, 180, H, (c, x, y, z) => c.copy(s1).lerp(s2, clamp(.45 + y * .5 + fbm3(x * 2, 1, z * 2, 2) * .5, 0, 1))));

  /* trough (stone) */
  const T = { x0: 1.7, x1: 3.5, z: .62, h: .62, w: .1 };
  const stone = new THREE.MeshStandardMaterial({ color: '#6f6353', roughness: .95 });
  const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stone); m.position.set(x, y, z); scene.add(m); };
  const tl = T.x1 - T.x0, tc = (T.x0 + T.x1) / 2;
  box(tl, .1, T.z * 2, tc, .05, 0); box(tl, T.h, T.w, tc, T.h / 2, T.z); box(tl, T.h, T.w, tc, T.h / 2, -T.z); box(T.w, T.h, T.z * 2, T.x0, T.h / 2, 0); box(T.w, T.h, T.z * 2, T.x1, T.h / 2, 0);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(tl - T.w, T.z * 2 - T.w, 64, 32).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uC: { value: ctx.accent.clone().lerp(new THREE.Color('#38bdf8'), .5) }, uMouth: { value: new THREE.Vector2(-.75, 0) }, uSuck: { value: 0 } },
    vertexShader: 'uniform float uT; uniform vec2 uMouth; uniform float uSuck; varying vec2 vP; varying float vW; void main(){ vec3 p=position; float d=length(p.xz-uMouth); float w=sin(d*22.-uT*9.)*exp(-d*2.5)*.012*uSuck + sin(p.x*7.+uT*1.3)*sin(p.z*9.-uT)*.004; p.y+=w; vW=w; vP=p.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform vec3 uC; uniform float uT; varying vec2 vP; varying float vW; void main(){ float c=sin(vP.x*13.+uT*1.7+sin(vP.y*11.+uT))*sin(vP.y*15.-uT*1.3+sin(vP.x*9.)); c=pow(abs(c),6.); vec3 col=uC*(.35+vW*25.)+vec3(.6,.85,1.)*c*.6; gl_FragColor=vec4(col,.86); }',
    transparent: true,
  }));
  water.position.set(tc, .5, 0); scene.add(water);
  const WY0 = .12, WY1 = .55;

  /* camel (faces +x) */
  const fur = '#b98a55', dark = '#7c5a36';
  const light = '#d0a56c', belly = '#c39563';
  const parts = [
    // barrel body: chest, belly, rump blended from overlapping ellipsoids
    E.sph(fur, [0, 1.55, 0], [1.08, .44, .4], 32, 20), E.sph(belly, [.05, 1.4, 0], [.85, .36, .37], 24, 14),
    // single (dromedary) hump: one smooth mound sitting into the back
    E.sph(fur, [-.1, 1.82, 0], [.62, .55, .34], 28, 18),
    // tail with tuft
    E.seg([-1.08, 1.72, 0], [-1.2, 1.15, 0], .05, .03, fur, 6), E.sph(dark, [-1.21, 1.04, 0], [.07, .14, .06]),
  ];
  [[.66, .2], [.66, -.2], [-.7, .2], [-.7, -.2]].forEach(([x, z], k) => {
    const front = k < 2, kx = x + (front ? .02 : -.1), fx = x + (front ? .06 : -.02);
    parts.push(
      E.seg([x, 1.45, z], [kx, .82, z], front ? .17 : .2, .085, fur, 10), // thigh / forearm
      E.sph(dark, [kx, .8, z], [.095, .1, .095]), // knee callus
      E.seg([kx, .8, z], [fx, .14, z], .075, .055, fur, 8), // cannon
      E.sph(dark, [fx, .13, z], [.07, .06, .07]), // fetlock
      E.sph(dark, [fx + .06, .045, z], [.17, .05, .14])); // broad padded foot
  });
  parts.push(E.sph(dark, [.55, 1.08, 0], [.18, .08, .16])); // chest pad
  const cmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, emissive: '#2a1a0a', emissiveIntensity: .3 });
  const camelM = new THREE.Mesh(E.merge(parts), cmat); scene.add(camelM);
  // neck + head: pivot at shoulder, lowered into the trough
  const neck = new THREE.Group(); neck.position.set(.85, 1.7, 0); scene.add(neck);
  const nc = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(.5, .05, 0), new THREE.Vector3(.85, -.45, 0), new THREE.Vector3(1.05, -1.05, 0)]);
  const ng = new THREE.TubeGeometry(nc, 40, .17, 12); const np = ng.attributes.position;
  // taper the neck
  { const v = new THREE.Vector3(), q = new THREE.Vector3(); for (let i = 0; i < np.count; i++) { v.fromBufferAttribute(np, i); const j = Math.floor(i / 13) / 40; nc.getPoint(j, q); v.sub(q).multiplyScalar(1 - j * .4).add(q); np.setXYZ(i, v.x, v.y, v.z); } ng.computeVertexNormals(); }
  neck.add(new THREE.Mesh(ng, new THREE.MeshStandardMaterial({ color: fur, roughness: .85, emissive: '#2a1a0a', emissiveIntensity: .3 })));
  const head = new THREE.Mesh(E.merge([
    E.sph(fur, [0, 0, 0], [.22, .16, .15], 16, 12), E.sph(fur, [.28, -.05, 0], [.2, .11, .11], 14, 10), E.sph(dark, [.45, -.08, 0], [.06, .07, .09]),
    E.sph('#120c08', [.02, .07, .12], [.035, .035, .02]), E.sph('#120c08', [.02, .07, -.12], [.035, .035, .02]),
    E.seg([-.12, .12, .07], [-.18, .25, .1], .035, .01, dark, 5), E.seg([-.12, .12, -.07], [-.18, .25, -.1], .035, .01, dark, 5),
  ]), cmat);
  head.position.copy(nc.getPoint(1)); head.position.x += .12; head.rotation.z = -1.05; neck.add(head);
  // gulps of water travelling up the neck
  const gulps = E.glowPoints(5, '#9fe3ff', 2.4), gP = gulps.geometry.attributes.position.array, gA = gulps.geometry.attributes.aA.array; neck.add(gulps);
  // water stream from trough into the mouth
  const strm = E.glowPoints(60, '#7dd3fc', .7), sP = strm.geometry.attributes.position.array, sA = strm.geometry.attributes.aA.array; scene.add(strm);
  const mouthW = new THREE.Vector3();

  let m = 0, playing = !lab, roT, roL, roR, cap, slider, shownM = -1, litTag = null, shownL = -1;
  const setM = v => { m = clamp(v, 0, MIN); };
  // splash droplets where the muzzle meets the water
  const SN = 70, spl = E.glowPoints(SN, '#bfe9ff', .45), plP = spl.geometry.attributes.position.array, plA = spl.geometry.attributes.aA.array, plV = new Float32Array(SN * 3), plL = new Float32Array(SN); scene.add(spl);
  let plN = 0, plAcc = 0, popT = -9, Tn = 0;
  const finish = () => { m = MIN; playing = false; popT = Tn; if (lab) { ctx.tween(rig, { radius: 8.2, theta: 1.05, phi: 1.15 }, { duration: 2.4 }); } ctx.done(); cap?.set(`<b>${fmt(LIT)} liters in ${MIN} minutes</b>: about ${RATE} liters per minute, roughly ${Math.round(LIT / (P.mass ?? 600) * 100)}% of her ${P.mass ?? 600} kg body weight in water. No other mammal comes close.`); };
  if (lab) { litTag = E.tag(`0 L`, { size: .3, color: '#8fc4dc' }); litTag.position.set(2.6, 1.55, 0); scene.add(litTag); }
  if (lab) {
    roT = ui.readout('Time', '0:00'); roL = ui.readout('Water drunk', `0 / ${LIT} L`); roR = ui.readout('Rate', `${fmt(LIT)} L ÷ ${MIN} min ≈ ${RATE} L/min`);
    ui.button(`Let her drink (${MIN} min → ${SEC} s)`, () => {
      m = 0; playing = true; cap.set(`Three minutes compressed into a few seconds. The camel drinks continuously, without pause.`);
      ctx.tween(rig, { radius: 6.8, theta: .75 }, { duration: 2.5 });
    });
    slider = ui.slider('Minutes', { min: 0, max: MIN, step: .01, value: 0, format: v => `${Math.floor(v)}:${String(Math.round((v % 1) * 60) % 60).padStart(2, '0')}` }, v => { playing = false; setM(v); if (m >= MIN - .005) finish(); });
    cap = ui.caption(`<span lang="ar" dir="rtl">شُرْبَ الْهِيمِ</span>, "the drink of thirsty camels". A ${P.mass ?? 600} kg camel at a trough holding ${LIT} liters.`);
  }
  const UP = new THREE.Vector3(0, 1, 0);
  return {
    update(t, dt) {
      Tn = t;
      if (playing && lab && !ctx.reduced) rig.theta += dt * .035; // slow drift while she drinks
      if (playing) { m += dt * MIN / SEC; if (m >= MIN) { if (lab) finish(); else m = 0; } slider?.set(m); }
      const frac = m / MIN, drinking = playing || (m > 0 && m < MIN);
      water.position.y = WY0 + (WY1 - WY0) * (1 - frac); water.material.uniforms.uT.value = t; water.material.uniforms.uSuck.value += ((drinking && playing ? 1 : .15) - water.material.uniforms.uSuck.value) * .05;
      water.visible = frac < .995;
      // head dips to follow the falling water level, gulp bob
      const dip = (1 - frac) * .0 + frac * .32, bob = playing ? Math.sin(t * 8) * .03 : Math.sin(t * 1.2) * .01;
      neck.rotation.z = -dip - bob; const sw_ = smooth(frac); camelM.scale.z = 1 + sw_ * .06 + (playing ? Math.sin(t * 8) * .004 : 0); camelM.scale.y = 1 + sw_ * .03;
      for (let k = 0; k < 5; k++) { const q = (t * 1.3 + k / 5) % 1, p = nc.getPoint(1 - q); gP[k * 3] = p.x; gP[k * 3 + 1] = p.y; gP[k * 3 + 2] = p.z; gA[k] = playing ? Math.sin(q * Math.PI) * .9 : 0; }
      gulps.geometry.attributes.position.needsUpdate = true; gulps.geometry.attributes.aA.needsUpdate = true;
      head.getWorldPosition(mouthW); mouthW.x += .35;
      const wy = water.position.y;
      for (let k = 0; k < 60; k++) { const q = (t * 2 + k / 60) % 1; sP[k * 3] = mouthW.x + (k % 7 - 3) * .03 * (1 - q); sP[k * 3 + 1] = wy + (mouthW.y - .15 - wy) * q; sP[k * 3 + 2] = (k % 5 - 2) * .03 * (1 - q); sA[k] = playing ? .5 * (1 - q) : 0; }
      strm.geometry.attributes.position.needsUpdate = true; strm.geometry.attributes.aA.needsUpdate = true;
      plAcc += playing && !ctx.reduced ? dt * 40 : 0;
      while (plAcc >= 1) { plAcc -= 1; const q = plN; plN = (plN + 1) % SN; const a = Math.random() * 6.28; plP.set([mouthW.x + (Math.random() - .5) * .15, wy + .01, (Math.random() - .5) * .2], q * 3); plV.set([Math.cos(a) * .5, .6 + Math.random() * .7, Math.sin(a) * .5], q * 3); plL[q] = .6 + Math.random() * .3; }
      for (let q = 0; q < SN; q++) { if (plL[q] > 0) { plL[q] -= dt; plV[q * 3 + 1] -= 5 * dt; for (let c = 0; c < 3; c++) plP[q * 3 + c] += plV[q * 3 + c] * dt; if (plP[q * 3 + 1] < wy) plL[q] = 0; plA[q] = Math.max(0, plL[q]) * .9; } else plA[q] = 0; }
      spl.geometry.attributes.position.needsUpdate = true; spl.geometry.attributes.aA.needsUpdate = true;
      if (lab) { const r = Math.round(m * 60); if (r !== shownM) { shownM = r; roT.set(`${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')} / ${MIN}:00`); roL.set(`${fmt(LIT * frac, 0)} / ${LIT} L`); }
        const lv = Math.round(LIT * frac); if (lv !== shownL) { shownL = lv; litTag.userData.setText(`${lv} L drunk`); litTag.userData.s0 = litTag.scale.clone(); } litTag.position.y = 1.55 + Math.sin(t * 1.4) * .04;
        if (!litTag.userData.s0) litTag.userData.s0 = litTag.scale.clone(); const pq = clamp((t - popT) / .8, 0, 1); litTag.scale.copy(litTag.userData.s0).multiplyScalar(1 + .3 * Math.sin(pq * Math.PI) * (1 - pq * .3)); }
    },
  };
}
