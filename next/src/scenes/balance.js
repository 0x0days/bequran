// BALANCE — numerical word-count lessons as a physical instrument. Every occurrence of a word becomes a
// glowing token carrying the Arabic word (instanced tiles + canvas glyph atlas). Three variants:
//
//   variant 'balance' (default): an ornate scale. Each side's tokens are placed on the Quran's own timeline
//     (from their surah:verse refs), so scrubbing "Read through the Quran" rains them into the pans in
//     reading order and the beam rocks as the counts race; when the counts are equal it settles level with a burst.
//     left / right: { label, ar, color, refs: [[surah, verse], ...] }        (count = refs.length)
//     extra?: { button, prompt, after,                                       optional adjustment step:
//               left?/right?: { refs?: [[s,v]] (existing tokens lifted out), words?: [{ ar, n }] (extra tokens
//               that land at the end of the reading and are lifted out) } }
//     captions: { start, end }   (html)
//
//   variant 'ring': a ring of `total` verse slabs with `center` at the top; mirrored section pairs light up,
//     draw chords to their partner and fold inward into nested rings; finally the centre verse drops to the middle.
//     total, center, word, sections: [{ key, from, to, mirror: {from, to}, theme, color }], captions: { start, end }
//
//   variant 'spiral': an Ulam spiral of 1..2809; "Reveal" raises every prime as a glowing tower; the lesson's
//     numbers stand as labelled beacons and a slider checks each one by live trial division.
//     items: [{ label, value, html }], captions: { start, end }
import { stars, glowTex, rng, fmt, clamp } from './util.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const SURAH = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];
const CUM = [0]; SURAH.forEach((n, i) => CUM.push(CUM[i] + n));
const TOTAL_V = CUM[114];
const posOf = (s, a) => (CUM[s - 1] + Math.min(a, SURAH[s - 1]) - 0.5) / TOTAL_V;
const AR_FONT = '"Amiri", "Scheherazade New", "Noto Naskh Arabic", "Geeza Pro", serif';
const ease3 = t => t * t * (3 - 2 * t);
const backOut = t => { const c = 1.9; return t <= 0 ? 0 : t >= 1 ? 1 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export default function create(ctx) {
  const { THREE, scene, params: p } = ctx;
  const variant = p.variant || 'balance';
  const disposers = [];

  /* ---------- shared: glyph atlas, token instancing, text sprites ---------- */
  function atlas(words, cell = 256) {
    const cols = Math.min(4, Math.max(1, words.length)), rows = Math.ceil(words.length / cols);
    const c = document.createElement('canvas'); c.width = cols * cell; c.height = rows * cell;
    const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const draw = () => {
      g.clearRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
      words.forEach((w, i) => {
        let fs = cell * 0.5; g.font = `700 ${fs}px ${AR_FONT}`;
        const mw = g.measureText(w).width; if (mw > cell * 0.8) { fs *= cell * 0.8 / mw; g.font = `700 ${fs}px ${AR_FONT}`; }
        g.fillText(w, (i % cols + 0.5) * cell, (Math.floor(i / cols) + 0.52) * cell);
      });
      tex.needsUpdate = true;
    };
    draw(); document.fonts?.load(`700 80px Amiri`).then(draw, () => {}); document.fonts?.ready.then(draw);
    return { tex, grid: new THREE.Vector2(cols, rows), index: w => Math.max(0, words.indexOf(w)) };
  }

  function tokens(n, at) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const aCell = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-1), 1);
    const aColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const aGlow = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    aColor.setUsage(THREE.DynamicDrawUsage); aGlow.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCell', aCell); geo.setAttribute('aColor', aColor); geo.setAttribute('aGlow', aGlow);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: at?.tex || null }, grid: { value: at?.grid || new THREE.Vector2(1, 1) } },
      vertexShader: `attribute float aCell; attribute vec3 aColor; attribute float aGlow;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying float vGlow; varying float vCell; varying float vFace;
        void main(){ vUv = uv; vCol = aColor; vGlow = aGlow; vCell = aCell; vFace = step(0.5, normal.y);
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
          vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec2 grid;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying float vGlow; varying float vCell; varying float vFace;
        void main(){ vec3 n = normalize(vN);
          float dif = max(dot(n, normalize(vec3(.35,.85,.4))), 0.);
          float fr = pow(1. - max(dot(n, vV), 0.), 2.);
          vec3 col = vCol * (.07 + .3 * dif) + vCol * fr * .3;
          vec2 e = min(vUv, 1. - vUv); float edge = 1. - smoothstep(0., .07, min(e.x, e.y));
          col += vCol * edge * .45 * vFace;
          if (vCell >= 0. && vFace > .5) {
            vec2 c = vec2(mod(vCell, grid.x), floor(vCell / grid.x));
            vec2 uv = vec2((c.x + vUv.x) / grid.x, 1. - (c.y + 1. - vUv.y) / grid.y);
            float a = texture2D(map, uv).a;
            col = mix(col, mix(vCol, vec3(1.), .5) * 1.25, a);
          }
          col *= 1. + vGlow;
          gl_FragColor = vec4(col, 1.); }`,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n); mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return { mesh, aCell, aColor, aGlow };
  }

  function textSprite(w = 512, h = 256, height = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: 0xdddddd }));
    s.scale.set(height * w / h, height, 1); s.renderOrder = 10;
    s.userData.draw = fn => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; fn(g, w, h); tex.needsUpdate = true; };
    return s;
  }

  function motes(count, spread, color, size = 0.05) {
    const r = rng(17), pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) pos.set([(r() - .5) * spread.x, r() * spread.y, (r() - .5) * spread.z], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glowTex(), color, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(m);
    return dt => { for (let i = 1; i < pos.length; i += 3) { pos[i] += dt * (0.12 + (i % 7) * 0.02); if (pos[i] > spread.y) pos[i] = 0; } g.attributes.position.needsUpdate = true; };
  }

  // radial burst: points + shock ring + flash
  function burster(color, flashK = 1) {
    const N = 420, r = rng(5), dir = new Float32Array(N * 3), pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const a = r() * Math.PI * 2, u = (r() - .5) * .5, sp = 1.5 + r() * 3.5; dir.set([Math.cos(a) * sp, Math.sin(a) * sp, u * sp], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .14, map: glowTex(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .02, 6, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    const grp = new THREE.Group(); grp.add(pts, ring, flash); scene.add(grp);
    let age = 99;
    return {
      group: grp,
      fire() { age = 0; },
      update(dt) {
        if (age > 3) { pts.visible = ring.visible = flash.visible = false; return; }
        pts.visible = ring.visible = flash.visible = true; age += dt;
        const k = 1 - Math.exp(-age * 2.6);
        for (let i = 0; i < pos.length; i++) pos[i] = dir[i] * k;
        g.attributes.position.needsUpdate = true;
        pts.material.opacity = Math.max(0, 1 - age / 2.6);
        ring.scale.setScalar(0.3 + age * 4.5); ring.material.opacity = Math.max(0, .9 - age * .6);
        flash.scale.setScalar(1.5 + 5 * flashK * Math.sin(Math.min(1, age * 2) * Math.PI)); flash.material.opacity = flashK * Math.max(0, 1 - age * 1.2);
      },
    };
  }

  // wall-clock dt: headless/slow GPUs run at a few fps and the engine caps dt, so convergence uses real time
  let lastNow = performance.now();
  const realDt = () => { const n = performance.now(), d = Math.min(.25, (n - lastNow) / 1000); lastNow = n; return d; };
  const lerpK = (k, d) => 1 - Math.pow(1 - k, d * 60);

  scene.add(stars(2200, 150, 0.6));
  let inst;
  if (variant === 'ring') inst = ringScene();
  else if (variant === 'spiral') inst = spiralScene();
  else inst = balanceScene();

  return {
    update: inst.update,
    dispose() {
      disposers.forEach(f => f());
      scene.traverse(o => { o.geometry?.dispose?.(); const m = o.material; if (m) [].concat(m).forEach(x => { if (x.map && x.map !== glowTex()) x.map.dispose(); x.dispose(); }); });
    },
  };

  /* =====================================================================================
     BALANCE
     ===================================================================================== */
  function balanceScene() {
    const { rig, ui, mode } = ctx;
    const lab = mode === 'lab';
    const H = 4.6, L = 2.9, CH = 2.2, PR = 1.3, TS = 0.3;
    rig.target.set(0, lab ? 2.55 : 3.7, 0); rig.radius = lab ? 11.6 : 12.5; rig.phi = lab ? 1.2 : 1.38; rig.theta = lab ? 0 : 0.25;
    rig.autoRotate = lab ? 0.012 : 0.04;

    const pmrem = new THREE.PMREMGenerator(ctx.renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04); pmrem.dispose();
    scene.environment = envRT.texture; disposers.push(() => envRT.dispose());

    const sides = [p.left || { label: 'A', ar: '', color: '#34d399', refs: [] }, p.right || { label: 'B', ar: '', color: '#818cf8', refs: [] }];
    const sCol = sides.map(s => new THREE.Color(s.color));

    scene.add(new THREE.AmbientLight(0x3a4258, 0.5));
    const key = new THREE.DirectionalLight(0xfff0dc, lab ? 1.0 : 0.7); key.position.set(3, 9, 7); scene.add(key);
    sides.forEach((s, i) => { const pl = new THREE.PointLight(s.color, lab ? 6 : 4, 7, 1.6); pl.position.set((i ? 1 : -1) * L, 3.6, 2.2); scene.add(pl); });

    const gold = new THREE.MeshStandardMaterial({ color: '#8f6d38', metalness: .88, roughness: .36, envMapIntensity: lab ? .32 : .22 });
    const dark = new THREE.MeshStandardMaterial({ color: '#17140f', metalness: .7, roughness: .42, envMapIntensity: .5 });
    const lathe = (pts, mat, seg = 64) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);

    /* stand */
    const stand = new THREE.Group(); scene.add(stand);
    stand.add(lathe([[0, 0], [1.55, 0], [1.55, .1], [1.42, .16], [1.38, .26], [1.05, .32], [.92, .44], [.6, .52], [.5, .62], [0, .62]], dark));
    [[1.56, .06, .035], [1.06, .3, .03], [.52, .6, .03]].forEach(([r, y, t]) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 10, 96), gold); m.rotation.x = Math.PI / 2; m.position.y = y; stand.add(m); });
    stand.add(lathe([[0, .6], [.3, .6], [.34, .7], [.22, .82], [.15, 1.05], [.12, 1.6], [.19, 1.85], [.27, 1.98], [.19, 2.1], [.11, 2.4], [.09, 3.5], [.16, 3.72], [.21, 3.84], [.13, 3.98], [.09, 4.2], [.15, 4.34], [.1, 4.46], [0, 4.5]], gold, 48));
    // yoke: a crescent-like arch carrying the pivot
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(.42, .04, 10, 48, Math.PI), gold); yoke.position.set(0, H - .02, -.1); stand.add(yoke);
    const fin = new THREE.Mesh(new THREE.SphereGeometry(.12, 24, 16), gold); fin.position.set(0, H + .52, -.1); stand.add(fin);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.05, .32, 16), gold); tip.position.set(0, H + .76, -.1); stand.add(tip);
    const orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }));
    orb.scale.setScalar(.9); orb.position.copy(fin.position); stand.add(orb);
    // gauge arc + ticks behind the pivot
    const gauge = new THREE.Group(); gauge.position.set(0, H, -.2); stand.add(gauge);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(1.05, .012, 6, 80, 1.0), new THREE.MeshBasicMaterial({ color: '#8a7650' })); arc.rotation.z = Math.PI / 2 - .5; gauge.add(arc);
    const tickMat = new THREE.MeshBasicMaterial({ color: '#8a7650' }), centerTick = new THREE.MeshBasicMaterial({ color: ctx.gold.clone().multiplyScalar(1.6) });
    for (let i = -4; i <= 4; i++) { const a = Math.PI / 2 + i * .12, m = new THREE.Mesh(new THREE.BoxGeometry(.018, i ? .09 : .2, .01), i ? tickMat : centerTick); m.position.set(Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0); m.rotation.z = a - Math.PI / 2; gauge.add(m); }
    // floor glow
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ map: glowTex(), color: ctx.accent.clone().multiplyScalar(.22), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = .005; scene.add(floor);

    /* beam */
    const beam = new THREE.Group(); beam.position.set(0, H, 0); scene.add(beam);
    const sh = new THREE.Shape();
    sh.moveTo(-L, .05); sh.quadraticCurveTo(-1.2, .06, -.42, .13); sh.quadraticCurveTo(0, .3, .42, .13); sh.quadraticCurveTo(1.2, .06, L, .05);
    sh.lineTo(L, -.05); sh.quadraticCurveTo(1.2, -.06, .42, -.13); sh.quadraticCurveTo(0, -.3, -.42, -.13); sh.quadraticCurveTo(-1.2, -.06, -L, -.05); sh.closePath();
    const bg = new THREE.ExtrudeGeometry(sh, { depth: .1, bevelEnabled: true, bevelThickness: .025, bevelSize: .02, bevelSegments: 2, curveSegments: 24 }); bg.translate(0, 0, -.05);
    beam.add(new THREE.Mesh(bg, gold));
    for (const sx of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(.11, 20, 14), gold); knob.position.x = sx * L; beam.add(knob);
      const scroll = new THREE.Mesh(new THREE.TorusGeometry(.24, .022, 8, 40, Math.PI * 1.55), gold); scroll.position.set(sx * 1.05, -.2, 0); scroll.rotation.z = sx > 0 ? -.4 : Math.PI + .4 - Math.PI * .55; scroll.scale.x = sx; beam.add(scroll);
      const scroll2 = new THREE.Mesh(new THREE.TorusGeometry(.13, .018, 8, 32, Math.PI * 1.5), gold); scroll2.position.set(sx * 1.62, -.13, 0); scroll2.rotation.z = Math.PI * .25; beam.add(scroll2);
    }
    const capM = new THREE.Mesh(new THREE.SphereGeometry(.12, 20, 14), gold); capM.position.z = .1; beam.add(capM);
    const needleMat = new THREE.MeshBasicMaterial({ color: ctx.gold.clone() });
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(.01, .035, 1.0, 10), needleMat); needle.position.y = .55; beam.add(needle);

    /* pans */
    const pans = sides.map((s, i) => {
      const g = new THREE.Group(); scene.add(g);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(.09, .022, 8, 24), gold); hook.position.y = -.08; g.add(hook);
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * Math.PI * 2 + Math.PI / 6, end = new THREE.Vector3(Math.cos(a) * PR * .97, -CH + .08, Math.sin(a) * PR * .97), st = new THREE.Vector3(0, -.15, 0);
        const d = end.clone().sub(st), c = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, d.length(), 6), gold);
        c.position.copy(st).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(c);
      }
      const bowl = lathe([[0, -.2], [.45, -.19], [.85, -.13], [1.12, -.04], [1.28, .06], [1.33, .09], [1.31, .1]], new THREE.MeshStandardMaterial({ color: '#8f6d38', metalness: .88, roughness: .36, envMapIntensity: lab ? .32 : .22, side: THREE.DoubleSide }));
      bowl.position.y = -CH; g.add(bowl);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.32, .028, 8, 120), new THREE.MeshStandardMaterial({ color: s.color, emissive: s.color, emissiveIntensity: .9, metalness: .4, roughness: .4 }));
      rim.rotation.x = Math.PI / 2; rim.position.y = -CH + .1; g.add(rim); g.userData.rim = rim; g.userData.bowl = bowl;
      const tassel = new THREE.Mesh(new THREE.SphereGeometry(.07, 16, 12), gold); tassel.position.y = -CH - .26; g.add(tassel);
      return g;
    });
    const bowlY = r => -.2 + .16 * Math.pow(Math.min(r, 1.12) / 1.12, 2);

    /* tokens: one per occurrence, timed by their place in the Quran */
    const words = [];
    const addWord = w => { if (w && !words.includes(w)) words.push(w); };
    sides.forEach(s => addWord(s.ar));
    const ex = p.extra || null;
    ['left', 'right'].forEach(k => ex?.[k]?.words?.forEach(w => addWord(w.ar)));
    const at = atlas(words.length ? words : [' ']);
    const list = [];
    sides.forEach((s, si) => {
      const seen = {};
      (s.refs || []).forEach(([su, a]) => { const key = su + ':' + a; seen[key] = (seen[key] || 0) + 1; list.push({ side: si, t: posOf(su, a) + (seen[key] - 1) * .002, ar: s.ar, ref: key, rm: false }); });
      const e = ex?.[si ? 'right' : 'left'];
      if (e) {
        (e.refs || []).forEach(([su, a]) => { const tk = list.find(x => x.side === si && x.ref === su + ':' + a && !x.rm); if (tk) tk.rm = true; });
        (e.words || []).forEach(w => { for (let j = 0; j < w.n; j++) list.push({ side: si, t: 1.0 + j * .0005, ar: w.ar, ref: 'x', rm: true, alt: true }); });
      }
    });
    list.sort((a, b) => a.t - b.t);
    // heap slots per side
    const r = rng(29);
    const slotsFor = n => {
      const out = [];
      for (let k = 0; out.length < n && k < 12; k++) {
        const rad = Math.max(.18, 1.1 - k * .19), sp = .32, pts = [];
        for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
          const px = (x + (y & 1) * .5 + (k & 1) * .25) * sp, pz = y * sp * .866 + (k & 1) * .12, d = Math.hypot(px, pz);
          if (d <= rad) pts.push([px, pz, d + r() * .15]);
        }
        pts.sort((a, b) => a[2] - b[2]);
        for (const [px, pz, d] of pts) {
          if (out.length >= n) break;
          const slope = Math.atan(.32 * Math.min(d, 1.12) / 1.25);
          const ang = Math.atan2(pz, px);
          out.push({ x: px + (r() - .5) * .03, z: pz + (r() - .5) * .03, y: bowlY(d) + .03 + k * .055, yaw: (r() - .5) * .5, tx: Math.sin(ang) * slope * (k ? .4 : 1), tz: -Math.cos(ang) * slope * (k ? .4 : 1) });
        }
      }
      // overflow: keep stacking copies of the heap higher so large counts never run out of slots
      for (let base = out.length, i = 0; out.length < n && base; i++) {
        const s = out[i % base];
        out.push({ ...s, y: s.y + (Math.floor(i / base) + 1) * .66 });
      }
      return out;
    };
    const slots = [0, 1].map(si => slotsFor(list.filter(x => x.side === si).length));
    const cnt = [0, 0];
    const tmpE = new THREE.Euler(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    list.forEach((tk, i) => {
      tk.slot = slots[tk.side][cnt[tk.side]++];
      tk.sx = (r() - .5) * 1.4; tk.sy = 3.2 + r() * 2.2; tk.sz = (r() - .5) * 1.2;
      tk.spin = [(r() - .5) * 9, (r() - .5) * 6, (r() - .5) * 9];
      tmpE.set(tk.slot.tx, tk.slot.yaw, tk.slot.tz, 'YXZ'); tk.q = new THREE.Quaternion().setFromEuler(tmpE);
      tk.cell = at.index(tk.ar);
      tk.col = tk.alt ? new THREE.Color('#9aa3b5') : sCol[tk.side].clone();
    });
    const T = tokens(list.length, at);
    list.forEach((tk, i) => { T.aCell.setX(i, tk.cell); T.aColor.setXYZ(i, tk.col.r, tk.col.g, tk.col.b); });

    /* counters under the pans */
    const counters = sides.map((s, i) => {
      const sp = textSprite(512, 320, 1.25); sp.position.set((i ? 1 : -1) * (L + .25), .55, .9); if (lab) scene.add(sp);
      let last = null;
      sp.userData.set = n => {
        if (n === last) return; last = n;
        sp.userData.draw((g, w, h) => {
          g.direction = 'rtl'; g.font = `700 70px ${AR_FONT}`; g.fillStyle = s.color; g.fillText(s.ar || '', w / 2, 62);
          g.direction = 'ltr'; g.font = '300 128px Inter, system-ui, sans-serif'; g.fillStyle = '#f4efe6'; g.fillText(String(n), w / 2, 175);
          g.font = '600 26px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(236,230,218,.6)'; g.fillText((s.label || '').toUpperCase().split('').join(String.fromCharCode(8202)), w / 2, 278);
        });
      };
      sp.userData.set(0); sp.userData.base = sp.scale.clone(); sp.userData.pop = 0;
      return sp;
    });

    const burst = burster(ctx.gold.clone().multiplyScalar(1.4)); burst.group.position.set(0, H, .2);
    const drift = motes(lab ? 260 : 420, new THREE.Vector3(14, 9, 8), ctx.gold, .05);

    /* state */
    const W = 0.035;
    let burstAge = 0, exBtn = null, countRun = 0;
    let Tt = lab && !ctx.reduced ? 0 : 1, Ts = Tt, rmT = 0, rmS = 0, ang = 0, vel = 0, fired = false, prevW = [0, 0], completeShown = false, extraApplied = false;
    if (!lab) { rmT = rmS = ex ? 1 : 0; }

    let slider, cap, roRead, roDiff, countBtn;
    const surahAt = T => { const v = clamp(T, 0, 1) * TOTAL_V; let s = 0; while (s < 113 && CUM[s + 1] <= v) s++; return s + 1; };
    const uToT = u => { const s = Math.min(113, Math.floor(u)), f = u - s; return u >= 114 ? 1 : (CUM[s] + f * SURAH[s]) / TOTAL_V; };
    if (lab) {
      cap = ui.caption(p.captions?.start || 'Press <b>Count</b> and watch every occurrence fall onto the scale, in the order it appears in the Quran.');
      countBtn = ui.button(p.countLabel || 'Count every occurrence', () => {
        const o = { u: 0 }; Tt = 0; Ts = 0; rmT = 0; extraApplied = false; completeShown = false; if (exBtn) exBtn.setAttribute('aria-pressed', 'false');
        cap.set(p.captions?.counting || `Reading from Surah 1 to Surah 114: each <b>${sides[0].ar}</b> and each <b>${sides[1].ar}</b> drops as it occurs.`);
        ctx.tween(o, { u: 114 }, { duration: 7.5, ease: 'none' }); countAt = performance.now();
        const run = ++countRun;
        const tick = () => { if (run !== countRun) return; slider.set(o.u); Tt = uToT(o.u); if (o.u < 114) requestAnimationFrame(tick); }; tick();
      });
      slider = ui.slider('Read through the Quran', { min: 0, max: 114, step: .1, value: Tt * 114, format: u => u >= 114 ? 'All 114 surahs' : `Surah ${Math.floor(u) + 1}` }, u => { countRun++; Tt = uToT(u); });
      roDiff = ui.readout('Difference', '0');
    }
    if (lab && ex) {
      exBtn = ui.toggle(ex.button || 'Apply adjustment', false, on => {
        if (Ts < .999) { Tt = 1; slider.set(114); }
        rmT = on ? 1 : 0; extraApplied = on; completeShown = false;
      });
    }
    if (lab && ctx.reduced) { completeShown = false; }

    /* micro-feedback: hover a pan to light it and press it gently; counters pop; rims flash on landings */
    const hov = { side: -1, k: [0, 0] }, rayB = new THREE.Raycaster(), ndcB = new THREE.Vector2();
    const rimFlash = [0, 0], prevCount = [0, 0];
    if (lab) ctx.onPointer((x, y, down) => {
      ndcB.set(x, y); rayB.setFromCamera(ndcB, ctx.camera);
      const hit = rayB.intersectObjects(pans.map(g => g.userData.bowl).concat(pans.map(g => g.userData.rim)), false)[0];
      const side = hit ? (pans[0].userData.bowl === hit.object || pans[0].userData.rim === hit.object ? 0 : 1) : -1;
      if (side !== hov.side && side >= 0 && !ctx.reduced) vel += (side ? -1 : 1) * .12; // a tactile press
      hov.side = side; ctx.renderer.domElement.style.cursor = side >= 0 ? 'pointer' : 'grab';
    });
    // camera choreography: lean in while counting, push to the pivot when the scale levels
    const cam0 = { y: rig.target.y, r: rig.radius };
    let countAt = -1e9, levelAt = -1e9;
    const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), q = new THREE.Quaternion();
    return {
      update(t, _dt) {
        const dt = realDt();
        if (lab && !ctx.reduced) {
          const now = performance.now(), ca = (now - countAt) / 1000, la = (now - levelAt) / 1000;
          const counting = Ts < .999 && ca < 12 ? 1 : 0;
          const lv = la > 0 && la < 5 ? Math.sin(Math.min(1, la / 5) * Math.PI) : 0;
          const kk = lerpK(.03, dt);
          rig.radius += (cam0.r - 1.3 * counting - 2.2 * lv - rig.radius) * kk;
          rig.target.y += (cam0.y - .35 * counting + 1.0 * lv - rig.target.y) * kk;
        }
        for (let s2 = 0; s2 < 2; s2++) {
          hov.k[s2] += ((hov.side === s2 ? 1 : 0) - hov.k[s2]) * lerpK(.12, dt);
          rimFlash[s2] *= Math.pow(.02, dt);
          pans[s2].userData.rim.material.emissiveIntensity = .9 + hov.k[s2] * 1.1 + rimFlash[s2];
          const c = counters[s2], pop = c.userData.pop *= Math.pow(.004, dt);
          c.scale.copy(c.userData.base).multiplyScalar(1 + pop * .18 + hov.k[s2] * .06);
        }
        // timeline smoothing (fast when the slider jumps)
        const d = Tt - Ts; Ts += Math.sign(d) * Math.min(Math.abs(d), Math.max(.12 * dt, Math.abs(d) * 2.4 * dt));
        if (ctx.reduced) Ts = Tt;
        rmS += (rmT - rmS) * lerpK(.035, dt); if (ctx.reduced) rmS = rmT;
        // hang points from the current beam angle
        const ca = Math.cos(ang), sa = Math.sin(ang);
        pans[0].position.set(-L * ca, H - L * sa, 0); pans[1].position.set(L * ca, H + L * sa, 0);
        const w = [0, 0];
        for (let i = 0; i < list.length; i++) {
          const tk = list[i], pan = pans[tk.side].position, sl = tk.slot;
          const f = clamp((Ts - (tk.t - W)) / W, 0, 1);
          let glow = 0;
          if (f <= 0) { m4.makeScale(0, 0, 0); T.mesh.setMatrixAt(i, m4); continue; }
          const tx = pan.x + sl.x, ty = pan.y - CH + sl.y, tz = sl.z;
          if (f < 1) {
            const g2 = f * f, k = 1 - f;
            pv.set(tx + tk.sx * k, ty + tk.sy * (1 - g2), tz + tk.sz * k);
            tmpE.set(tk.spin[0] * k, tk.spin[1] * k, tk.spin[2] * k); qa.setFromEuler(tmpE); q.copy(qa).multiply(tk.q);
            glow = .6;
          } else {
            pv.set(tx, ty, tz); q.copy(tk.q);
            glow = Math.max(0, 1 - (Ts - tk.t) / .03) * 1.2;
            w[tk.side] += 1;
          }
          let s = 1;
          if (tk.rm && f >= 1) {
            const a = ease3(clamp((rmS - (i % 7) * .02) / .86, 0, 1));
            pv.y += a * 3.2; pv.x += (tk.side ? 1 : -1) * a * .8; s = 1 - a; glow += a * 2.2;
            if (a > .5) w[tk.side] -= 1;
          }
          sv.set(TS * s, .05 * s, TS * s);
          m4.compose(pv, q, sv); T.mesh.setMatrixAt(i, m4);
          T.aGlow.setX(i, glow + (fired ? Math.max(0, .9 - burstAge * .5) : 0) + hov.k[tk.side] * .35);
        }
        T.mesh.instanceMatrix.needsUpdate = true; T.aGlow.needsUpdate = true;
        // landing impulses + spring toward the weight difference
        for (let s = 0; s < 2; s++) { if (w[s] > prevW[s] && Ts > 0) { vel += (s ? -1 : 1) * .05 * (w[s] - prevW[s]); rimFlash[s] = Math.min(2.5, rimFlash[s] + .9); } prevW[s] = w[s];
          if (w[s] !== prevCount[s]) { counters[s].userData.pop = 1; prevCount[s] = w[s]; } }
        vel = clamp(vel, -1.2, 1.2);
        const diff = w[0] - w[1], target = clamp(diff * .055, -.3, .3);
        const sub = Math.max(4, Math.ceil(dt / .008)), h = dt / sub;
        for (let k = 0; k < sub; k++) { vel += ((target - ang) * 16 - vel * 3.4) * h; ang += vel * h; }
        if (!ctx.reduced) ang += Math.sin(t * .9) * .0004;
        beam.rotation.z = ang;
        // level detection
        const complete = Ts >= .999 && Math.abs(rmS - rmT) < .02;
        const level = complete && diff === 0 && Math.abs(ang) < .02;
        if (level && !fired && lab) { fired = true; burstAge = 0; burst.fire(); levelAt = performance.now(); rimFlash[0] = rimFlash[1] = 3; counters[0].userData.pop = counters[1].userData.pop = 1.6; }
        if (!complete || diff !== 0) fired = false;
        if (fired) burstAge += dt;
        needleMat.color.copy(ctx.gold).multiplyScalar(complete && diff === 0 ? 2.2 + Math.sin(t * 4) * .4 : 1);
        burst.update(dt); drift(dt);
        orb.material.opacity = .4 + .15 * Math.sin(t * 1.3);
        if (lab) {
          counters[0].userData.set(w[0]); counters[1].userData.set(w[1]);
          roDiff.set(diff === 0 ? (w[0] ? 'level · 0' : '0') : `${Math.abs(diff)} more ${sides[diff > 0 ? 0 : 1].label}`);
          if (complete && !completeShown) {
            completeShown = true;
            if (ex && !extraApplied) cap.set(ex.prompt || p.captions?.end || '');
            else { cap.set(ex ? (ex.after || p.captions?.end || '') : (p.captions?.end || '')); ctx.done(); }
          }
          if (!complete) completeShown = false;
        }
      },
    };
  }

  /* =====================================================================================
     RING — Al-Baqarah's mirrored structure
     ===================================================================================== */
  function ringScene() {
    const { rig, ui, mode } = ctx;
    const lab = mode === 'lab';
    const N = p.total || 286, C = p.center || 143, R = 3.0;
    rig.target.set(0, lab ? -.2 : 1.1, 0); rig.radius = lab ? 13.6 : 13; rig.phi = Math.PI / 2 - .12; rig.theta = 0; rig.autoRotate = 0; rig.minPhi = .9; rig.maxPhi = 2.2;
    const root = new THREE.Group(); scene.add(root);
    const secs = p.sections || [];
    const angleOf = v => Math.PI / 2 - 2 * Math.PI * (v - C) / N;
    const info = new Array(N + 1).fill(null);
    secs.forEach((s, k) => { for (let v = s.from; v <= s.to; v++) info[v] = { k, mirror: false }; if (s.mirror) for (let v = s.mirror.from; v <= s.mirror.to; v++) info[v] = { k, mirror: true }; });
    const cols = secs.map(s => new THREE.Color(s.color));
    const dim = new THREE.Color('#56607a');
    const T = tokens(N);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(R + .45, .006, 6, 200), new THREE.MeshBasicMaterial({ color: '#5b6275', transparent: true, opacity: .5 })); root.add(halo);
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(R - .38, .004, 6, 200), new THREE.MeshBasicMaterial({ color: '#3b4152', transparent: true, opacity: .5 })); root.add(halo2);
    // chords between mirrored sections
    const centroid = (from, to, rad) => { const a = (angleOf(from) + angleOf(to)) / 2; return new THREE.Vector3(Math.cos(a) * rad, Math.sin(a) * rad, 0); };
    const radFor = k => R - (k + 1) * .42;
    const chords = secs.map((s, k) => {
      if (!s.mirror) return null;
      const a = centroid(s.from, s.to, radFor(k)), b = centroid(s.mirror.from, s.mirror.to, radFor(k));
      const mid = a.clone().add(b).multiplyScalar(.5); mid.z = 1.4 + k * .2;
      const pts = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(80);
      const g = new THREE.BufferGeometry().setFromPoints(pts); g.setDrawRange(0, 0);
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: cols[k].clone().multiplyScalar(1.6), transparent: true, opacity: .4, blending: THREE.AdditiveBlending, depthWrite: false }));
      root.add(line);
      const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: cols[k].clone().multiplyScalar(1.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      spark.scale.setScalar(.45); root.add(spark); line.userData = { pts, spark, ph: k * .23 };
      return line;
    });
    // section labels
    const labels = [];
    secs.forEach((s, k) => {
      const mk = (txt, from, to) => {
        const sp = textSprite(256, 128, .42); const a = (angleOf(from) + angleOf(to)) / 2;
        sp.position.set(Math.cos(a) * (R + .78), Math.sin(a) * (R + .78), 0); sp.material.opacity = 0;
        sp.userData.draw((g, w, h) => { g.font = '600 52px Inter, system-ui, sans-serif'; g.fillStyle = s.color; g.fillText(txt, w / 2, 48); g.font = '400 30px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(236,230,218,.75)'; g.fillText(from === to ? `${from}` : `${from}–${to}`, w / 2, 100); });
        root.add(sp); labels.push({ sp, k, a });
      };
      if (s.mirror) { mk(s.key, s.from, s.to); mk(s.key + '′', s.mirror.from, s.mirror.to); }
    });
    // the centre verse + the word
    const centerSprite = textSprite(512, 256, 1.5);
    centerSprite.userData.draw((g, w, h) => {
      g.direction = 'rtl'; g.font = `700 112px ${AR_FONT}`; g.fillStyle = '#f7e7c0'; g.fillText(p.word || ctx.params.text || '', w / 2, 108);
      g.direction = 'ltr'; g.font = '500 34px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(236,230,218,.8)'; g.fillText(`Verse ${C} of ${N}`, w / 2, 214);
    });
    document.fonts?.ready.then(() => centerSprite.userData.draw((g, w, h) => {
      g.direction = 'rtl'; g.font = `700 112px ${AR_FONT}`; g.fillStyle = '#f7e7c0'; g.fillText(p.word || ctx.params.text || '', w / 2, 108);
      g.direction = 'ltr'; g.font = '500 34px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(236,230,218,.8)'; g.fillText(`Verse ${C} of ${N}`, w / 2, 214);
    }));
    centerSprite.position.set(0, -.55, .3); centerSprite.material.opacity = 0; root.add(centerSprite);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); core.position.set(0, .55, .1); root.add(core);
    const burst = burster(ctx.gold.clone().multiplyScalar(.7), .45); burst.group.position.set(0, .55, 0); root.add(burst.group);
    const drift = motes(300, new THREE.Vector3(14, 9, 6), ctx.gold, .045);
    const dust = scene.children[scene.children.length - 1]; dust.position.y = -4.5;

    let sT = lab && !ctx.reduced ? 0 : 5, sS = sT, fired = false, finished = false;
    let slider, cap, roPair;
    const pairName = s => { const k = Math.min(secs.length - 1, Math.floor(s)); const x = secs[k]; return x ? (x.mirror ? `${x.key} ↔ ${x.key}′` : `${x.key} · centre`) : ''; };
    let lastStage = -1;
    if (lab) {
      cap = ui.caption(p.captions?.start || '');
      let run = 0;
      ui.button('Fold the ring', () => { const o = { s: sT >= 4.99 ? 0 : sT }, me = ++run; sT = o.s; ctx.tween(o, { s: 5 }, { duration: 7, ease: 'none' }); const tick = () => { if (me !== run) return; slider.set(o.s); sT = o.s; if (o.s < 5) requestAnimationFrame(tick); }; tick(); });
      slider = ui.slider('Mirror pairs', { min: 0, max: 5, step: .01, value: sT, format: s => s <= 0 ? '—' : pairName(Math.max(0, s - .001)) }, s => { run++; sT = s; });
      roPair = ui.readout('Centre', `${N} ÷ 2 = ${C}`);
    }
    // hover a verse slab: it lifts and its mirrored partner section answers; the ring tilts toward the cursor
    const hv = { v: -1, k: new Float32Array(secs.length), px: 0, py: 0, tx: 0, ty: 0 }, lift = new Float32Array(N + 1);
    const rayR = new THREE.Raycaster(), ndcR = new THREE.Vector2();
    let roVerse = null; if (lab) roVerse = ui.readout('Verse', '—');
    if (lab) ctx.onPointer((x, y) => {
      hv.tx = x; hv.ty = y; ndcR.set(x, y); rayR.setFromCamera(ndcR, ctx.camera);
      const h = rayR.intersectObject(T.mesh, false)[0], v = h && h.instanceId != null ? h.instanceId + 1 : -1;
      if (v !== hv.v) { hv.v = v; ctx.renderer.domElement.style.cursor = v > 0 ? 'pointer' : 'grab';
        if (roVerse) { const inf = v > 0 ? info[v] : null, s = inf ? secs[inf.k] : null;
          roVerse.set(v < 0 ? '—' : v === C ? `${v} · the centre` : s && s.mirror ? `${v} · ${s.key}${inf.mirror ? '′' : ''} ↔ ${s.key}${inf.mirror ? '' : '′'}` : `${v}`); } }
    });
    const cam0 = { r: rig.radius }; let revealAt = -1e9;
    const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), q = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1), c = new THREE.Color();
    return {
      update(t, _dt) {
        const dt = realDt();
        sS += (sT - sS) * lerpK(.07, dt); if (ctx.reduced) sS = sT;
        const act = secs.map((s, k) => clamp(sS - k, 0, 1));
        const ce = secs.findIndex(s => !s.mirror); const eA = ce >= 0 ? act[ce] : 0;
        const hk = lerpK(.12, dt), hs = hv.v > 0 && info[hv.v] ? info[hv.v].k : -1;
        for (let k = 0; k < secs.length; k++) hv.k[k] += ((k === hs ? 1 : 0) - hv.k[k]) * hk;
        // anticipation: the centre verse trembles and brightens just before it drops
        const pre = ce >= 0 && !ctx.reduced ? clamp((sS - (ce - .5)) / .5, 0, 1) * (1 - eA) : 0;
        for (let v = 1; v <= N; v++) {
          const i = v - 1, a0 = angleOf(v), inf = info[v];
          let rad = R, len = .3, wdt = .05, glow = 0, z = 0;
          if (v === C) {
            const e = ease3(eA), eb = backOut(eA);
            const ex = Math.sin(t * 40) * .02 * pre, ey = R * (1 - eb) + .55 * eb + pre * .12;
            pv.set(ex, ey, z + e * .3); q.setFromAxisAngle(zAxis, a0 - Math.PI / 2);
            const sc = 1 + e * 3.2; sv.set(.1 * sc, .36 * (1 - e * .5) * (1 + e * .5), .12 * sc);
            c.copy(ctx.gold).multiplyScalar(1 + e); glow = .4 + e * 1.8 + Math.sin(t * 3) * .2 + pre * (1 + Math.sin(t * 14) * .5) + (hv.v === C ? .8 : 0);
            m4.compose(pv, q, sv); T.mesh.setMatrixAt(i, m4); T.aColor.setXYZ(i, c.r, c.g, c.b); T.aGlow.setX(i, glow); continue;
          }
          if (inf && secs[inf.k].mirror) {
            const a = ease3(act[inf.k]);
            rad = R + (radFor(inf.k) - R) * a; len = .3 + a * .12; glow = a * (.6 + .25 * Math.sin(t * 2.5 + v * .2)); z = a * .25;
            c.copy(dim).lerp(cols[inf.k], .35 + .65 * a);
          } else { c.copy(dim); glow = .12; }
          lift[v] += ((v === hv.v ? 1 : 0) - lift[v]) * hk;
          if (inf) { const hkk = hv.k[inf.k]; glow += hkk * .7; c.lerp(cols[inf.k], hkk * .6); }
          rad += lift[v] * .28; z += lift[v] * .2; glow += lift[v] * 1.2;
          pv.set(Math.cos(a0) * rad, Math.sin(a0) * rad, z); q.setFromAxisAngle(zAxis, a0 - Math.PI / 2); sv.set(wdt, len, .08);
          m4.compose(pv, q, sv); T.mesh.setMatrixAt(i, m4); T.aColor.setXYZ(i, c.r, c.g, c.b); T.aGlow.setX(i, glow);
        }
        T.mesh.instanceMatrix.needsUpdate = true; T.aColor.needsUpdate = true; T.aGlow.needsUpdate = true;
        chords.forEach((l, k) => {
          if (!l) return;
          const dr = ease3(clamp((sS - k) * 1.4 - .3, 0, 1)), u = l.userData;
          l.geometry.setDrawRange(0, Math.round(81 * dr));
          l.material.opacity = .25 + .35 * dr;
          // a spark rides the chord: first as its drawing head, then shuttling between the mirrored pair
          const loop = (t * .35 + u.ph) % 1, ph = dr < .999 ? dr : (loop < .5 ? loop * 2 : 2 - loop * 2);
          const pp = u.pts[Math.min(80, Math.max(0, Math.round(80 * ph))) || 0]; if (pp) u.spark.position.copy(pp);
          u.spark.material.opacity = dr > .01 ? (dr < .999 ? 1 : .55 + .35 * Math.sin(t * 6 + k)) : 0;
          u.spark.scale.setScalar(.3 + .25 * dr);
        });
        labels.forEach(({ sp, k, a }) => {
          // ride inward with the section: from just outside the outer ring to just outside its folded ring
          const f = ease3(act[k]), r = (R + .78) + (radFor(k) + .5 - (R + .78)) * f;
          sp.position.set(Math.cos(a) * r, Math.sin(a) * r, f * .3);
          sp.material.opacity = clamp((sS - k) * 2, 0, 1) * .95;
        });
        centerSprite.material.opacity = clamp(eA * 2 - .6, 0, 1); core.material.opacity = eA * (.5 + .1 * Math.sin(t * 2)); core.scale.setScalar(1.2 + eA * 1.1);
        if (eA > .98 && !fired) { fired = true; if (lab) burst.fire(); }
        if (eA < .5) fired = false;
        burst.update(dt); drift(dt);
        hv.px += (hv.tx - hv.px) * lerpK(.04, dt); hv.py += (hv.ty - hv.py) * lerpK(.04, dt);
        if (mode === 'hero') root.rotation.y = !ctx.reduced ? Math.sin(t * .15) * .25 : 0;
        else if (!ctx.reduced) { root.rotation.y = hv.px * .14; root.rotation.x = -hv.py * .1;
          // camera: draw in as the pairs fold, push in at the centre reveal, then breathe back
          if (eA > .98 && revealAt < 0) revealAt = performance.now();
          if (eA < .5) revealAt = -1e9;
          const ra = revealAt > 0 ? (performance.now() - revealAt) / 1000 : -1, rv = ra > 0 && ra < 4.5 ? Math.sin(Math.min(1, ra / 4.5) * Math.PI) : 0;
          rig.radius += (cam0.r - .9 * clamp(sS / 4, 0, 1) - 2.6 * rv - rig.radius) * lerpK(.04, dt); }
        if (lab) {
          const st = Math.min(secs.length - 1, Math.floor(sS + .02));
          if (sS > .05 && st !== lastStage) { lastStage = st; const s = secs[st]; if (s) cap.set(s.mirror ? `<b>${s.key} · ${s.from}–${s.to}</b> mirrors <b>${s.key}′ · ${s.mirror.from}–${s.mirror.to}</b>: ${s.theme}` : (p.captions?.end || '')); }
          if (sS < .05 && lastStage !== -1) { lastStage = -1; cap.set(p.captions?.start || ''); }
          if (eA > .98 && !finished) { finished = true; ctx.done(); }
        }
      },
    };
  }

  /* =====================================================================================
     SPIRAL — Ulam prime spiral with the lesson's numbers as beacons
     ===================================================================================== */
  function spiralScene() {
    const { rig, ui, mode } = ctx;
    const lab = mode === 'lab';
    const S = 53, N = S * S, sp = .125;
    rig.target.set(0, lab ? .5 : 1.6, lab ? .5 : 0); rig.radius = lab ? 13.2 : 10.5; rig.phi = lab ? .8 : 1.08; rig.theta = .35; rig.autoRotate = lab ? .015 : .04;
    const sieve = new Uint8Array(N + 1).fill(1); sieve[0] = sieve[1] = 0;
    for (let i = 2; i * i <= N; i++) if (sieve[i]) for (let j = i * i; j <= N; j += i) sieve[j] = 0;
    const firstDivisor = n => { if (n < 2) return n; for (let d = 2; d * d <= n; d++) if (n % d === 0) return d; return 0; };
    // spiral coordinates
    const xy = new Int16Array((N + 1) * 2); { let x = 0, y = 0, n = 1, step = 1, dir = 0; const D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; xy[2] = 0; xy[3] = 0;
      while (n < N) { for (let rep = 0; rep < 2 && n < N; rep++) { for (let k = 0; k < step && n < N; k++) { x += D[dir][0]; y += D[dir][1]; n++; xy[n * 2] = x; xy[n * 2 + 1] = y; } dir = (dir + 1) % 4; } step++; } }
    const cellPos = n => new THREE.Vector3(xy[n * 2] * sp, 0, -xy[n * 2 + 1] * sp);
    scene.add(new THREE.AmbientLight(0x334, .4));
    const T = tokens(N);
    const delay = new Float32Array(N + 1); for (let n = 1; n <= N; n++) delay[n] = Math.hypot(xy[n * 2], xy[n * 2 + 1]) / (S * .72) * .55;
    const dim = new THREE.Color('#2a3348'), pc = ctx.accent.clone(), gc = ctx.gold.clone();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ map: glowTex(), color: ctx.accent.clone().multiplyScalar(.18), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.02; scene.add(floor);
    // beacons for the lesson's numbers
    const items = (p.items || []).map(it => ({ ...it, n: +String(it.value).replace(/[^\d]/g, '') }));
    const placed = [];
    const beacons = items.map((it, idx) => {
      if (it.n > N) return null;
      const g = new THREE.Group(); g.position.copy(cellPos(it.n)); scene.add(g);
      const col = idx % 2 ? gc : pc;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.018, .03, 1.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.8), transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false }));
      beam.position.y = .8; g.add(beam);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: col, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.setScalar(.6); glow.position.y = .1; g.add(glow);
      const tag = textSprite(512, 160, .78);
      // stack tags of nearby beacons on different levels (7 and 29 sit two cells apart)
      let lift = .55; const here = cellPos(it.n);
      for (let tries = 0; tries < 6; tries++) { const clash = placed.some(o => o.p.distanceTo(here) < 1.6 && Math.abs(o.lift - lift) < .6); if (!clash) break; lift += .6; }
      placed.push({ p: here, lift }); g.userData.lift = lift;
      tag.userData.draw((c, w, h) => { c.font = '300 84px Inter, system-ui, sans-serif'; c.fillStyle = '#f4efe6'; c.fillText(fmt(it.n), w / 2, 62); c.font = '500 34px Inter, system-ui, sans-serif'; c.fillStyle = 'rgba(236,230,218,.8)'; c.fillText(it.label, w / 2, 132); });
      if (lab) g.add(tag);
      return { g, beam, glow, tag };
    });
    const drift = motes(220, new THREE.Vector3(12, 5, 12), ctx.gold, .04);
    // hover: the cell under the cursor rises with a ripple through its neighbours and reports its factors
    const cellN = new Map(); for (let n = 1; n <= N; n++) cellN.set(xy[n * 2] * 1000 + xy[n * 2 + 1], n);
    const hl = new Float32Array(N + 1), hov = { n: -1, x: 0, y: 0 };
    const rayS = new THREE.Raycaster(), ndcS = new THREE.Vector2(), gp = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), gh = new THREE.Vector3();
    const burst = burster(gc.clone().multiplyScalar(1.2), .5); burst.group.rotation.x = -Math.PI / 2; burst.group.position.y = .3; burst.group.children[1].material.color.multiplyScalar(.3);
    let roHover = null;
    let rT = lab && !ctx.reduced ? 0 : 1, rS = rT, focus = -1, revealed = false;
    let cap, roN;
    if (lab) {
      cap = ui.caption(p.captions?.start || '');
      ui.button('Reveal the primes', () => { const o = { r: 0 }; rT = 0; rS = 0; ctx.tween(o, { r: 1 }, { duration: 3.2, ease: 'power1.inOut' });
        // camera swoops low over the field as the primes rise, then settles back with the finished pattern
        if (!ctx.reduced) ctx.tween(rig, { radius: 10.6, phi: .98 }, { duration: 1.8, ease: 'power2.inOut' }).then(() => ctx.tween(rig, { radius: 13.2, phi: .8 }, { duration: 2.4, ease: 'power2.inOut' }));
        const tick = () => { rT = o.r; if (o.r < 1) requestAnimationFrame(tick); else { burst.fire(); if (!revealed) { revealed = true; cap.set(p.captions?.end || ''); ctx.done(); } } }; tick(); });
      ui.slider('Check a number', { min: 0, max: Math.max(1, items.length - 1), step: 1, value: 0, format: i => items[i] ? fmt(items[i].n) : '' }, i => select(i));
      roN = ui.readout('Divisors', '—');
      roHover = ui.readout('Under cursor', '—');
      ctx.onPointer((x, y) => {
        ndcS.set(x, y); rayS.setFromCamera(ndcS, ctx.camera);
        let n = -1;
        if (rayS.ray.intersectPlane(gp, gh)) n = cellN.get(Math.round(gh.x / sp) * 1000 + Math.round(-gh.z / sp)) ?? -1;
        if (n !== hov.n) { hov.n = n; if (n > 0) { hov.x = xy[n * 2]; hov.y = xy[n * 2 + 1]; const d = firstDivisor(n);
          roHover.set(n < 2 ? fmt(n) : d === 0 ? `${fmt(n)} · prime` : `${fmt(n)} = ${d} × ${fmt(n / d)}`); } else roHover.set('—'); }
      });
    }
    function select(i) {
      const it = items[i]; if (!it) return; focus = i;
      const d = firstDivisor(it.n), lim = Math.floor(Math.sqrt(it.n));
      roN.set(d === 0 ? `only 1 and ${fmt(it.n)}` : `${d} × ${fmt(it.n / d)}`);
      const check = d === 0 ? `Checked every divisor from 2 to ${lim}: none divides it. <b>${fmt(it.n)} is prime.</b>` : `${fmt(it.n)} = ${d} × ${fmt(it.n / d)}.`;
      if (it.n <= N) {
        const cp = cellPos(it.n); ctx.tween(rig.target, { x: cp.x, y: .4, z: cp.z }, { duration: 1.6 }); ctx.tween(rig, { radius: 5.2 + Math.sqrt(it.n) * .02, phi: .95 }, { duration: 1.6 });
        cap.set(`<b>${it.label}: ${fmt(it.n)}</b>. ${check}`);
      } else {
        ctx.tween(rig.target, { x: 0, y: .2, z: 0 }, { duration: 1.6 }); ctx.tween(rig, { radius: 13, phi: .7 }, { duration: 1.6 });
        cap.set(`<b>${it.label}: ${fmt(it.n)}</b>, far beyond this spiral of ${fmt(N)}. ${check}`);
      }
      if (rT < 1) { const o = { r: rT }; ctx.tween(o, { r: 1 }, { duration: 2 }); const tick = () => { rT = o.r; if (o.r < 1) requestAnimationFrame(tick); }; tick(); }
    }
    const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), q = new THREE.Quaternion(), c = new THREE.Color();
    return {
      update(t, _dt) {
        const dt = realDt();
        rS += (rT - rS) * lerpK(.1, dt); if (ctx.reduced) rS = rT;
        const hk = ctx.reduced ? 1 : lerpK(.15, dt);
        for (let n = 1; n <= N; n++) {
          const i = n - 1, q0 = clamp((rS - delay[n]) / .45, 0, 1), a = ease3(q0), pr = sieve[n];
          let h = .05, glow = 0;
          if (pr) { h = .05 + backOut(q0) * (.28 + .06 * Math.sin(t * 1.5 + n * .37)); c.copy(dim).lerp(n % 4 === 1 ? gc : pc, a); glow = a * .55 + (q0 > 0 && q0 < 1 ? (1 - q0) * 1.2 : 0); }
          else { c.copy(dim).multiplyScalar(1 - a * .45); }
          if (hov.n > 0 || hl[n] > .002) {
            const dx = xy[n * 2] - hov.x, dy = xy[n * 2 + 1] - hov.y, d2 = dx * dx + dy * dy;
            const tgt = hov.n > 0 ? (n === hov.n ? 1 : d2 < 10 ? Math.exp(-d2 * .35) * .35 * (.6 + .4 * Math.sin(t * 6 - Math.sqrt(d2) * 1.6)) : 0) : 0;
            hl[n] += (tgt - hl[n]) * hk; h += hl[n] * (n === hov.n ? .55 : .25); glow += hl[n] * (n === hov.n ? 1.6 : .5);
          }
          pv.set(xy[n * 2] * sp, h / 2, -xy[n * 2 + 1] * sp); sv.set(.1, h, .1);
          m4.compose(pv, q, sv); T.mesh.setMatrixAt(i, m4); T.aColor.setXYZ(i, c.r, c.g, c.b); T.aGlow.setX(i, glow);
        }
        T.mesh.instanceMatrix.needsUpdate = true; T.aColor.needsUpdate = true; T.aGlow.needsUpdate = true;
        beacons.forEach((b, i) => { if (!b) return; const f = i === focus ? 1 : 0; b.beam.scale.y = b.g.userData.lift * (.8 + .2 * rS) + f * .4; b.beam.position.y = .8 * b.beam.scale.y; b.glow.scale.setScalar(.5 + .25 * Math.sin(t * 2 + i) + f * .5); b.tag.position.y = 1.6 * b.beam.scale.y + .25; });
        burst.update(dt); drift(dt);
      },
    };
  }
}
