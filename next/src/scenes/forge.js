// FORGE — molten metal and heat. params.variant:
//   'melt'  { metal: 'gold'|'silver', melt: 1064.18, max, color, paths: [{ label, value, target? }], unit: '°C' }
//           An ingot in a crucible over a fire. A temperature slider heats it: it glows red → orange → white,
//           then at the lesson's melting point it slumps into a liquid pool. Each verse-count path is a button
//           that drives the fire to that number (target overrides the temperature it heats to).
//   'money' { verse: '18:19', word, quranYear: 610, jiaoziYear: 1000, gap: 400 }
//           Gold and silver coins piled up vs paper notes. Slide the year from the Quran's mention to the
//           first documented paper money; send a note to the city to buy provision (18:19).
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { glowTex, label, rng, fmt, clamp, stars } from './util.js';

const SOFT_FS = `varying vec3 vC; varying float vA;
void main(){ float d = length(gl_PointCoord-.5); float a = smoothstep(.5,.0,d); gl_FragColor = vec4(vC*a, a*vA); }`;

export default function create(ctx) {
  const { THREE, scene, renderer, params: p } = ctx;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env; scene.environmentIntensity = .55;
  scene.add(stars(1200, 160, .55));
  const TW = makeTweener(ctx.reduced); ctx = { ...ctx, tween: TW.tween };
  const inst = (p.variant === 'money' ? money : melt)(ctx) || {};
  // establishing shot: ease in from a wider, higher vantage to the scene's framing (lab only; skipped when reduced)
  if (ctx.mode === 'lab' && !ctx.reduced) { const R = ctx.rig.radius, P = ctx.rig.phi; ctx.rig.radius = R * 1.28; ctx.rig.phi = Math.max(ctx.rig.minPhi ?? .2, P - .16); ctx.tween(ctx.rig, { radius: R, phi: P }, { duration: 2.4, ease: 'power3.out' }); }
  let last = performance.now();
  return {
    update(t, dt) { const now = performance.now(), rdt = Math.min(.5, (now - last) / 1000); last = now; TW.step(rdt); inst.update?.(t, dt, rdt); },
    dispose() {
      inst.dispose?.(); env.dispose(); pmrem.dispose(); scene.environment = null;
      scene.traverse(o => { o.geometry?.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.map?.dispose?.(); x.dispose(); }); });
    },
  };
}

const glowSprite = (THREE, color, s, o = 1) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(s); return m; };

/* ------------------------------------------------------------------ MELT */
function melt(ctx) {
  const { THREE, scene, rig, ui, params: p, mode } = ctx, hero = mode === 'hero';
  const MELT = p.melt ?? 1064.18, TMAX = p.max ?? Math.round(MELT * 1.2 / 50) * 50, ROOM = 20;
  const silver = p.metal === 'silver';
  rig.radius = hero ? 10 : 8.6; rig.phi = hero ? 1.08 : 1.0; rig.theta = .5; rig.autoRotate = hero ? .04 : .02;
  rig.target.set(0, hero ? 1.5 : .25, 0); rig.maxPhi = 1.45;
  scene.add(new THREE.AmbientLight(0x3a3040, .6));
  const key = new THREE.DirectionalLight(0xfff0dd, 1.4); key.position.set(-4, 7, 5); scene.add(key);
  const fireL = new THREE.PointLight(0xff7a2a, 0, 14, 1.5); fireL.position.set(0, -.4, 0); scene.add(fireL);
  const topL = new THREE.PointLight(0xffb060, 0, 8, 1.6); topL.position.set(0, 1.6, 0); scene.add(topL);

  /* hearth + crucible */
  const r = rng(41);
  const stoneG = new THREE.CylinderGeometry(3.6, 3.9, .7, 64, 3);
  { const ps = stoneG.attributes.position; for (let i = 0; i < ps.count; i++) { const y = ps.getY(i); if (y > .3) ps.setY(i, y + (r() - .5) * .05); } stoneG.computeVertexNormals(); }
  const stone = new THREE.Mesh(stoneG, new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: .95, metalness: 0 })); stone.position.y = -1.25; scene.add(stone);
  const prof = [[0, -.42], [1.55, -.42], [1.95, -.25], [2.15, .18], [2.2, .32], [2.05, .32], [1.85, .02], [1.5, -.2], [0, -.2]].map(([x, y]) => new THREE.Vector2(x, y));
  const cruMat = new THREE.MeshStandardMaterial({ color: '#3a302b', roughness: .8, metalness: .05, emissive: new THREE.Color('#ff4a10'), emissiveIntensity: 0 });
  const crucible = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), cruMat); crucible.position.y = -.48; scene.add(crucible);
  // coals ring: faceted charcoal lumps, dark skin with ember cracks + breathing hot spots
  const coalG = new THREE.IcosahedronGeometry(.2, 0);
  { const ps = coalG.attributes.position, h = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < ps.count; i++) { const x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i), k = .72 + h(x, y, z) * .5; ps.setXYZ(i, x * k, y * k, z * k); } coalG.computeVertexNormals(); }
  const CU = { uT: { value: 0 }, uHeat: { value: 0 } };
  const coalMat = new THREE.MeshStandardMaterial({ color: '#17110f', roughness: .92, metalness: 0, flatShading: true });
  coalMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, CU);
    sh.vertexShader = 'varying vec3 vCP; varying float vSeed;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCP = position * 6.5; vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);');
    sh.fragmentShader = `uniform float uT, uHeat; varying vec3 vCP; varying float vSeed;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      ` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 q = vCP + vSeed * 31.;
        float n = vn(q) * .65 + vn(q * 2.3) * .35;
        float crack = 1. - smoothstep(.0, .035, abs(n - .5));
        float spot = smoothstep(.66, .9, vn(q * .55 + vec3(0., uT * .25, uT * .1)));
        float fl = .7 + .3 * sin(uT * 2.3 + vSeed * 40.) * sin(uT * 1.37 + vSeed * 17.);
        float hh = clamp(uHeat, 0., 1.);
        vec3 ember = mix(vec3(.8, .1, .01), vec3(1.35, .4, .07), hh);
        totalEmissiveRadiance += ember * (crack * (.2 + .6 * hh) + spot * .4 * hh) * fl * (.25 + .75 * hh)
                               + vec3(.12, .02, 0.) * spot * (.3 + hh); }`);
  };
  const coals = new THREE.InstancedMesh(coalG, coalMat, 120);
  { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < 120; i++) { const a = r() * 6.283, d = 2.25 + r() * 1.25, s = .75 + r() * .6; e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); m.compose(new THREE.Vector3(Math.cos(a) * d, -.88 + r() * .14, Math.sin(a) * d), q, new THREE.Vector3((.9 + r() * .5) * s, (.55 + r() * .3) * s, (.8 + r() * .5) * s)); coals.setMatrixAt(i, m); } }
  scene.add(coals);

  /* ingot: tapered segmented box that can slump into a pool */
  const W = 2.1, Hh = .56, D = 1.05, floorY = -.62;
  const g = new THREE.BoxGeometry(W, Hh, D, 28, 8, 14), pos = g.attributes.position, n = pos.count;
  const A = new Float32Array(n * 3), B = new Float32Array(n * 3), delay = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = (y + Hh / 2) / Hh, taper = 1 - .16 * k; x *= taper; z *= taper;
    A.set([x, y + floorY + Hh / 2, z], i * 3);
    // puddle: square → disc, flattened, domed
    const u = x / (W / 2), v = z / (D / 2), du = u * Math.sqrt(Math.max(0, 1 - v * v / 2)), dv = v * Math.sqrt(Math.max(0, 1 - u * u / 2));
    const R = 1.62, px = du * R, pz = dv * R * .98, rr = Math.min(1, Math.hypot(du, dv));
    B.set([px, floorY + .03 + k * (.2 * (1 - rr * rr)) + (1 - k) * .0, pz], i * 3);
    delay[i] = (1 - k) * .45 + (1 - Math.min(1, Math.hypot(u, v) / 1.4)) * .25;
  }
  const metalCol = new THREE.Color(p.color || (silver ? '#e3e6ec' : '#ffc451'));
  const ingotMat = new THREE.MeshStandardMaterial({ color: metalCol, metalness: 1, roughness: .28, emissive: new THREE.Color(0), emissiveIntensity: 1, envMapIntensity: 1.2 });
  // molten skin: slow advected noise darkens/brightens the emissive (cooler crust streaks drift over the hot pool),
  // plus a fresnel sheen at grazing angles. Fades in with the melt so the solid ingot stays clean.
  const MU = { uT: { value: 0 }, uMelt: { value: 0 } };
  ingotMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, MU);
    sh.vertexShader = 'varying vec3 vOP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position;');
    sh.fragmentShader = `uniform float uT, uMelt; varying vec3 vOP;
      float mh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mh(i), mh(i + vec2(1, 0)), f.x), mix(mh(i + vec2(0, 1)), mh(i + vec2(1, 1)), f.x), f.y); }
      float mfbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * mn(p); p = p * 2.05 + 7.1; a *= .5; } return s; }
      ` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uMelt > .001) {
        vec2 p = vOP.xz * 2.4; float r = length(vOP.xz);
        vec2 sw = vec2(-vOP.z, vOP.x) * .12 * uT;
        float w = mfbm(p + sw + vec2(uT * .07, -uT * .05));
        float f = mfbm(p * 1.6 + 2.2 * vec2(w, -w) - sw * .6);
        float crust = smoothstep(.42, .72, f);
        float vein = 1. - smoothstep(.0, .07, abs(f - .5));
        vec3 base = totalEmissiveRadiance;
        totalEmissiveRadiance = mix(base, base * (1.12 - .55 * crust) + base * vein * .35, uMelt);
        float fres = pow(1. - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0., 1.), 3.);
        totalEmissiveRadiance += vec3(1., .78, .5) * fres * .3 * uMelt;
      }`);
  };
  const ingot = new THREE.Mesh(g, ingotMat); scene.add(ingot);
  const heatGlow = glowSprite(THREE, new THREE.Color('#ff7a2a'), 6, 0); heatGlow.position.y = 0; scene.add(heatGlow);

  /* flames + embers */
  const FN = hero ? 1600 : 1900, fs = new Float32Array(FN * 3), fa = new Float32Array(FN), fsp = new Float32Array(FN);
  for (let i = 0; i < FN; i++) { const a = r() * 6.283, d = 2.3 + r() * 1.2; fs.set([Math.cos(a) * d, 0, Math.sin(a) * d], i * 3); fa[i] = r(); fsp[i] = .5 + r() * .8; }
  const FU = { uHeat: { value: 0 }, uT: { value: 0 }, uPR: { value: 1 } };
  const flames = new THREE.Points((() => { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(fs, 3)); bg.setAttribute('aS', new THREE.BufferAttribute(fa, 1)); bg.setAttribute('aSp', new THREE.BufferAttribute(fsp, 1)); return bg; })(),
    new THREE.ShaderMaterial({ uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `
      attribute float aS, aSp; uniform float uHeat, uT, uPR; varying vec3 vC; varying float vA;
      void main(){ float k = fract(aS * 7.3 + uT * aSp * (.5 + uHeat)); float hgt = (.45 + 1.25 * uHeat) * k;
        vec3 p = position; float pull = mix(1., .9, k); p.xz *= pull; p.y = -.95 + hgt; p.x += sin(uT*3. + aS*30. + k*6.)*.12*k; p.z += cos(uT*2.6 + aS*21.)*.12*k;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        vC = mix(vec3(1.6, .95, .35), vec3(1.2, .22, .03), smoothstep(.0, .6, k)) * (.18 + .4 * min(uHeat, 1.1));
        vA = (1. - k) * smoothstep(0., .08, k) * clamp(uHeat * 1.4, 0., 1.) * .42;
        gl_PointSize = (6. - 4. * k) * (.6 + .6 * uHeat) * uPR * 22. / -mv.z; }`, fragmentShader: SOFT_FS }));
  flames.frustumCulled = false; scene.add(flames);
  const EN = 260, es = new Float32Array(EN * 3), ea = new Float32Array(EN);
  for (let i = 0; i < EN; i++) { const a = r() * 6.283, d = r() * 2.6; es.set([Math.cos(a) * d, 0, Math.sin(a) * d], i * 3); ea[i] = r(); }
  const embers = new THREE.Points((() => { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(es, 3)); bg.setAttribute('aS', new THREE.BufferAttribute(ea, 1)); return bg; })(),
    new THREE.ShaderMaterial({ uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `
      attribute float aS; uniform float uHeat, uT, uPR; varying vec3 vC; varying float vA;
      void main(){ float k = fract(aS * 3.1 + uT * (.08 + aS * .07)); vec3 p = position; p.y = -.6 + k * 6.; p.x += sin(uT + aS * 40.) * k; p.z += cos(uT * .8 + aS * 20.) * k;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vC = vec3(1.5, .62, .2); vA = (1. - k) * min(uHeat, 1.) * .8 * (.5 + .5 * sin(uT * 8. + aS * 50.));
        gl_PointSize = 2.2 * uPR * 24. / -mv.z; }`, fragmentShader: SOFT_FS }));
  embers.frustumCulled = false; scene.add(embers);

  /* labels */
  const mpL = label(`melting point · ${fmt(MELT, 2)} °C`, { size: .42, color: '#fff2d6', bg: 'rgba(10,8,8,.55)' }); mpL.position.set(0, 1.55, 0); mpL.material.opacity = 0; if (!hero) scene.add(mpL);

  /* temperature → look */
  const cDark = new THREE.Color('#5a0800'), cRed = new THREE.Color('#ff3300'), cOr = new THREE.Color('#ff8a1e'), cYel = new THREE.Color('#ffd27a'), eC = new THREE.Color();
  let T = hero ? ROOM : ROOM, TT = T, m = 0, shownT = -1, liquid = false, camK = 0;
  let roT, roS, cap, slider;
  const glowK = x => clamp((x - 420) / (MELT - 420), 0, 1.25);
  const state = () => (m > .98 ? 'liquid' : m > .02 ? 'melting…' : T >= MELT ? 'melting…' : T > 480 ? 'solid · glowing' : 'solid');
  const paths = p.paths || [];
  if (!hero) {
    cap = ui.caption(`${silver ? 'Silver' : 'Gold'} in a crucible. Turn up the fire, or follow a verse-count path to its number.`);
    slider = ui.slider('Fire', { min: ROOM, max: TMAX, step: .01, value: ROOM, format: v => `${fmt(v, v % 1 ? 2 : 0)} °C` }, v => { TT = v; });
    paths.forEach(pa => ui.button(`${pa.label} · ${fmt(pa.value)}`, () => {
      const to = pa.target ?? pa.value, o = { v: TT };
      ctx.tween(o, { v: to }, { duration: 2.2, ease: 'power2.inOut' }).then(() => { cap.set(pa.caption || `<b>${fmt(pa.value)}</b> verses. ${to >= MELT ? 'It melts.' : `Still solid: ${fmt(MELT - to, 2)}° short of ${fmt(MELT, 2)} °C.`}`); if (to >= MELT) ctx.done(); });
      const tick = () => { TT = o.v; slider.set(o.v); if (Math.abs(o.v - to) > .001) requestAnimationFrame(tick); }; tick();
    }));
    roT = ui.readout('Temperature', `${ROOM} °C`); roS = ui.readout('State', 'solid');
  }
  if (ctx.reduced) { T = TT = MELT + 40; m = 1; }
  let heroT = 0;
  const lerpAttr = (k, t) => {
    for (let i = 0; i < n; i++) {
      const kk = clamp((k * 1.7 - delay[i]), 0, 1), e = kk * kk * (3 - 2 * kk);
      const i3 = i * 3; let y = A[i3 + 1] + (B[i3 + 1] - A[i3 + 1]) * e;
      const x = A[i3] + (B[i3] - A[i3]) * e, z = A[i3 + 2] + (B[i3 + 2] - A[i3 + 2]) * e;
      if (e > .5 && y > floorY + .08) y += Math.sin(x * 4 + t * 2.2) * Math.cos(z * 5 - t * 1.7) * .018 * e;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true; g.computeVertexNormals();
  };
  return {
    update(t, dt, rdt) {
      if (hero && !ctx.reduced) { heroT += rdt; TT = Math.min(MELT + 60, ROOM + heroT * 260); }
      T += (TT - T) * (1 - Math.exp(-rdt * 5));
      const tgtM = T >= MELT - 1e-6 ? 1 : 0;
      m += clamp(tgtM - m, -rdt * .5, rdt * .38);
      if (m > 0 || ingot.userData.dirty) { lerpAttr(m, t); ingot.userData.dirty = m > 0; }
      const gk = glowK(T);
      if (gk < .33) eC.copy(cDark).lerp(cRed, gk / .33); else if (gk < .75) eC.copy(cRed).lerp(cOr, (gk - .33) / .42); else eC.copy(cOr).lerp(cYel, clamp((gk - .75) / .45, 0, .7));
      ingotMat.emissive.copy(eC); ingotMat.emissiveIntensity = gk <= 0 ? 0 : Math.pow(Math.min(gk, 1.05), 1.6) * (.55 - m * .12);
      MU.uT.value = t; MU.uMelt.value = m;
      ingotMat.roughness = .28 - m * .2; ingotMat.color.copy(metalCol).multiplyScalar(1 - Math.min(.55, gk * .5));
      const heat = clamp((T - ROOM) / (MELT - ROOM), 0, 1.2);
      FU.uHeat.value = heat; FU.uT.value = t; FU.uPR.value = ctx.renderer.getPixelRatio();
      fireL.intensity = Math.min(1, heat) * 16; topL.intensity = Math.pow(Math.min(gk, 1.05), 2) * 3.2;
      cruMat.emissiveIntensity = Math.min(1, heat) * .14; CU.uT.value = t; CU.uHeat.value = Math.min(1, heat);
      heatGlow.material.opacity = Math.pow(Math.min(gk, 1.05), 2) * .14; heatGlow.scale.setScalar(4 + gk * 1.5);
      if (!hero) {
        mpL.material.opacity += ((m > .6 ? .95 : 0) - mpL.material.opacity) * (1 - Math.exp(-rdt * 4));
        const tv = Math.round(T * 100) / 100; if (tv !== shownT) { shownT = tv; roT?.set(`${fmt(tv, Math.abs(tv - Math.round(tv)) > .004 ? 2 : 0)} °C`); }
        roS?.set(state());
        if (m > .98 && !liquid) { liquid = true; cap?.set(`<b>${fmt(MELT, 2)} °C</b>: the ${silver ? 'silver' : 'gold'} gives way and pools into liquid.`); ctx.done(); }
        if (m < .02) liquid = false;
        // camera: drift down into the crucible as it slumps, ease back out when it re-solidifies
        const want = m > .15 ? 1 : 0;
        if (want !== camK) { camK = want; ctx.tween(rig, want ? { radius: 7.3, phi: .8 } : { radius: 8.6, phi: 1.0 }, { duration: 2.6, ease: 'power2.inOut' }); ctx.tween(rig.target, { y: want ? -.15 : .25 }, { duration: 2.6, ease: 'power2.inOut' }); }
      }
    },
  };
}

/* ------------------------------------------------------------------ PAPER MONEY */
function money(ctx) {
  const { THREE, scene, rig, ui, params: p, mode } = ctx, hero = mode === 'hero';
  const Y0 = p.quranYear ?? 610, Y1 = p.jiaoziYear ?? 1000, GAP = p.gap ?? 400;
  rig.radius = hero ? 13 : 11.5; rig.phi = 1.05; rig.theta = -.25; rig.autoRotate = hero ? .035 : .015; rig.maxPhi = 1.4;
  rig.target.set(0, hero ? 1.6 : .4, 0);
  scene.add(new THREE.AmbientLight(0x404050, .7));
  const key = new THREE.SpotLight(0xffe6c0, 120, 30, .6, .6, 1.6); key.position.set(-3, 9, 5); scene.add(key);
  const fill = new THREE.DirectionalLight(0x8aa0ff, .6); fill.position.set(6, 3, -4); scene.add(fill);
  const r = rng(77);
  // floor: dark cloth with a soft pool of light
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vU; void main(){ float d = length(vU-.5)*2.; vec3 c = mix(vec3(.11,.09,.08), vec3(.02,.02,.03), smoothstep(0.,1.,d)); gl_FragColor = vec4(c, 1.-smoothstep(.75,1.,d)); }' }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.02; scene.add(floor);

  /* coins */
  const coinTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.stroke();
    g.lineWidth = 2; g.strokeStyle = '#8a8a8a'; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.stroke();
    for (let i = 0; i < 36; i++) { const a = i / 36 * 6.283; g.fillStyle = '#ececec'; g.beginPath(); g.arc(64 + Math.cos(a) * 51, 64 + Math.sin(a) * 51, 1.6, 0, 7); g.fill(); }
    g.fillStyle = '#e6e6e6'; for (let i = 0; i < 4; i++) g.fillRect(36, 44 + i * 11, 56, 4);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const coinG = new THREE.CylinderGeometry(.42, .42, .075, 40);
  const coinSide = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .3 });
  const coinFace = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .32, map: coinTex });
  const COINS = 90, coins = new THREE.InstancedMesh(coinG, [coinSide, coinFace, coinFace], COINS);
  const gold = new THREE.Color('#ffc451'), silv = new THREE.Color('#dfe3ea'), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Vv = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
  let ci = 0;
  const stacks = [[-3.4, .2, 16, gold], [-2.5, -.7, 12, silv], [-2.3, .8, 19, gold], [-3.6, -1.1, 9, silv], [-1.6, 0, 7, gold]];
  for (const [x, z, h, col] of stacks) for (let k = 0; k < h; k++) { E.set((r() - .5) * .05, r() * 6, (r() - .5) * .05); Q.setFromEuler(E); M.compose(Vv.set(x + (r() - .5) * .05, .04 + k * .078, z + (r() - .5) * .05), Q, S1); coins.setMatrixAt(ci, M); coins.setColorAt(ci++, col); }
  while (ci < COINS) { const a = r() * 6.283, d = .4 + r() * 1.4; E.set((r() - .5) * .5, r() * 6, (r() - .5) * .5); Q.setFromEuler(E); M.compose(Vv.set(-2.7 + Math.cos(a) * d, .04 + r() * .06, Math.sin(a) * d), Q, S1); coins.setMatrixAt(ci, M); coins.setColorAt(ci++, r() < .55 ? gold : silv); }
  scene.add(coins);

  /* paper notes */
  const noteTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#d9c9a3'; g.fillRect(0, 0, 256, 128); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(90,60,30,${r() * .08})`; g.fillRect(r() * 256, r() * 128, 2, 2); }
    g.strokeStyle = '#5b3a1e'; g.lineWidth = 4; g.strokeRect(8, 8, 240, 112); g.lineWidth = 1.5; g.strokeRect(16, 16, 224, 96);
    for (let i = 0; i < 20; i++) { g.beginPath(); g.arc(16 + i * 11.8, 16, 3, 0, 7); g.stroke(); g.beginPath(); g.arc(16 + i * 11.8, 112, 3, 0, 7); g.stroke(); }
    g.fillStyle = '#9b2a1e'; g.fillRect(176, 36, 46, 46); g.fillStyle = '#d9c9a3'; g.fillRect(183, 43, 32, 32); g.fillStyle = '#9b2a1e'; g.fillRect(190, 50, 18, 18);
    g.fillStyle = '#4a2e18'; for (let col = 0; col < 6; col++) for (let k = 0; k < 6; k++) g.fillRect(34 + col * 22, 30 + k * 12, 12, 5);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
  const noteG = new THREE.PlaneGeometry(1.5, .75, 8, 1);
  { const ps = noteG.attributes.position; for (let i = 0; i < ps.count; i++) ps.setZ(i, Math.sin(ps.getX(i) * 2) * .03); noteG.computeVertexNormals(); }
  const noteMat = new THREE.MeshStandardMaterial({ map: noteTex, roughness: .85, side: THREE.DoubleSide, emissive: new THREE.Color('#ffcf8a'), emissiveMap: noteTex, emissiveIntensity: .05 });
  const NOTES = 70, notes = new THREE.InstancedMesh(noteG, noteMat, NOTES); notes.frustumCulled = false; scene.add(notes);
  const pile = []; for (let k = 0; k < 14; k++) pile.push({ x: 2.4 + (r() - .5) * .12, y: .02 + k * .018, z: .1 + (r() - .5) * .12, ry: (r() - .5) * .3 });
  // the single note of 18:19, glowing
  const hero1 = new THREE.Mesh(noteG, noteMat.clone()); hero1.material.emissiveIntensity = .4; scene.add(hero1);
  const halo = glowSprite(THREE, ctx.gold.clone(), 2.6, .5); hero1.add(halo);
  const tagQ = label(`${p.verse || '18:19'} · ${Y0} CE · وَرِق`, { size: .42, color: '#f3d99b', bg: 'rgba(8,8,10,.55)', font: '500 44px Amiri, Inter, sans-serif' });
  const tagJ = label(`Jiaozi · ~${Y1} CE`, { size: .42, color: '#ffd0c0', bg: 'rgba(8,8,10,.55)' });
  const tagC = label('gold & silver coins', { size: .4, color: '#e9dfc9' }); tagC.position.set(-2.8, 2.1, 0);
  if (!hero) scene.add(tagQ, tagJ, tagC);

  /* the city (18:19: "send one of you to the city") */
  const city = new THREE.Group(); city.position.set(1.2, 0, -5.2); scene.add(city);
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: .9 }), 22);
  const wins = []; let hi = 0;
  for (let i = 0; i < 22; i++) { const w = .5 + r() * .6, h = .5 + r() * 1.3, x = (r() - .5) * 4.4, z = (r() - .5) * 1.6; M.compose(Vv.set(x, h / 2, z), Q.identity(), new THREE.Vector3(w, h, w)); houses.setMatrixAt(hi++, M); if (r() < .7) wins.push([x, h * .6, z + w / 2 + .01]); }
  city.add(houses);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.6, 24, 12, 0, 6.283, 0, 1.57), new THREE.MeshStandardMaterial({ color: '#8a7656', roughness: .7 })); dome.position.set(.2, 1.4, 0); city.add(dome);
  const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, 1.4, 24), new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: .9 })); domeBase.position.set(.2, .7, 0); city.add(domeBase);
  wins.forEach(([x, y, z]) => { const s = glowSprite(THREE, new THREE.Color('#ffb35a'), .35, .8); s.position.set(x, y, z); city.add(s); });
  const cityL = label('the city', { size: .42, color: '#e9dfc9' }); cityL.position.set(-1.9, 2.3, 0); if (!hero) city.add(cityL);

  /* circulation loop for notes (paper money moves; coins sit) */
  const loop = new THREE.CatmullRomCurve3([[2.4, .3, .1], [3.6, 1.6, -1.8], [2.6, 2.4, -4.6], [0, 2.2, -5.2], [-.8, 1.8, -3.2], [.6, 1.2, -.6]].map(v => new THREE.Vector3(...v)), true);
  const flying = []; for (let i = 0; i < NOTES - pile.length; i++) flying.push({ s: r(), sp: .035 + r() * .03, w: r() * 6.283 });
  const errand = new THREE.CatmullRomCurve3([[2.4, .35, .1], [2.8, 2.8, -1.6], [1.4, 1.6, -4.4], [1.2, .6, -4.6]].map(v => new THREE.Vector3(...v)));
  const bread = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 10), new THREE.MeshStandardMaterial({ color: '#d79a4a', roughness: .8, emissive: '#5a2a00', emissiveIntensity: .4 })); bread.scale.set(1.4, .8, 1); bread.visible = false; scene.add(bread);
  let year = hero ? Y1 : Y0, yearT = year, sent = { k: -1 }, roY, roG, cap;
  const adoption = () => clamp((year - Y0) / (Y1 - Y0), 0, 1);
  if (!hero) {
    cap = ui.caption(`<b>${p.verse || '18:19'}</b>: "Send one of you to the city with this <b>paper money</b> of yours." In ${Y0} CE the world paid in gold and silver coins.`);
    ui.slider('Year', { min: Y0, max: Y1 + 60, step: 1, value: Y0, format: v => `${v} CE` }, v => {
      yearT = v; roG.set(v < Y1 ? `${Y1 - v} years to go` : 'documented: Jiaozi, Song China');
      if (v >= Y1 && year < Y1) { cap.set(`<b>~${Y1} CE</b>: the Jiaozi, the first documented paper currency, appears in Song-dynasty China, about <b>${GAP} years</b> after the verse.`); ctx.done(); }
    });
    ui.button('Send him to the city', () => {
      if (sent.k >= 0) return; sent.k = 0; bread.visible = false;
      cap.set(`"…let him see which food is most suitable and bring you provision from it." Paper money, spoken of as ordinary in ${Y0} CE.`);
      ctx.tween(sent, { k: 1 }, { duration: 2.6, ease: 'power1.inOut' }).then(() => { bread.visible = true; bread.position.copy(errand.getPointAt(1)); return ctx.tween(sent, { k: 2 }, { duration: 2.6, ease: 'power1.inOut' }); }).then(() => { sent.k = -1; ctx.done(); });
    });
    roY = ui.readout('Paper money elsewhere', `none for ${GAP} years`); roG = ui.readout('First documented', `${Y1 - Y0} years to go`);
    roY.set('not yet invented');
  }
  const tmp = new THREE.Vector3(), tg = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    update(t, dt, rdt) {
      year += (yearT - year) * (1 - Math.exp(-rdt * 4));
      if (!hero) roY?.set(year >= Y1 - .5 ? 'Jiaozi · China' : 'not yet invented');
      const ad = hero ? 1 : adoption();
      let k = 0;
      for (const n of pile) { E.set(-Math.PI / 2, 0, n.ry); Q.setFromEuler(E); M.compose(Vv.set(n.x, n.y, n.z), Q, S1); notes.setMatrixAt(k++, M); }
      const live = Math.round(flying.length * ad);
      flying.forEach((f, i) => {
        if (i >= live) { M.makeScale(0, 0, 0); notes.setMatrixAt(k++, M); return; }
        f.s = (f.s + rdt * f.sp) % 1; loop.getPointAt(f.s, tmp); loop.getTangentAt(f.s, tg);
        tmp.y += Math.sin(t * 2 + f.w) * .12;
        E.set(Math.sin(t * 1.3 + f.w) * .6, Math.atan2(tg.x, tg.z) + Math.PI / 2, Math.sin(t * 1.7 + f.w) * .4); Q.setFromEuler(E);
        M.compose(tmp, Q, Vv.setScalar(.55)); notes.setMatrixAt(k++, M);
      });
      notes.instanceMatrix.needsUpdate = true;
      // the verse's note: hovers above the pile, or runs the errand
      if (sent.k >= 0) { const s = sent.k <= 1 ? sent.k : 2 - sent.k; errand.getPointAt(clamp(s, 0, 1), hero1.position); hero1.rotation.set(-.3, t * 2, 0); if (sent.k > 1) { bread.position.copy(hero1.position).add(tmp.set(0, -.35, 0)); } }
      else { hero1.position.set(2.4, 1.15 + Math.sin(t * 1.2) * .12, .1); hero1.rotation.set(-.35, Math.sin(t * .5) * .3 - .2, 0); if (bread.visible) bread.position.set(1.7, .14, .9); }
      halo.material.opacity = .4 + .15 * Math.sin(t * 2);
      tagQ.position.copy(hero1.position).add(tmp.set(0, .75, 0));
      tagJ.position.copy(loop.getPointAt(.42)).add(tmp.set(0, .7, 0)); tagJ.material.opacity = clamp((year - (Y1 - 30)) / 30, 0, 1);
    },
  };
}

// wall-clock tween (independent of frame rate; gsap's lag smoothing stalls on slow GPUs)
function makeTweener(reduced) {
  const list = new Set();
  const EASE = n => { const m = /power(\d)\.(inOut|in|out)/.exec(n || 'power3.inOut'); if (m) { const p = +m[1] + 1; return m[2] === 'in' ? t => t ** p : m[2] === 'out' ? t => 1 - (1 - t) ** p : t => (t < .5 ? 2 ** (p - 1) * t ** p : 1 - (-2 * t + 2) ** p / 2); }
    if (/back/.test(n)) { const c1 = 2.0, c3 = c1 + 1; return t => 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; } return t => t; };
  return {
    tween(obj, props, o = {}) { for (const w of list) if (w.obj === obj && Object.keys(props).some(k => k in w.props)) { list.delete(w); w.res(); } return new Promise(res => list.add({ obj, props, from: null, d: reduced ? 0 : (o.duration ?? 1.2), delay: o.delay || 0, e: EASE(o.ease), t: 0, res })); },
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
