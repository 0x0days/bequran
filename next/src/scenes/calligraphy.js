// CALLIGRAPHY — the lesson's Arabic word as ~9,000 glowing particles that spiral in out of a nebula and
// assemble stroke by stroke in reading order (right to left), each particle overshooting toward the
// viewer and settling with a tiny flash. Once written, a slow sheen sweeps across the word and the
// particles twinkle; the cursor parts the particles with a springy wake and lights them up.
// Fallback scene for any lesson.
// params: { text: 'النمل', offsetX, scale }
import { glowTex, stars } from './util.js';
import { textPoints } from '../engine3d.js';

export default function create(ctx) {
  const { THREE, scene, params: p, rig, mode } = ctx;
  rig.radius = 9; rig.phi = Math.PI / 2; rig.theta = 0; rig.autoRotate = 0; rig.minPhi = 1.2; rig.maxPhi = 1.9;
  rig.target.x = -(p.offsetX || 0);
  scene.add(stars(1500, 120, .5));
  const N = 9000, SC = 4.6 * (p.scale || 1), { points } = textPoints(p.text || 'اقرأ', { count: N, font: '400 220px Amiri' });
  const home = new Float32Array(N * 3), from = new Float32Array(N * 3), pos = new Float32Array(N * 3), seed = new Float32Array(N), delay = new Float32Array(N);
  const off = new Float32Array(N * 3), vel = new Float32Array(N * 3); // springy cursor wake
  let xMin = 1e9, xMax = -1e9;
  for (let i = 0; i < N; i++) { const x = points[i * 2] * SC; xMin = Math.min(xMin, x); xMax = Math.max(xMax, x); }
  for (let i = 0; i < N; i++) {
    home[i * 3] = points[i * 2] * SC; home[i * 3 + 1] = points[i * 2 + 1] * SC; home[i * 3 + 2] = (Math.random() - .5) * .4;
    const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 14;
    from[i * 3] = Math.cos(a) * r; from[i * 3 + 1] = (Math.random() - .5) * 6; from[i * 3 + 2] = Math.sin(a) * r; seed[i] = Math.random();
    // right-to-left reading order, softened by a per-particle jitter so strokes bloom rather than wipe
    delay[i] = 0.25 + (xMax - home[i * 3]) / Math.max(1e-3, xMax - xMin) * 1.5 + seed[i] * 0.45;
  }
  pos.set(ctx.reduced ? home : from);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const base = new Float32Array(N * 3), colors = new Float32Array(N * 3), cA = ctx.gold, cB = ctx.accent, c = new THREE.Color();
  for (let i = 0; i < N; i++) { c.copy(cA).lerp(cB, Math.pow(seed[i], 3)); base.set([c.r, c.g, c.b], i * 3); }
  colors.set(base);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .075, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(pts);
  // soft halo behind the word that breathes in once it is written
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ctx.gold.clone().multiplyScalar(.22), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set((xMax - xMin) * 1.5, (xMax - xMin) * .7, 1); halo.position.set((xMax + xMin) / 2, 0, -1); scene.add(halo);

  const mouse = new THREE.Vector2(99, 99), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3(99, 99, 0);
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let pointerOn = false;
  ctx.onPointer((x, y) => { mouse.set(x, y); pointerOn = true; });
  const onMove = e => { if (mode === 'hero') { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); pointerOn = true; } };
  addEventListener('pointermove', onMove, { passive: true });
  const t0 = performance.now(), DUR = 1.5, END = Math.max(...delay) + DUR;
  let last = t0;
  const easeOut = q => 1 - Math.pow(1 - q, 4);
  return {
    update(t) {
      const now = performance.now(), rdt = Math.min(.1, (now - last) / 1000); last = now; // wall clock, so slow GPUs still converge
      const T = ctx.reduced ? 1e9 : (now - t0) / 1000;
      if (pointerOn) { ray.setFromCamera(mouse, ctx.camera); ray.ray.intersectPlane(plane, hit); }
      const settled = T > END;
      // sheen: a light band sweeping right to left every few seconds once the word is complete
      const sw = settled ? ((T - END) % 5.5) / 2.2 : -1, bandX = xMax + 1 - sw * (xMax - xMin + 2);
      const sk = 1 - Math.pow(1 - .16, rdt * 60), damp = Math.pow(.86, rdt * 60);
      for (let i = 0; i < N; i++) {
        const j = i * 3, s = seed[i];
        const q = Math.min(1, Math.max(0, (T - delay[i]) / DUR)), e = easeOut(q);
        let x, y, z;
        if (q < 1) {
          // spiral in: the start point is swung around the y axis as it travels, with a forward overshoot
          const sp = (1 - e) * (2.2 + s * 1.5), ca = Math.cos(sp), sa = Math.sin(sp);
          const fx = from[j] * ca - from[j + 2] * sa, fz = from[j] * sa + from[j + 2] * ca;
          x = fx + (home[j] - fx) * e; y = from[j + 1] + (home[j + 1] - from[j + 1]) * e; z = fz + (home[j + 2] - fz) * e + Math.sin(q * Math.PI) * .9 * (1 - q);
        } else {
          x = home[j] + Math.sin(t * .8 + s * 20) * .03; y = home[j + 1] + Math.cos(t * .7 + s * 17) * .03; z = home[j + 2];
        }
        // cursor wake: spring each particle toward a repelled offset (overshoots, then settles)
        let tx = 0, ty = 0, tz = 0, near = 0;
        const dx = x - hit.x, dy = y - hit.y, d2 = dx * dx + dy * dy;
        if (d2 < 1.6 && q >= 1) { const f = (1.6 - d2) * .75; tx = dx * f; ty = dy * f; tz = f * 1.4; near = 1.6 - d2; }
        if (ctx.reduced) { off[j] = off[j + 1] = off[j + 2] = 0; }
        else for (let k = 0; k < 3; k++) { const tk = k ? (k === 1 ? ty : tz) : tx; vel[j + k] = (vel[j + k] + (tk - off[j + k]) * sk) * damp; off[j + k] += vel[j + k]; }
        pos[j] = x + off[j]; pos[j + 1] = y + off[j + 1]; pos[j + 2] = z + off[j + 2];
        // brightness: arrival flash, sheen band, twinkle, cursor glow
        let b = 1;
        if (q > 0 && T - delay[i] - DUR < .6) b += Math.max(0, 1 - Math.abs(T - delay[i] - DUR) / .45) * .9;
        if (settled) { const bx = (home[j] - bandX) / .55; b += Math.exp(-bx * bx) * .75 + Math.pow(.5 + .5 * Math.sin(t * 2.3 + s * 60), 24) * .6; }
        b += near * .5;
        if (q <= 0) b *= .55;
        colors[j] = base[j] * b; colors[j + 1] = base[j + 1] * b; colors[j + 2] = base[j + 2] * b;
      }
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
      halo.material.opacity = Math.min(1, Math.max(0, (T - END + .8) / 1.5)) * (.55 + .12 * Math.sin(t * 1.1));
      // gentle parallax tilt toward the cursor
      tilt.tx = pointerOn && !ctx.reduced ? mouse.y * -.08 : 0; tilt.ty = pointerOn && !ctx.reduced ? mouse.x * .12 : 0;
      const tk = 1 - Math.pow(1 - .05, rdt * 60); tilt.x += (tilt.tx - tilt.x) * tk; tilt.y += (tilt.ty - tilt.y) * tk;
      pts.rotation.x = tilt.x; pts.rotation.y = (ctx.reduced ? 0 : Math.sin(t * .25) * .12) + tilt.y;
    },
    dispose() { removeEventListener('pointermove', onMove); },
  };
}
