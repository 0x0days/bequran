// EARTH-INTERIOR — cutaway Earth and mountains. Four sub-variants share lighting, shaders and look:
//   roots    : a mountain block in cross-section. A scan plane sweeps down and reveals the deep "peg"
//              root under each peak, at the lesson's true height : depth ratio.
//   internal : a globe with a notch cut down to a buried boundary; a seismic scan lights up the ridged
//              mountains on it, then a side-by-side profile compares them with Everest.
//   plates   : three lithosphere plates riding a convecting mantle; a time slider drifts the mountains,
//              while clouds drift overhead ("moving like clouds").
//   core     : full cutaway globe to the glowing iron core; a supernova + meteor deliver iron from the sky;
//              a depth probe descends to the solid core.
// params:
//   variant: 'roots' | 'internal' | 'plates' | 'core'
//   roots:    { height, depth, unit, heightLabel, depthLabel, color }    e.g. 8.8 / 250 km
//   internal: { everest, peak, depth, unit, everestLabel, peakLabel }     e.g. 5.5 / 40 / 410 mi
//   plates:   { speed, unit, plates, maxMyr }                             e.g. 100 mm/yr, '7–8', 10
//   core:     { depth, unit, atomic, isotope, verses, ref }               e.g. 5100 km, 26, 57, 5100, '57:25'
//   caption:  optional intro caption (lab)
import { stars, glowTex, label, fbm3, rng, fmt, clamp } from './util.js';

const NOISE_GLSL = `
float h1(float n){ return fract(sin(n)*43758.5453); }
float vn(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x), mix(h2(i+vec2(0.,1.)),h2(i+vec2(1.,1.)),f.x), f.y); }
`;

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode } = ctx;
  const hero = mode === 'hero', lab = !hero;
  const variant = p.variant || 'roots';
  const updaters = [];
  const acc = ctx.accent.clone(), gold = ctx.gold.clone();

  scene.add(stars(hero ? 2400 : 1800, 160, 0.6));
  const key = new THREE.DirectionalLight(0xfff0dc, hero ? 1.7 : 2.1); key.position.set(6, 8, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0x6f8cff, 0.55); fill.position.set(-7, 2, -5); scene.add(fill);
  scene.add(new THREE.AmbientLight(0x3c4454, 0.7));

  const ease = (cur, to, k, dt) => cur + (to - cur) * (1 - Math.pow(1 - k, dt * 60));
  // camera shake: a decaying offset on the orbit target, removed again before the scene's own updaters run
  const shakeOff = new THREE.Vector3(); let shakeAmp = 0;
  const shake = a => { if (!ctx.reduced) shakeAmp = Math.max(shakeAmp, a); };
  // sparks: short-lived additive particles with drag + gravity (wall clock)
  const NSP = 420, spP = new Float32Array(NSP * 3), spV = new Float32Array(NSP * 3), spL = new Float32Array(NSP), spC = new Float32Array(NSP * 3);
  const spG = new THREE.BufferGeometry(); spG.setAttribute('position', new THREE.BufferAttribute(spP, 3)); spG.setAttribute('color', new THREE.BufferAttribute(spC, 3));
  const sparks = new THREE.Points(spG, new THREE.PointsMaterial({ size: .09, map: glowTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false; scene.add(sparks); let spI = 0;
  const spark = (pos, vel, life = 1) => { if (ctx.reduced) return; const i = spI++ % NSP; spP.set([pos.x, pos.y, pos.z], i * 3); spV.set([vel.x, vel.y, vel.z], i * 3); spL[i] = life; };
  const sparkCol = new THREE.Color('#ffb060');
  const stepSparks = (dt, g = 2.2) => {
    for (let i = 0; i < NSP; i++) { const j = i * 3; if (spL[i] <= 0) { spC[j] = spC[j + 1] = spC[j + 2] = 0; continue; }
      spL[i] -= dt; const d = Math.pow(.25, dt); spV[j] *= d; spV[j + 1] = spV[j + 1] * d - g * dt; spV[j + 2] *= d;
      spP[j] += spV[j] * dt; spP[j + 1] += spV[j + 1] * dt; spP[j + 2] += spV[j + 2] * dt;
      const k = Math.max(0, Math.min(1, spL[i])) ; spC[j] = sparkCol.r * k * 1.4; spC[j + 1] = sparkCol.g * k * k * 1.3; spC[j + 2] = sparkCol.b * k * k * k; }
    spG.attributes.position.needsUpdate = true; spG.attributes.color.needsUpdate = true;
  };
  const rv = new THREE.Vector3(), rp = new THREE.Vector3();

  if (variant === 'internal' || variant === 'core') { key.position.set(-7, 7, -4); fill.position.set(6, 1, 5); }

  /* =====================================================================================
     Shared: mountain block (terrain top + perimeter walls with depth-strata shader)
     ===================================================================================== */
  const wallUniforms = () => ({ uScan: { value: 0 }, uFade: { value: 1 }, uCrust: { value: 1.2 }, uBottom: { value: -6 }, uAcc: { value: acc }, uTop: { value: 0.5 } });
  const wallMaterial = (u, transparent) => new THREE.ShaderMaterial({
    uniforms: u, transparent, depthWrite: !transparent, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vW; varying vec3 vN; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: NOISE_GLSL + `
      uniform float uScan, uFade, uCrust, uBottom, uTop; uniform vec3 uAcc; varying vec3 vW; varying vec3 vN;
      void main(){
        float y = vW.y; vec3 c; float g = n2(vW.xz*2.5 + y*3.)*.6 + n2(vW.xz*9. + y*11.)*.4;
        if (y > 0.) { c = mix(vec3(.25,.22,.19), vec3(.42,.38,.33), g); c = mix(c, vec3(.85,.88,.9), smoothstep(uTop*.62, uTop*.85, y)); }
        else if (y > -uCrust) { float b = .5+.5*sin(y*34. + g*4.); c = mix(vec3(.17,.13,.1), vec3(.29,.22,.16), b*.7+g*.3); }
        else { float k = clamp((y+uCrust)/(uBottom+uCrust), 0., 1.); c = mix(vec3(.2,.06,.035), vec3(.46,.13,.04), k) * (.75+.4*g); }
        float lam = .5 + .5*max(dot(normalize(vN), normalize(vec3(.45,.75,.6))), 0.) ;
        if (abs(vN.y) < .5) lam = .55 + .45*max(dot(normalize(vN), normalize(vec3(.6,.2,.8))), 0.);
        c *= lam;
        float revealed = step(-uScan, y);
        float a = y > 0. ? 1. : mix(1., uFade, revealed);
        float line = exp(-pow((y + uScan)/.035, 2.)) * step(.001, uScan);
        c += uAcc * line * 1.8;
        a = max(a, line);
        gl_FragColor = vec4(c, a);
      }`,
  });

  // W x D block, terrain on top from hfn(x,z) (world units), walls down to `bottom`
  function block({ W, D, sx, sz, bottom, hfn, maxH, transparent = false, x0 = 0 }) {
    const group = new THREE.Group();
    const tg = new THREE.PlaneGeometry(W, D, sx, sz); tg.rotateX(-Math.PI / 2);
    const tp = tg.attributes.position, tc = new Float32Array(tp.count * 3); tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    const top = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 }));
    group.add(top);
    // perimeter loop (front, right, back, left)
    const per = [];
    for (let i = 0; i <= sx; i++) per.push([-W / 2 + W * i / sx, D / 2]);
    for (let i = 1; i <= sz; i++) per.push([W / 2, D / 2 - D * i / sz]);
    for (let i = 1; i <= sx; i++) per.push([W / 2 - W * i / sx, -D / 2]);
    for (let i = 1; i <= sz; i++) per.push([-W / 2, -D / 2 + D * i / sz]);
    const n = per.length, wp = new Float32Array(n * 2 * 3), idx = [];
    for (let k = 0; k < n - 1; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, c, b, d); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setIndex(idx);
    const u = wallUniforms(); u.uBottom.value = bottom; u.uTop.value = maxH;
    const walls = new THREE.Mesh(wg, wallMaterial(u, transparent)); walls.renderOrder = 2; group.add(walls);
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2).translate(0, bottom, 0), walls.material); group.add(cap);
    const col = new THREE.Color(), low = new THREE.Color('#4d4536'), mid = new THREE.Color('#6e6252'), rock = new THREE.Color('#857766'), snow = new THREE.Color('#eef2f5');
    function refresh(off = 0) {
      for (let i = 0; i < tp.count; i++) {
        const x = tp.getX(i), z = tp.getZ(i), h = hfn(x + x0, z, off); tp.setY(i, h);
        const k = h / maxH;
        if (k < .35) col.copy(low).lerp(mid, k / .35); else if (k < .7) col.copy(mid).lerp(rock, (k - .35) / .35); else col.copy(rock).lerp(snow, Math.min(1, (k - .7) / .15));
        tc[i * 3] = col.r; tc[i * 3 + 1] = col.g; tc[i * 3 + 2] = col.b;
      }
      tp.needsUpdate = true; tg.attributes.color.needsUpdate = true; tg.computeVertexNormals();
      for (let k = 0; k < n; k++) { const [x, z] = per[k], h = hfn(x + x0, z, off); wp.set([x, h, z, x, bottom, z], k * 6); }
      wg.attributes.position.needsUpdate = true; wg.computeVertexNormals(); wg.computeBoundingSphere();
    }
    refresh();
    return { group, refresh, uniforms: u, top };
  }

  /* =====================================================================================
     Shared: cutaway globe (wedge removed down to `cut` radius fraction)
     ===================================================================================== */
  const R = 3, EARTH_KM = 6371, EARTH_MI = 3959;
  function cutaway({ cut = 0, b = 0.896, ridge = 0, core = 1 }) {
    const group = new THREE.Group();
    const PH = Math.PI * 1.5; // kept arc; wedge = [1.5π, 2π] faces x<0, z<0
    const sg = new THREE.SphereGeometry(R, 160, 96, 0, PH); const sp = sg.attributes.position;
    const col = new Float32Array(sp.count * 3), v = new THREE.Vector3(), c = new THREE.Color();
    const deep = new THREE.Color('#0a2c4d'), shallow = new THREE.Color('#13679a'), land = new THREE.Color('#5d6b3e'), dry = new THREE.Color('#9a8460'), ice = new THREE.Color('#e8eef2');
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i).normalize();
      const e = fbm3(v.x * 1.7 + 7, v.y * 1.7, v.z * 1.7 - 3, 5) + .1 * fbm3(v.x * 6, v.y * 6, v.z * 6, 3);
      if (e < .02) c.copy(deep).lerp(shallow, clamp(1 + (e - .02) * 5, 0, 1)); else c.copy(land).lerp(dry, clamp((e - .02) * 5, 0, 1));
      if (Math.abs(v.y) > .88) c.lerp(ice, .8);
      col.set([c.r, c.g, c.b], i * 3);
      const k = R * (1 + Math.max(0, e - .02) * .04); sp.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3)); sg.computeVertexNormals();
    group.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: .05, side: THREE.DoubleSide })));
    const u = { uR: { value: R }, uT: { value: 0 }, uScan: { value: -1 }, uRev: { value: 0 }, uCore: { value: core }, uShade: { value: 1 }, uAcc: { value: acc }, uB: { value: b }, uRidge: { value: ridge } };
    const faceMat = shade => new THREE.ShaderMaterial({
      uniforms: { ...u, uShade: { value: shade } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: NOISE_GLSL + `
        uniform float uR,uT,uScan,uRev,uCore,uShade,uB,uRidge; uniform vec3 uAcc; varying vec2 vP;
        void main(){
          float r = length(vP)/uR, a = atan(vP.y, vP.x);
          float g = n2(vP*9.)*.6 + n2(vP*31.)*.4;
          float rd = uRidge*(pow(vn(a*42.),2.2)*.022 + vn(a*120.)*.005);
          float bnd = uB + rd;
          vec3 c;
          if (r > .982) c = mix(vec3(.16,.12,.1), vec3(.26,.2,.15), g);
          else if (r > bnd) c = mix(vec3(.22,.06,.03), vec3(.34,.1,.04), (.982-r)/(.982-uB)) * (.8+.35*g);
          else if (r > .546) { c = mix(vec3(.34,.1,.04), vec3(.52,.17,.05), (bnd-r)/(bnd-.546)) * (.8+.35*g);
            if (uRidge > 0.) c = mix(c, mix(vec3(.5,.36,.3), uAcc, .55), uRev); }
          else if (r > .2) { float sw = n2(vec2(a*3. + uT*.12, r*10. - uT*.18)); c = mix(vec3(.62,.25,.05), vec3(.8,.42,.1), sw) * uCore; }
          else c = vec3(1.,.85,.55) * (.6 + uCore);
          c *= 1. - .4*exp(-pow((r-.982)/.004, 2.)) - .3*exp(-pow((r-.546)/.004, 2.));
          c += uAcc * uRev * .9 * exp(-pow((r-bnd)/.004, 2.));
          float d = length(vP - vec2(0., uR))/uR;
          c += vec3(.55,.8,1.) * 1.3 * exp(-pow((d - uScan*2.2)*16., 2.)) * step(0., uScan);
          gl_FragColor = vec4(c*uShade, 1.);
        }`,
    });
    const faceGeo = new THREE.RingGeometry(cut * R, R * .999, 160, 24, -Math.PI / 2, Math.PI);
    const mats = [faceMat(1), faceMat(.78)];
    [0, PH].forEach((phi, i) => { const f = new THREE.Mesh(faceGeo, mats[i]); f.rotation.y = Math.PI + phi; group.add(f); });
    const setU = (k, val) => mats.forEach(m => { m.uniforms[k].value = val; });
    return { group, setU, mats };
  }

  /* =====================================================================================
     VARIANT: roots — mountains as pegs
     ===================================================================================== */
  if (variant === 'roots') {
    const q = p.roots || {}, H = q.height || 8.8, DEP = q.depth || 250, unit = q.unit || 'km', ratio = DEP / H;
    const W = 7, D = 2.6, maxH = .42, rootMax = maxH * ratio, bottom = -rootMax - .6;
    const peaks = [{ x: -2.1, z: -.15, h: .27, r: .75 }, { x: .15, z: .1, h: maxH, r: .95 }, { x: 2.25, z: -.05, h: .31, r: .8 }];
    const hfn = (x, z) => {
      let h = 0; for (const k of peaks) { const dx = x - k.x, dz = (z - k.z) * 1.3; h += k.h * Math.exp(-(dx * dx + dz * dz) / (k.r * k.r * .42)); }
      return Math.max(0, h * (1 + .22 * fbm3(x * 1.8, z * 1.8, 2, 4)) + .02 * (1 + fbm3(x * 4, z * 4, 5, 3)));
    };
    renderer_clip();
    const blk = block({ W, D, sx: 200, sz: 70, bottom, hfn, maxH: maxH * 1.08, transparent: true });
    blk.uniforms.uCrust.value = 1.1; scene.add(blk.group);
    // roots: lathe pegs, clipped by the scan plane
    const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const rootCol = new THREE.Color(q.color || '#67e8f9');
    const rootMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6d6052').lerp(rootCol, .22), emissive: rootCol, emissiveIntensity: .16, roughness: .8, flatShading: true, clippingPlanes: [clip], side: THREE.DoubleSide });
    const tips = [];
    peaks.forEach((k, i) => {
      const depth = k.h * ratio, pts = [];
      for (let s = 0; s <= 40; s++) { const f = s / 40; pts.push(new THREE.Vector2(Math.max(.002, k.r * 1.05 * Math.pow(1 - f, 1.35) * (1 + .07 * Math.sin(f * 23 + i))), -f * depth)); }
      const lg = new THREE.LatheGeometry(pts.reverse(), 40); const lp = lg.attributes.position, vv = new THREE.Vector3();
      for (let j = 0; j < lp.count; j++) { vv.fromBufferAttribute(lp, j); const nn = 1 + .22 * fbm3(vv.x * 2.5 + i, vv.y * .9, vv.z * 2.5, 4); lp.setXYZ(j, vv.x * nn, vv.y, vv.z * nn); }
      lg.computeVertexNormals();
      const m = new THREE.Mesh(lg, rootMat); m.position.set(k.x, .01, k.z * .6); m.renderOrder = 1; scene.add(m);
      // a glint that ignites when the scan reaches this root's tip
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: rootCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.position.set(k.x, -depth, k.z * .6 + .3); g.scale.setScalar(.9); scene.add(g); tips.push({ g, depth, lit: 0 });
    });
    // depth ruler
    const ruler = new THREE.Group(); scene.add(ruler);
    const rx = -W / 2 - .35, lineMat = new THREE.MeshBasicMaterial({ color: '#cfd8e3', transparent: true, opacity: .55 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.025, rootMax, .025), lineMat); bar.position.set(rx, -rootMax / 2, D / 2); ruler.add(bar);
    const ticks = [];
    const step = DEP >= 200 ? 50 : DEP >= 50 ? 10 : 1;
    for (let d = 0; d <= DEP + 1e-6; d += step) {
      const y = -d / DEP * rootMax;
      const t = new THREE.Mesh(new THREE.BoxGeometry(.18, .025, .025), lineMat); t.position.set(rx - .06, y, D / 2); ruler.add(t);
      const l = label(d === 0 ? 'sea level' : `${fmt(d)} ${unit}`, { size: .34, color: '#dfe6ee' }); l.position.set(rx - 1.05, y, D / 2); ruler.add(l); ticks.push({ l, y });
    }
    const pk = peaks[1];
    const peakTag = label(`${q.heightLabel || 'Peak'} · ${H} ${unit}`, { size: .3, bg: 'rgba(7,8,12,.72)' }); peakTag.position.set(pk.x, pk.h + .55, pk.z); scene.add(peakTag);
    const rootTag = label(`${q.depthLabel || 'Root'} · ${fmt(DEP)} ${unit}`, { size: .44, color: '#' + rootCol.getHexString(), bg: 'rgba(7,8,12,.85)' }); rootTag.position.set(W / 2 + 2.3, -rootMax * .9, D / 2 + .2); rootTag.material.opacity = 0; scene.add(rootTag);
    const ratioTag = label(`≈ ${Math.round(ratio)}× deeper than it is tall`, { size: .46, color: '#' + gold.getHexString(), bg: 'rgba(7,8,12,.78)' }); ratioTag.position.set(W / 2 + 2.3, -rootMax * .9 - .8, D / 2 + .2); ratioTag.material.opacity = 0; scene.add(ratioTag);

    let scan = 0, scanTo = 0; // in lesson units (km)
    rig.autoRotate = hero ? 0 : .015; rig.theta = -.3; rig.phi = 1.3; rig.minPhi = .6; rig.maxPhi = 1.75;
    rig.radius = hero ? 9 : 9; rig.target.set(0, -.6, 0);
    if (hero) { scanTo = DEP; }
    let ro, cap, slider, finished = false, autoRev = null;
    if (lab) {
      cap = ui.caption(p.caption || `A peak ${H} ${unit} tall. Drag the slider to look below the surface.`);
      ro = ui.readout('Scan depth', `0 ${unit}`);
      slider = ui.slider('Look below the surface', { min: 0, max: DEP, step: 1, value: 0, format: x => `${fmt(x)} ${unit}` }, x => { autoRev = null; scanTo = x; });
      // wall-clock sweep (GSAP lag-smoothing stalls at very low frame rates); any slider drag cancels it
      ui.button(`Reveal the full root`, () => { autoRev = { from: scanTo, t0: performance.now() }; });
    }
    updaters.push((t, dt) => {
      if (hero) scanTo = DEP * (.72 + .28 * Math.sin(t * .18));
      if (autoRev) { const f = ctx.reduced ? 1 : Math.min(1, (performance.now() - autoRev.t0) / 3200), e = f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2; scanTo = autoRev.from + (DEP - autoRev.from) * e; slider.set(scanTo); if (f >= 1) autoRev = null; }
      scan = ctx.reduced ? scanTo : ease(scan, scanTo, .08, dt);
      if (Math.abs(scanTo - scan) < DEP * .004) scan = scanTo; // snap: the asymptotic ease must still land
      const k = scan / DEP, y = k * rootMax;
      clip.constant = y + .001; blk.uniforms.uScan.value = y; blk.uniforms.uFade.value = .2;
      ticks.forEach(o => { o.l.material.opacity = clamp(1 - (-o.y - y) * 3, .15, 1); });
      rootTag.material.opacity = ratioTag.material.opacity = clamp((k - .93) * 15, 0, 1);
      tips.forEach(o => { const on = y >= o.depth - .02 ? 1 : 0; o.lit = ease(o.lit, on, .06, dt); o.g.material.opacity = o.lit * (.55 + .2 * Math.sin(t * 2.4 + o.depth)); o.g.scale.setScalar(.6 + o.lit * .7); });
      rootMat.emissiveIntensity = .12 + .22 * k;
      // camera follows the scan downward
      const tr = hero ? 12 + k * 13 : 9 + k * 17.5, ty = hero ? 1.2 - k * 3.6 : -.5 - k * (rootMax * .52);
      rig.radius = ease(rig.radius, tr, .05, dt); rig.target.y = ease(rig.target.y, ty, .05, dt);
      if (hero) rig.theta = -.3 + .22 * Math.sin(t * .05);
      if (lab) {
        ro.set(`${fmt(scan)} ${unit}`);
        if (!finished && scan >= DEP * .985) { finished = true; cap.set(`<b>${H} ${unit}</b> above, <b>${fmt(DEP)} ${unit}</b> below: a root ≈ <b>${Math.round(ratio)}×</b> deeper than the peak is tall. A peg.`); ctx.done(); }
      }
    });
  }

  /* =====================================================================================
     VARIANT: internal — mountains inside the Earth
     ===================================================================================== */
  if (variant === 'internal') {
    const q = p.internal || {}, EV = q.everest || 5.5, PK = q.peak || 40, DEP = q.depth || 410, unit = q.unit || 'mi';
    const b = 1 - DEP / (unit === 'km' ? EARTH_KM : EARTH_MI);
    const cw = cutaway({ cut: b, b, ridge: 1, core: .9 }); scene.add(cw.group);
    // ridged floor of the notch (mountain range on the boundary, exaggerated)
    const fg = new THREE.SphereGeometry(b * R, 220, 160, Math.PI * 1.5, Math.PI / 2, 0, Math.PI);
    const fp = fg.attributes.position, fc = new Float32Array(fp.count * 3), vv = new THREE.Vector3(), cc = new THREE.Color();
    const base = new THREE.Color('#3a140b'), top = new THREE.Color('#c08a5e');
    for (let i = 0; i < fp.count; i++) {
      vv.fromBufferAttribute(fp, i); const nrm = vv.clone().normalize();
      const phi = Math.atan2(nrm.z, -nrm.x); let uu = ((phi < 0 ? phi + Math.PI * 2 : phi) - Math.PI * 1.5) / (Math.PI / 2);
      const taper = clamp(uu * 8, 0, 1) * clamp((1 - uu) * 8, 0, 1) * Math.sqrt(Math.max(0, 1 - nrm.y * nrm.y));
      const rg = Math.pow(clamp(1 - Math.abs(fbm3(nrm.x * 4, nrm.y * 4, nrm.z * 4, 4)) * 3.2, 0, 1), 3) * (.55 + .9 * Math.max(0, fbm3(nrm.x * 2 + 4, nrm.y * 2, nrm.z * 2, 3) + .3));
      const h = taper * clamp(rg, 0, 1) * .16;
      vv.copy(nrm).multiplyScalar(b * R + h); fp.setXYZ(i, vv.x, vv.y, vv.z);
      cc.copy(base).lerp(top, Math.pow(clamp(h / .13, 0, 1), 1.4)); fc.set([cc.r, cc.g, cc.b], i * 3);
    }
    fg.setAttribute('color', new THREE.BufferAttribute(fc, 3)); fg.computeVertexNormals();
    const floorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, flatShading: true, emissive: new THREE.Color('#ff7a30'), emissiveIntensity: 0, side: THREE.DoubleSide });
    const floor = new THREE.Mesh(fg, floorMat); scene.add(floor);
    const notchLight = new THREE.PointLight(0xffe2c0, 0, 9, 1.2); notchLight.position.set(-2.2, 1.2, -2.2); scene.add(notchLight);
    // seismic wave shells from the pole
    const quakeMat = new THREE.MeshBasicMaterial({ color: '#9fd4ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, wireframe: true });
    const quake = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), quakeMat); quake.position.set(0, R, 0); scene.add(quake);
    // labels
    const depthTag = label(`${fmt(DEP)} ${unit} inside the Earth`, { size: .24, bg: 'rgba(7,8,12,.75)' }); depthTag.position.set(-1.9, 2.75, -1.9); depthTag.material.opacity = 0; scene.add(depthTag);
    // comparison profile (billboard next to the globe)
    const cmp = new THREE.Group(); cmp.visible = false; scene.add(cmp);
    const Hp = 2.6, He = Hp * EV / PK;
    const mtn = (h, w, seed, color, emis) => {
      const r = rng(seed), s = new THREE.Shape(); s.moveTo(-w / 2, 0);
      const n = 14; for (let i = 1; i < n; i++) { const f = i / n, env = 1 - Math.abs(f - .5) * 2; s.lineTo(-w / 2 + w * f, h * Math.pow(env, .9) * (i === n / 2 ? 1 : .72 + .25 * r())); }
      s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0);
      return new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .95, side: THREE.DoubleSide }));
    };
    const mE = mtn(He, He * 2.2, 4, '#94a3b8'); mE.position.x = -1.2; cmp.add(mE);
    const mI = mtn(Hp, 2.4, 9, '#' + new THREE.Color(q.color || '#f59e0b').getHexString()); mI.position.x = .9; cmp.add(mI);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4.6, .02), new THREE.MeshBasicMaterial({ color: '#cfd8e3' })); ground.position.set(-.1, 0, .01); cmp.add(ground);
    const lE = label(`${q.everestLabel || 'Everest'} · ${EV} ${unit}`, { size: .24, color: '#dfe6ee' }); lE.position.set(-1.2, He + .3, .02); cmp.add(lE);
    const lI = label(`${q.peakLabel || 'Internal peak'} · ~${PK} ${unit}`, { size: .24, color: '#dfe6ee' }); lI.position.set(.9, Hp + .3, .02); cmp.add(lI);
    const lR = label(`≈ ${Math.round(PK / EV)}× taller`, { size: .36, color: '#' + gold.getHexString() }); lR.position.set(-.1, -.4, .02); cmp.add(lR);

    rig.theta = -2.356 + .38; rig.phi = 1.1; rig.radius = hero ? 10.5 : 9.6; rig.autoRotate = 0; rig.target.set(0, hero ? .9 : 0, 0);
    const baseTheta = rig.theta;
    let rev = hero ? 1 : 0, revTo = rev, scanT = -1, cmpK = 0, cmpTo = 0;
    let cap;
    if (lab) {
      cap = ui.caption(p.caption || `Seismic waves see inside the Earth like ultrasound. Press <b>Scan Earth</b>.`);
      ui.readout('Depth', `${fmt(DEP)} ${unit}`);
      const roH = ui.readout('Peak height', '—');
      ui.button('Scan Earth', () => {
        scanT = 0; revTo = 0;
        setTimeout(() => { revTo = 1; roH.set(`~${PK} ${unit} · ${Math.round(PK / EV)}× Everest`); cap.set(`Mountains <b>${fmt(DEP)} ${unit}</b> inside the Earth, up to <b>~${PK} ${unit}</b> tall. "We placed <i>inside</i> the Earth firm mountains."`); ctx.done(); }, ctx.reduced ? 0 : 1500);
      });
      ui.toggle('Compare with Everest', false, on => { cmpTo = on ? 1 : 0; });
    }
    const right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    updaters.push((t, dt) => {
      cw.setU('uT', t);
      if (scanT >= 0) { scanT += dt / 2.4; cw.setU('uScan', scanT); quake.scale.setScalar(.01 + scanT * 2.2 * R); quakeMat.opacity = Math.max(0, .35 * (1 - scanT)); if (scanT > 1.2) { scanT = -1; cw.setU('uScan', -1); } }
      rev = ctx.reduced ? revTo : ease(rev, revTo, .04, dt);
      const pulse = hero ? .75 + .25 * Math.sin(t * .9) : 1;
      cw.setU('uRev', rev * pulse); floorMat.emissiveIntensity = rev * .1 * pulse; notchLight.intensity = 1.2 + rev * .8;
      depthTag.material.opacity = lab ? rev : 0;
      cmpK = ctx.reduced ? cmpTo : ease(cmpK, cmpTo, .06, dt); cmp.visible = cmpK > .01;
      right.set(Math.cos(rig.theta), 0, -Math.sin(rig.theta));
      cmp.position.copy(right).multiplyScalar(5.4).add(up.clone().multiplyScalar(-1.3)); cmp.quaternion.copy(ctx.camera.quaternion);
      cmp.scale.setScalar(Math.max(.001, cmpK));
      if (lab) { const tgt = right.clone().multiplyScalar(2.3 * cmpK); rig.target.x = tgt.x; rig.target.z = tgt.z; rig.radius = ease(rig.radius, 9.6 + 2.6 * cmpK, .06, dt); }
      if (hero) rig.theta = baseTheta + .3 * Math.sin(t * .06);
    });
  }

  /* =====================================================================================
     VARIANT: plates — mountains moving like clouds
     ===================================================================================== */
  if (variant === 'plates') {
    const q = p.plates || {}, SPEED = q.speed || 100, unitS = q.unit || 'mm per year', MAXM = q.maxMyr || 10;
    const W = 4.4, D = 4.2, GAP = .1, maxH = .62, bottom = -.45;
    const dirs = [1, .55, -.8];
    const SX = 110, SZ = 46, maps = [];
    const r0 = rng(21);
    for (let pi = 0; pi < 3; pi++) {
      const hm = new Float32Array(SX * (SZ + 1)), mts = [];
      for (let m = 0; m < 4; m++) mts.push({ u: (m + .2 + r0() * .6) / 4, z: (r0() - .5) * D * .6, h: maxH * (.45 + r0() * .55), r: .35 + r0() * .3 });
      for (let i = 0; i < SX; i++) for (let j = 0; j <= SZ; j++) {
        const u = i / SX, z = -D / 2 + D * j / SZ, a = u * Math.PI * 2;
        let h = 0; for (const m of mts) { let du = u - m.u; du -= Math.round(du); const dx = du * W, dz = z - m.z; h += m.h * Math.exp(-(dx * dx + dz * dz * .7) / (m.r * m.r)); }
        h *= 1 + .3 * fbm3(Math.cos(a) * 2 + pi * 5, Math.sin(a) * 2, z * 1.2, 4);
        h += .04 * (1 + fbm3(Math.cos(a) * 6, Math.sin(a) * 6 + pi * 3, z * 3, 3));
        hm[i * (SZ + 1) + j] = Math.max(0, h);
      }
      maps.push(hm);
    }
    const sample = (hm, u, j) => { const f = ((u % 1) + 1) % 1 * SX, i0 = Math.floor(f) % SX, i1 = (i0 + 1) % SX, k = f - Math.floor(f); return hm[i0 * (SZ + 1) + j] * (1 - k) + hm[i1 * (SZ + 1) + j] * k; };
    const plates = [];
    for (let pi = 0; pi < 3; pi++) {
      const xc = (pi - 1) * (W + GAP);
      const hfn = (x, z, off) => {
        const u = (x - xc) / W + .5, j = Math.round((z + D / 2) / D * SZ);
        const edge = clamp(u * 7, 0, 1) * clamp((1 - u) * 7, 0, 1);
        return sample(maps[pi], u - off, clamp(j, 0, SZ)) * edge + .015;
      };
      const blk = block({ W, D, sx: SX, sz: SZ, bottom, hfn, maxH, x0: xc });
      blk.uniforms.uCrust.value = 1; blk.group.position.x = xc; scene.add(blk.group);
      plates.push({ blk, off: 0, dir: dirs[pi], xc });
    }
    // rifts / trenches between plates (molten glow)
    const lava = new THREE.MeshStandardMaterial({ color: '#2a0a02', emissive: '#ff6a1a', emissiveIntensity: 2.2 });
    [-.5, .5].forEach(s => { const m = new THREE.Mesh(new THREE.BoxGeometry(GAP * .9, .5, D), lava); m.position.set(s * (W + GAP), -.27, 0); scene.add(m); });
    // asthenosphere: translucent glowing slab + convection particles
    const TW = 3 * W + 2 * GAP, AH = 2.2;
    const asth = new THREE.Mesh(new THREE.BoxGeometry(TW, AH, D), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: NOISE_GLSL + `uniform float uT; varying vec3 vP; void main(){ float k = (vP.y + ${(AH / 2).toFixed(2)})/${AH.toFixed(2)}; float g = n2(vP.xz*1.3 + vec2(uT*.05, 0.) + vP.y*2.); vec3 c = mix(vec3(.3,.07,.025), vec3(.16,.04,.02), k) * (.75 + .5*g); gl_FragColor = vec4(c, .85); }`,
    }));
    asth.position.y = bottom - AH / 2; scene.add(asth);
    const NP = ctx.reduced ? 1500 : 3600, attr = new Float32Array(NP * 4), ppos = new Float32Array(NP * 3), r1 = rng(5);
    for (let i = 0; i < NP; i++) { const cell = i % 3; attr.set([(cell - 1) * (W + GAP), r1() * Math.PI * 2, .35 + r1() * .65, dirs[cell]], i * 4); ppos.set([0, 0, (r1() - .5) * D * .96], i * 3); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3)); pg.setAttribute('a', new THREE.BufferAttribute(attr, 4));
    const flow = new THREE.Points(pg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uMap: { value: glowTex() }, uCy: { value: bottom - AH / 2 } },
      vertexShader: `attribute vec4 a; uniform float uT, uCy; varying float vB; void main(){ float ang = a.y - uT*.22*a.w/(.4+a.z); vec3 p = vec3(a.x + cos(ang)*${(W * .44).toFixed(2)}*a.z, uCy + sin(ang)*${(AH * .4).toFixed(2)}*a.z, position.z); vB = .5+.5*sin(ang); vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = (110. + 60.*vB) / -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: 'uniform sampler2D uMap; varying float vB; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(mix(vec3(1.,.45,.1), vec3(1.,.8,.4), vB) * t.a * .75, t.a); }',
    }));
    flow.frustumCulled = false; scene.add(flow);
    // clouds
    const cloudTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'); const r = rng(8);
      for (let i = 0; i < 22; i++) { const x = 34 + r() * 60, y = 52 + r() * 24, s = 10 + r() * 18; const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const clouds = [], r2 = rng(13);
    for (let i = 0; i < 11; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: .32, depthWrite: false, color: '#c9d3e0' }));
      const sc = .9 + r2() * .9; s.scale.set(sc * 1.8, sc * .9, 1); s.position.set(-TW / 2 + r2() * TW, 1.25 + r2() * .6, (r2() - .5) * D); s.userData.v = .25 + r2() * .2; scene.add(s); clouds.push(s);
    }
    // direction chevrons over each plate
    const chev = new THREE.Shape(); chev.moveTo(-.18, .22); chev.lineTo(.12, 0); chev.lineTo(-.18, -.22); chev.lineTo(-.08, 0); chev.lineTo(-.18, .22);
    const chevMat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: .85, side: THREE.DoubleSide });
    const chevs = [];
    plates.forEach(pl => { for (let k = 0; k < 2; k++) { const m = new THREE.Mesh(new THREE.ShapeGeometry(chev), chevMat); m.scale.setScalar(1.4); m.rotation.x = -Math.PI / 2; m.scale.x *= Math.sign(pl.dir); m.userData = { pl, k }; m.position.set(pl.xc, 1.05, D / 2 + .45); scene.add(m); chevs.push(m); } });
    let tl, myr = 0, myrTo = 0, cap, ro, slider, finished = false, autoPlay = null, lapse = 0, cam0 = null;
    if (lab) {
      tl = label(`plates drift up to ${fmt(SPEED)} ${unitS}`, { size: .34, color: '#dfe6ee' }); tl.position.set(0, -3.3, D / 2 + .3); scene.add(tl);
      cap = ui.caption(p.caption || `They look frozen in place. Clouds move; mountains don't… or do they? Scrub geological time.`);
      ro = ui.readout('Drift so far', `0 km`);
      ui.readout('Max plate speed', `${fmt(SPEED)} ${unitS}`);
      slider = ui.slider('Time elapsed', { min: 0, max: MAXM, step: .05, value: 0, format: x => `${fmt(x, 1)} million yrs` }, x => { autoPlay = null; myrTo = x; });
      ui.button(`Play ${MAXM} million years`, () => {
        autoPlay = { from: myrTo >= MAXM * .98 ? 0 : myrTo, t0: performance.now() };
        // camera: dive low along the rift while time races, then pull back to see how far the plates went
        ctx.tween(rig, { radius: 10.5, phi: 1.32, theta: rig.theta + .55 }, { duration: 2.4, ease: 'power2.inOut' })
          .then(() => ctx.tween(rig, { radius: 14.5, phi: 1.1 }, { duration: 2.2, ease: 'power2.inOut' }));
      });
    }
    rig.theta = .42; rig.phi = 1.12; rig.radius = hero ? 16 : 14.5; rig.autoRotate = hero ? 0 : .01; rig.minPhi = .5; rig.maxPhi = 1.6;
    rig.target.set(0, hero ? 1.4 : -.7, 0);
    let lastShift = -1;
    updaters.push((t, dt) => {
      asth.material.uniforms.uT.value = t; flow.material.uniforms.uT.value = t;
      if (hero) myrTo = t * .05;
      if (autoPlay) { const f = ctx.reduced ? 1 : Math.min(1, (performance.now() - autoPlay.t0) / 4500), e = .5 - .5 * Math.cos(Math.PI * f); myrTo = autoPlay.from + (MAXM - autoPlay.from) * e; slider.set(myrTo); if (f >= 1) autoPlay = null; }
      const myrPrev = myr;
      myr = ctx.reduced || hero ? myrTo : ease(myr, myrTo, .1, dt);
      // time-lapse: how fast geological time is running right now (0 idle … 1 full play)
      const rate = hero ? 0 : clamp(Math.abs(myr - myrPrev) / Math.max(dt, 1e-3) / 3, 0, 1);
      lapse = ease(lapse, rate, .08, dt);
      lava.emissiveIntensity = 2.2 + lapse * 2.4 + .3 * Math.sin(t * 3);
      if (lapse > .05) for (let k = 0; k < Math.ceil(lapse * 90 * dt * 6); k++) { const s0 = Math.random() < .5 ? -.5 : .5; // rift sparks
        rp.set(s0 * (W + GAP), .02, (Math.random() - .5) * D * .95); rv.set((Math.random() - .5) * .6, 1.2 + Math.random() * 1.6 * lapse, (Math.random() - .5) * .6); spark(rp, rv, .7 + Math.random() * .6); }
      stepSparks(dt, 2.6);
      const shift = myr * .09; // plate-widths per million years (visual compression)
      if (Math.abs(shift - lastShift) > 1e-4) { plates.forEach(pl => pl.blk.refresh(shift * pl.dir)); lastShift = shift; }
      clouds.forEach(c => { c.position.x += c.userData.v * dt * (1 + lapse * 14); c.material.opacity = .32 * (1 - lapse * .55); if (c.position.x > TW / 2 + 1.5) c.position.x = -TW / 2 - 1.5; });
      chevs.forEach(m => { const { pl, k } = m.userData; const ph = ((k / 2 + t * .12 + shift * 3) % 1); m.position.x = pl.xc + (ph - .5) * W * .7 * Math.sign(pl.dir); chevMat.opacity = .75; });
      if (hero) rig.theta = .42 + .2 * Math.sin(t * .05);
      if (lab) {
        ro.set(`${fmt(myr * SPEED, 0)} km`); // 100 mm/yr × 1 Myr = 100 km
        if (!finished && myrTo >= MAXM * .98) { finished = true; shake(.06); for (let k = 0; k < 160; k++) { const s0 = k % 2 ? -.5 : .5; rp.set(s0 * (W + GAP), .05, (Math.random() - .5) * D); rv.set((Math.random() - .5) * 1.5, 1.5 + Math.random() * 2.5, (Math.random() - .5) * 1.5); spark(rp, rv, 1 + Math.random() * .6); } cap.set(`At up to <b>${fmt(SPEED)} ${unitS}</b>, ${MAXM} million years moves a plate <b>${fmt(MAXM * SPEED)} km</b>. "You think them fixed, but they are moving like clouds."`); ctx.done(); }
      }
    });
  }

  /* =====================================================================================
     VARIANT: core — iron sent down; depth to the solid iron core
     ===================================================================================== */
  if (variant === 'core') {
    const q = p.core || {}, DEP = q.depth || 5100, unit = q.unit || 'km';
    const cw = cutaway({ cut: 0, core: 1 }); scene.add(cw.group);
    const innerR = R * (1 - DEP / EARTH_KM);
    const coreMat = new THREE.MeshStandardMaterial({ color: '#ffe6a8', emissive: '#ffc35a', emissiveIntensity: 1.2, roughness: .35, metalness: .8 });
    const coreBall = new THREE.Mesh(new THREE.IcosahedronGeometry(innerR * 1.01, 5), coreMat); scene.add(coreBall);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ffb54a', transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(innerR * 5); scene.add(halo);
    // depth probe along the φ=0 face (plane z=0, x<0), drawn just in front of it
    const pdir = new THREE.Vector3(0, Math.sin(.5), -Math.cos(.5)); // on the φ=1.5π face (plane x=0, z<0)
    const probeMat = new THREE.MeshBasicMaterial({ color: acc, transparent: true, opacity: .95 });
    const probe = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, 1, 10), probeMat); scene.add(probe);
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: acc, blending: THREE.AdditiveBlending, depthWrite: false })); tip.scale.setScalar(.45); scene.add(tip);
    const tipTag = label('0 km', { size: .3, bg: 'rgba(7,8,12,.75)' }); scene.add(tipTag);
    // layer names on the cut face, each brightening while the probe is inside it
    const ldir = new THREE.Vector3(0, -Math.sin(.42), -Math.cos(.42));
    const layerTags = lab ? [['Crust', .992, 1.02], ['Mantle', .77, 1], ['Liquid outer core', .38, 1], ['Solid iron core', .1, 1]].map(([n, rf, push]) => {
      const l = label(n, { size: .24, color: '#f3e6d0', bg: 'rgba(7,8,12,.55)' }); l.position.copy(ldir).multiplyScalar(R * rf * push); l.position.x = -.25;
      if (n === 'Crust') l.position.add(new THREE.Vector3(0, -.15, -.45)); if (n.startsWith('Solid')) l.position.set(-.3, -innerR - .34, -.35);
      l.material.opacity = .4; l.material.depthTest = false; l.renderOrder = 12; scene.add(l); l.userData.name = n; return l; }) : [];
    // supernova + meteor + iron dust
    const nova = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#fff2d0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); scene.add(nova);
    const NB = 1600, bpos = new Float32Array(NB * 3), bvel = new Float32Array(NB * 3), r3 = rng(31);
    for (let i = 0; i < NB; i++) { const u = r3() * 2 - 1, a = r3() * Math.PI * 2, s = Math.sqrt(1 - u * u), sp = .6 + r3() * .6; bvel.set([s * Math.cos(a) * sp, u * sp, s * Math.sin(a) * sp], i * 3); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    const burst = new THREE.Points(bg, new THREE.PointsMaterial({ size: .22, map: glowTex(), color: '#ffcf7a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); burst.frustumCulled = false; scene.add(burst);
    const meteor = new THREE.Mesh(new THREE.IcosahedronGeometry(.13, 1), new THREE.MeshStandardMaterial({ color: '#3a3330', emissive: '#ff7a2a', emissiveIntensity: 1.6, flatShading: true })); meteor.visible = false; scene.add(meteor);
    const NT = 70, tpos = new Float32Array(NT * 3), tcol = new Float32Array(NT * 3);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tpos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    for (let i = 0; i < NT; i++) { const f = 1 - i / NT; tcol.set([1 * f, .55 * f * f, .2 * f * f * f], i * 3); }
    const trail = new THREE.Points(tg, new THREE.PointsMaterial({ size: .3, map: glowTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); trail.frustumCulled = false; trail.visible = false; scene.add(trail);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ffd38a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); scene.add(flash);
    const ND = 900, dpos = new Float32Array(ND * 3), dvel = new Float32Array(ND * 3);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .07, map: glowTex(), color: gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); dust.frustumCulled = false; scene.add(dust);

    rig.theta = -2.356 + .42; rig.phi = 1.14; rig.radius = hero ? 11.5 : 10.6; rig.autoRotate = 0; rig.target.set(0, hero ? .9 : -.55, 0);
    const baseTheta = rig.theta;
    let depth = 0, depthPrev = 0, corePulsed = false, depthTo = hero ? DEP : 0, seq = null, coreBoost = 0, cap, roD, roL, slider, finished = false, nextMeteor = 2;
    const layerOf = d => { const r = 1 - d / EARTH_KM; return r > .982 ? 'Crust' : r > .546 ? 'Mantle' : r > (1 - DEP / EARTH_KM) + .002 ? 'Liquid outer core' : 'Solid iron core'; };
    const launch = (withNova) => {
      const cam = ctx.camera.position.clone(), fwd = cam.clone().sub(rig.target).normalize(), rgt = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize();
      const hit = new THREE.Vector3(-.75, .55, .38).normalize().multiplyScalar(R); // on the intact shell, facing the camera
      const novaPos = hit.clone().add(rgt.clone().multiplyScalar(9)).add(new THREE.Vector3(0, 7, 0)).add(fwd.clone().multiplyScalar(-18));
      const start = hit.clone().add(rgt.clone().multiplyScalar(4.2)).add(new THREE.Vector3(0, 4.2, 0)).add(fwd.clone().multiplyScalar(-1));
      seq = { t: withNova ? 0 : 1.6, hit, novaPos, start, hist: [], impacted: false };
      nova.position.copy(novaPos); burst.position.copy(novaPos);
    };
    if (lab) {
      cap = ui.caption(p.caption || `Iron cannot form on Earth; it is forged in dying stars. Press <b>Send down iron</b>, then descend to the core.`);
      ui.button('Send down iron', () => launch(true));
      slider = ui.slider('Descend', { min: 0, max: DEP, step: 10, value: 0, format: x => `${fmt(x)} ${unit}` }, x => { depthTo = x; });
      roD = ui.readout('Depth', `0 ${unit}`); roL = ui.readout('Layer', 'Crust');
      if (q.atomic) ui.readout('Gematria of حديد', `${q.atomic} = Fe atomic no.`);
      if (q.isotope) ui.readout('Surah no. · الحديد', `${q.isotope} = ⁵⁷Fe isotope`);
    }
    const tmp = new THREE.Vector3(), a0 = new THREE.Vector3(), a1 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    updaters.push((t, dt) => {
      cw.setU('uT', t);
      depth = ctx.reduced ? depthTo : ease(depth, depthTo, .07, dt);
      if (hero) depth = DEP * (.5 + .5 * Math.sin(t * .2 - 1.2)) ;
      const r = R * (1 - depth / EARTH_KM);
      a0.copy(pdir).multiplyScalar(R * 1.002); a1.copy(pdir).multiplyScalar(r); a0.x = a1.x = -.03;
      probe.position.copy(a0).add(a1).multiplyScalar(.5); probe.scale.set(1, Math.max(.001, a0.distanceTo(a1)), 1);
      probe.quaternion.setFromUnitVectors(Y, tmp.copy(a0).sub(a1).normalize());
      tip.position.copy(a1); tipTag.position.copy(a1).add(tmp.set(-.3, .4, -.2));
      const txt = `${fmt(Math.round(depth / 10) * 10)} ${unit}`; if (tipTag.userData.last !== txt) { tipTag.userData.setText(txt); tipTag.userData.last = txt; }
      tipTag.visible = lab;
      const atCore = depth >= DEP - 5;
      if (lab && Math.abs(depth - depthPrev) > 1) for (let k = 0; k < 2; k++) { rv.set((Math.random() - .5) * .5, (Math.random() - .3) * .5, (Math.random() - .5) * .5); spark(a1, rv, .5 + Math.random() * .4); } // probe wake
      depthPrev = depth;
      if (lab && atCore && !corePulsed) { corePulsed = true; shake(.1); sparkCol.set('#ffd27a');
        for (let k = 0; k < 220; k++) { rv.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(1.2 + Math.random() * 1.8); spark(a1, rv, .9 + Math.random() * .7); }
        ctx.tween(halo.scale, { x: innerR * 9, y: innerR * 9 }, { duration: .35, ease: 'power2.out' }).then(() => ctx.tween(halo.scale, { x: innerR * 5, y: innerR * 5 }, { duration: 1.4, ease: 'power2.inOut' })); }
      if (!atCore) corePulsed = false;
      stepSparks(dt, 0);
      coreBoost = ease(coreBoost, atCore ? 1 : 0, .05, dt);
      coreMat.emissiveIntensity = 1.1 + coreBoost * 1.2 + .15 * Math.sin(t * 2); halo.material.opacity = .28 + coreBoost * .35;
      if (lab) {
        const ln = layerOf(depth); roD.set(`${fmt(depth)} ${unit}`); roL.set(ln);
        layerTags.forEach(l => { l.material.opacity = ease(l.material.opacity, l.userData.name === ln ? 1 : .35, .08, dt); });
        rig.radius = ease(rig.radius, 10.6 - 1.6 * (depth / DEP), .05, dt); rig.target.y = ease(rig.target.y, -.55 - .5 * (depth / DEP), .05, dt);
        if (!finished && atCore) { finished = true; cap.set(`<b>${fmt(DEP)} ${unit}</b>: the solid iron core. Verses from the opening to ${q.ref || '57:25'}: <b>${fmt(q.verses || DEP)}</b>.`); ctx.done(); }
      }
      // idle meteors in hero
      if (hero && !seq && t > nextMeteor) { launch(false); nextMeteor = t + 9; }
      if (seq) {
        seq.t += dt; const s = seq.t;
        // supernova 0 – 1.6s
        const nk = clamp(s / 1.6, 0, 1);
        nova.material.opacity = s < 1.6 ? Math.sin(nk * Math.PI) * .95 : 0; nova.scale.setScalar(.5 + nk * 9);
        burst.material.opacity = s < 2.4 ? Math.max(0, 1 - s / 2.4) : 0;
        for (let i = 0; i < NB * 3; i++) bpos[i] = bvel[i] * nk * 6; bg.attributes.position.needsUpdate = true;
        // meteor 1.6 – 3.2s
        const mk = clamp((s - 1.6) / 1.6, 0, 1);
        if (s >= 1.6 && mk < 1) {
          meteor.visible = trail.visible = true; meteor.position.lerpVectors(seq.start, seq.hit, mk * mk); meteor.rotation.x += dt * 5;
          seq.hist.unshift(meteor.position.clone()); if (seq.hist.length > NT) seq.hist.pop();
          for (let i = 0; i < NT; i++) { const h = seq.hist[Math.min(i, seq.hist.length - 1)]; tpos.set([h.x, h.y, h.z], i * 3); } tg.attributes.position.needsUpdate = true;
        }
        if (mk >= 1 && !seq.impacted) {
          seq.impacted = true; meteor.visible = trail.visible = false; flash.position.copy(seq.hit); shake(lab ? .14 : .05);
          const n = seq.hit.clone().normalize(), rr = rng(Math.floor(t * 100));
          for (let i = 0; i < ND; i++) { dpos.set([seq.hit.x, seq.hit.y, seq.hit.z], i * 3); const v = new THREE.Vector3(rr() - .5, rr() - .5, rr() - .5).multiplyScalar(1.6).add(n.clone().multiplyScalar(.6 + rr())); dvel.set([v.x, v.y, v.z], i * 3); }
          if (lab && !finished) cap.set(`Iron arrives <b>from the sky</b>, forged in a star and carried by meteorites: "We <i>sent down</i> iron." Now drag <b>Descend</b> to the core.`);
        }
        if (seq.impacted) {
          const fk = s - 3.2; flash.material.opacity = Math.max(0, 1 - fk / .9); flash.scale.setScalar(.5 + fk * 3);
          dust.material.opacity = Math.max(0, 1 - fk / 2.6);
          for (let i = 0; i < ND; i++) { const j = i * 3; dpos[j] += dvel[j] * dt; dpos[j + 1] += dvel[j + 1] * dt; dpos[j + 2] += dvel[j + 2] * dt;
            tmp.set(dpos[j], dpos[j + 1], dpos[j + 2]); const L = tmp.length(); // gravity back onto the surface
            dvel[j] -= tmp.x / L * dt * 3; dvel[j + 1] -= tmp.y / L * dt * 3; dvel[j + 2] -= tmp.z / L * dt * 3;
            if (L < R * 1.01) { tmp.multiplyScalar(R * 1.01 / L); dpos[j] = tmp.x; dpos[j + 1] = tmp.y; dpos[j + 2] = tmp.z; dvel[j] *= .2; dvel[j + 1] *= .2; dvel[j + 2] *= .2; } }
          dg.attributes.position.needsUpdate = true;
          if (fk > 2.8) { seq = null; flash.material.opacity = 0; dust.material.opacity = 0; }
        }
      }
      if (hero) rig.theta = baseTheta + .28 * Math.sin(t * .06);
    });
  }

  let last = 0;
  function renderer_clip() { ctx.renderer.localClippingEnabled = true; }

  return {
    // wall-clock dt so reveals converge even when the frame rate is very low (engine caps dt at 0.05)
    update(t) { const now = performance.now(), rdt = Math.min(.5, (now - (last || now)) / 1000); last = now;
      rig.target.sub(shakeOff); for (const u of updaters) u(t, rdt);
      shakeAmp *= Math.pow(.02, rdt); const w = now / 1000; shakeOff.set(Math.sin(w * 53) * shakeAmp, Math.sin(w * 47 + 1) * shakeAmp * .7, Math.sin(w * 59 + 2) * shakeAmp); rig.target.add(shakeOff); },
    dispose() { scene.traverse(o => { o.geometry?.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.map?.dispose?.(); x.dispose(); }); }); },
  };
}
