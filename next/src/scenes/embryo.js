// EMBRYO — an organic form morphing through the stages of Quran 23:14 inside a softly lit womb.
// One sphere mesh carries a morph target per stage (drop → leech → chewed lump → bones → flesh),
// a vertex "breathing" displacement and a subsurface-style rim term injected into MeshStandardMaterial.
// Leech stage: the form clings to the uterine wall, tendrils drawing a glowing stream from the wall.
// Chewed stage: paired somite indentations along the back like teeth marks. Bones stage: the flesh
// turns translucent over a glowing skeleton; the flesh stage clothes it again.
// params:
//   stages: [{ shape: 'drop'|'leech'|'chewed'|'bones'|'flesh', ar, name, en, caption }]  (order = scrubber order, 2..8)
//   start:  index of the stage shown first (default 0)
//   doneCaption: html appended to the final stage caption
import { glowTex, rng, noise3 } from './util.js';

const DEFAULT_STAGES = [
  { shape: 'drop', ar: 'نُطْفَة', name: 'Nutfah', en: 'Drop' },
  { shape: 'leech', ar: 'عَلَقَة', name: 'Alaqa', en: 'Leech' },
  { shape: 'chewed', ar: 'مُضْغَة', name: 'Mudgha', en: 'Chewed lump' },
  { shape: 'bones', ar: 'عِظَام', name: 'Izam', en: 'Bones' },
  { shape: 'flesh', ar: 'لَحْم', name: 'Lahm', en: 'Clothed with flesh' },
];
const COLORS = { drop: '#d9c2bf', leech: '#8e2a2c', chewed: '#c77a6c', bones: '#c98d80', flesh: '#d6977f' };

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode } = ctx;
  const lab = mode === 'lab';
  const stages = (p.stages && p.stages.length >= 2 ? p.stages : DEFAULT_STAGES).slice(0, 8);
  const NS = stages.length, last = NS - 1;
  const idxOf = shape => stages.findIndex(s => s.shape === shape);

  rig.radius = lab ? 7.6 : 8.4; rig.theta = 1.3; rig.phi = 1.38;
  rig.autoRotate = lab ? 0.025 : 0.04;
  if (!lab) { rig.target.set(0, 1.25, 0); rig.phi = 1.45; }

  /* ---------- shared uniforms ---------- */
  const U = { time: { value: 0 }, pulse: { value: 0.012 }, rim: { value: new THREE.Color('#ff9a7a') }, rimK: { value: 0.42 } };

  /* ---------- womb: back-side shell with drifting veins ---------- */
  const NOISE = `
    float h3(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
      return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }`;
  const womb = new THREE.Mesh(new THREE.SphereGeometry(16, 64, 48), new THREE.ShaderMaterial({
    uniforms: { uTime: U.time },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uTime; varying vec3 vP; ${NOISE}
      void main(){ vec3 d = normalize(vP);
        float n = fbm(d*3.2 + vec3(0., uTime*.02, 0.));
        float vein = 1. - smoothstep(0., .05, abs(fbm(d*5.5 + 3.) - .5));
        float glow = pow(max(0., dot(d, normalize(vec3(-.6,.5,.2)))), 2.);
        float vein2 = 1. - smoothstep(0., .025, abs(fbm(d*5.5 + 3.) - .5));
        vec3 c = mix(vec3(.012,.002,.003), vec3(.05,.009,.012), n) + vec3(.06,.01,.012)*vein2*(.3+glow) + vec3(.05,.018,.016)*glow;
        gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide, depthWrite: false,
  }));
  scene.add(womb);

  /* ---------- uterine wall (the leech clings to it) ---------- */
  const WALL_X = -1.62;
  const wallGeo = new THREE.SphereGeometry(9, 96, 64);
  { const wp = wallGeo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < wp.count; i++) { v.fromBufferAttribute(wp, i); const k = 1 + 0.025 * noise3(v.x * .7, v.y * .7, v.z * .7) + 0.012 * noise3(v.x * 2.1, v.y * 2.1, v.z * 2.1); wp.setXYZ(i, v.x * k, v.y * k, v.z * k); }
    wallGeo.computeVertexNormals(); }
  const wallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uCling: { value: 0 } },
    vertexShader: 'varying vec3 vW; varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float uTime; uniform float uCling; varying vec3 vW; varying vec3 vN; varying vec3 vV; ${NOISE}
      void main(){
        float n = fbm(vW*1.4 + vec3(0., uTime*.03, 0.));
        float vein = 1. - smoothstep(0., .022, abs(fbm(vW*.9 + 7.) - .5));
        float fine = 1. - smoothstep(0., .015, abs(fbm(vW*2.6 - 2.) - .5));
        float spot = exp(-dot(vW.yz, vW.yz) * .12);
        float lit = .35 + .65 * max(0., dot(vN, normalize(vec3(1.,.8,.6))));
        float rim = pow(1. - max(dot(vN, vV), 0.), 2.5);
        vec3 c = mix(vec3(.03,.005,.007), vec3(.10,.022,.026), n) * lit;
        c += vec3(.11,.016,.02) * (vein + fine*.4) * (.25 + spot);
        c += vec3(.16,.045,.035) * spot * (.25 + .75*uCling) * (.5+.5*n);
        c += vec3(.05,.012,.012) * rim;
        float fade = 1. - smoothstep(1.6, 4.8, length(vW.yz));
        gl_FragColor = vec4(c, fade); }`,
    transparent: true, depthWrite: false,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat); wall.position.set(WALL_X - 9, 0, 0); wall.renderOrder = -1; scene.add(wall);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0xffd6c8, 0x2a0508, 0.65));
  const key = new THREE.DirectionalLight(0xfff0e6, 1.7); key.position.set(6, 5, 4); scene.add(key);
  const back = new THREE.PointLight(0xff5a3c, 18, 14, 1.6); back.position.set(-1.2, 1.8, -2.4); scene.add(back);
  const fill = new THREE.PointLight(0xffb59a, 6, 12, 1.8); fill.position.set(3, -2.5, 3); scene.add(fill);

  /* ---------- body shapes: parametric curved tube over the sphere's (s, a) ---------- */
  // curve C(s) in the y–z plane bending toward +z; dorsal (back) side = −N = outer side of the C.
  const curve = (s, Rc, len, out) => {
    if (!Rc) { out.c.set(0, s * len / 2, 0); out.n.set(0, 0, 1); return; }
    const th = s * (len / 2) / Rc, thm = (len / 2) / Rc;
    out.c.set(0, Rc * Math.sin(th), Rc * (1 - Math.cos(th)) - Rc * (1 - Math.cos(thm)) * 0.5);
    out.n.set(0, -Math.sin(th), Math.cos(th));
  };
  const SHAPES = {
    drop: { Rc: 0, len: 1.75, xs: 1, rad: (s) => 0.78 * Math.sqrt(1 - s * s) * (1 - 0.42 * sstep(-0.2, 1, s)) },
    leech: { Rc: 2.5, len: 4.1, xs: 0.82, rad: (s) => 0.42 * Math.pow(1 - s * s, 0.5) * (1 + 0.16 * s) * (1 + 0.055 * Math.sin(s * 40)) },
    chewed: { Rc: 1.3, len: 3.9, xs: 0.95, rad: (s, a, sa, ca) => {
      let r = 0.6 * Math.pow(1 - s * s, 0.42) + 0.42 * Math.exp(-(((s - 0.7) / 0.22) ** 2)) * Math.pow(1 - s * s, 0.3);
      // somites: paired indentations either side of the dorsal midline, like teeth marks
      const dors = sa < 0 ? Math.exp(-(((Math.abs(ca) - 0.5) / 0.22) ** 2)) * Math.min(1, -sa * 2) : 0;
      const win = sstep(-0.9, -0.72, s) * (1 - sstep(0.42, 0.6, s));
      const mark = Math.pow(0.5 + 0.5 * Math.cos(s * Math.PI * 15), 5);
      r *= 1 - 0.22 * dors * win * mark + 0.05 * dors * win * (1 - mark);
      // pharyngeal arches under the head
      r *= 1 + 0.08 * (sa > 0 ? sa : 0) * Math.exp(-(((s - 0.42) / 0.08) ** 2)) * (0.5 + 0.5 * Math.cos(s * 90));
      return r * (1 + 0.035 * noise3(s * 4, ca * 2, sa * 2));
    } },
    bones: { Rc: 1.75, len: 4.3, xs: 0.92, rad: (s) => 0.9 * (0.5 * Math.pow(1 - s * s, 0.45) + 0.5 * Math.exp(-(((s - 0.7) / 0.24) ** 2)) * Math.sqrt(1 - s * s)) },
    flesh: { Rc: 1.75, len: 4.3, xs: 0.95, rad: (s) => 0.56 * Math.pow(1 - s * s, 0.45) + 0.56 * Math.exp(-(((s - 0.7) / 0.24) ** 2)) * Math.sqrt(1 - s * s) },
  };
  const fr = { c: new THREE.Vector3(), n: new THREE.Vector3() };
  const shapePos = (sh, s, a, out) => {
    const S = SHAPES[sh], sa = Math.sin(a), ca = Math.cos(a);
    curve(s, S.Rc, S.len, fr);
    const r = S.rad(s, a, sa, ca);
    // cross-section: x = binormal, n = in-plane normal
    out.set(fr.c.x + ca * r * S.xs, fr.c.y + fr.n.y * sa * r, fr.c.z + fr.n.z * sa * r);
    return out;
  };

  const SEG_U = lab ? 160 : 120, SEG_V = lab ? 140 : 100;
  const geo = new THREE.SphereGeometry(1, SEG_U, SEG_V);
  const uv = geo.attributes.uv, n = uv.count;
  const tmp = new THREE.Vector3();
  const tmpGeo = new THREE.BufferGeometry(); tmpGeo.setIndex(geo.index);
  const build = sh => {
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const s = Math.cos(Math.PI * (1 - uv.getY(i))), a = uv.getX(i) * Math.PI * 2;
      shapePos(sh, Math.max(-0.9999, Math.min(0.9999, s)), a, tmp); arr[i * 3] = tmp.x; arr[i * 3 + 1] = tmp.y; arr[i * 3 + 2] = tmp.z;
    }
    const pa = new THREE.BufferAttribute(arr, 3); tmpGeo.setAttribute('position', pa); tmpGeo.computeVertexNormals();
    const nr = tmpGeo.attributes.normal.array.slice();
    // weld the u-seam normals
    const row = SEG_U + 1;
    for (let y = 0; y <= SEG_V; y++) { const a0 = y * row, a1 = y * row + SEG_U;
      for (let k = 0; k < 3; k++) { const m = (nr[a0 * 3 + k] + nr[a1 * 3 + k]) / 2; nr[a0 * 3 + k] = nr[a1 * 3 + k] = m; } }
    tmpGeo.deleteAttribute('normal');
    return { pos: pa, nrm: new THREE.BufferAttribute(nr, 3) };
  };
  const built = stages.map(s => build(s.shape in SHAPES ? s.shape : 'drop'));
  geo.setAttribute('position', built[0].pos); geo.setAttribute('normal', built[0].nrm);
  geo.morphAttributes.position = built.slice(1).map(b => b.pos);
  geo.morphAttributes.normal = built.slice(1).map(b => b.nrm);
  geo.morphTargetsRelative = false;
  geo.computeBoundingSphere(); geo.boundingSphere.radius = 4;

  const fleshMat = (opts = {}) => {
    const m = new THREE.MeshStandardMaterial({ color: '#c98d80', roughness: 0.5, metalness: 0, transparent: true, ...opts });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uTime: U.time, uPulse: U.pulse, uRim: U.rim, uRimK: U.rimK });
      sh.vertexShader = 'uniform float uTime; uniform float uPulse;\n' + sh.vertexShader.replace('#include <morphtarget_vertex>',
        '#include <morphtarget_vertex>\n transformed += objectNormal * uPulse * (0.5 + 0.5*sin(uTime*2.1 + position.y*2.3 + position.z*1.7));');
      sh.fragmentShader = 'uniform vec3 uRim; uniform float uRimK;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 Vd = normalize(vViewPosition); float ndv = clamp(abs(dot(normal, Vd)), 0., 1.);
        totalEmissiveRadiance += uRim * (pow(1. - ndv, 2.8) * uRimK + pow(1. - ndv, 1.1) * 0.06) * diffuseColor.rgb * 1.6;`);
    };
    return m;
  };
  const bodyMat = fleshMat();
  const body = new THREE.Mesh(geo, bodyMat); body.renderOrder = 2;
  const embryo = new THREE.Group(); embryo.add(body); scene.add(embryo);

  /* ---------- skeleton (bones stage) & limbs ---------- */
  const fleshS = SHAPES.flesh;
  const at = (s, a, k) => { const v = new THREE.Vector3(); curve(s, fleshS.Rc, fleshS.len, fr); const r = fleshS.rad(s) * k;
    return v.set(fr.c.x + Math.cos(a) * r * fleshS.xs, fr.c.y + fr.n.y * Math.sin(a) * r, fr.c.z + fr.n.z * Math.sin(a) * r); };
  const boneMat = new THREE.MeshStandardMaterial({ color: '#f2e6cf', roughness: 0.4, emissive: ctx.gold, emissiveIntensity: 0, transparent: true, opacity: 0 });
  const skel = new THREE.Group(); embryo.add(skel); skel.renderOrder = 1;
  { // spine: vertebrae along the dorsal inside
    const vg = new THREE.SphereGeometry(1, 12, 8);
    const NV = 26, spine = new THREE.InstancedMesh(vg, boneMat, NV), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < NV; i++) { const s = -0.86 + i / (NV - 1) * 1.34; const pnt = at(s, -Math.PI / 2, 0.6);
      curve(s, fleshS.Rc, fleshS.len, fr); q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, fr.n.z, -fr.n.y));
      const w = 0.05 + 0.05 * Math.sqrt(1 - Math.abs(s)); m4.compose(pnt, q, new THREE.Vector3(w * 1.5, w * 0.7, w)); spine.setMatrixAt(i, m4); }
    skel.add(spine);
    // skull
    const hc = at(0.72, Math.PI / 2, 0.05);
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 3), new THREE.MeshStandardMaterial({ color: '#f2e6cf', emissive: ctx.gold, emissiveIntensity: 0, wireframe: true, transparent: true, opacity: 0 }));
    skull.position.copy(hc); skel.add(skull); skel.userData.skull = skull;
    // ribs
    for (let i = 0; i < 7; i++) { const s = -0.25 + i * 0.075; curve(s, fleshS.Rc, fleshS.len, fr); const r = fleshS.rad(s) * 0.78;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 32, Math.PI * 1.5), boneMat);
      rib.position.copy(fr.c); rib.lookAt(fr.c.clone().add(new THREE.Vector3(0, fr.n.z, -fr.n.y))); rib.rotateZ(Math.PI * 0.25 + Math.PI); skel.add(rib); }
  }
  const limbs = [];
  const limbMat = fleshMat({ color: '#d6977f' });
  const limbGeo = new THREE.CapsuleGeometry(0.13, 0.75, 6, 14), limbBone = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 8);
  [[0.32, 1], [0.32, -1], [-0.55, 1], [-0.55, -1]].forEach(([s, side], i) => {
    const g = new THREE.Group(); const base = at(s, Math.PI / 2 + side * 0.9, 0.85); g.position.copy(base);
    curve(s, fleshS.Rc, fleshS.len, fr);
    const dir = new THREE.Vector3(side * 0.55, fr.n.y * 0.7 + (i < 2 ? -0.35 : 0.2), fr.n.z * 0.9).normalize();
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const m = new THREE.Mesh(limbGeo, limbMat); m.position.y = 0.45; g.add(m);
    const b = new THREE.Mesh(limbBone, boneMat); b.position.y = 0.45; g.add(b);
    g.scale.setScalar(0.001); embryo.add(g); limbs.push(g);
  });

  /* ---------- clinging tendrils + nutrient stream (leech stage) ---------- */
  const R = rng(5), NT = 48, NP = lab ? 900 : 600;
  const tendA = [], tendB = [];
  for (let i = 0; i < NT; i++) { const s = (R() * 2 - 1) * 0.65; const a = Math.PI + (R() - 0.5) * 1.3; const pa = shapePos('leech', s, a, new THREE.Vector3());
    tendA.push(pa); tendB.push(new THREE.Vector3(WALL_X - 0.05, pa.y * 1.15 + (R() - .5) * .35, pa.z * 1.1 + (R() - .5) * .35)); }
  const tGeo = new THREE.BufferGeometry(); const tPos = new Float32Array(NT * 6); tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  const tend = new THREE.LineSegments(tGeo, new THREE.LineBasicMaterial({ color: '#ff8a70', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(tend);
  const sGeo = new THREE.BufferGeometry(); const sPos = new Float32Array(NP * 3), sPh = new Float32Array(NP), sId = new Uint16Array(NP);
  for (let i = 0; i < NP; i++) { sPh[i] = R(); sId[i] = (R() * NT) | 0; }
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const streamMat = new THREE.PointsMaterial({ color: '#ff9b6b', size: 0.07, map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const stream = new THREE.Points(sGeo, streamMat); scene.add(stream);

  /* ---------- amniotic motes ---------- */
  const NM = lab ? 700 : 900, mPos = new Float32Array(NM * 3), mBase = new Float32Array(NM * 3);
  for (let i = 0; i < NM; i++) { const r = 2 + R() * 9, u = R() * 2 - 1, t = R() * 6.283, q = Math.sqrt(1 - u * u); mBase.set([r * q * Math.cos(t), r * u, r * q * Math.sin(t)], i * 3); }
  const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  const motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ color: '#ffb8a0', size: 0.05, map: glowTex(), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(motes);

  /* ---------- stage-arrival sparks (particle life at each reveal) ---------- */
  const NB = 320, bPos = new Float32Array(NB * 3), bDir = new Float32Array(NB * 3), bLife = new Float32Array(NB).fill(9);
  for (let i = 0; i < NB; i++) { const u = R() * 2 - 1, th = R() * 6.283, q = Math.sqrt(1 - u * u), sp = 0.6 + R() * 1.6; bDir.set([q * Math.cos(th) * sp, u * sp, q * Math.sin(th) * sp], i * 3); }
  const bGeo = new THREE.BufferGeometry(); bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  const sparkMat = new THREE.PointsMaterial({ color: '#ffc6a8', size: 0.09, map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks = new THREE.Points(bGeo, sparkMat); sparks.frustumCulled = false; scene.add(sparks);
  let burstAt = -1e9;
  const fireSparks = col => { if (ctx.reduced) return; burstAt = performance.now(); sparkMat.color.copy(col).lerp(new THREE.Color('#fff1e0'), 0.45); sparks.position.copy(embryo.position).add(new THREE.Vector3(0, 0.3, 0)); };
  // flash sprite at the core when a stage lands
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ff9f80', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  flash.scale.setScalar(5); embryo.add(flash);

  /* ---------- motion choreography: squash spring, camera push, hover ---------- */
  const spr = { s: 0, v: 0 };          // body squash offset (anticipation -> overshoot -> settle)
  let camAt = -1e9, camOff = 0, camDir = 1, pendingArrive = -1;
  const baseRadius = rig.radius;
  const hover = { on: 0, k: 0, px: 0, py: 0, tx: 0, ty: 0 };
  const rayH = new THREE.Raycaster(), ndcH = new THREE.Vector2(), ctr = new THREE.Vector3();
  if (lab) ctx.onPointer((x, y) => {
    ndcH.set(x, y); hover.tx = x; hover.ty = y;
    rayH.setFromCamera(ndcH, ctx.camera); embryo.getWorldPosition(ctr); ctr.y += 0.4;
    const on = rayH.ray.distanceToPoint(ctr) < 1.55 ? 1 : 0;
    if (on && !hover.on && !ctx.reduced) spr.v -= 0.25; // a little flinch when touched
    hover.on = on; ctx.renderer.domElement.style.cursor = on ? 'pointer' : 'grab';
  });
  const kick = to => { // a stage change: contract first, then the morph overshoots and settles; camera leans in
    if (ctx.reduced) return;
    spr.v -= 0.9; camAt = performance.now(); camDir = to >= st.x ? 1 : -1; pendingArrive = to;
  };

  /* ---------- state ---------- */
  const start = Math.max(0, Math.min(last, p.start ?? 0));
  const st = { x: start, shown: start };
  const cols = stages.map(s => new THREE.Color(COLORS[s.shape] || '#c98d80'));
  const tmpC = new THREE.Color();
  const iLeech = idxOf('leech'), iBones = idxOf('bones'), iFlesh = idxOf('flesh'), iChew = idxOf('chewed');
  const wOf = (x, i) => (i < 0 ? 0 : Math.max(0, 1 - Math.abs(x - i)));

  let cap, ro, slider, btns = [];
  const capFor = i => { const s = stages[i]; return `<b><span lang="ar" dir="rtl">${s.ar}</span> · ${s.name}</b>${s.en ? ` — ${s.en}` : ''}<br>${s.caption || ''}${i === last && p.doneCaption ? `<br>${p.doneCaption}` : ''}`; };
  let shownCap = -1;
  const go = i => { if (i !== st.x) kick(i); st.x = i; slider?.set(i); btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); };
  if (lab) {
    cap = ui.caption('');
    slider = ui.slider('Stage', { min: 0, max: last, step: 0.01, value: start, format: v => stages[Math.round(v)].name }, v => { if (Math.round(v) !== Math.round(st.x)) kick(Math.round(v)); st.x = v; btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === Math.round(v)))); });
    stages.forEach((s, i) => btns.push(ui.button(`<span lang="ar" dir="rtl">${s.ar}</span>&nbsp; ${s.name}`, () => go(i))));
    btns[start].setAttribute('aria-pressed', 'true');
  }

  let lastNow = performance.now();
  return {
    update(t) {
      const now = performance.now(), rdt = Math.min(0.5, (now - lastNow) / 1000); lastNow = now;
      U.time.value = t;
      if (!lab) { // ambient: drift through the stages and back
        const ph = (now / 1000) * 0.1 % (2 * last); const tri = ph < last ? ph : 2 * last - ph; const f = tri - Math.floor(tri);
        st.x = Math.min(last, Math.floor(tri) + sstep(0.55, 1, f));
      }
      const k = 1 - Math.pow(1 - 0.06, rdt * 60);
      st.shown += (st.x - st.shown) * k; if (ctx.reduced) st.shown = st.x;
      const x = st.shown;

      // squash spring + camera lean + arrival burst
      { const h = Math.min(rdt, 0.05), n = Math.max(1, Math.ceil(rdt / h));
        for (let k2 = 0; k2 < n; k2++) { spr.v += (-spr.s * 110 - spr.v * 9) * (rdt / n); spr.s += spr.v * (rdt / n); } }
      if (ctx.reduced) spr.s = spr.v = 0;
      const sq = Math.max(-0.2, Math.min(0.2, spr.s));
      embryo.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
      if (pendingArrive >= 0 && Math.abs(st.shown - pendingArrive) < 0.12) { const ci = Math.round(pendingArrive); pendingArrive = -1; fireSparks(cols[ci] || cols[0]); spr.v += 0.5; }
      const ca = (now - camAt) / 1000, env = ca < 0.8 ? sstep(0, 0.8, ca) : Math.exp(-(ca - 0.8) * 0.9);
      if (lab) { rig.radius = baseRadius - 1.15 * env; const o = 0.22 * env * camDir; rig.theta += o - camOff; camOff = o; }
      { const ba = (now - burstAt) / 1000; const live = ba < 2.4;
        sparks.visible = live; flash.material.opacity = live ? Math.max(0, 0.55 * (1 - ba / 0.6)) : 0;
        if (live) { const e2 = 1 - Math.exp(-ba * 2.2);
          for (let i = 0; i < NB; i++) { const j = i * 3, w = 1 + 0.25 * Math.sin(i * 1.7); bPos[j] = bDir[j] * e2 * 1.6 * w; bPos[j + 1] = bDir[j + 1] * e2 * 1.6 * w + ba * 0.25; bPos[j + 2] = bDir[j + 2] * e2 * 1.6 * w; }
          bGeo.attributes.position.needsUpdate = true; sparkMat.opacity = Math.max(0, 1 - ba / 2.4) * 0.9; sparkMat.size = 0.09 * (1 - ba / 3); } }
      // hover: rim brightens, heartbeat quickens; gentle parallax of the form toward the cursor
      const hk = 1 - Math.pow(1 - 0.08, rdt * 60);
      hover.k += (hover.on - hover.k) * hk; hover.px += (hover.tx - hover.px) * hk * 0.6; hover.py += (hover.ty - hover.py) * hk * 0.6;
      if (!ctx.reduced) { embryo.rotation.y = hover.px * 0.22; embryo.rotation.z = -hover.py * 0.06; }

      // morph influences
      const inf = body.morphTargetInfluences;
      for (let i = 1; i < NS; i++) inf[i - 1] = wOf(x, i);
      tmpC.setRGB(0, 0, 0); for (let i = 0; i < NS; i++) { const w = wOf(x, i); if (w) tmpC.r += cols[i].r * w, tmpC.g += cols[i].g * w, tmpC.b += cols[i].b * w; }
      bodyMat.color.copy(tmpC);

      const wL = wOf(x, iLeech), wB = wOf(x, iBones), wC = wOf(x, iChew);
      const afterBones = iBones >= 0 ? sstep(iBones - 0.7, iBones, x) : 0;
      const limbK = Math.max(iBones >= 0 ? sstep(iBones - 0.6, iBones, x) : 0, iFlesh >= 0 ? sstep(iFlesh - 0.6, iFlesh, x) : 0);
      // flesh turns translucent over the bones, then clothes them again
      const op = 1 - 0.72 * wB;
      bodyMat.opacity = op; bodyMat.depthWrite = op > 0.97; limbMat.opacity = op; limbMat.depthWrite = op > 0.97;
      const clothed = iFlesh > iBones && iBones >= 0 ? sstep(iFlesh - 0.75, iFlesh - 0.05, x) : 0;
      const boneVis = afterBones * (1 - clothed);
      boneMat.opacity = boneVis; boneMat.emissiveIntensity = 0.15 + 0.75 * wB;
      const skull = skel.userData.skull; skull.material.opacity = boneVis * (0.25 + 0.5 * wB); skull.material.emissiveIntensity = 0.2 + 0.8 * wB;
      skel.visible = boneVis > 0.01; limbs.forEach(g => { g.children[1].visible = boneVis > 0.01; });
      limbs.forEach(g => g.scale.setScalar(Math.max(0.001, limbK)));
      U.rimK.value = 0.38 + 0.25 * wOf(x, 0) + 0.15 * wB + 0.22 * hover.k + 0.35 * Math.max(0, flash.material.opacity);
      U.pulse.value = 0.012 + 0.01 * wL + 0.012 * hover.k;

      // the leech clings to the wall
      embryo.position.x = -1.0 * wL - 0.35 * wC;
      embryo.position.y = Math.sin(now / 1000 * 0.6) * 0.06;
      embryo.rotation.x = Math.sin(now / 1000 * (0.35 + 0.5 * hover.k)) * 0.05;
      wallMat.uniforms.uCling.value = wL;
      tend.material.opacity = wL * 0.55; stream.material.opacity = wL * 0.9;
      if (wL > 0.01) {
        const ex = embryo.position.x, ey = embryo.position.y;
        for (let i = 0; i < NT; i++) { const A = tendA[i], B = tendB[i];
          tPos[i * 6] = A.x + ex; tPos[i * 6 + 1] = A.y + ey; tPos[i * 6 + 2] = A.z; tPos[i * 6 + 3] = B.x; tPos[i * 6 + 4] = B.y; tPos[i * 6 + 5] = B.z; }
        tGeo.attributes.position.needsUpdate = true;
        const tt = now / 1000;
        for (let i = 0; i < NP; i++) { const A = tendA[sId[i]], B = tendB[sId[i]], u = (sPh[i] + tt * 0.35) % 1;
          const w = Math.sin(u * Math.PI) * 0.05 * Math.sin(i + tt * 3);
          sPos[i * 3] = B.x + (A.x + ex - B.x) * u; sPos[i * 3 + 1] = B.y + (A.y + ey - B.y) * u + w; sPos[i * 3 + 2] = B.z + (A.z - B.z) * u + w; }
        sGeo.attributes.position.needsUpdate = true;
      }

      // motes drift
      const tt = now / 1000;
      for (let i = 0; i < NM; i++) { const j = i * 3; mPos[j] = mBase[j] + Math.sin(tt * 0.13 + i) * 0.3; mPos[j + 1] = mBase[j + 1] + Math.sin(tt * 0.09 + i * 1.7) * 0.4; mPos[j + 2] = mBase[j + 2] + Math.cos(tt * 0.11 + i * 0.6) * 0.3; }
      mGeo.attributes.position.needsUpdate = true;

      if (lab) {
        rig.target.x += (embryo.position.x * 0.6 - rig.target.x) * k;
        const ci = Math.round(x);
        if (ci !== shownCap && Math.abs(x - ci) < 0.3) { shownCap = ci; cap.set(capFor(ci)); }
        if (x > last - 0.08) ctx.done();
      }
    },
    dispose() { geo.dispose(); },
  };
}
