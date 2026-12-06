// HELIX — genetics. A glowing DNA double helix that condenses into banded X-shaped chromosomes,
// which the reader counts, pairs and combines using the lesson's own numbers.
// params:
//   mode: 'bee' | 'human'
//   bee:   { male:   { label, n },            // drone, haploid (16)
//            female: { label, n },            // queen / worker, diploid (32)
//            surah, verses,                   // 16, 128  (verses = surah × 8)
//            note }                           // caption shown at start
//   human: { father: { label, n, color },     // 23
//            mother: { label, n, color },     // 23
//            total, totalLabel,               // 46, "in every cell"
//            year }                           // 1955 (Tjio & Levan)
import { stars, atmosphere, rng, label, glowTex, fmt } from './util.js';

// wall-clock tweener (robust to slow frames; gsap lag-smoothing stalls at very low fps)
function makeTweener(reduced) {
  const list = [], E = { inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, in: t => t * t, out: t => 1 - Math.pow(1 - t, 3), lin: t => t };
  const tw = (obj, props, o = {}) => new Promise(res => {
    for (const a of list) if (a.obj === obj) for (const k in props) delete a.to[k];
    list.push({ obj, to: { ...props }, from: null, t0: performance.now() / 1000 + (reduced ? 0 : (o.delay || 0)), dur: reduced ? 0 : (o.duration ?? 1.2), ease: E[o.ease] || E.inOut, res });
  });
  tw.step = () => {
    const now = performance.now() / 1000;
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i]; if (now < a.t0) continue;
      if (!a.from) { a.from = {}; for (const k in a.to) a.from[k] = a.obj[k]; }
      const p = a.dur ? Math.min(1, (now - a.t0) / a.dur) : 1, e = a.ease(p);
      for (const k in a.to) a.obj[k] = a.from[k] + (a.to[k] - a.from[k]) * e;
      if (p >= 1) { list.splice(i, 1); a.res(); }
    }
  };
  return tw;
}

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode } = ctx;
  const hero = mode === 'hero', lab = !hero;
  const isBee = p.mode !== 'human';
  const R = rng(5);
  const tmp = new THREE.Object3D(), col = new THREE.Color();
  const disposables = [];
  const tw = makeTweener(ctx.reduced);
  const track = o => (disposables.push(o), o);

  rig.radius = hero ? 15 : 12.5; rig.phi = 1.38; rig.theta = 0; rig.autoRotate = hero ? 0.04 : 0;
  rig.minPhi = 0.9; rig.maxPhi = 2.0;
  rig.target.set(0, hero ? 0.9 : -0.55, 0);

  scene.add(stars(1800, 140, 0.55));
  const key = new THREE.DirectionalLight(0xfff3e0, 1.6); key.position.set(4, 6, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(ctx.accent, 1.6); rim.position.set(-6, -2, -6); scene.add(rim);
  scene.add(new THREE.AmbientLight(0x3a4058, 0.9));

  /* ---------- DNA double helix ---------- */
  const helix = new THREE.Group(); scene.add(helix);
  const STEPS = 110, RISE = 0.11, HR = 0.62, TW = 0.36;
  const hpos = (k, s) => new THREE.Vector3(Math.cos(k * TW + s * Math.PI) * HR, (k - STEPS / 2) * RISE, Math.sin(k * TW + s * Math.PI) * HR);
  const strandMat = track(new THREE.MeshStandardMaterial({ color: ctx.accent, emissive: ctx.accent, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.2 }));
  const strandMat2 = track(new THREE.MeshStandardMaterial({ color: ctx.gold, emissive: ctx.gold, emissiveIntensity: 0.3, roughness: 0.35, metalness: 0.2 }));
  for (const s of [0, 1]) {
    const pts = []; for (let k = 0; k <= STEPS; k += 0.5) pts.push(hpos(k, s));
    const tube = new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 600, 0.06, 8)), s ? strandMat2 : strandMat);
    helix.add(tube);
  }
  const bases = ['#5eead4', '#f472b6', '#fbbf24', '#818cf8'];
  const rungGeo = track(new THREE.CylinderGeometry(0.035, 0.035, 1, 6));
  const rungs = new THREE.InstancedMesh(rungGeo, track(new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.08 })), STEPS * 2);
  const nodeGeo = track(new THREE.SphereGeometry(0.075, 10, 8));
  const nodes = new THREE.InstancedMesh(nodeGeo, track(new THREE.MeshStandardMaterial({ color: '#eef2ff', emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.3 })), STEPS * 2);
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < STEPS; k++) {
    const a = hpos(k, 0), b = hpos(k, 1), m = a.clone().add(b).multiplyScalar(0.5), pair = (R() * 4) | 0;
    [[a, m, pair], [m, b, pair ^ 1]].forEach(([u, v, bi], j) => {
      const d = v.clone().sub(u); tmp.position.copy(u).add(v).multiplyScalar(0.5); tmp.quaternion.setFromUnitVectors(up, d.clone().normalize()); tmp.scale.set(1, d.length(), 1); tmp.updateMatrix();
      rungs.setMatrixAt(k * 2 + j, tmp.matrix); rungs.setColorAt(k * 2 + j, col.set(bases[bi]));
    });
    [a, b].forEach((u, j) => { tmp.position.copy(u); tmp.quaternion.identity(); tmp.scale.setScalar(1); tmp.updateMatrix(); nodes.setMatrixAt(k * 2 + j, tmp.matrix); });
  }
  helix.add(rungs, nodes);
  // sparks flowing up the backbone (Points, additive)
  const SP = 500, spPos = new Float32Array(SP * 3), spPh = new Float32Array(SP);
  for (let i = 0; i < SP; i++) spPh[i] = R();
  const spGeo = track(new THREE.BufferGeometry()); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  const sparks = new THREE.Points(spGeo, track(new THREE.PointsMaterial({ size: 0.16, map: glowTex(), color: ctx.accent.clone().lerp(new THREE.Color('#ffffff'), 0.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  helix.add(sparks);

  /* ---------- chromosomes: banded capsules, two sister chromatids each ---------- */
  const bandTex = (() => {
    const c = document.createElement('canvas'); c.width = 8; c.height = 256; const g = c.getContext('2d'), r = rng(9);
    g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 256);
    for (let y = 14; y < 242; y += 6 + r() * 16) { g.fillStyle = `rgba(40,30,60,${0.35 + r() * 0.45})`; g.fillRect(0, y, 8, 3 + r() * 9); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return track(t);
  })();
  const MAXC = 64, chromGeo = track(new THREE.CapsuleGeometry(0.13, 0.9, 6, 14));
  const glowAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 2), 1);
  chromGeo.setAttribute('aGlow', glowAttr);
  const chromMat = track(new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.42, metalness: 0.05 }));
  chromMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  const chromMesh = new THREE.InstancedMesh(chromGeo, chromMat, MAXC * 2);
  chromMesh.frustumCulled = false; scene.add(chromMesh);
  for (let i = 0; i < MAXC * 2; i++) chromMesh.setColorAt(i, col.set('#ffffff'));
  // per-chromosome animated state
  const C = [];
  for (let i = 0; i < MAXC; i++) C.push({ x: 0, y: 0, z: 0, rot: 0, len: 1, vis: 0, glow: 0, flash: 0, spin: R() * 6, r: 1, g: 1, b: 1 });
  const setCol = (s, c) => { col.set(c).multiplyScalar(0.78); s.r = col.r; s.g = col.g; s.b = col.b; };
  const fly = (s, to, o = {}) => tw(s, to, { duration: o.duration ?? 1.4, delay: o.delay ?? 0, ease: o.ease });

  /* ---------- labels ---------- */
  const center = label(' ', { size: 0.95, font: '600 64px Inter, sans-serif', color: '#f5e6c4' }); center.visible = false; scene.add(center);
  const popC = (a = 1) => { center.userData.sx = center.scale.x; center.userData.sy = center.scale.y; center.userData.pt = performance.now(); center.userData.pa = a; };
  center.material.color.setScalar(0.55);
  const tags = [];
  const addTag = (text, x, y, z = 0, size = 0.42, color = '#ece6da') => { const s = label(text, { size, color, bg: 'rgba(7,8,12,.55)' }); s.position.set(x, y, z); scene.add(s); tags.push(s); return s; };

  /* ---------- cinematic accents: spark bursts, a fusion flash and a number pop ---------- */
  const NB = 360, bP = new Float32Array(NB * 3), bV = new Float32Array(NB * 3), bL = new Float32Array(NB), bC = new Float32Array(NB * 3), bK = new Float32Array(NB * 3);
  const bG = track(new THREE.BufferGeometry()); bG.setAttribute('position', new THREE.BufferAttribute(bP, 3)); bG.setAttribute('color', new THREE.BufferAttribute(bC, 3));
  const bursts = new THREE.Points(bG, track(new THREE.PointsMaterial({ size: 0.14, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  bursts.frustumCulled = false; scene.add(bursts); let bI = 0;
  // ring burst: n sparks leaving a circle of radius r around (x, y), tinted c
  const burst = (x, y, r, n, c, speed = 2.6) => { if (ctx.reduced) return; col.set(c); for (let k = 0; k < n; k++) { const i = bI++ % NB, a = (k / n) * Math.PI * 2 + R() * 0.2, v = speed * (0.6 + R() * 0.8);
    bP.set([x + Math.cos(a) * r, y + Math.sin(a) * r, (R() - 0.5) * 0.4], i * 3); bV.set([Math.cos(a) * v, Math.sin(a) * v, (R() - 0.5) * v * 0.6], i * 3); bL[i] = 0.8 + R() * 0.7; bK.set([col.r, col.g, col.b], i * 3); } };
  const fusion = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(1.6, 1.35, 1.1), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })));
  fusion.position.set(0, 0.5, 0.5); scene.add(fusion);
  const shockRing = new THREE.Mesh(track(new THREE.RingGeometry(0.95, 1, 96)), track(new THREE.MeshBasicMaterial({ color: ctx.gold.clone().multiplyScalar(1.5), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
  shockRing.position.set(0, 0.5, 0); scene.add(shockRing);
  const fx = { fuse: 0, shock: 1 };
  const flashFuse = () => { fx.fuse = 1; fx.shock = 0; tw(fx, { fuse: 0 }, { duration: 1.6, ease: 'out' }); tw(fx, { shock: 1 }, { duration: 1.5, ease: 'out' }); };
  // camera beat: a short dolly-in + drift, then settle back (wall-clock tweens)
  const camBeat = (r0, dr, dth) => { if (ctx.reduced || hero) return; tw(rig, { radius: r0 - dr, theta: rig.theta + dth }, { duration: 1.4 }).then(() => tw(rig, { radius: r0 }, { duration: 2.2 })); };

  /* ---------- counting sweep (lights chromosomes one by one) ---------- */
  let counting = null; // { t0, n, rate, onTick }
  let clock = 0, lastWall = 0;
  const nucK = { l: 0.75, r: 0.75 };
  const now = () => performance.now() / 1000;
  const startCount = (n, onTick, rate = 0.085) => { counting = { t0: now() + 0.9, n, rate, last: -1, onTick }; };

  /* ===================================== BEE ===================================== */
  let hexMesh = null, hexState = null;
  if (isBee) {
    const b = p.bee || {}, male = b.male || { label: 'Drone · male', n: 16 }, female = b.female || { label: 'Queen / worker · female', n: 32 };
    const surah = b.surah ?? 16, verses = b.verses ?? 128;
    // honeycomb: `verses` hex cells in rows of `surah`
    const rows = Math.round(verses / surah), hexR = 0.3, hw = hexR * Math.sqrt(3);
    const hexGeo = track(new THREE.CylinderGeometry(hexR * 0.93, hexR * 0.93, 0.22, 6)); hexGeo.rotateX(Math.PI / 2); hexGeo.rotateZ(Math.PI / 6);
    const hexMat = track(new THREE.MeshStandardMaterial({ color: '#7a6030', roughness: 0.45, metalness: 0.2 }));
    hexMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * 0.75;'); };
    hexMesh = new THREE.InstancedMesh(hexGeo, hexMat, verses);
    hexState = [];
    for (let i = 0; i < verses; i++) {
      const r = (i / surah) | 0, c = i % surah;
      hexState.push({ x: (c - (surah - 1) / 2) * hw + (r % 2) * hw / 2, y: ((rows - 1) / 2 - r) * hexR * 1.5, vis: 0, lit: 0 });
      hexMesh.setColorAt(i, col.setRGB(0.05, 0.04, 0.02));
    }
    scene.add(hexMesh); hexMesh.frustumCulled = false;
    const amber = '#e0a020', pale = '#a9c2e6';
    // homolog sizes (karyotype-like descending lengths)
    const sz = k => 1.25 - k * 0.042;
    const slots = (n, diploid) => {
      const out = [], m = diploid ? n / 2 : n;
      for (let k = 0; k < m; k++) {
        const a = Math.PI / 2 - (k / m) * Math.PI * 2, rr = 2.55;
        for (let h = 0; h < (diploid ? 2 : 1); h++) {
          const off = diploid ? (h ? 0.2 : -0.2) : 0, tx = -Math.sin(a), ty = Math.cos(a);
          out.push({ x: Math.cos(a) * rr + tx * off, y: Math.sin(a) * rr + ty * off, rot: a - Math.PI / 2, len: sz(k) });
        }
      }
      return out;
    };
    let state = 'helix';
    if (lab) { helix.scale.setScalar(0.55); helix.rotation.z = -0.55; helix.position.y = 0.3; }
    const arrange = (n, diploid, color2) => {
      const sl = slots(n, diploid);
      C.forEach((s, i) => {
        s.flash = 0;
        if (i < sl.length) { const t = sl[i]; setCol(s, diploid && i % 2 ? color2 : pale); if (diploid && i % 2 === 0) setCol(s, amber); fly(s, { x: t.x, y: t.y, z: 0, rot: t.rot, len: t.len, vis: 1, glow: 0.04 }, { delay: i * 0.025 }); }
        else fly(s, { vis: 0, x: 0, y: 0, glow: 0 }, { duration: 0.8 });
      });
      hexState.forEach(h => fly(h, { vis: 0, lit: 0 }, { duration: 0.6 }));
    };
    const condenseHelix = () => {
      if (!helix.visible) return;
      tw(helix.scale, { x: 0.02, y: 0.02, z: 0.02 }, { duration: 1.1, ease: 'in' }).then(() => { helix.visible = false; });
      tw(helix.rotation, { y: helix.rotation.y + 8 }, { duration: 1.1, ease: 'in' });
      C.forEach((s, i) => { const k = (i * 37) % STEPS, q = hpos(k, i % 2).multiplyScalar(0.55).applyEuler(helix.rotation); q.y += 0.3; s.x = q.x; s.y = q.y; s.z = q.z; });
    };
    if (lab) {
      const cap = ui.caption(b.note || `Each chromosome is one DNA double helix, coiled tight. <b>Choose a bee</b> and count its chromosomes.`);
      const roN = ui.readout('Chromosomes', '·'), roX = ui.readout('Multiple of 16', '·');
      const seen = new Set();
      const show = (which) => {
        const fem = which === 'female', d = fem ? female : male, n = d.n;
        condenseHelix(); state = which; seen.add(which); camBeat(12.5, 2.2, fem ? 0.22 : -0.22); center.userData.pt = 0;
        arrange(n, fem, '#e8bd5c');
        center.visible = true; center.userData.setText('0');
        roN.set('0'); roX.set(`${n / surah} × ${surah}`);
        cap.set(fem ? `<b>${d.label}</b>: fertilised egg, two sets (diploid · 2n). Counting…` : `<b>${d.label}</b>: unfertilised egg, one set (haploid · n). Counting…`);
        startCount(n, k => { roN.set(String(k)); center.userData.setText(String(k)); popC(k === n ? 1.6 : 1); if (k === n) { burst(0, 0, 2.55, 120, fem ? '#f4c86a' : '#bcd3f2'); flashFuse(); fusion.position.set(0, 0, 0.5); shockRing.position.set(0, 0, 0);
          cap.set(`<b>${n} = ${surah} × ${n / surah}</b> · ${d.label}. ${fem ? 'Two sets of the same 16.' : 'The surah’s own number.'}`);
          if (seen.size >= 2) ctx.done(); } }); // any two of: drone, queen, verses
        btnM.setAttribute('aria-pressed', String(!fem)); btnF.setAttribute('aria-pressed', String(fem));
      };
      const btnM = ui.button(`♂ ${male.label} · ${male.n}`, () => show('male'));
      const btnF = ui.button(`♀ ${female.label} · ${female.n}`, () => show('female'));
      ui.button(`${surah} × ${verses / surah} · ${verses} verses`, () => {
        condenseHelix(); state = 'verses';
        C.forEach(s => fly(s, { vis: 0, glow: 0 }, { duration: 0.7 }));
        hexState.forEach((h, i) => fly(h, { vis: 1 }, { delay: 0.3 + i * 0.008, duration: 0.6 }));
        center.visible = false; roN.set('0'); roX.set(`${verses / surah} × ${surah}`);
        cap.set(`Surah ${surah}, An-Nahl, has <b>${verses}</b> verses: ${verses / surah} rows of ${surah} cells.`); camBeat(12.5, 1.6, 0.18);
        startCount(verses, k => { roN.set(String(k)); if (k === verses) { burst(0, 0, 1.6, 140, '#f4c86a', 3.4); flashFuse(); fusion.position.set(0, 0, 0.5); shockRing.position.set(0, 0, 0); cap.set(`<b>${verses} = ${surah} × ${verses / surah}</b>. Every number in the hive resolves to ${surah}.`); seen.add('verses'); if (seen.size >= 2) ctx.done(); } }, 0.022);
        btnM.setAttribute('aria-pressed', 'false'); btnF.setAttribute('aria-pressed', 'false');
      });
      btnM.setAttribute('aria-pressed', 'false'); btnF.setAttribute('aria-pressed', 'false');
    } else {
      // hero: helix on the right, a slow ring of 16 chromosomes around it
      helix.rotation.z = -0.35; helix.position.set(2.6, 0, -1); helix.scale.setScalar(1.05);
      const sl = slots(male.n, false);
      C.forEach((s, i) => { if (i < sl.length) { setCol(s, i % 4 === 0 ? amber : pale); Object.assign(s, { x: sl[i].x * 1.9 - 1.5, y: sl[i].y * 0.75, z: -2 + Math.sin(i) * 1.5, rot: sl[i].rot + 0.6, len: sl[i].len * 1.3, vis: 1.6, glow: 0.18 }); } });
      hexState.forEach(h => { h.vis = 1; h.lit = 0; });
      hexMesh.position.set(-1, -0.5, -7); hexMesh.scale.setScalar(2.2);
    }
    ctx.__bee = { get state() { return state; } };
  }

  /* ==================================== HUMAN ==================================== */
  let nucL = null, nucR = null;
  if (!isBee) {
    const h = p.human || {}, fa = h.father || { label: 'Father', n: 23, color: '#7dd3fc' }, mo = h.mother || { label: 'Mother', n: 23, color: '#f9a8d4' };
    const total = h.total ?? fa.n + mo.n, fc = fa.color || '#7dd3fc', mc = mo.color || '#f9a8d4';
    const N = fa.n; // pairs
    const sz = k => (k === N - 1 ? 0.95 : 1.2 - k * 0.03);
    nucL = atmosphere(1.85, fc, 2.6, 1.1); nucR = atmosphere(1.85, mc, 2.6, 1.1);
    nucL.position.set(-3.6, 0.2, 0); nucR.position.set(3.6, 0.2, 0); scene.add(nucL, nucR);
    const cluster = (cx, i) => { const u = R() * 2 - 1, t = R() * 6.283, rr = 1.15 * Math.cbrt(R()), s = Math.sqrt(1 - u * u); return { x: cx + rr * s * Math.cos(t), y: 0.2 + rr * u, z: rr * s * Math.sin(t) }; };
    // karyotype grid: rows of 8, 8, 7 pairs
    const rowsDef = [8, 8, 7], slotOf = k => { let r = 0, c = k; while (c >= rowsDef[r]) { c -= rowsDef[r]; r++; } return { x: (c - (rowsDef[r] - 1) / 2) * 0.95 + (r === 2 ? 0 : 0), y: 1.75 - r * 1.75 }; };
    for (let k = 0; k < N; k++) {
      const f = C[k * 2], m = C[k * 2 + 1];
      setCol(f, fc); setCol(m, mc);
      Object.assign(f, cluster(-3.6), { len: sz(k) * 0.8, vis: 0.9, rot: R() * 6, glow: 0.04 });
      Object.assign(m, cluster(3.6), { len: sz(k) * 0.8, vis: 0.9, rot: R() * 6, glow: 0.04 });
      f.k = k; m.k = k;
    }
    if (hero) {
      helix.rotation.z = -0.5; helix.position.set(2.8, 0.2, -1.5);
      nucL.visible = nucR.visible = false;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2;
        Object.assign(C[k * 2], { x: Math.cos(a) * 4 - 2.5, y: Math.sin(a) * 2.2, z: -1 + Math.sin(a * 3), rot: a, len: sz(k) * 1.1 });
        Object.assign(C[k * 2 + 1], { x: Math.cos(a + 0.12) * 4.5 - 2.5, y: Math.sin(a + 0.12) * 2.5, z: -1.5 + Math.cos(a * 2), rot: a + 0.4, len: sz(k) * 1.1 });
      }
    } else {
      helix.visible = false;
      const tF = addTag(`${fa.label} · ${fa.n}`, -3.6, 2.55, 0, 0.46, fc), tM = addTag(`${mo.label} · ${mo.n}`, 3.6, 2.55, 0, 0.46, mc);
      const cap = ui.caption(`Two cells, two halves. <b>${fa.label}</b> brings ${fa.n} chromosomes, <b>${mo.label.toLowerCase()}</b> brings ${mo.n}.`);
      const roT = ui.readout('Chromosomes per cell', '·');
      let combined = false, son = true;
      const xTag = addTag('X', 0, 0, 0, 0.36, '#fde68a'), yTag = addTag('Y', 0, 0, 0, 0.36, '#fde68a'); xTag.visible = yTag.visible = false;
      const placeSex = () => {
        const s = slotOf(N - 1), f = C[(N - 1) * 2];
        fly(f, { len: son ? 0.55 : sz(N - 1) }, { duration: 0.8 });
        yTag.userData.setText(son ? 'Y' : 'X');
        xTag.position.set(s.x + 0.2, s.y + 0.95, 0.3); yTag.position.set(s.x - 0.2, s.y + 0.95, 0.3);
      };
      const combine = () => {
        if (combined) return; combined = true;
        tw(nucL.position, { x: 0, y: 0.5 }, { duration: 1.6 }); tw(nucR.position, { x: 0, y: 0.5 }, { duration: 1.6 }).then(() => { flashFuse(); burst(0, 0.5, 0.6, 90, '#fde68a', 3.2); });
        camBeat(12.5, 2.4, 0.2);
        tw(nucL.scale, { x: 2.75, y: 1.95, z: 1.6 }, { duration: 1.8, delay: 0.6 }); tw(nucK, { l: 0.45, r: 0 }, { duration: 1.8, delay: 0.6 }); tw(nucR.scale, { x: 2.75, y: 1.95, z: 1.6 }, { duration: 1.8, delay: 0.6 });
        tags.forEach(t => (t === tF || t === tM) && tw(t.material, { opacity: 0 }, { duration: 0.8 }));
        for (let k = 0; k < N; k++) {
          const s = slotOf(k);
          fly(C[k * 2], { x: s.x - 0.17, y: s.y, z: 0, rot: 0, len: sz(k), glow: 0.04 }, { delay: 0.5 + k * 0.04, duration: 1.7 });
          fly(C[k * 2 + 1], { x: s.x + 0.17, y: s.y, z: 0, rot: 0, len: sz(k), glow: 0.04 }, { delay: 0.55 + k * 0.04, duration: 1.7 });
        }
        cap.set(`Fertilisation: the two sets meet and pair up, one from each parent.`);
        roT.set('0');
        setTimeout(() => startCount(total, k => { roT.set(String(k)); if (k === total) {
          cap.set(`<b>${fa.n} + ${mo.n} = ${total}</b> ${h.totalLabel || 'in every cell of the human body'}${h.year ? ` · confirmed ${h.year}` : ''}.`);
          C[(N - 1) * 2].hi = C[(N - 1) * 2 + 1].hi = 1; xTag.visible = yTag.visible = true; placeSex(); { const sl = slotOf(N - 1); burst(sl.x, sl.y, 0.3, 70, '#fde68a', 2); } ctx.done(); } }, 0.06), ctx.reduced ? 0 : 1300);
      };
      ui.button(`Combine ${fa.n} + ${mo.n}`, combine);
      const tg = ui.toggle('Pair 23: son XY / daughter XX', true, on => {
        son = on; if (!combined) combine();
        const fl = () => { C[(N - 1) * 2].hi = C[(N - 1) * 2 + 1].hi = 1; xTag.visible = yTag.visible = true; placeSex(); };
        if (combined && !counting) fl(); else setTimeout(fl, 4500);
        cap.set(on ? `Pair 23 · <b>X</b> from the mother, <b>Y</b> from the father: a son.` : `Pair 23 · <b>X</b> from the mother, <b>X</b> from the father: a daughter.`);
      });
      tg.title = 'The father’s 23rd chromosome decides the sex of the child';
    }
  }

  /* ---------- per frame ---------- */
  const hiCol = new THREE.Color();
  const writeChromosomes = (t) => {
    for (let i = 0; i < MAXC; i++) {
      const s = C[i], v = s.vis;
      for (let j = 0; j < 2; j++) {
        const id = i * 2 + j, sg = j ? 1 : -1;
        if (v < 0.01) { tmp.scale.setScalar(0); tmp.position.set(0, 0, 0); tmp.updateMatrix(); chromMesh.setMatrixAt(id, tmp.matrix); continue; }
        const wob = hero ? Math.sin(t * 0.4 + s.spin) * 0.25 : Math.sin(t * 0.8 + s.spin) * 0.04;
        tmp.position.set(s.x, s.y + (hero ? Math.sin(t * 0.3 + s.spin) * 0.2 : 0), s.z);
        tmp.scale.setScalar(1);
        tmp.rotation.set(hero ? t * 0.1 + s.spin : 0, hero ? s.spin + t * 0.15 : 0, s.rot + wob + sg * 0.2);
        tmp.updateMatrix();
        tmp2.position.set(sg * 0.05, 0, 0); tmp2.rotation.set(0, 0, 0); tmp2.scale.set(v * 0.95, v * s.len, v * 0.95); tmp2.updateMatrix();
        tmp.matrix.multiply(tmp2.matrix);
        chromMesh.setMatrixAt(id, tmp.matrix);
        const g = s.glow + s.flash + (s.hi ? 0.3 + 0.15 * Math.sin(t * 4) : 0);
        hiCol.setRGB(s.r, s.g, s.b); if (s.hi) hiCol.lerp(ctx.gold, 0.6);
        chromMesh.setColorAt(id, hiCol); glowAttr.array[id] = g;
      }
    }
    chromMesh.instanceMatrix.needsUpdate = true; chromMesh.instanceColor.needsUpdate = true; glowAttr.needsUpdate = true;
  };
  const tmp2 = new THREE.Object3D();
  const hexCol = new THREE.Color(), dark = new THREE.Color(0.06, 0.045, 0.02);

  return {
    update(t, dt) {
      clock = t; tw.step();
      const wall = performance.now() / 1000, rdt = Math.min(0.5, wall - (lastWall || wall)); lastWall = wall;
      helix.rotation.y += dt * (hero ? 0.25 : 0.4);
      // backbone sparks
      for (let i = 0; i < SP; i++) {
        const ph = (spPh[i] + t * 0.04 * (0.5 + (i % 7) * 0.1)) % 1, k = ph * STEPS, s = i % 2;
        const a = k * TW + s * Math.PI; spPos[i * 3] = Math.cos(a) * HR * 1.08; spPos[i * 3 + 1] = (k - STEPS / 2) * RISE; spPos[i * 3 + 2] = Math.sin(a) * HR * 1.08;
      }
      spGeo.attributes.position.needsUpdate = true;
      // counting sweep
      if (counting) {
        const k = Math.min(counting.n, Math.floor((now() - counting.t0) / counting.rate) + 1);
        if (k > counting.last && k >= 1) {
          for (let i = Math.max(0, counting.last); i < k; i++) {
            if (hexState && (ctx.__bee?.state === 'verses')) { if (hexState[i]) hexState[i].lit = 1; }
            else if (!isBee) { const idx = i < 23 ? i * 2 : (i - 23) * 2 + 1; if (C[idx]) C[idx].flash = 1.1; }
            else if (C[i]) C[i].flash = 1.2;
          }
          counting.last = k; counting.onTick?.(k);
          if (k >= counting.n) counting = null;
        }
      }
      for (let i = 0; i < MAXC; i++) { const s = C[i]; if (s.flash > 0.08) s.flash = Math.max(0.08, s.flash - rdt * 2.5); }
      writeChromosomes(t);
      { const u = center.userData; if (u.pt) { const e = (performance.now() - u.pt) / 1000; if (e > 0.7) u.pt = 0; const k = e > 0.7 ? 1 : 1 + 0.32 * (u.pa || 1) * Math.exp(-e * 9) * Math.cos(e * 22); center.scale.set(u.sx * k, u.sy * k, 1); } }
      fusion.material.opacity = fx.fuse * 0.95; fusion.scale.setScalar(1 + fx.fuse * 5);
      shockRing.material.opacity = fx.shock < 1 ? (1 - fx.shock) * 0.8 : 0; shockRing.scale.setScalar(0.5 + fx.shock * 6.5);
      for (let i = 0; i < NB; i++) { const j = i * 3; if (bL[i] <= 0) { bC[j] = bC[j + 1] = bC[j + 2] = 0; continue; } bL[i] -= rdt; const d = Math.pow(0.18, rdt);
        bV[j] *= d; bV[j + 1] *= d; bV[j + 2] *= d; bP[j] += bV[j] * rdt; bP[j + 1] += bV[j + 1] * rdt; bP[j + 2] += bV[j + 2] * rdt;
        const e = Math.min(1, bL[i]) * 1.6; bC[j] = bK[j] * e; bC[j + 1] = bK[j + 1] * e; bC[j + 2] = bK[j + 2] * e; }
      bG.attributes.position.needsUpdate = true; bG.attributes.color.needsUpdate = true;
      if (hexMesh) {
        for (let i = 0; i < hexState.length; i++) {
          const h = hexState[i], v = h.vis;
          tmp.position.set(h.x, h.y - (1 - v) * 0.6, (1 - v) * -2); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(Math.max(0.0001, v)); tmp.updateMatrix();
          hexMesh.setMatrixAt(i, tmp.matrix);
          const lit = hero ? 0.05 + 0.05 * Math.sin(t * 0.7 + i * 0.37) : h.lit * (0.55 + 0.15 * Math.sin(t * 2 + i * 0.3));
          hexMesh.setColorAt(i, hexCol.copy(dark).lerp(ctx.gold, Math.max(0, lit)));
        }
        hexMesh.instanceMatrix.needsUpdate = true; hexMesh.instanceColor.needsUpdate = true;
      }
      if (nucL && nucL.visible) { const b = 1 + 0.03 * Math.sin(t * 1.5); nucL.material.uniforms.k.value = nucK.l * b; nucR.material.uniforms.k.value = nucK.r * b; }
    },
    dispose() { disposables.forEach(d => d.dispose?.()); chromMesh.dispose(); rungs.dispose(); nodes.dispose(); hexMesh?.dispose(); },
  };
}
