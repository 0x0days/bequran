// COSMOS — deep-universe phenomena built from particles and shaders. One module, seven sub-worlds.
// params.variant selects the world; every number shown comes from the lesson's own content.
//   'bigbang'     { events: [{ year, label, state: 'ratq'|'singularity'|'expand'|'cmb'|'dark' }], detonate }
//                 A sealed, white-hot singularity (ratq). The reader tears it apart (fataqna): heavens and
//                 earth-matter cleave into two clouds. A discovery-timeline slider steps through the events.
//   'expansion'   { static: {year,label}, hubble: {year,label}, dark: {year,label} }
//                 Galaxy lattice around the Milky Way; slider scales space, galaxies redshift with distance.
//   'ages'        { items: [{label,value,color}] (total, before-Earth, Earth), days: {total, before, earth}, unit }
//                 A cosmic time ribbon from the Big Bang to today; cursor slider; split into Throne-days.
//   'wormhole'    { inside: {value,label}, outside: {value,label}, ratio, distance }
//                 Einstein–Rosen bridge (catenoid); traverse it with paired clocks reading time dilation.
//   'triplealpha' { protons, neutrons, mass, materials, clay }
//                 Inside a stellar core: three helium nuclei fuse into one carbon-12 nucleus.
//   'pulsar'      { blackhole: true }  The knocking star: sweeping beams tick when they cross the viewer;
//                 collapse into a black hole with accretion disk and lensed arc.
//   'xnav'        { pulsars: [{label}], accuracy, year }  A spacecraft triangulates from pulsar beams.
import { stars, glowTex, label, rng, fmt, clamp } from './util.js';

const NOISE = `
float h3(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }`;
const SOFT_FS = `varying vec3 vC; varying float vA;
void main(){ float d = length(gl_PointCoord-.5); float a = smoothstep(.5,.0,d); a *= a; gl_FragColor = vec4(vC*a, a*vA); }`;

export default function create(ctx) {
  const { THREE, scene, params: p, mode } = ctx;
  const hero = mode === 'hero';
  const field = stars(hero ? 2600 : 2000, 170, 0.75); scene.add(field);
  const TW = makeTweener(ctx.reduced); ctx = { ...ctx, tween: TW.tween };
  const H = { THREE, hero, ctx,
    glow(color, s, o = 1) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(s); return m; },
    points(attrs, vs, fs, uniforms, blending = THREE.AdditiveBlending) {
      const g = new THREE.BufferGeometry();
      for (const k in attrs) g.setAttribute(k, new THREE.BufferAttribute(attrs[k][0], attrs[k][1]));
      const m = new THREE.ShaderMaterial({ uniforms: { uPR: { value: 1 }, uT: { value: 0 }, ...uniforms }, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending });
      const o = new THREE.Points(g, m); o.frustumCulled = false; return o;
    },
    ringTex: (() => { let t; return () => { if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 40, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.6, 'rgba(255,255,255,.05)'); gr.addColorStop(.86, 'rgba(255,255,255,.85)'); gr.addColorStop(.93, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128); t = new THREE.CanvasTexture(c); return t; }; })(),
  };
  const V = { bigbang, expansion, ages, wormhole, triplealpha, pulsar, xnav }[p.variant] || bigbang;
  const inst = V(ctx, H) || {};
  // establishing shot: ease in from a wider, higher vantage to the scene's framing (lab only; skipped when reduced)
  if (!hero && mode === 'lab' && !ctx.reduced) { const R = ctx.rig.radius, P = ctx.rig.phi; ctx.rig.radius = R * 1.28; ctx.rig.phi = Math.max(ctx.rig.minPhi ?? .2, P - .16); ctx.tween(ctx.rig, { radius: R, phi: P }, { duration: 2.4, ease: 'power3.out' }); }
  const pr = [];
  scene.traverse(o => { if (o.material?.uniforms?.uPR) pr.push(o.material.uniforms); });
  let last = performance.now();
  return {
    update(t, dt) {
      const now = performance.now(), rdt = Math.min(.5, (now - last) / 1000); last = now; TW.step(rdt);
      field.rotation.y += dt * 0.004;
      const r = ctx.renderer.getPixelRatio();
      for (const u of pr) { u.uPR.value = r; u.uT.value = t; }
      inst.update?.(t, dt, rdt);
    },
    dispose() {
      inst.dispose?.();
      scene.traverse(o => { o.geometry?.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.dispose()); });
    },
  };
}

/* ------------------------------------------------------------------ BIG BANG */
function bigbang(ctx, H) {
  const { THREE, scene, rig, ui, params: p } = ctx, hero = H.hero;
  rig.radius = hero ? 17 : 15; rig.phi = 1.22; rig.theta = 0.2; rig.autoRotate = hero ? 0.04 : 0.03;
  if (hero) rig.target.set(0, 1.6, 0);
  const N = hero ? 9000 : 15000, r = rng(21);
  const pos = new Float32Array(N * 3), seed = new Float32Array(N), kind = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = r() * 2 - 1, t = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    // clumpy radial distribution: filaments via quantised shells + noise
    let d = Math.pow(r(), 0.6); d *= 0.75 + 0.35 * Math.sin(u * 9 + t * 4) * Math.sin(t * 3 - u * 5);
    pos.set([d * s * Math.cos(t), d * u, d * s * Math.sin(t)], i * 3); seed[i] = r(); kind[i] = r() < 0.6 ? 0 : 1;
  }
  const U = { uE: { value: 0 }, uSplit: { value: 0 }, uHeat: { value: 1 }, uColA: { value: new THREE.Color('#7fb2ff').lerp(ctx.accent, .12) }, uColB: { value: ctx.gold.clone() }, uDark: { value: 0 } };
  const cloud = H.points({ position: [pos, 3], aSeed: [seed, 1], aKind: [kind, 1] }, `
    attribute float aSeed; attribute float aKind; uniform float uE, uSplit, uHeat, uT, uPR, uDark; uniform vec3 uColA, uColB;
    varying vec3 vC; varying float vA;
    void main(){
      float R = 0.16 + uE * 7.5 * (1. + uDark * .35);
      float side = aKind * 2. - 1.;
      vec3 p = position * R * mix(1., mix(1.15, .42, aKind), uSplit);
      float a = aSeed * 6.283 + uT * .04 * (1. - aKind);
      p.xz = mat2(cos(a*.15), -sin(a*.15), sin(a*.15), cos(a*.15)) * p.xz;
      p += normalize(vec3(1., .28, -.2)) * -side * uSplit * (1.2 + 2.6 * uE);
      p += (vec3(sin(uT*.7+aSeed*40.), cos(uT*.6+aSeed*31.), sin(uT*.5+aSeed*17.)) * .06) * (1. - uHeat);
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * mv;
      vec3 cool = mix(uColA, uColB * 1.25, aKind) * (.55 + aSeed * .9);
      vC = mix(cool, vec3(1.6, 1.4, 1.15), uHeat);
      vA = mix(.5 + .5 * sin(uT * 2. + aSeed * 60.), 1., .7) * mix(.85, .35, uHeat);
      gl_PointSize = (1.2 + aSeed * 2.4 + uHeat * 1.5) * uPR * 26. / -mv.z * (aKind > .5 ? 1.15 : 1.);
    }`, SOFT_FS, U);
  scene.add(cloud);
  const core = H.glow(new THREE.Color(1, .92, .8), 1.6, 1); scene.add(core);
  const flash = H.glow(new THREE.Color(1, .95, .85), 1, 0); scene.add(flash);
  const shock = H.glow(ctx.accent.clone().lerp(new THREE.Color(1, 1, 1), .4), 1, 0); shock.material.map = H.ringTex(); scene.add(shock);
  // cosmic microwave background shell
  const cmb = new THREE.Mesh(new THREE.SphereGeometry(40, 64, 32), new THREE.ShaderMaterial({
    uniforms: { uO: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + `uniform float uO; varying vec3 vP; void main(){ float n = fbm(vP*6.)*.7 + fbm(vP*18.)*.3;
      vec3 c = mix(vec3(.05,.12,.45), vec3(.75,.32,.08), smoothstep(.3,.7,n)); gl_FragColor = vec4(c*uO*.055, 1.); }`,
  }));
  scene.add(cmb);
  // labels (lab)
  const tagA = label('heavens', { size: .5, color: '#cfe0ff' }), tagB = label('earth', { size: .5, color: '#f3d99b' }), tagS = label('singularity · رَتْق', { size: .55, color: '#ece6da' });
  [tagA, tagB, tagS].forEach(l => { l.material.opacity = 0; if (!hero) scene.add(l); });

  const S = { E: 0, split: 0, heat: 1, cmb: 0, dark: 0, core: 1, blown: false };
  const tgt = { ...S };
  const STATES = {
    ratq: { E: 0, split: 0, heat: 1, cmb: 0, dark: 0, core: 1 },
    singularity: { E: 0, split: 0, heat: 1, cmb: 0, dark: 0, core: 1.35 },
    expand: { E: .75, split: 1, heat: .12, cmb: 0, dark: 0, core: 0 },
    cmb: { E: .85, split: 1, heat: .08, cmb: 1, dark: 0, core: 0 },
    dark: { E: 1.1, split: 1, heat: .05, cmb: 1, dark: 1, core: 0 },
  };
  const ev = p.events?.length ? p.events : [{ year: 610, label: 'Joined', state: 'ratq' }, { year: 1929, label: 'Expansion', state: 'expand' }];
  const goState = (k, slow) => { Object.assign(tgt, STATES[k] || STATES.ratq); tgt.rate = slow ? 0.6 : 1.6; };
  const burst = () => {
    burstT = 0;
  };
  let cap, slider, ro, dBtn, burstT = -1;
  const detonate = () => {
    if (S.blown) return; S.blown = true; burst(); goState('expand');
    const i = ev.findIndex(e => e.state === 'expand'); if (slider && i >= 0) { slider.set(i); ro.set(`${ev[i].year} CE`); }
    cap?.set(`<b>فَفَتَقْنَاهُمَا</b>: torn apart. One sealed mass becomes two: the heavens (blue) and the matter of the earth (gold) pulled in opposite directions.`);
    tagS.material.opacity = 0; if (dBtn) dBtn.innerHTML = 'Seal it again · رَتْقًا'; setTimeout(() => ctx.done(), 1600);
  };
  if (!hero) {
    cap = ui.caption(`<b>رَتْقًا</b>: everything sealed into one point. Tap it, or press the button, to tear it apart.`);
    ro = ui.readout('Discovery', `${ev[0].year} CE`);
    slider = ui.slider('Timeline', { min: 0, max: ev.length - 1, step: 1, value: 0, format: i => `${ev[i].year}` }, i => {
      const e = ev[i]; ro.set(`${e.year} CE`); cap.set(`<b>${e.year}</b> · ${e.label}`);
      if (e.state !== 'ratq' && e.state !== 'singularity' && !S.blown) { S.blown = true; burst(); }
      if (e.state === 'ratq' || e.state === 'singularity') S.blown = false;
      goState(e.state); if (dBtn) dBtn.innerHTML = S.blown ? 'Seal it again · رَتْقًا' : (p.detonate || 'Tear it apart'); if (S.blown) ctx.done();
    });
    dBtn = ui.button(p.detonate || 'Tear it apart', () => { if (S.blown) { goState('ratq'); S.blown = false; slider.set(0); ro.set(`${ev[0].year} CE`); cap.set(`Sealed again: <b>رَتْقًا</b>. Tear it apart.`); dBtn.innerHTML = p.detonate || 'Tear it apart'; return; } detonate(); });
    ctx.onPointer((x, y, down) => { if (down && !S.blown && Math.abs(x) < .3 && Math.abs(y) < .35) detonate(); });
  }
  if (ctx.reduced) { Object.assign(S, STATES.cmb); Object.assign(tgt, STATES.cmb); S.blown = true; }
  let heroT = 0;
  return {
    update(t, dt, rdt) {
      if (hero && !ctx.reduced) { heroT += rdt; if (!S.blown && heroT > 2.2) { S.blown = true; burst(); goState('cmb', true); tgt.cmb = .6; } }
      const k = 1 - Math.exp(-rdt * (tgt.rate || 1.6));
      for (const key of ['E', 'split', 'heat', 'cmb', 'dark', 'core']) S[key] += (tgt[key] - S[key]) * k;
      const drift = S.blown && !ctx.reduced ? (hero ? .06 : .03) * Math.sin(t * .2) : 0;
      U.uE.value = S.E + drift + (S.blown ? 0 : .012 * Math.sin(t * 7)); U.uSplit.value = S.split; U.uHeat.value = S.heat; U.uDark.value = S.dark;
      cmb.material.uniforms.uO.value = S.cmb; cmb.rotation.y = t * .01;
      const pulse = 1 + .08 * Math.sin(t * 5);
      if (burstT >= 0) {
        burstT += rdt; const k1 = Math.min(1, burstT / 2), k2 = Math.min(1, burstT / .5), k3 = Math.min(1, burstT / 1.1);
        shock.scale.setScalar(.5 + 24 * (1 - (1 - k1) ** 3)); shock.material.opacity = .75 * (1 - k1);
        flash.scale.setScalar(3 + 9 * (1 - (1 - k2) ** 3)); flash.material.opacity = 1 - k3; if (k1 >= 1) burstT = -1;
      }
      core.scale.setScalar((1.1 + S.core * .9) * pulse); core.material.opacity = Math.min(1, S.core) * .9;
      if (!hero) {
        const ax = new THREE.Vector3(1, .28, -.2).normalize(), off = 1.2 + 2.6 * S.E;
        tagA.position.copy(ax).multiplyScalar(off * S.split).add(new THREE.Vector3(0, 3.2 * S.split + .6, 0)); tagB.position.copy(ax).multiplyScalar(-off * S.split).add(new THREE.Vector3(0, -1.8 * S.split - .4, 0));
        tagA.material.opacity = tagB.material.opacity = clamp(S.split * 1.2 - .3, 0, 1) * .9;
        tagS.position.set(0, -1.05, 0); tagS.material.opacity = S.blown ? Math.max(0, tagS.material.opacity - rdt * 2) : clamp((S.core - .9) * 2.5, 0, 1) * .9 + (S.core > .95 ? .4 : 0);
      }
    },
  };
}

/* ------------------------------------------------------------------ EXPANDING UNIVERSE */
function expansion(ctx, H) {
  const { THREE, scene, rig, ui, params: p } = ctx, hero = H.hero;
  rig.radius = hero ? 19 : 21; rig.phi = 1.12; rig.theta = 0.5; rig.autoRotate = hero ? .03 : .02;
  if (hero) rig.target.set(0, 1.8, 0);
  // spiral-galaxy sprite texture
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = rng(5);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 22); gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(1, 'rgba(255,240,220,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1400; i++) { const arm = i % 2, t = r() * 3.4, rad = 6 + t * 15, a = t * 1.6 + arm * Math.PI + (r() - .5) * .55;
      const x = 64 + Math.cos(a) * rad + (r() - .5) * 5, y = 64 + Math.sin(a) * rad + (r() - .5) * 5; g.fillStyle = `rgba(${200 + r() * 55},${210 + r() * 45},255,${.35 * (1 - t / 3.6)})`; g.fillRect(x, y, 1.6, 1.6); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const r = rng(9), P = [], S = 2.3, M = 4;
  for (let i = -M; i <= M; i++) for (let j = -2; j <= 2; j++) for (let k = -M; k <= M; k++) {
    const v = new THREE.Vector3(i * S + (r() - .5) * 1.1, j * S * .9 + (r() - .5) * 1.1, k * S + (r() - .5) * 1.1);
    if (v.length() < 1.5 || v.length() > M * S * 1.05) continue; P.push(v);
  }
  const N = P.length + 1, pos = new Float32Array(N * 3), rot = new Float32Array(N), inc = new Float32Array(N), sz = new Float32Array(N), home = new Float32Array(N);
  P.forEach((v, i) => { pos.set([v.x, v.y, v.z], i * 3); rot[i] = r() * 6.28; inc[i] = .3 + r() * .7; sz[i] = .7 + r() * .8; });
  pos.set([0, 0, 0], (N - 1) * 3); rot[N - 1] = .4; inc[N - 1] = .55; sz[N - 1] = 2.2; home[N - 1] = 1;
  const RMAX = M * S;
  const U = { uA: { value: 1 }, uTex: { value: tex }, uGold: { value: ctx.gold.clone() }, uRmax: { value: RMAX } };
  const gal = H.points({ position: [pos, 3], aRot: [rot, 1], aInc: [inc, 1], aSize: [sz, 1], aHome: [home, 1] }, `
    attribute float aRot, aInc, aSize, aHome; uniform float uA, uPR, uRmax, uT; uniform vec3 uGold;
    varying vec3 vC; varying float vA; varying float vRot; varying float vInc;
    void main(){
      vec3 p = position * uA;
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
      float shift = clamp((uA - 1.) * length(position) / uRmax * 1.25, 0., 1.);
      vec3 base = mix(vec3(.85,.92,1.15), vec3(1.35,.95,.6), fract(aRot*3.7));
      vec3 red = vec3(1.5,.32,.18);
      vC = aHome > .5 ? uGold * 1.6 : mix(base, red, shift);
      vA = aHome > .5 ? 1. : .95; vRot = aRot + uT * .05; vInc = aInc;
      gl_PointSize = min(aSize * uPR * 560. / -mv.z, 70. * uPR); vA *= smoothstep(3., 9., -mv.z); // no galaxy may swallow the camera
    }`, `uniform sampler2D uTex; varying vec3 vC; varying float vA; varying float vRot; varying float vInc;
    void main(){ vec2 q = gl_PointCoord - .5; float c = cos(vRot), s = sin(vRot); q = mat2(c,-s,s,c) * q; q.y /= vInc; if (abs(q.y) > .5) discard;
      vec4 t = texture2D(uTex, q + .5); gl_FragColor = vec4(vC * t.rgb * t.a * 1.4, t.a * vA); }`, U);
  scene.add(gal);
  // comoving grid: it stretches with space
  const grid = new THREE.Group();
  const gm = new THREE.LineBasicMaterial({ color: ctx.accent, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false });
  const gv = []; const G = M * S + S / 2;
  for (let i = -M; i <= M; i++) { const x = i * S; gv.push(x, 0, -G, x, 0, G, -G, 0, x, G, 0, x); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gv, 3));
  const gl1 = new THREE.LineSegments(gg, gm); gl1.position.y = -2.6 * .9; grid.add(gl1); scene.add(grid);
  // a measuring line from the Milky Way to one galaxy
  const pick = P.reduce((b, v) => (Math.abs(v.length() - 6.5) < Math.abs(b.length() - 6.5) && v.y > 0 ? v : b), P[0]);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), pick]), new THREE.LineDashedMaterial({ color: ctx.gold, dashSize: .25, gapSize: .18, transparent: true, opacity: .8 }));
  line.computeLineDistances(); if (!hero) scene.add(line);
  const halo = H.glow(ctx.gold.clone(), 2.6, .55); scene.add(halo);
  const mw = label('Milky Way · us', { size: .55, color: '#f3d99b' }); mw.position.set(0, -1.1, 0);
  const dl = label('distance ×1.00', { size: .5, color: '#ece6da' });
  if (!hero) scene.add(mw, dl);
  let a = 1, aT = 1, accel = false, lastShown = '';
  let readA, readZ, slider, cap;
  const sync = () => { readA?.set(`×${a.toFixed(2)}`); readZ?.set(`z = ${(a - 1).toFixed(2)}`); slider?.set(a); };
  if (!hero) {
    cap = ui.caption(`Every galaxy sits on the fabric of space. Stretch the fabric: <b>every</b> galaxy recedes from every other.`);
    slider = ui.slider('Scale of space', { min: 1, max: 2.6, step: .01, value: 1, format: v => '×' + v.toFixed(2) }, v => { aT = v; accel = false; cap.set(v > 1.02 ? `Space stretches by <b>×${v.toFixed(2)}</b>: every galaxy recedes from us, and the farther it is, the faster and redder.` : 'Unstretched space: nothing recedes.'); if (v > 1.8) ctx.done(); });
    readZ = ui.readout('Redshift', 'z = 0.00');
    const st = p.static || {}, hb = p.hubble || {}, dk = p.dark || {};
    ui.button(`${st.year || 1916}: static`, () => { aT = 1; accel = false; cap.set(`<b>${st.year || 1916}</b> · ${st.label || 'A static universe'}`); });
    ui.button(`${hb.year || 1929}: expanding`, () => {
      aT = 2; accel = false; cap.set(`<b>${hb.year || 1929}</b> · ${hb.label || 'Expansion confirmed'}`);
      setTimeout(() => { accel = true; cap.set(`<b>${dk.year || 1998}</b> · ${dk.label || 'Expansion accelerating'}`); ctx.done(); }, 3200);
    });
  }
  if (ctx.reduced) { a = aT = 1.6; }
  return {
    update(t, dt, rdt) {
      if (hero && !ctx.reduced) aT = 1.15 + .55 * (.5 - .5 * Math.cos(t * .06));
      if (accel) aT = Math.min(2.6, aT + rdt * .06 * (aT - .8));
      a += (aT - a) * (1 - Math.exp(-rdt * 1.8));
      U.uA.value = a; grid.scale.set(a, 1, a);
      line.geometry.attributes.position.setXYZ(1, pick.x * a, pick.y * a, pick.z * a); line.geometry.attributes.position.needsUpdate = true; line.computeLineDistances();
      if (!hero) {
        dl.position.copy(pick).multiplyScalar(Math.min(a * .5, 1.6)).add(new THREE.Vector3(0, .55, 0));
        const s = `distance ×${a.toFixed(2)}`; if (s !== lastShown && Math.abs(a - aT) > .004 || (s !== lastShown && t % 1 < dt * 2)) { dl.userData.setText(s); lastShown = s; }
        readA = readA || null; if (Math.abs(a - aT) > .002) { readZ?.set(`z = ${(a - 1).toFixed(2)}`); if (accel) slider?.set(a); }
      }
    },
  };
}

/* ------------------------------------------------------------------ AGE OF THE UNIVERSE */
function ages(ctx, H) {
  const { THREE, scene, rig, ui, params: p } = ctx, hero = H.hero;
  const it = p.items || [{ label: 'Universe', value: 13.8, color: '#c084fc' }, { label: 'Before Earth', value: 9.2, color: '#94a3b8' }, { label: 'Earth', value: 4.54, color: '#4ade80' }];
  const days = p.days || { total: 6, before: 4, earth: 2 };
  const TOTAL = it[0].value, EARTH = it[2].value, eS = 1 - EARTH / TOTAL;
  rig.radius = hero ? 20 : 19; rig.phi = hero ? 1.42 : 1.36; rig.theta = 0; rig.autoRotate = 0;
  if (hero) rig.target.set(0, 2.2, 0);
  const curve = new THREE.CatmullRomCurve3([[-9, -1.6, 1.5], [-5, -.3, -1.2], [-1, .5, .6], [3, .2, -.8], [6.5, -.4, .4], [9, -1.2, 1.6]].map(v => new THREE.Vector3(...v)));
  const SEG = 480, W = 1.05, LUT = [], up = new THREE.Vector3(0, 1, 0);
  const pos = [], aS = [], aV = [], idx = [];
  for (let i = 0; i <= SEG; i++) {
    const s = i / SEG, c = curve.getPointAt(s), tg = curve.getTangentAt(s);
    const w = up.clone().sub(tg.clone().multiplyScalar(up.dot(tg))).normalize().applyAxisAngle(tg, -.35);
    LUT.push({ c, w });
    for (const v of [0, 1]) { const q = c.clone().addScaledVector(w, (v - .5) * W); pos.push(q.x, q.y, q.z); aS.push(s); aV.push(v); }
    if (i < SEG) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1)); rg.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 1)); rg.setIndex(idx);
  const U = { uCursor: { value: hero ? 1 : 0.02 }, uReveal: { value: 0 }, uT: { value: 0 }, uES: { value: eS }, uDays: { value: days.total },
    cU: { value: new THREE.Color(it[1].color) }, cE: { value: new THREE.Color(it[2].color) }, cA: { value: new THREE.Color(it[0].color) }, cG: { value: ctx.gold.clone() } };
  const ribbon = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float aS; attribute float aV; varying float vS; varying float vV; void main(){ vS = aS; vV = aV; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + `uniform float uCursor, uReveal, uT, uES, uDays; uniform vec3 cU, cE, cA, cG; varying float vS; varying float vV;
    void main(){
      float edge = 1. - abs(vV - .5) * 2.;
      vec3 base = vS < uES ? mix(cA, cU, smoothstep(0., .25, vS)) : cE;
      float n = fbm(vec3(vS * 60. - uT * .8, vV * 4., uT * .1));
      vec3 c = base * (.35 + .9 * n) + vec3(1.6, 1.3, 1.8) * exp(-vS * 28.) * 1.4;
      float lit = vS < uCursor ? 1. : .12;
      float cur = exp(-pow((vS - uCursor) * 140., 2.));
      float d = fract(vS * uDays); float div = smoothstep(.012, 0., min(d, 1. - d)) * uReveal;
      c += cG * div * 2.2 + cG * .25 * uReveal * step(uES, vS);
      float a = (.18 + .82 * pow(edge, .6)) * lit + cur * 1.4 + div;
      gl_FragColor = vec4((c * lit + vec3(1.4, 1.3, 1.1) * cur * 1.5 + cG * div * 1.5) * a, a);
    }` }));
  scene.add(ribbon);
  // particles drifting along the ribbon
  const NP = hero ? 1400 : 1800, r = rng(13), ps = new Float32Array(NP * 3), pv = new Float32Array(NP * 2);
  for (let i = 0; i < NP; i++) { pv[i * 2] = r(); pv[i * 2 + 1] = (r() - .5) * 1.6; }
  const col = new Float32Array(NP * 3);
  const dust = H.points({ position: [ps, 3], color: [col, 3] }, `attribute vec3 color; uniform float uPR; varying vec3 vC; varying float vA;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; vC = color; vA = 1.; gl_PointSize = 2.6*uPR*30./-mv.z; }`, SOFT_FS, {});
  scene.add(dust);
  const cU = new THREE.Color(it[1].color), cE = new THREE.Color(it[2].color), tmp = new THREE.Vector3();
  const at = (s, v, out) => { const f = clamp(s, 0, 1) * SEG, i = Math.min(SEG - 1, f | 0), k = f - i, A = LUT[i], B = LUT[i + 1]; out.lerpVectors(A.c, B.c, k).addScaledVector(A.w, v * W * .5); return out; };
  // markers
  const bang = H.glow(new THREE.Color(1.4, 1.2, 1.6), 3, 1); at(0, 0, bang.position); scene.add(bang);
  const earth = new THREE.Mesh(new THREE.IcosahedronGeometry(.42, 6), new THREE.MeshStandardMaterial({ color: '#2f6fb5', emissive: new THREE.Color(it[2].color), emissiveIntensity: .35, roughness: .6 }));
  at(eS, 0, earth.position); earth.position.y += 1.35; earth.scale.setScalar(hero ? 1 : .001); scene.add(earth);
  const earthGlow = H.glow(new THREE.Color(it[2].color), 1.8, .6); earth.add(earthGlow);
  scene.add(new THREE.AmbientLight(0x8899bb, .5)); const dl = new THREE.DirectionalLight(0xffffff, 2); dl.position.set(-4, 5, 6); scene.add(dl);
  const cursor = H.glow(new THREE.Color(1.5, 1.4, 1.2), 1.3, .9); scene.add(cursor);
  const labels = [];
  const addLabel = (text, s, dy, opt = {}) => { const l = label(text, { size: opt.size || .48, color: opt.color || '#ece6da', bg: opt.bg }); at(s, 0, l.position); l.position.y += dy; l.material.opacity = opt.o ?? 1; if (!hero) scene.add(l); labels.push(l); return l; };
  addLabel(`Big Bang · ${TOTAL} billion years ago`, 0.08, 1.25);
  const earthL = addLabel(`Earth forms · ${EARTH} billion years ago`, eS, 2.25, { color: '#bff5d0', o: 0 });
  addLabel('Today', 1, 1.0);
  const dayL = [];
  for (let d = 0; d < days.total; d++) dayL.push(addLabel(`Day ${d + 1}`, (d + .5) / days.total, -1.05, { size: .42, color: '#f3d99b', o: 0 }));
  const bracketA = addLabel(`${days.before} days · ${it[1].value} billion yrs`, eS / 2, -2.4, { size: .46, color: '#cbd5e1', o: 0 });
  const bracketB = addLabel(`${days.earth} days · ${EARTH} billion yrs`, (1 + eS) / 2, -2.4, { size: .46, color: '#bff5d0', o: 0 });
  let cur = U.uCursor.value, curT = cur, rev = 0, revT = 0, earthOn = hero;
  let slider, roE, roR, cap;
  const setCur = s => { curT = s; };
  if (!hero) {
    cap = ui.caption(`One ribbon = the whole age of the universe, <b>${TOTAL} billion years</b>. Slide time forward from the Big Bang.`);
    slider = ui.slider('Time since Big Bang', { min: 0, max: TOTAL, step: .01, value: cur * TOTAL, format: v => `${v.toFixed(2)} bn yrs` }, v => setCur(v / TOTAL));
    roE = ui.readout('Earth', 'not yet formed'); roR = ui.readout('Earth ÷ universe', '—');
    ui.button(`Divide into ${days.total} Throne-days`, () => {
      setCur(1); slider.set(TOTAL); revT = 1;
      cap.set(`<b>${days.earth} ÷ ${days.total} = ⅓</b> in Throne-days · <b>${EARTH} ÷ ${TOTAL} = ${(EARTH / TOTAL).toFixed(3)}</b> in Earth years. Same fraction.`);
      setTimeout(() => ctx.done(), 1500);
    });
  }
  if (hero || ctx.reduced) { cur = curT = 1; revT = rev = hero ? 1 : 1; earthOn = true; earth.scale.setScalar(1); }
  return {
    update(t, dt, rdt) {
      U.uT.value = t;
      cur += (curT - cur) * (1 - Math.exp(-rdt * 4)); rev += (revT - rev) * (1 - Math.exp(-rdt * 2.5));
      U.uCursor.value = cur; U.uReveal.value = rev;
      at(cur, 0, cursor.position); cursor.scale.setScalar(1.2 + .15 * Math.sin(t * 4));
      bang.scale.setScalar(2.6 + .4 * Math.sin(t * 2.2));
      if (!earthOn && cur >= eS) { earthOn = true; ctx.tween(earth.scale, { x: 1, y: 1, z: 1 }, { duration: 1, ease: 'back.out(2)' }); if (!hero) cap?.set(`<b>${EARTH} billion years ago</b>: the Earth forms. ${it[1].value} billion years of cosmic history came before it.`); }
      if (earthOn && cur < eS - .002) { earthOn = false; earth.scale.setScalar(.001); }
      earth.rotation.y += dt * .4; earth.position.y = at(eS, 0, tmp).y + 1.35 + .08 * Math.sin(t * 1.5);
      earthL.material.opacity += ((earthOn ? .95 : 0) - earthL.material.opacity) * (1 - Math.exp(-rdt * 5));
      dayL.forEach(l => l.material.opacity = rev * .95); bracketA.material.opacity = bracketB.material.opacity = rev * .95;
      // dust
      for (let i = 0; i < NP; i++) {
        let s = pv[i * 2] += dt * .012 * (hero ? .7 : 1); if (s > 1) s = pv[i * 2] -= 1;
        at(s, pv[i * 2 + 1], tmp); tmp.y += Math.sin(t + i) * .05; ps[i * 3] = tmp.x; ps[i * 3 + 1] = tmp.y; ps[i * 3 + 2] = tmp.z;
        const lit = s < cur ? 1 : .15, c = s < eS ? cU : cE; col[i * 3] = c.r * lit * 1.3; col[i * 3 + 1] = c.g * lit * 1.3; col[i * 3 + 2] = c.b * lit * 1.3;
      }
      dust.geometry.attributes.position.needsUpdate = true; dust.geometry.attributes.color.needsUpdate = true;
      if (!hero) {
        const tv = cur * TOTAL, e = Math.max(0, tv - (TOTAL - EARTH));
        roE?.set(e > 0 ? `${e.toFixed(2)} of ${tv.toFixed(2)} bn yrs` : 'not yet formed');
        roR?.set(e > 0 ? (e / tv).toFixed(3) : '—');
      }
      if (hero) rig.theta = .18 * Math.sin(t * .07);
    },
  };
}

/* ------------------------------------------------------------------ WORMHOLE */
function wormhole(ctx, H) {
  const { THREE, scene, rig, ui, params: p } = ctx, hero = H.hero;
  const A = 1.15, Y = 3.1;
  rig.radius = hero ? 15 : 17; rig.phi = hero ? .9 : 1.25; rig.theta = .3; rig.autoRotate = hero ? .05 : .025;
  if (hero) rig.target.set(0, .6, 0);
  const prof = []; for (let i = 0; i <= 120; i++) { const y = -Y + 2 * Y * i / 120; prof.push(new THREE.Vector2(A * Math.cosh(y / A), y)); }
  const U = { uC: { value: ctx.accent.clone() }, uG: { value: ctx.gold.clone() }, uT: { value: 0 }, uP: { value: 0 } };
  const surf = new THREE.Mesh(new THREE.LatheGeometry(prof, 160), new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; varying float vY; void main(){ vU = uv; vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 uC, uG; uniform float uT, uP; varying vec2 vU; varying float vY;
    float ln(float x, float w){ float f = abs(fract(x) - .5); return smoothstep(w, 0., .5 - f); }
    void main(){
      float g = max(ln(vU.x * 48., .06), ln(vU.y * 36. - uT * .35 * sign(vY + 1e-3) * -1., .05));
      float throat = exp(-vY * vY * .9);
      float fade = smoothstep(1., .72, abs(vU.y * 2. - 1.));
      vec3 c = mix(uC, uG, step(0., vY) * .55) * (.35 + throat * 1.6);
      float a = (g * .85 + .05 + throat * .12) * fade;
      gl_FragColor = vec4(c * a, a);
    }` }));
  scene.add(surf);
  // flowing particles through the throat
  const N = hero ? 3500 : 3000, r = rng(17), pos = new Float32Array(N * 3), ph = new Float32Array(N), off = new Float32Array(N), sp = new Float32Array(N);
  for (let i = 0; i < N; i++) { ph[i] = r() * 6.283; off[i] = r(); sp[i] = .04 + r() * .06; }
  const flow = H.points({ position: [pos, 3], aPh: [ph, 1], aOff: [off, 1], aSp: [sp, 1] }, `
    attribute float aPh, aOff, aSp; uniform float uT, uPR; uniform vec3 uC, uG; varying vec3 vC; varying float vA;
    void main(){ float k = fract(aOff + uT * aSp); float y = mix(${Y.toFixed(2)}, -${Y.toFixed(2)}, k);
      float rr = ${A.toFixed(2)} * cosh(y / ${A.toFixed(2)}) * .93; float a = aPh + y * .6;
      vec3 p = vec3(cos(a) * rr, y, sin(a) * rr);
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
      float th = exp(-y * y * .7); vC = mix(uG, uC, k) * (.6 + th * 1.4); vA = smoothstep(0., .1, k) * smoothstep(1., .85, k);
      gl_PointSize = (1.4 + th * 2.) * uPR * 28. / -mv.z; }`, SOFT_FS, { uC: U.uC, uG: U.uG });
  scene.add(flow);
  // two "skies": star clusters on each sheet
  const sky = (y0, color, seed) => { const rr = rng(seed), n = 500, q = new Float32Array(n * 3), c = new Float32Array(n * 3), cc = new THREE.Color(color);
    for (let i = 0; i < n; i++) { const y = y0 * (.75 + rr() * .3), R = A * Math.cosh(y / A) * (1.05 + rr() * .5), a = rr() * 6.283; q.set([Math.cos(a) * R, y + (rr() - .5) * .6 * Math.sign(y0), Math.sin(a) * R], i * 3); const w = .6 + rr() * .8; c.set([cc.r * w, cc.g * w, cc.b * w], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: .22, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); };
  scene.add(sky(Y * .95, '#ffe2a8', 4), sky(-Y * .95, '#a8d4ff', 6));
  // traveller
  const trav = H.glow(new THREE.Color(1.6, 1.5, 1.3), .55, 1); scene.add(trav);
  // trail: samples the path behind the traveller, but never further back than where this run started
  // (so it grows out of the traveller instead of snapping a segment from the rim), tail fading to black (additive)
  const trailN = 48, trailC = new Float32Array(trailN * 3);
  for (let i = 0; i < trailN; i++) { const f = Math.pow(1 - i / (trailN - 1), 1.6); trailC.set([ctx.gold.r * f, ctx.gold.g * f, ctx.gold.b * f], i * 3); }
  const trail = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(trailN * 3), 3)).setAttribute('color', new THREE.BufferAttribute(trailC, 3)), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.frustumCulled = false; scene.add(trail);
  const ins = p.inside || { value: 1, label: 'day' }, out = p.outside || { value: 50000, label: 'years' };
  const lTop = label(p.topLabel || 'Here', { size: .6, color: '#ffe2a8' }), lBot = label(p.bottomLabel || (p.distance ? `${p.distance} away` : 'There'), { size: .6, color: '#a8d4ff' }), lMouth = label('the gate opens', { size: .45, color: '#ece6da' });
  lTop.position.set(-5.6, Y * .9, 0); lBot.position.set(-5.6, -Y * .9, 0); lMouth.position.set(2.4, .1, 0);
  if (!hero) scene.add(lTop, lBot, lMouth);
  let prog = 0, progT = 0, start = 0, run = 0, ro1, ro2, sl, cap;
  const pathAt = (k, o) => { const e = k < .5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k), y = Y * .86 * (1 - 2 * (.35 * k + .65 * e)), R = A * Math.cosh(y / A) * .97, a = .5 + k * 4.6; return o.set(Math.cos(a) * R, y, Math.sin(a) * R); };
  const tmp = new THREE.Vector3(), tgt0 = rig.target.clone();
  const fmtIn = k => { const h = k * ins.value * 24; return h < 1 ? `${fmt(h * 60)} min` : `${h.toFixed(1)} h`; };
  if (!hero) {
    cap = ui.caption(`<b>${ins.value} ${ins.label}</b> inside the Ma'arj = <b>${fmt(out.value)} ${out.label}</b> outside. Send a traveller through the gate.`);
    sl = ui.slider('Journey', { min: 0, max: 1, step: .001, value: 0, format: v => `${Math.round(v * 100)}%` }, v => { run++; progT = v; if (v > .98) finish(); });
    ro1 = ui.readout('Clock inside', '0 min'); ro2 = ui.readout('Clock outside', '0 years');
    ui.button('Ascend through the gate', () => { const id = ++run, o = { k: prog > .98 ? 0 : prog }; ctx.tween(o, { k: 1 }, { duration: 7, ease: 'power1.inOut' }).then(() => id === run && finish()); const tick = () => { if (id !== run) return; progT = o.k; sl.set(o.k); if (o.k < 1) requestAnimationFrame(tick); }; tick(); });
  }
  function finish() { cap?.set(`Through. The traveller's clock read <b>${ins.value} ${ins.label}</b>; outside, <b>${fmt(out.value)} ${out.label}</b> passed. Time dilation, 70:4.`); ctx.done(); }
  return {
    update(t, dt, rdt) {
      U.uT.value = t;
      if (hero && !ctx.reduced) progT = (t * .06) % 1;
      // a restart (hero loop wrap, or relaunch from the far side) jumps back instead of rewinding through the throat
      if (progT < prog - .3) { prog = progT; start = progT; }
      prog += (progT - prog) * (1 - Math.exp(-rdt * 6));
      if (prog < start) start = prog;
      pathAt(prog, trav.position);
      const fadeIn = Math.min(1, (prog - start) / .04), endFade = Math.min(1, (1 - prog) / .03);
      trav.scale.setScalar((.5 + .1 * Math.sin(t * 6)) * (.35 + .65 * Math.min(1, prog / .05 + .0)) * (.4 + .6 * endFade));
      const tp = trail.geometry.attributes.position;
      for (let i = 0; i < trailN; i++) { pathAt(Math.max(start, prog - i * .0055), tmp); tp.setXYZ(i, tmp.x, tmp.y, tmp.z); }
      tp.needsUpdate = true; trail.material.opacity = .9 * fadeIn;
      if (!hero) {
        ro1?.set(fmtIn(prog)); ro2?.set(`${fmt(prog * out.value)} ${out.label}`);
        // camera leans toward the traveller
        rig.target.lerp(tmp.copy(trav.position).multiplyScalar(.45).add(tgt0), 1 - Math.exp(-rdt * 2));
        const near = Math.exp(-trav.position.y * trav.position.y * .4);
        rig.radius += ((17 - near * 6) - rig.radius) * (1 - Math.exp(-rdt * 1.5));
      }
    },
  };
}

/* ------------------------------------------------------------------ TRIPLE-ALPHA */
function triplealpha(ctx, H) {
  const { THREE, scene, rig, ui, params: p } = ctx, hero = H.hero;
  rig.radius = hero ? 13 : 11; rig.phi = 1.2; rig.theta = .2; rig.autoRotate = hero ? .05 : .03;
  if (hero) rig.target.set(0, 1.3, 0);
  // stellar core plasma all around
  const plasma = new THREE.Mesh(new THREE.SphereGeometry(40, 64, 32), new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uF: { value: 0 } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + `uniform float uT, uF; varying vec3 vP; void main(){ float n = fbm(vP*3.5 + vec3(0., uT*.05, uT*.03)); float m = fbm(vP*9. - uT*.04);
      vec3 c = mix(vec3(.12,.02,0.), vec3(.9,.32,.05), smoothstep(.35,.85,n)) + vec3(1.,.6,.2)*pow(m,4.)*.6; gl_FragColor = vec4(c*(${hero ? '.42' : '.55'} + uF), 1.); }` }));
  scene.add(plasma);
  const N = 2500, r = rng(31), pp = new Float32Array(N * 3), ps = new Float32Array(N);
  for (let i = 0; i < N; i++) { const u = r() * 2 - 1, t = r() * 6.283, d = 3 + r() * 16, s = Math.sqrt(1 - u * u); pp.set([d * s * Math.cos(t), d * u, d * s * Math.sin(t)], i * 3); ps[i] = r(); }
  const sparks = H.points({ position: [pp, 3], aS: [ps, 1] }, `attribute float aS; uniform float uT, uPR; varying vec3 vC; varying float vA;
    void main(){ vec3 p = position; float a = uT*.05*(.5+aS); p.xz = mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; p.y += sin(uT*.4+aS*20.)*.6;
      vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; vC = mix(vec3(1.4,.55,.15), vec3(1.6,1.2,.6), aS); vA = .5+.5*sin(uT*3.+aS*50.); gl_PointSize = (1.+aS*2.)*uPR*30./-mv.z; }`, SOFT_FS, {});
  scene.add(sparks);
  scene.add(new THREE.AmbientLight(0x553322, 1.2));
  const key = new THREE.PointLight(0xffc89a, 60, 30, 1.6); key.position.set(3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x88aaff, 1.2); rim.position.set(-5, 2, -4); scene.add(rim);
  // 12 nucleons: three helium (2p+2n) -> one carbon-12 (6p+6n)
  const R0 = .34, nuc = new THREE.InstancedMesh(new THREE.SphereGeometry(R0, 32, 20), new THREE.MeshStandardMaterial({ roughness: .35, metalness: .1, emissive: 0xffffff, emissiveIntensity: .08 }), 12);
  const cP = new THREE.Color('#ff5b4a'), cN = new THREE.Color('#cfd8ea');
  const tet = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]].map(v => new THREE.Vector3(...v).multiplyScalar(.24));
  const phi = (1 + Math.sqrt(5)) / 2, ico = [], icoP = [];
  for (const [a, b] of [[1, phi], [-1, phi], [1, -phi], [-1, -phi]]) { ico.push([0, a, b], [a, b, 0], [b, 0, a]); }
  ico.forEach(v => icoP.push(new THREE.Vector3(...v).normalize().multiplyScalar(.66)));
  // protons on 3 antipodal pairs, neutrons on the other 3
  const isP = i => [0, 1, 2].includes(i % 6) ? i < 6 : i >= 6; // assigns 6 and 6
  const types = [], carbonSlot = [];
  for (let i = 0; i < 12; i++) { const he = (i / 4) | 0, k = i % 4; types.push(k < 2 ? 'p' : 'n'); }
  // map He nucleons to carbon sites, keeping 6p on proton sites
  const pSites = [], nSites = []; icoP.forEach((v, i) => (isP(i) ? pSites : nSites).push(v));
  types.forEach((ty, i) => carbonSlot.push(ty === 'p' ? pSites.shift() : nSites.shift()));
  types.forEach((ty, i) => nuc.setColorAt(i, ty === 'p' ? cP : cN));
  scene.add(nuc);
  const heGlow = [0, 1, 2].map(() => { const g = H.glow(new THREE.Color(1.2, .7, .35), 2.2, .45); scene.add(g); return g; });
  const cGlow = H.glow(new THREE.Color(1.4, 1.1, .7), 5, 0); scene.add(cGlow);
  const flash = H.glow(new THREE.Color(1.6, 1.5, 1.3), 1, 0); scene.add(flash);
  const shock = H.glow(new THREE.Color(1.5, .9, .5), 1, 0); shock.material.map = H.ringTex(); scene.add(shock);
  // gamma rays
  const GN = 60, gpos = new Float32Array(GN * 6), gdir = [];
  for (let i = 0; i < GN; i++) { const u = r() * 2 - 1, t = r() * 6.283, s = Math.sqrt(1 - u * u); gdir.push(new THREE.Vector3(s * Math.cos(t), u, s * Math.sin(t))); }
  const gam = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(gpos, 3)), new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending }));
  gam.frustumCulled = false; scene.add(gam);
  const heL = [0, 1, 2].map(() => { const l = label('He · 2p + 2n', { size: .36, color: '#ffd9b0' }); if (!hero) scene.add(l); return l; });
  const cL = label(`C-12 · ${p.protons ?? 6}p + ${p.neutrons ?? 6}n`, { size: .5, color: '#ffffff' }); cL.position.set(0, 1.6, 0); cL.material.opacity = 0; if (!hero) scene.add(cL);
  const S = { orbit: 3.1, fuse: 0, gam: -1, squeeze: 0 };
  let fused = false, busy = false, roP, roN, roM, cap, btn, sl, spin = 0;
  const m = new THREE.Matrix4(), qI = new THREE.Quaternion(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const P_ = p.protons ?? 6, N_ = p.neutrons ?? 6, M_ = p.mass ?? 12;
  const setRead = f => { roP?.set(f ? `${P_}` : '2 + 2 + 2'); roN?.set(f ? `${N_}` : '2 + 2 + 2'); roM?.set(f ? `${M_}` : '4 + 4 + 4'); };
  const fuse = async () => {
    if (busy) return; busy = true;
    if (fused) { // split back into three helium nuclei
      ctx.tween(cGlow.material, { opacity: 0 }, { duration: .6 }); ctx.tween(cL.material, { opacity: 0 }, { duration: .4 });
      await ctx.tween(S, { fuse: 0, orbit: 3.1 - S.squeeze * 1.6 }, { duration: 1.4 }); fused = false; busy = false; setRead(false);
      if (btn) btn.innerHTML = p.fuseLabel || 'Fuse three helium nuclei';
      cap?.set('Three helium nuclei circle in the core. Squeeze the core, or fuse them.'); return;
    }
    await ctx.tween(S, { orbit: .55 }, { duration: 1.3, ease: 'power3.in' });
    flash.material.opacity = .65; flash.scale.setScalar(2); ctx.tween(flash.scale, { x: 9, y: 9 }, { duration: .9, ease: 'power2.out' }); ctx.tween(flash.material, { opacity: 0 }, { duration: .8 });
    shock.material.opacity = .6; shock.scale.setScalar(1); ctx.tween(shock.scale, { x: 22, y: 22 }, { duration: 1.8, ease: 'power2.out' }); ctx.tween(shock.material, { opacity: 0 }, { duration: 1.8 });
    S.gam = 0; ctx.tween(S, { gam: 1 }, { duration: 1.6, ease: 'power1.out' }).then(() => (S.gam = -1));
    ctx.tween(plasma.material.uniforms.uF, { value: .22 }, { duration: .15 }).then(() => ctx.tween(plasma.material.uniforms.uF, { value: 0 }, { duration: 1.6 }));
    await ctx.tween(S, { fuse: 1, orbit: 0 }, { duration: .9, ease: 'power2.out' });
    ctx.tween(cGlow.material, { opacity: .55 }, { duration: 1 }); ctx.tween(cL.material, { opacity: .95 }, { duration: 1 });
    fused = true; busy = false; setRead(true); if (btn) btn.innerHTML = 'Split back';
    cap?.set(`Carbon-12: <b>${P_} protons</b>, <b>${N_} neutrons</b>, mass number <b>${M_}</b>. The Quran: <b>${p.materials ?? 6}</b> creation materials, ṭīn (clay) <b>${p.clay ?? 12}</b> times.`);
    ctx.done();
  };
  if (!hero) {
    cap = ui.caption('Inside a star\'s core: three helium nuclei circle in the plasma. Squeeze the core, or fuse them.');
    sl = ui.slider('Squeeze the core', { min: 0, max: 1, step: .01, value: 0, format: x => `${Math.round(x * 100)}%` }, x => { S.squeeze = x; if (!busy && !fused) { S.orbit = 3.1 - x * 1.6; if (x >= .99) fuse(); } });
    btn = ui.button(p.fuseLabel || 'Fuse three helium nuclei', fuse);
    roP = ui.readout('Protons', ''); roN = ui.readout('Neutrons', ''); roM = ui.readout('Mass', ''); setRead(false);
  }
  let heroT = 0;
  if (ctx.reduced) { S.fuse = 1; S.orbit = 0; fused = true; cGlow.material.opacity = .55; }
  const cen = new THREE.Vector3();
  return {
    update(t, dt, rdt) {
      if (hero && !ctx.reduced) { heroT += rdt; if (heroT > 3.5 && !fused && !busy) fuse(); if (heroT > 13 && fused && !busy) { heroT = 0; fuse(); } }
      spin += dt * (.6 + (3.1 - Math.min(3.1, S.orbit)) * .9);
      for (let h = 0; h < 3; h++) {
        const a = spin + h * 2.094; cen.set(Math.cos(a) * S.orbit, Math.sin(a * 1.3 + h) * .35 * S.orbit / 3.1, Math.sin(a) * S.orbit);
        heGlow[h].position.copy(cen); heGlow[h].material.opacity = .45 * (1 - S.fuse);
        heL[h].position.copy(cen).add(v.set(0, .85, 0)); heL[h].material.opacity = (1 - S.fuse) * clamp((S.orbit - 1.0) / .5, 0, 1) * .9;
        e.set(t * .8 + h, t * 1.1 + h * 2, 0); q.setFromEuler(e);
        for (let k = 0; k < 4; k++) {
          const i = h * 4 + k;
          const pHe = v.copy(tet[k]).applyQuaternion(q).add(cen);
          const pC = carbonSlot[i].clone().applyAxisAngle(one.set(0, 1, 0), t * .35).applyAxisAngle(one.set(1, 0, 0), .3);
          pHe.lerp(pC, S.fuse);
          m.compose(pHe, qI, one.set(1, 1, 1)); nuc.setMatrixAt(i, m);
        }
      }
      nuc.instanceMatrix.needsUpdate = true;
      cGlow.scale.setScalar(4.2 + .4 * Math.sin(t * 3));
      if (S.gam >= 0) { const L = 2 + S.gam * 14; for (let i = 0; i < GN; i++) { const d = gdir[i]; gpos.set([d.x * L * .6, d.y * L * .6, d.z * L * .6, d.x * L, d.y * L, d.z * L], i * 6); } gam.geometry.attributes.position.needsUpdate = true; gam.material.opacity = .6 * (1 - S.gam); } else gam.material.opacity = 0;
    },
  };
}

/* ------------------------------------------------------------------ PULSAR helper */
function makePulsar(ctx, H, { radius = .55, beamLen = 9, beamW = 1.1, tilt = 1.15, color } = {}) {
  const { THREE } = ctx;
  const g = new THREE.Group(), spin = new THREE.Group(), mag = new THREE.Group(); g.add(spin); spin.add(mag); mag.rotation.z = tilt;
  const star = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 5), new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vV; void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: NOISE + 'uniform float uT; varying vec3 vN; varying vec3 vP; varying vec3 vV; void main(){ float n = fbm(vP*8.+uT*.3); float f = pow(1.-max(dot(vN,vV),0.),2.); vec3 c = mix(vec3(.9,1.1,1.6), vec3(1.6,1.6,1.8), n) + vec3(.6,.8,1.6)*f; gl_FragColor = vec4(c,1.); }' }));
  spin.add(star);
  const halo = H.glow(new THREE.Color(.7, .85, 1.4), radius * 6, .85); g.add(halo);
  const beamMat = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(color || '#9fd0ff') }, uO: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vN = normalMatrix*normal; vec4 mv = modelViewMatrix*vec4(position,1.); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uC; uniform float uO; varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ float along = vU.y; float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.4); float a = pow(along, 1.8) * (.25 + .75 * edge) * .8; gl_FragColor = vec4(uC*1.5*a*uO, a*uO); }' });
  const beams = [];
  for (const s of [1, -1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(beamW, beamLen, 40, 1, true), beamMat);
    cone.position.y = s * (beamLen / 2 + radius * .6); if (s > 0) cone.rotation.x = Math.PI; mag.add(cone); beams.push(cone);
  }
  // dipole field lines
  const fl = new THREE.Group(); mag.add(fl);
  const lm = new THREE.LineBasicMaterial({ color: ctx.accent, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const L of [1.6, 2.4, 3.4]) for (let k = 0; k < 6; k++) {
    const pts = []; for (let i = 6; i <= 174; i += 3) { const th = i * Math.PI / 180, rr = radius * L * 2.2 * Math.sin(th) ** 2; if (rr < radius) continue; pts.push(new THREE.Vector3(rr * Math.sin(th), rr * Math.cos(th), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), k * Math.PI / 3)); }
    fl.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm));
  }
  const axisW = new THREE.Vector3();
  return { group: g, spin, mag, star, halo, beams, beamMat, fieldMat: lm,
    beamDir(out) { mag.updateWorldMatrix(true, false); return out.set(0, 1, 0).transformDirection(mag.matrixWorld); }, axisW };
}

/* ------------------------------------------------------------------ PULSAR / BLACK HOLE */
function pulsar(ctx, H) {
  const { THREE, scene, rig, ui, camera, params: p } = ctx, hero = H.hero;
  rig.radius = hero ? 15 : 14; rig.phi = 1.15; rig.theta = 0; rig.autoRotate = hero ? .03 : .02;
  if (hero) rig.target.set(0, 1.2, 0);
  const P = makePulsar(ctx, H, { tilt: 1.12, color: ctx.accent.clone().lerp(new THREE.Color('#bfe3ff'), .5) }); scene.add(P.group);
  const ring = H.glow(ctx.accent.clone().multiplyScalar(1.4), 1, 0); ring.material.map = H.ringTex(); scene.add(ring);
  const rings = [0, 1, 2].map(() => { const s = H.glow(new THREE.Color(1.2, 1.3, 1.6), 1, 0); s.material.map = H.ringTex(); scene.add(s); return s; });
  let ri = 0;
  // black hole
  const bh = new THREE.Group(); bh.visible = false; scene.add(bh);
  const shadow = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 1, depthWrite: false })); shadow.renderOrder = 5; bh.add(shadow); // drawn after the additive glows so the hole stays black
  const diskU = { uT: { value: 0 }, uG: { value: ctx.gold.clone() }, uO: { value: 0 } };
  const diskMat = (inner, outer, back) => new THREE.ShaderMaterial({ uniforms: diskU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vP; varying vec3 vW; void main(){ vP = position; vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + `uniform float uT, uO; uniform vec3 uG; varying vec3 vP; varying vec3 vW;
      void main(){ float r = length(vP.xy); float a = atan(vP.y, vP.x); float k = (r - ${inner.toFixed(2)}) / ${(outer - inner).toFixed(2)};
        float sw = a + 3. / (r + .2) * 1. - uT * (1.6 / (r*r*.25 + .3));
        float n = fbm(vec3(cos(sw)*r*1.5, sin(sw)*r*1.5, r*2. - uT*.2));
        float band = .5 + .5*sin(r*9. - uT*2.);
        float lum = pow(1. - k, 1.8) * (.45 + n * 1.1) * (.7 + .3*band) * smoothstep(0., .06, k) * smoothstep(1., .7, k);
        vec3 camR = normalize(cross(cameraPosition, vec3(0.,1.,0.)) + 1e-4);
        float dop = 1. + .75 * dot(normalize(vW), camR);
        vec3 c = mix(vec3(1.7,.6,.18), vec3(1.8,1.6,1.3), pow(1.-k, 3.)) * dop;
        gl_FragColor = vec4(c * lum * uO * ${back ? '.4' : '.55'}, lum * uO); }` });
  const disk = new THREE.Mesh(new THREE.RingGeometry(1.35, 5, 160, 8), diskMat(1.35, 5, false)); disk.rotation.x = -Math.PI / 2 + .12; disk.renderOrder = 6; bh.add(disk);
  const lens = new THREE.Mesh(new THREE.RingGeometry(1.05, 2.3, 160, 4), diskMat(1.05, 2.3, true)); bh.add(lens);
  const photon = H.glow(new THREE.Color(1.6, 1.2, .8), 2.7, 0); photon.material.map = H.ringTex(); bh.add(photon);
  scene.add(H.glow(new THREE.Color(.15, .2, .4), 30, .1));
  let rate = hero ? .45 : .5, knocks = 0, prevAl = 0, sound = false, ac = null, collapsed = false, busy = false;
  let roK, cap, btn;
  const knock = () => {
    if (!sound || !ac) return;
    const t0 = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(160, t0); o.frequency.exponentialRampToValueAtTime(55, t0 + .12);
    g.gain.setValueAtTime(.6, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .18); o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + .2);
  };
  const cs = { k: 1, swell: 0, r0: rate };
  const collapse = async () => {
    if (busy) return; busy = true;
    if (!collapsed) {
      cap?.set('Mass piles on. The star spins faster and faster… then gravity wins.');
      const r0 = cs.r0 = rate;
      // 1) spin-up + swell: the beams whirl, the surface flares
      await ctx.tween(cs, { swell: 1 }, { duration: 1.1, ease: 'power2.in' });
      // 2) implosion: everything falls inward to a point
      ctx.tween(cs, { k: 0 }, { duration: .8, ease: 'power4.in' });
      await new Promise(r => setTimeout(r, ctx.reduced ? 0 : 750));
      bh.visible = true; P.group.visible = false; rate = r0; cs.swell = 0;
      ring.position.set(0, 0, 0); ring.scale.setScalar(1); ring.material.opacity = .9; ctx.tween(ring.scale, { x: 30, y: 30 }, { duration: 2 }); ctx.tween(ring.material, { opacity: 0 }, { duration: 2 });
      bh.scale.setScalar(.2); ctx.tween(bh.scale, { x: 1, y: 1, z: 1 }, { duration: 1.6, ease: 'power3.out' });
      ctx.tween(photon.material, { opacity: .5 }, { duration: 1.6 });
      collapsed = true; if (btn) btn.innerHTML = 'Rewind to the pulsar';
      cap?.set(`<b>الثَّاقِبُ</b>, the one that makes a hole: the collapsed star has torn a hole in spacetime. A black hole.`); ctx.done();
      await ctx.tween(diskU.uO, { value: 1 }, { duration: 1.6 }); busy = false;
    } else {
      await ctx.tween(diskU.uO, { value: 0 }, { duration: .8 }); photon.material.opacity = 0; bh.visible = false; P.group.visible = true;
      cs.k = 1; cs.swell = 0; P.star.scale.setScalar(1); P.halo.material.opacity = .85; P.fieldMat.opacity = .35; P.beamMat.uniforms.uO.value = 0; ctx.tween(P.beamMat.uniforms.uO, { value: 1 }, { duration: .8 });
      collapsed = false; busy = false; if (btn) btn.innerHTML = p.collapseLabel || 'Collapse into a black hole';
      cap?.set(`<b>الطَّارِقُ</b>, the knocker: each time a beam sweeps across you, a pulse arrives.`);
    }
  };
  if (!hero) {
    cap = ui.caption(`<b>الطَّارِقُ</b>, the knocker: a spinning neutron star. Each time a beam sweeps across you, a pulse arrives.`);
    ui.slider('Spin (slowed down)', { min: .2, max: 2.5, step: .01, value: rate, format: v => `${v.toFixed(2)} turns/s` }, v => (rate = v));
    roK = ui.readout('Knocks received', '0');
    ui.toggle('Sound', false, on => { sound = on; if (on && !ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { sound = false; } } });
    if (p.blackhole !== false) btn = ui.button(p.collapseLabel || 'Collapse into a black hole', collapse);
  }
  if (hero && p.heroBlackhole) { bh.visible = true; P.group.visible = false; diskU.uO.value = 1; photon.material.opacity = .5; collapsed = true; }
  const bd = new THREE.Vector3(), cd = new THREE.Vector3();
  return {
    update(t, dt) {
      diskU.uT.value = t; P.star.material.uniforms.uT.value = t;
      P.spin.rotation.y += dt * rate * Math.PI * 2 * (ctx.reduced ? 0 : 1);
      lens.lookAt(camera.position); lens.rotateZ(0);
      photon.material.rotation = 0;
      if (busy && !collapsed && P.group.visible) { // collapse sequence: spin-up, swell, implode
        const k = cs.k, sw = cs.swell; P.star.scale.setScalar(Math.max(.001, k * (1 + sw * .35)));
        P.beamMat.uniforms.uO.value = k * (1 + sw * .6); P.fieldMat.opacity = .35 * k * (1 - sw * .5);
        P.halo.material.opacity = Math.min(1, .85 * k + sw * .3); P.halo.scale.setScalar((3.3 + sw * 4) * Math.max(.05, k));
        rate = cs.r0 + sw * 3 + (1 - k) * 4; P.mag.scale.setScalar(Math.max(.001, k));
      } else if (P.group.visible) P.mag.scale.setScalar(1);
      if (!collapsed && P.group.visible) {
        P.beamDir(bd); cd.copy(camera.position).normalize();
        const al = Math.max(Math.abs(bd.dot(cd)), 0);
        if (al > .975 && prevAl <= .975) {
          knocks++; roK?.set(String(knocks)); knock();
          const s = rings[ri++ % 3]; s.position.set(0, 0, 0); s.scale.setScalar(1.2); s.material.opacity = .9;
          ctx.tween(s.scale, { x: 9, y: 9 }, { duration: .9, ease: 'power2.out' }); ctx.tween(s.material, { opacity: 0 }, { duration: .9, ease: 'power1.in' });
        }
        prevAl = al;
        P.halo.material.opacity = .6 + .4 * Math.pow(al, 30);
        P.halo.scale.setScalar(3.3 + 3 * Math.pow(al, 40));
      }
    },
  };
}

/* ------------------------------------------------------------------ PULSAR NAVIGATION */
function xnav(ctx, H) {
  const { THREE, scene, rig, ui, camera, params: p } = ctx, hero = H.hero;
  rig.radius = hero ? 26 : 25; rig.phi = 1.2; rig.theta = .25; rig.autoRotate = hero ? .03 : .015;
  if (hero) rig.target.set(0, 2.5, 0);
  scene.add(new THREE.AmbientLight(0x667799, .8)); const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.position.set(6, 8, 5); scene.add(sun);
  // spacecraft
  const craft = new THREE.Group(); scene.add(craft);
  const foil = new THREE.MeshStandardMaterial({ color: ctx.gold, metalness: .9, roughness: .35, emissive: ctx.gold, emissiveIntensity: .12 });
  const grey = new THREE.MeshStandardMaterial({ color: '#c9ccd3', metalness: .6, roughness: .4 });
  const panelM = new THREE.MeshStandardMaterial({ color: '#1d2f6b', metalness: .4, roughness: .3, emissive: '#0a1a4a', emissiveIntensity: .6 });
  craft.add(new THREE.Mesh(new THREE.BoxGeometry(.9, .9, 1.2), foil));
  const dish = new THREE.Mesh(new THREE.SphereGeometry(.55, 24, 12, 0, Math.PI * 2, 0, .9), grey); dish.rotation.x = -Math.PI / 2; dish.position.z = .75; craft.add(dish);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .8), grey); arm.rotation.z = Math.PI / 2; arm.position.x = s * .85; craft.add(arm);
    const pn = new THREE.Mesh(new THREE.BoxGeometry(1.8, .04, .8), panelM); pn.position.x = s * 2.1; craft.add(pn); }
  craft.scale.setScalar(.8);
  const beacon = H.glow(ctx.gold.clone().multiplyScalar(1.5), .9, .9); craft.add(beacon);
  // pulsars
  const names = (p.pulsars || []).map(x => x.label);
  const where = [[-11, 5, -4], [11, 6, -3], [-9, -5, 5], [10, -5, 4]];
  const ps = where.map((w, i) => { const P = makePulsar(ctx, H, { radius: .35, beamLen: 4.5, beamW: .55, tilt: .9 + i * .15, color: ctx.accent }); P.group.position.set(...w); scene.add(P.group); P.rate = .55 + i * .17; return P; });
  const ord = H.glow(new THREE.Color(1.3, 1.1, .7), 1.6, .8); ord.position.set(-2, 8.5, -9); scene.add(ord);
  const ordL = label('ordinary star · no timing signal', { size: .45, color: '#bdb6a6' }); ordL.position.set(-2, 7.6, -9); if (!hero) scene.add(ordL);
  // signal paths + travelling pulses
  const lines = ps.map((P, i) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([P.group.position.clone(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: ctx.accent, dashSize: .3, gapSize: .25, transparent: true, opacity: .18 })); l.computeLineDistances(); scene.add(l); return l; });
  const packets = ps.map(() => [0, 1, 2].map(() => { const g = H.glow(ctx.accent.clone().multiplyScalar(1.6), .55, 0); scene.add(g); return g; }));
  const plabels = ps.map((P, i) => { const l = label(names[i] || `Pulsar ${i + 1}`, { size: .45, color: '#cfe6ff' }); l.position.copy(P.group.position).add(new THREE.Vector3(0, 1.3, 0)); if (!hero) scene.add(l); return l; });
  // timing constraint planes: each locked pulsar pins you to a slab perpendicular to its direction
  const planes = ps.map(P => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 7, 1, 1), new THREE.ShaderMaterial({ uniforms: { uC: { value: ctx.accent.clone() }, uO: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uC; uniform float uO; varying vec2 vU; void main(){ vec2 g = abs(fract(vU*10.)-.5); float l = smoothstep(.47,.5,max(g.x,g.y)); float r = 1.-smoothstep(.3,.5,length(vU-.5)); float a = (l*.6 + .08) * r * uO; gl_FragColor = vec4(uC*a, a); }' }));
    m.lookAt(P.group.position); scene.add(m); return m;
  });
  const err = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: ctx.gold, wireframe: true, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false }));
  err.scale.setScalar(3.2); scene.add(err);
  const fixL = label(`fix · ${p.accuracy || '±5 km'}`, { size: .5, color: '#f3d99b' }); fixL.position.set(0, -1.4, 0); fixL.material.opacity = 0; if (!hero) scene.add(fixL);
  let locked = hero ? 4 : 0, errT = hero ? .5 : 3.2, roL, roF, cap, btn;
  const FIX = ['unknown', 'somewhere on a plane', 'somewhere on a line', 'a single point', `${p.accuracy || '±5 km'} (NASA NICER, ${p.year || 2018})`];
  const lock = () => {
    if (locked >= ps.length) { locked = 0; errT = 3.2; planes.forEach(m => ctx.tween(m.material.uniforms.uO, { value: 0 }, { duration: .6 })); fixL.material.opacity = 0; btn.innerHTML = 'Lock onto a pulsar'; roL.set(`0 / ${ps.length}`); roF.set(FIX[0]); cap.set('Lost in deep space. No satellites. Lock onto pulsars one by one.'); return; }
    const i = locked++; ctx.tween(planes[i].material.uniforms.uO, { value: 1 }, { duration: 1 });
    errT = [1.9, 1.05, .42, .2][i];
    roL.set(`${locked} / ${ps.length}`); roF.set(FIX[locked]);
    cap.set(locked < ps.length ? `Pulse timing from <b>${plabels[i] && (names[i] || `pulsar ${i + 1}`)}</b> pins the craft to a slab of space. Lock another.` : `Four pulsar clocks agree on one point: position fixed to <b>${p.accuracy || '±5 km'}</b>. By the star they guide themselves (16:16).`);
    if (locked >= ps.length) { btn.innerHTML = 'Reset'; ctx.tween(fixL.material, { opacity: .95 }, { duration: 1 }); ctx.done(); }
  };
  if (!hero) {
    cap = ui.caption('Lost in deep space. No satellites. Each pulsar ticks like an atomic clock: lock onto them one by one.');
    btn = ui.button('Lock onto a pulsar', lock);
    roL = ui.readout('Pulsars locked', `0 / ${ps.length}`); roF = ui.readout('Position', FIX[0]);
  } else planes.forEach(m => (m.material.uniforms.uO.value = .7));
  const tmp = new THREE.Vector3();
  return {
    update(t, dt, rdt) {
      craft.rotation.y = Math.sin(t * .2) * .3 + .6; craft.rotation.x = Math.sin(t * .15) * .1;
      beacon.material.opacity = .6 + .4 * Math.sin(t * 3);
      ps.forEach((P, i) => {
        P.spin.rotation.y += dt * P.rate * Math.PI * 2 * (ctx.reduced ? 0 : 1); P.star.material.uniforms.uT.value = t;
        const on = i < locked; lines[i].material.opacity += ((on ? .7 : .16) - lines[i].material.opacity) * (1 - Math.exp(-rdt * 5));
        packets[i].forEach((g, k) => { const ph = ((t * P.rate * .5) + k / 3) % 1; g.position.lerpVectors(P.group.position, tmp.set(0, 0, 0), ph); g.material.opacity = (on ? 1 : .35) * Math.sin(ph * Math.PI); g.scale.setScalar(on ? .7 : .45); });
        const pl = planes[i]; pl.material.uniforms.uO.value *= 1; pl.rotation.z += dt * .02;
      });
      const s = err.scale.x + (errT - err.scale.x) * (1 - Math.exp(-rdt * 2)); err.scale.setScalar(s); err.rotation.y += dt * .2;
      err.material.opacity = .12 + .15 * Math.min(1, 1 / s);
    },
  };
}

// wall-clock tween (independent of frame rate; gsap's lag smoothing stalls on slow GPUs)
function makeTweener(reduced) {
  const list = new Set();
  const EASE = n => { const m = /power(\d)\.(inOut|in|out)/.exec(n || 'power3.inOut'); if (m) { const p = +m[1] + 1; return m[2] === 'in' ? t => t ** p : m[2] === 'out' ? t => 1 - (1 - t) ** p : t => (t < .5 ? 2 ** (p - 1) * t ** p : 1 - (-2 * t + 2) ** p / 2); }
    if (/back/.test(n)) { const c1 = 2.0, c3 = c1 + 1; return t => 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; } return t => t; };
  return {
    tween(obj, props, o = {}) { return new Promise(res => list.add({ obj, props, from: null, d: reduced ? 0 : (o.duration ?? 1.2), delay: o.delay || 0, e: EASE(o.ease), t: 0, res })); },
    step(dt) {
      for (const w of list) {
        w.t += dt; if (w.t < w.delay) continue;
        if (!w.from) { w.from = {}; for (const k in w.props) w.from[k] = w.obj[k]; }
        const k = w.d ? Math.min(1, (w.t - w.delay) / w.d) : 1, e = w.e(k);
        for (const key in w.props) w.obj[key] = w.from[key] + (w.props[key] - w.from[key]) * e;
        if (k >= 1) { list.delete(w); w.res(); }
      }
    },
  };
}
