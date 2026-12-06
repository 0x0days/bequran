// GLOBE — a living Earth. Real (coarse) continents baked into an elevation map, a shader that floods it to any
// sea level with smooth coastlines, sun-lit oceans with glint, deserts / forest / ice by latitude, city lights on
// the night side, drifting clouds and a sun-aware atmosphere. Pins with depth beams; an orbiting, cratered Moon.
// params:
//   mode: 'ratio' | 'pin' | 'moon'
//   ratio: { a: {label, value, color}, b: {label, value, color}, measured: 71 }   (a = sea, b = land)
//   pin:   { lat, lon, label, sub, depth }    (depth > 0 draws a shaft down into the crust)
//   moon:  { label, sub, verses }             (Moon on its orbit; launch a craft to it)
import { stars, glowTex, fbm3, rng, label, latLon, fmt } from './util.js';

/* ---------- coarse continent outlines, [lat, lon] ---------- */
const LAND = [
  // North America
  [[71, -156], [70, -141], [69, -130], [70, -115], [68, -100], [72, -95], [69, -82], [64, -78], [60, -70], [58, -63], [52, -56], [47, -53], [45, -61], [44, -66], [41, -70], [35, -75], [30, -81], [25, -80], [30, -84], [29, -89], [29, -95], [26, -97], [21, -97], [19, -96], [21, -87], [18, -88], [15, -84], [11, -83], [9, -79], [8, -77], [7, -80], [9, -85], [13, -88], [16, -95], [20, -105], [23, -110], [31, -113], [32, -117], [38, -123], [43, -124], [48, -125], [54, -131], [58, -137], [60, -147], [58, -153], [55, -162], [59, -162], [61, -166], [65, -168], [68, -166]],
  [[76, -120], [78, -100], [76, -85], [73, -80], [70, -68], [64, -64], [66, -74], [70, -80], [72, -95], [72, -115]], // Arctic islands / Baffin
  [[83, -35], [82, -60], [78, -72], [76, -68], [70, -55], [65, -52], [60, -44], [62, -41], [66, -36], [70, -22], [76, -19], [81, -12]], // Greenland
  [[66, -23], [66, -15], [64, -14], [63, -20], [64, -22]], // Iceland
  [[23, -84], [23, -80], [20, -74], [20, -78]], // Cuba
  // South America
  [[12, -72], [11, -64], [8, -60], [5, -52], [0, -50], [-3, -41], [-5, -35], [-10, -36], [-15, -39], [-23, -42], [-25, -48], [-30, -50], [-35, -55], [-38, -57], [-41, -63], [-46, -67], [-50, -69], [-54, -68], [-55, -70], [-52, -75], [-45, -74], [-37, -73], [-30, -71], [-18, -70], [-14, -76], [-6, -81], [-2, -81], [2, -79], [7, -77], [9, -76], [11, -74]],
  // Eurasia
  [[36, -6], [37, -9], [43, -9], [44, -1], [47, -2], [48, -5], [49, 0], [51, 2], [53, 5], [54, 9], [58, 6], [62, 5], [66, 13], [70, 20], [71, 28], [69, 33], [67, 41], [68, 44], [69, 60], [73, 70], [72, 80], [76, 100], [77, 105], [73, 113], [72, 130], [71, 140], [70, 160], [69, 170], [66, 179.9], [62, 179.9], [60, 170], [59, 163], [52, 158], [57, 156], [59, 152], [59, 143], [54, 137], [53, 141], [48, 140], [43, 135], [39, 128], [35, 129], [35, 126], [38, 125], [40, 122], [37, 120], [35, 119], [31, 122], [25, 119], [22, 114], [21, 110], [22, 107], [18, 106], [11, 109], [9, 105], [10, 104], [13, 100], [7, 100], [1, 104], [3, 101], [8, 98], [16, 97], [17, 95], [22, 92], [22, 89], [19, 85], [16, 82], [13, 80], [10, 80], [8, 77], [11, 76], [18, 73], [21, 72], [23, 68], [25, 66], [25, 58], [27, 56], [30, 50], [29, 48], [27, 50], [25, 51], [24, 54], [26, 56], [22, 60], [18, 57], [15, 52], [12.8, 45], [12.6, 43.4], [16.9, 42.6], [21.5, 39.2], [25, 37.3], [28, 35.2], [29.5, 35], [27.8, 34.3], [29.9, 32.6], [31.2, 32.3], [31.5, 34.4], [32.8, 35], [34.4, 35.8], [36.6, 36.2], [36.7, 34.6], [36.1, 33], [36.9, 30.7], [36.6, 28.2], [38.4, 26.7], [40, 26.2], [38, 24], [37, 22], [40, 20], [42, 19], [45, 13], [44, 12], [42, 15], [40, 18], [38, 16], [40, 15], [42, 12], [44, 9], [43, 5], [43, 3], [41, 2], [38, 0], [37, -2]],
  [[66, -180], [69, -180], [66, -170], [64, -173]], // Chukotka tip
  [[38.2, 12.4], [38.3, 15.6], [36.7, 15.1], [37.5, 12.5]], // Sicily
  [[41.2, 9.2], [40.9, 9.8], [39.1, 9.6], [38.9, 8.4], [40.6, 8.2]], [[43, 9.4], [41.4, 9.2], [41.9, 8.6]], // Sardinia, Corsica
  [[35.5, 23.6], [35.3, 26.3], [35, 24.8]], [[35.6, 34.6], [34.6, 33.9], [34.7, 32.3], [35.3, 32.9]], // Crete, Cyprus
  [[58, -5], [58, -3], [55, -1.5], [53, 0], [51, 1], [50, -5], [52, -5], [54, -3], [55, -5]], // Britain
  [[55, -7], [54, -6], [52, -6], [51, -10], [54, -10]], // Ireland
  [[45, 142], [41, 141], [35, 140], [34, 135], [33, 130], [35, 133], [38, 138], [41, 140]], // Japan
  [[9, 80], [6, 80], [7, 82]], // Sri Lanka
  [[5, 95], [-6, 106], [-3, 106], [2, 101]], // Sumatra
  [[7, 117], [1, 119], [-4, 116], [-3, 110], [1, 109]], // Borneo
  [[-6, 106], [-8, 106], [-8, 114], [-7, 114]], // Java
  [[-1, 131], [-2, 141], [-9, 147], [-10, 150], [-8, 143], [-9, 141], [-5, 135]], // New Guinea
  [[18, 121], [14, 124], [7, 126], [7, 122], [14, 120]], // Philippines
  // Africa
  [[31, 32], [31, 25], [33, 20], [30, 19], [32, 15], [33, 11], [37, 10], [37, 3], [35, -2], [36, -6], [34, -7], [30, -10], [27, -13], [21, -17], [15, -17], [11, -15], [8, -13], [5, -8], [4, -2], [6, 2], [4, 7], [4, 9], [1, 9], [-5, 12], [-12, 13], [-17, 12], [-23, 14], [-29, 16], [-34, 18], [-35, 20], [-34, 26], [-30, 31], [-25, 33], [-20, 35], [-15, 40], [-10, 40], [-4, 39], [2, 42], [5, 47], [10, 51], [12, 51], [11, 44], [11.6, 43.1], [15.6, 39.5], [19.6, 37.2], [23.9, 35.8], [27.3, 33.8], [29.9, 32.5]],
  [[-12, 49], [-16, 50], [-25, 47], [-25, 44], [-16, 44]], // Madagascar
  // Australia + NZ
  [[-11, 142], [-17, 141], [-12, 136], [-12, 131], [-15, 129], [-14, 126], [-20, 119], [-22, 114], [-27, 114], [-34, 115], [-35, 118], [-32, 128], [-32, 133], [-35, 136], [-38, 140], [-39, 146], [-37, 150], [-33, 152], [-28, 153], [-24, 152], [-19, 147], [-15, 145]],
  [[-41, 145], [-43, 147], [-41, 148]],
  [[-35, 173], [-41, 176], [-42, 174], [-46, 170], [-44, 168], [-41, 172]],
];
const LAKES = [
  [[63, -94], [60, -94], [57, -92], [55, -85], [52, -80], [56, -77], [60, -78], [63, -82]], // Hudson Bay
  [[41, 28], [42, 41], [45, 40], [47, 31], [44, 29]], // Black Sea
  [[37, 50], [37, 54], [42, 53], [47, 53], [47, 49], [43, 47], [40, 50]], // Caspian
  [[60, 22], [66, 25], [65, 21], [60, 18], [56, 16], [55, 20], [57, 21]], // Baltic
];
const RANGES = [ // mountain spines, [lat, lon] polylines
  [[36, 70], [35, 76], [30, 81], [28, 87], [28, 95], [26, 98]], [[34, 80], [33, 90], [32, 97]], // Himalaya + Tibet
  [[10, -73], [-5, -78], [-18, -69], [-30, -70], [-40, -71], [-52, -73]], // Andes
  [[62, -142], [55, -127], [49, -116], [43, -110], [36, -106]], // Rockies
  [[45, 6], [46.5, 10], [47, 14]], [[43, 41], [42, 46]], [[38, 48], [33, 51], [29, 54]], // Alps, Caucasus, Zagros
  [[9, 38], [2, 37], [-4, 36]], [[-72, -70], [-80, 40], [-78, 150]], // East Africa, Antarctica
];

const NOISE = `
float hash(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p, int o){ float a = .5, s = 0.; for(int i = 0; i < 6; i++){ if(i >= o) break; s += a*noise(p); p = p*2.03 + 1.7; a *= .5; } return s; }
`;

/* ---------- elevation map (equirect, matches SphereGeometry UVs and util.latLon) ----------
   Mount cost matters on slow phones, so: a small 256×128 map is baked synchronously (≈6× cheaper than full res) and
   fixes the normalisation + the sea-level percentile (area-weighted histogram, no sort). The full 640×320 map is then
   refined row by row in idle time and swapped in; both are cached for the page, so later mounts are instant. */
const BAKE = {};
function masks(W, H) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
  const P = ([la, lo]) => [(lo + 180) / 360 * W, (90 - la) / 180 * H];
  const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((q, i) => { const [x, y] = P(q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); };
  const draw = blur => {
    g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.filter = blur ? `blur(${blur}px)` : 'none';
    LAND.forEach(l => poly(l, '#fff')); g.fillStyle = '#fff'; g.fillRect(0, (90 + 68) / 180 * H, W, H); // Antarctica
    poly([[-63, -58], [-68, -66], [-72, -75], [-70, -55]], '#fff');
    LAKES.forEach(l => poly(l, '#000'));
    return g.getImageData(0, 0, W, H).data;
  };
  const m1 = draw(W / 400), m2 = draw(W / 60);
  g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.filter = `blur(${W / 300}px)`; g.strokeStyle = '#fff'; g.lineWidth = W / 200; g.lineCap = g.lineJoin = 'round';
  RANGES.forEach(r => { g.beginPath(); r.forEach((q, i) => { const [x, y] = P(q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); });
  return { m1, m2, mt: g.getImageData(0, 0, W, H).data };
}
// bake rows [y0, y1) of raw elevation + channels into `data` (half floats, rows bottom-up); returns min/max of raw e
function bakeRows(THREE, W, H, M, y0, y1, raw, data, norm) {
  const h = THREE.DataUtils.toHalfFloat, one = h(1); let lo = 1e9, hi = -1e9;
  for (let y = y0; y < y1; y++) {
    const lat = 90 - (y + .5) / H * 180, pr = (90 - lat) * Math.PI / 180, sp = Math.sin(pr), cp = Math.cos(pr);
    for (let x = 0; x < W; x++) {
      const t = ((x + .5) / W) * Math.PI * 2, i = y * W + x, o = ((H - 1 - y) * W + x) * 4;
      const vx = -sp * Math.cos(t), vy = cp, vz = sp * Math.sin(t);
      const n = fbm3(vx * 2.3 + 11, vy * 2.3, vz * 2.3 - 5, 4), f = fbm3(vx * 9, vy * 9, vz * 9, 2);
      const a = M.m1[i * 4] / 255, b = M.m2[i * 4] / 255, mm = M.mt[i * 4] / 255;
      const e = 0.62 * (a - .5) + 0.3 * b + 0.32 * n + 0.07 * f + 0.55 * mm * b;
      if (e < lo) lo = e; if (e > hi) hi = e;
      if (raw) raw[i] = e; else data[o] = h((e - norm.lo) / (norm.hi - norm.lo));
      data[o + 1] = h(mm); data[o + 2] = h(b); data[o + 3] = one;
    }
  }
  return [lo, hi];
}
function elevTex(THREE, data, W, H) {
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true; return tex;
}
function bakeCoarse(THREE) {
  if (BAKE.coarse) return BAKE.coarse;
  const W = 256, H = 128, N = W * H, raw = new Float32Array(N), data = new Uint16Array(N * 4);
  const [lo, hi] = bakeRows(THREE, W, H, masks(W, H), 0, H, raw, data);
  const h = THREE.DataUtils.toHalfFloat;
  // area-weighted histogram of normalised elevation -> sea level that leaves `landPct` % of the surface dry
  const B = 2048, hist = new Float64Array(B); let s = 0;
  for (let y = 0; y < H; y++) {
    const w = Math.max(1e-4, Math.sin((y + .5) / H * Math.PI));
    for (let x = 0; x < W; x++) {
      const i = y * W + x, e = (raw[i] - lo) / (hi - lo);
      data[((H - 1 - y) * W + x) * 4] = h(e); hist[Math.min(B - 1, (e * B) | 0)] += w; s += w;
    }
  }
  const cum = new Float64Array(B); let c = 0; for (let k = 0; k < B; k++) { c += hist[k]; cum[k] = c; }
  const seaFor = landPct => {
    const goal = s * (1 - landPct / 100); let k = 0; while (k < B - 1 && cum[k] < goal) k++;
    const prev = k ? cum[k - 1] : 0, fr = hist[k] ? (goal - prev) / hist[k] : 0;
    return (k + Math.min(1, Math.max(0, fr))) / B;
  };
  return (BAKE.coarse = { W, H, data, seaFor, norm: { lo, hi } });
}
// full-resolution refinement, resumable across mounts; calls onDone(data) when finished
function refineFine(THREE, norm, alive, onDone) {
  const W = 640, H = 320;
  if (BAKE.fine?.done) { onDone(BAKE.fine.data, W, H); return; }
  const job = BAKE.fine || (BAKE.fine = { y: 0, data: new Uint16Array(W * H * 4), M: null, done: false });
  const ric = window.requestIdleCallback ? (cb => requestIdleCallback(cb, { timeout: 120 })) : (cb => setTimeout(() => cb({ timeRemaining: () => 8 }), 30));
  const work = dl => {
    if (!alive()) return;
    if (job.done) { onDone(job.data, W, H); return; }
    if (!job.M) { job.M = masks(W, H); ric(work); return; }
    const t0 = performance.now(), budget = Math.max(4, Math.min(12, dl.timeRemaining?.() ?? 8));
    while (job.y < H && performance.now() - t0 < budget) { const y1 = Math.min(H, job.y + 4); bakeRows(THREE, W, H, job.M, job.y, y1, null, job.data, norm); job.y = y1; }
    if (job.y < H) { ric(work); return; }
    job.done = true; job.M = null; onDone(job.data, W, H);
  };
  ric(work);
}

export default function create(ctx) {
  const { THREE, scene, params: p, rig, ui, mode, camera } = ctx;
  const hero = mode === 'hero', lab = mode === 'lab';
  const R = 3, tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const step = dt => ctx.reduced ? 0 : dt;
  let realDt = 1 / 60, lastNow = performance.now();
  const K = k => 1 - Math.pow(1 - k, realDt * 60);
  rig.radius = hero ? 12.5 : 10.5; rig.phi = 1.25; rig.theta = 0.4;
  if (hero) { rig.target.set(0, 3.1, 0); rig.radius = 8.2; rig.phi = 1.42; } // planet as a horizon under the title

  scene.add(stars(3000, 160, 0.7));
  const SUN = new THREE.Vector3(10, 3, 1.2).normalize();
  const sunL = new THREE.DirectionalLight(0xfff1dc, 2.4); sunL.position.copy(SUN).multiplyScalar(20); scene.add(sunL);
  scene.add(new THREE.AmbientLight(0x334466, 0.25));
  // a distant sun glow, so the light has a source
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(1.6, 1.35, 1.0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sunGlow.position.copy(SUN).multiplyScalar(140); sunGlow.scale.setScalar(26); scene.add(sunGlow);

  /* ---------- Earth ---------- */
  const coarse = bakeCoarse(THREE), { seaFor } = coarse;
  let tex = elevTex(THREE, coarse.data, coarse.W, coarse.H), alive = true;
  const seaTint = p.ratio?.a?.color ? new THREE.Color(p.ratio.a.color) : new THREE.Color('#0e6aa0');
  const measuredLand = 100 - (p.ratio?.measured ?? 71);
  const uni = {
    uElev: { value: tex }, uSea: { value: seaFor(measuredLand) }, uSea0: { value: seaFor(29) }, uSun: { value: SUN }, uTime: { value: 0 },
    uTexel: { value: new THREE.Vector2(1 / coarse.W, 1 / coarse.H) }, uShallow: { value: seaTint.clone().multiplyScalar(.35) },
  };
  const earthMat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vObj; varying vec3 vW; varying vec3 vE;
      void main(){ vUv = uv; vObj = normalize(position); vN = normalize(mat3(modelMatrix)*normal); vE = normalize(mat3(modelMatrix)*(cross(vec3(0.,1.,0.), normal) + vec3(1e-4, 0., 0.))); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D uElev; uniform float uSea; uniform float uSea0; uniform vec3 uSun; uniform float uTime; uniform vec2 uTexel; uniform vec3 uShallow;
      varying vec2 vUv; varying vec3 vN; varying vec3 vObj; varying vec3 vW; varying vec3 vE;
      ${NOISE}
      void main(){
        vec4 E = texture2D(uElev, vUv);
        float det = fbm(vObj*38., 3) - .5;
        float e = E.r + det*.018, d = e - uSea;
        float lat = asin(clamp(vObj.y, -1., 1.)), alat = abs(lat)*57.2958;
        // relief normal from the height map
        float ex = texture2D(uElev, vUv + vec2(uTexel.x, 0.)).r - texture2D(uElev, vUv - vec2(uTexel.x, 0.)).r;
        float ey = texture2D(uElev, vUv + vec2(0., uTexel.y)).r - texture2D(uElev, vUv - vec2(0., uTexel.y)).r;
        ex /= 640.*uTexel.x; ey /= 320.*uTexel.y; // same relief strength at either bake resolution
        vec3 N = normalize(vN);
        vec3 east = normalize(vE - N*dot(vE, N)), north = cross(N, east);
        float land = smoothstep(-.002, .002, d);
        vec3 Nl = normalize(N - (east*ex/max(cos(lat), .3) + north*ey)*1.6*(.15 + E.g)*smoothstep(.01, .06, d));
        vec3 V = normalize(cameraPosition - vW), L = normalize(uSun);
        float ndl = dot(N, L), dl = max(dot(Nl, L), 0.);
        // ---- land
        float n2 = fbm(vObj*6., 4);
        float dry = smoothstep(.45, .8, exp(-pow((alat - 23.)/11., 2.)) + (n2 - .5)*.9 - E.b*.15);
        vec3 forest = mix(vec3(.025,.06,.018), vec3(.06,.08,.03), n2);
        vec3 desert = mix(vec3(.30,.20,.09), vec3(.42,.30,.15), fbm(vObj*14., 2));
        vec3 lc = mix(forest, desert, dry);
        lc = mix(lc, vec3(.09,.085,.06), smoothstep(52., 66., alat));                  // tundra
        float hgt = e - uSea0 + E.g*.12;
        lc = mix(lc, vec3(.13,.11,.09), smoothstep(.10, .22, hgt));                     // rock
        float snow = max(smoothstep(.2, .3, hgt + det*.05), smoothstep(66., 72., alat + det*8.));
        lc = mix(lc, vec3(.62,.66,.7), snow);
        lc = mix(vec3(.34,.29,.18), lc, smoothstep(.0, .012, d));                       // beach
        // ---- ocean
        float depth = -d;
        vec3 oc = mix(uShallow, vec3(.004,.018,.05), smoothstep(.0, .09, depth));
        oc = mix(oc, vec3(.55,.6,.66), smoothstep(73., 78., alat + det*6.));            // sea ice
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.), 140.) * (1. - land) * (1. - smoothstep(73., 78., alat));
        float fres = pow(1. - max(dot(N, V), 0.), 4.);
        vec3 base = mix(oc, lc, land);
        float day = smoothstep(-.12, .25, ndl);
        vec3 col = base * (mix(dl, max(ndl, 0.), 1. - land) * 1.25 + .015) * day;
        col += vec3(1.,.9,.75) * spec * .35 * day + vec3(.1,.25,.45) * fres * .35 * day * (1. - land);
        col += vec3(.35,.12,.04) * exp(-pow((ndl - .04)*14., 2.)) * .08;                       // warm terminator
        // ---- city lights on the night side
        float city = smoothstep(.6, .74, fbm(vObj*55., 3) + (1. - dry)*.12) * land * (1. - snow) * (1. - smoothstep(.0, .02, d - .09));
        col += vec3(1.,.62,.28) * city * (1. - smoothstep(-.2, .05, ndl)) * 1.2;
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 160, 100), earthMat);
  refineFine(THREE, coarse.norm, () => alive, (data, w, h) => {
    if (!alive) return; const old = tex; tex = elevTex(THREE, data, w, h);
    uni.uElev.value = tex; uni.uTexel.value.set(1 / w, 1 / h); old.dispose();
  });
  const globe = new THREE.Group(); globe.add(earth); scene.add(globe);
  globe.rotation.z = 0.41; // axial tilt

  const cloudU = { uSun: uni.uSun, uTime: uni.uTime };
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 120, 80), new THREE.ShaderMaterial({
    uniforms: cloudU, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vObj; varying vec3 vN; void main(){ vObj = normalize(position); vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uSun; uniform float uTime; varying vec3 vObj; varying vec3 vN; ${NOISE}
      void main(){
        vec3 q = vObj*3.2 + vec3(uTime*.01, 0., 0.);
        float w = fbm(q*1.3, 3);
        float f = fbm(q + vec3(w*1.6, w*.8, -w), 5);
        float lat = abs(vObj.y);
        float band = .9 + .25*exp(-pow((lat - .0)/.18, 2.)) + .2*smoothstep(.45, .75, lat) - .45*exp(-pow((lat - .38)/.13, 2.));
        float a = smoothstep(.55, .76, f*band) * .8;
        float l = smoothstep(-.15, .35, dot(normalize(vN), normalize(uSun)));
        gl_FragColor = vec4(vec3(.44,.46,.49)*l + vec3(.02,.025,.04), a*(.25 + .75*l));
      }`,
  }));
  globe.add(clouds);

  // sun-aware atmosphere: a thin limb on the surface + a soft outer halo
  const atmoMat = (back, k) => new THREE.ShaderMaterial({
    uniforms: { uSun: uni.uSun }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: back ? THREE.BackSide : THREE.FrontSide,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float mu = dot(N, V);
        float f = ${back ? 'pow(clamp(1. - abs(mu)*1.0, 0., 1.), 3.) * smoothstep(.0, .35, abs(mu))*3.' : 'pow(1. - max(mu, 0.), 3.5)'};
        float s = smoothstep(-.35, .5, dot(N, normalize(uSun)));
        vec3 c = mix(vec3(.6,.25,.1), vec3(.25,.55,1.), smoothstep(.0, .4, s)) * s * s;
        gl_FragColor = vec4(c*f*${k.toFixed(2)}, 1.); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.02, 96, 64), atmoMat(false, 0.6)));
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.12, 96, 64), atmoMat(true, 0.22)));

  let spin = hero ? 0.05 : 0.03, sea = uni.uSea.value, seaTarget = sea;
  const updaters = [];

  /* ---------- ratio mode: flood or drain the planet ---------- */
  if (p.mode === 'ratio' && p.ratio && lab) {
    const a = p.ratio.a, b = p.ratio.b, quranLand = b.value / (a.value + b.value) * 100;
    const ro = ui.readout(`${a.label} · ${b.label}`, '');
    const show = x => ro.set(`${fmt(100 - x, 1)}% · ${fmt(x, 1)}%`);
    const slider = ui.slider(`${b.label} share`, { min: 5, max: 60, step: 0.1, value: measuredLand, format: x => fmt(x, 1) + '%' }, x => { run = null; seaTarget = seaFor(x); show(x); });
    show(measuredLand);
    const cap = ui.caption(`Drag the globe. Scrub the slider to flood or drain the planet.`);
    let run = null;
    const go = (x, html) => {
      const o = { x: +slider.el.value }; run = o; cap.set(html);
      ctx.tween(o, { x }, { duration: 2.2, ease: 'power2.inOut' }).then(() => { if (run === o) run = null; ctx.done(); });
    };
    updaters.push(() => { if (run) { slider.set(run.x); seaTarget = seaFor(run.x); show(run.x); } });
    ui.button(`Quran: ${a.value} ${a.label.toLowerCase()} · ${b.value} ${b.label.toLowerCase()}`, () => go(quranLand, `<b>${a.value} ÷ ${a.value + b.value} = ${fmt(100 - quranLand, 2)}%</b> ${a.label.toLowerCase()}, as counted in the text.`));
    ui.button(`Measured: ${p.ratio.measured ?? 71}% ocean`, () => go(measuredLand, `Earth's surface as measured from orbit: <b>${p.ratio.measured ?? 71}% ocean</b>.`));
  }

  /* ---------- pin mode: a location with a depth shaft ---------- */
  if (p.pin) {
    const pt = latLon(p.pin.lat, p.pin.lon, R * 1.003), nrm = pt.clone().normalize();
    const pin = new THREE.Group(); earth.add(pin); let pinScale = 1;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), new THREE.MeshBasicMaterial({ color: ctx.accent.clone().multiplyScalar(1.4), transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.copy(nrm).multiplyScalar(R + .5); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm); pin.add(beam);
    const rings = [0, 1, 2].map(i => { const m = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.075, 48), new THREE.MeshBasicMaterial({ color: ctx.accent.clone().multiplyScalar(1.6), side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.copy(pt); m.lookAt(pt.clone().multiplyScalar(2)); m.userData.ph = i / 3; pin.add(m); return m; });
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.accent.clone().multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    dot.position.copy(pt); dot.scale.setScalar(.22); pin.add(dot);
    if (p.pin.depth) { // the hollow, drawn as a glowing shaft into the crust
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.004, 0.6, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, .45, .2), transparent: true, opacity: .9 }));
      shaft.position.copy(nrm).multiplyScalar(R - .3); shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm); pin.add(shaft);
    }
    updaters.push(t => { for (const m of rings) { const k = (t * .5 + m.userData.ph) % 1; m.scale.setScalar((1 + k * 3.5) * pinScale); m.material.opacity = (1 - k) * .9; } dot.scale.setScalar(.22 * pinScale); });
    // start with the pin coming round the limb
    earth.rotation.y = (hero ? 0.4 : -0.1) - Math.atan2(pt.x, pt.z);
    if (lab) {
      const tag = label(p.pin.label || '', { size: .3, bg: 'rgba(7,8,12,.72)' }); tag.material.depthTest = false; scene.add(tag);
      const sea0 = label('sea level · 0 m', { size: .16, color: '#9fc4dc' }), low = label(`−${fmt(p.pin.depth || 0)} m`, { size: .2, color: '#ffb38a' });
      sea0.material.opacity = low.material.opacity = 0; scene.add(sea0, low);
      const wp = new THREE.Vector3(), wn = new THREE.Vector3(), up = new THREE.Vector3();
      updaters.push(() => {
        earth.updateMatrixWorld(); wp.copy(pt).applyMatrix4(earth.matrixWorld); wn.copy(wp).normalize();
        up.set(0, 1, 0).applyQuaternion(camera.quaternion);
        const s = camera.position.distanceTo(wp) / 7.5; pinScale = s;
        tag.position.copy(wp).addScaledVector(wn, .25 * s).addScaledVector(up, .55 * s); tag.scale.set(tag.userData.sx * s, tag.userData.sy * s, 1);
        const right = tmp2.set(1, 0, 0).applyQuaternion(camera.quaternion);
        sea0.position.copy(wp).addScaledVector(right, .55 * s).addScaledVector(up, .06 * s); sea0.scale.set(sea0.userData.sx * s, sea0.userData.sy * s, 1);
        low.position.copy(wp).addScaledVector(right, .4 * s).addScaledVector(up, -.2 * s); low.scale.set(low.userData.sx * s, low.userData.sy * s, 1);
        tag.visible = wn.dot(tmp.copy(camera.position).normalize()) > .15;
      });
      for (const l of [tag, sea0, low]) { l.userData.sx = l.scale.x; l.userData.sy = l.scale.y; }
      const cap = ui.caption(p.pin.sub || '');
      ui.button('Fly to it', () => {
        spin = 0; rig.autoRotate = 0;
        // turn the planet (not the camera) so the pin comes round on the sunlit side, facing us
        const r0 = earth.rotation.y; let r1 = r0;
        for (let k = 0; k < 3; k++) { earth.rotation.y = r1; globe.updateMatrixWorld(true); wp.copy(pt).applyMatrix4(earth.matrixWorld); let d = rig.theta + .15 - Math.atan2(wp.x, wp.z); d = Math.atan2(Math.sin(d), Math.cos(d)); r1 += d; }
        const ph = Math.acos(wp.y / wp.length()); earth.rotation.y = r0;
        ctx.tween(earth.rotation, { y: r1 }, { duration: 3, ease: 'power2.inOut' });
        ctx.tween(rig, { phi: Math.min(rig.maxPhi, Math.max(rig.minPhi, ph + .1)), radius: 7.4 }, { duration: 3, ease: 'power2.inOut' }).then(() => {
          ctx.tween(sea0.material, { opacity: 1 }, { duration: .8 }); ctx.tween(low.material, { opacity: 1 }, { duration: .8, delay: .3 });
          cap.set(p.pin.sub || ''); ctx.done();
        });
      });
      if (p.pin.depth) ui.readout('Depth', `${fmt(p.pin.depth)} m below sea level`);
    }
  }

  /* ---------- moon mode ---------- */
  let moon, moonOrbit = 2.2, moonSpeed = 0.12;
  if (p.moon) {
    const MR = 0.82, ORB = 9;
    const mg = new THREE.IcosahedronGeometry(MR, 40), mp = mg.attributes.position, mc = new Float32Array(mp.count * 3);
    const rr = rng(5), craters = Array.from({ length: 70 }, () => { const u = rr() * 2 - 1, a = rr() * Math.PI * 2, s = Math.sqrt(1 - u * u); return { c: new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a)), r: .04 + Math.pow(rr(), 3) * .28 }; });
    const v = new THREE.Vector3(), cl = new THREE.Color();
    for (let i = 0; i < mp.count; i++) {
      v.fromBufferAttribute(mp, i).normalize();
      let h = .012 * fbm3(v.x * 5, v.y * 5, v.z * 5, 4), bright = 0;
      for (const c of craters) { const d = Math.acos(Math.min(1, v.dot(c.c))) / c.r; if (d < 1.4) { h += d < 1 ? -(1 - d * d) * c.r * .12 : Math.exp(-Math.pow((d - 1) * 5, 2)) * c.r * .05; if (d < 1.1) bright += .05; } }
      const mare = fbm3(v.x * 1.4 + 3, v.y * 1.4, v.z * 1.4, 4), dark = mare > .08 ? 1 : mare > 0 ? mare / .08 : 0;
      const g0 = .5 + .12 * fbm3(v.x * 8, v.y * 8, v.z * 8, 3) + bright - dark * .22;
      cl.setRGB(g0, g0 * .97, g0 * .93); mc.set([cl.r, cl.g, cl.b], i * 3);
      v.multiplyScalar(MR * (1 + h)); mp.setXYZ(i, v.x, v.y, v.z);
    }
    mg.setAttribute('color', new THREE.BufferAttribute(mc, 3)); mg.computeVertexNormals();
    moon = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    scene.add(moon);
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(ORB, 0.006, 6, 256), new THREE.MeshBasicMaterial({ color: '#ece6da', transparent: true, opacity: .18 }));
    orbit.rotation.x = Math.PI / 2; scene.add(orbit);
    const placeMoon = () => { moon.position.set(Math.cos(moonOrbit) * ORB, 0, Math.sin(moonOrbit) * ORB); moon.rotation.y = Math.PI / 2 - moonOrbit; };
    placeMoon();
    if (lab) {
      rig.radius = 22; rig.phi = 1.12;
      const verses = p.moon.verses || 1389;
      const NP = 160, trailPos = new Float32Array(NP * 3);
      const trailG = new THREE.BufferGeometry(); trailG.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailG.setDrawRange(0, 0);
      const trail = new THREE.Line(trailG, new THREE.LineBasicMaterial({ color: ctx.gold.clone().multiplyScalar(1.3), transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
      trail.frustumCulled = false; scene.add(trail);
      const craft = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold.clone().multiplyScalar(2.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      craft.scale.setScalar(.5); scene.add(craft);
      const site = new THREE.Mesh(new THREE.RingGeometry(.05, .07, 40), new THREE.MeshBasicMaterial({ color: ctx.gold.clone().multiplyScalar(1.8), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      const siteDir = new THREE.Vector3(Math.sin(.41), .012, -Math.cos(.41)).normalize(); // near side, Sea of Tranquility-ish (0.7°N 23.5°E)
      site.position.copy(siteDir).multiplyScalar(MR * 1.01); site.lookAt(siteDir.clone().multiplyScalar(2)); moon.add(site);
      const tag = label(p.moon.label || 'Apollo 11', { size: .32, bg: 'rgba(7,8,12,.72)' }); tag.material.depthTest = false; tag.material.opacity = 0; scene.add(tag);
      const cntRO = ui.readout('Verses after 54:1', '0');
      const cap = ui.caption(p.moon.sub || 'Drag to orbit the Earth–Moon system.');
      let fl = null, curve = null;
      ui.button(`Launch · ${p.moon.label || 'Apollo 11'}`, () => {
        moonSpeed = 0; moon.updateMatrixWorld();
        const end = site.getWorldPosition(new THREE.Vector3()), mpos = moon.position.clone();
        const dirM = mpos.clone().normalize(), side = new THREE.Vector3(0, 1, 0).cross(dirM).normalize();
        const start = dirM.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), .9).multiplyScalar(R * 1.03);
        curve = new THREE.CubicBezierCurve3(start, start.clone().multiplyScalar(2.2).addScaledVector(side, -2).add(tmp.set(0, 1.2, 0)), mpos.clone().addScaledVector(side, 2.6).add(tmp.set(0, 1.6, 0)), end);
        curve.getPoints(NP - 1).forEach((q, i) => trailPos.set([q.x, q.y, q.z], i * 3)); trailG.attributes.position.needsUpdate = true;
        const o = { k: 0 }; fl = o; craft.material.opacity = 1; site.material.opacity = 0; tag.material.opacity = 0;
        cap.set(`Counting the verses after the moon splits (54:1)…`);
        rig.autoRotate = 0;
        ctx.tween(rig.target, { x: mpos.x * .55, y: .4, z: mpos.z * .55 }, { duration: 4.5, ease: 'power2.inOut' });
        ctx.tween(rig, { radius: 13 }, { duration: 4.5, ease: 'power2.inOut' });
        ctx.tween(o, { k: 1 }, { duration: 5, ease: 'power1.inOut' }).then(() => {
          if (fl !== o) return; fl = null;
          craft.material.opacity = 0; site.material.opacity = 1;
          tag.position.copy(end).add(tmp.set(0, .75, 0));
          ctx.tween(tag.material, { opacity: 1 }, { duration: .8 });
          ctx.tween(rig.target, { x: end.x, y: end.y, z: end.z }, { duration: 2.5 });
          ctx.tween(rig, { radius: 5.5 }, { duration: 2.5 });
          cntRO.set(fmt(verses)); cap.set(p.moon.sub || ''); ctx.done();
        });
      });
      updaters.push(t => {
        if (fl && curve) {
          curve.getPoint(fl.k, craft.position); trailG.setDrawRange(0, Math.max(2, Math.round(fl.k * NP)));
          cntRO.set(fmt(Math.round(fl.k * verses)));
        }
        site.scale.setScalar(1 + .3 * Math.sin(t * 4));
      });
    }
    updaters.push((t, dt) => { moonOrbit += step(dt) * moonSpeed; placeMoon(); });
  }

  return {
    update(t, dt) {
      const now = performance.now(); realDt = Math.min(.5, (now - lastNow) / 1000); lastNow = now;
      uni.uTime.value = t;
      for (const u of updaters) u(t, dt);
      sea += (seaTarget - sea) * K(.12); uni.uSea.value = sea;
      earth.rotation.y += step(dt) * spin;
      clouds.rotation.y += step(dt) * (spin * .3 + .006);
    },
    dispose() { alive = false; tex.dispose(); scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); } }); },
  };
}
