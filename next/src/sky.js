// One shader, many skies. Each category gets a motif blended over a nebula + starfield,
// tinted with the lesson accent and the site gold. Pauses offscreen; one still frame for reduced motion.

const FRAG = `
precision highp float;
uniform vec2 R; uniform float T; uniform vec3 A; uniform vec3 G; uniform vec2 M; uniform float MODE; uniform float LIGHT;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return v; }
float stars(vec2 p, float s){ vec2 g=floor(p*s), f=fract(p*s)-.5; float r=h(g); if(r<.93) return 0.;
  float tw=.6+.4*sin(T*(1.+r*3.)+r*40.); return smoothstep(.06*r, 0., length(f))*tw; }
// 8-fold star (khatam) lattice — the geometry of a manuscript border
float lattice(vec2 p){ p=fract(p)-.5; float a=atan(p.y,p.x); float r=length(p);
  float st=cos(a*8.)*.06+.28; return smoothstep(.012,0.,abs(r-st)) + smoothstep(.01,0.,abs(abs(p.x)+abs(p.y)-.42))*.6; }
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/min(R.x,R.y);
  vec2 m=(M-.5)*.08; uv+=m;
  float t=T*.04;
  vec2 q=vec2(fbm(uv*1.6+t), fbm(uv*1.6-t+3.1));
  float neb=fbm(uv*1.8+q*1.6+vec2(t*.6,-t));
  vec3 col=vec3(.012,.015,.03);
  col+=A*pow(neb,2.6)*1.15;
  col+=G*pow(fbm(uv*2.4-q+t*.5),4.)*.9;
  float motif=0.;
  if(MODE<.5){ // cosmos: deep starfield
    col+=vec3(stars(uv+m*2.,38.)+stars(uv*1.3,70.)*.6+stars(uv*.7,22.)*1.2);
  } else if(MODE<1.5){ // water: caustic ripples
    vec2 w=uv*3.; float c=0.; for(int i=0;i<3;i++){ w+=vec2(sin(w.y*1.7+T*.5),cos(w.x*1.3-T*.4))*.35; c+=abs(sin(w.x+w.y)); }
    motif=pow(1.-c/3.,6.)*1.4; col+=A*motif*.7; col+=vec3(stars(uv,50.))*.35;
  } else if(MODE<2.5){ // earth: topographic contours
    float e=fbm(uv*1.4+vec2(0.,t*.6))*12.; motif=smoothstep(.08,0.,abs(fract(e)-.5)-.44); col+=mix(A,G,.4)*motif*.35;
  } else if(MODE<3.5){ // life: cells / helix glow
    vec2 c=uv*4.; vec2 id=floor(c); vec2 f=fract(c)-.5; float d=9.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 r=o+.5*sin(T*.3+6.28*vec2(h(id+o),h(id+o+7.)))-f; d=min(d,dot(r,r)); }
    motif=smoothstep(.012,.0,abs(sqrt(d)-.32))*.5*(.3+.7*neb); col+=A*motif*.22; col+=vec3(stars(uv,60.))*.3;
  } else { // numbers / history / theology: sacred lattice
    motif=lattice(uv*2.2+vec2(0.,t)); col+=G*motif*.22*(.5+.5*neb); col+=vec3(stars(uv,46.))*.6;
  }
  float v=1.-smoothstep(.35,1.25,length(uv*vec2(.8,1.)));
  col*=.45+.75*v;
  col=1.-exp(-col*1.6);
  if(LIGHT>.5){ col=vec3(.965,.94,.89)-col*.2; }
  gl_FragColor=vec4(col,1.);
}`;
const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const MODES = { cosmology: 0, astronomy: 0, physics: 0, geology: 2, earth: 2, biology: 3, embryology: 3, anatomy: 3, zoology: 3, numerics: 4, history: 4, theology: 4, water: 1 };

const hex = c => { const m = String(c || '#7dd3fc').replace('#', ''); const s = m.length === 3 ? m.replace(/./g, x => x + x) : m; return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255); };

export function mountSky(canvas, { accent, category, mode } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) { canvas.style.background = `radial-gradient(80% 60% at 50% 30%, ${accent}33, transparent)`; return () => {}; }
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return () => {};
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = k => gl.getUniformLocation(pr, k);
  const u = { R: U('R'), T: U('T'), A: U('A'), G: U('G'), M: U('M'), MODE: U('MODE'), LIGHT: U('LIGHT') };
  gl.uniform3fv(u.A, hex(accent)); gl.uniform3fv(u.G, hex('#d9b56c'));
  gl.uniform1f(u.MODE, mode ?? MODES[category] ?? 0);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let mouse = [.5, .5], target = [.5, .5], raf = 0, visible = true, t0 = performance.now();
  const size = () => { const d = Math.min(devicePixelRatio || 1, 1.5) * .75; const w = canvas.clientWidth * d | 0, h = canvas.clientHeight * d | 0; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); } gl.uniform2f(u.R, w, h); };
  const frame = now => {
    size();
    mouse[0] += (target[0] - mouse[0]) * .04; mouse[1] += (target[1] - mouse[1]) * .04;
    gl.uniform1f(u.T, still ? 12 : (now - t0) / 1000);
    gl.uniform2f(u.M, mouse[0], mouse[1]);
    gl.uniform1f(u.LIGHT, document.documentElement.dataset.theme === 'light' ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!still && visible) raf = requestAnimationFrame(frame);
  };
  const onMove = e => { target = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; };
  addEventListener('pointermove', onMove, { passive: true });
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; cancelAnimationFrame(raf); if (visible) raf = requestAnimationFrame(frame); });
  io.observe(canvas);
  const onTheme = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
  addEventListener('themechange', onTheme);
  raf = requestAnimationFrame(frame);
  // stop for good: no more frames (theme changes included) and the GL context is released
  return () => { cancelAnimationFrame(raf); io.disconnect(); removeEventListener('pointermove', onMove); removeEventListener('themechange', onTheme); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}
