// Cząsteczki, ślady na śniegu, opady i dźwięk syntezowany w przeglądarce.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { time, canvasTex } from './world.js';
import { clamp } from './track.js';

const soft = (c, x, y, r, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.45, `rgba(255,255,255,${a * 0.5})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
const puff = () => canvasTex(64, 64, (c) => soft(c, 32, 32, 32, 1));
// Obłok pyłu śnieżnego: cztery różne kształty, każdy z setek drobin.
const cloud = () => canvasTex(512, 512, (c) => { for (let q = 0; q < 4; q++) { const X = 128 + (q % 2) * 256, Y = 128 + (q >> 1) * 256; for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, r = Math.random() ** 0.7 * 62; soft(c, X + Math.cos(a) * r, Y + Math.sin(a) * r, 22 + Math.random() * 34, 0.2); } for (let i = 0; i < 420; i++) { const a = Math.random() * 6.283, r = Math.random() ** 0.6 * 112; soft(c, X + Math.cos(a) * r, Y + Math.sin(a) * r, 1.2 + Math.random() * 3, 0.75 * (1 - r / 125)); } } });
// Światło słońca wspólne dla pyłu i śladów: kierunek, barwa oświetlona i barwa w cieniu.
export const light = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uLit: { value: new THREE.Color(1, 1, 1) }, uDim: { value: new THREE.Color(0.6, 0.7, 0.85) }, uTone: { value: new THREE.Color(1, 1, 1) } };

export class Particles {
  constructor(scene, n, additive) {
    this.n = n; this.i = 0; const g = new THREE.BufferGeometry();
    this.a = ['position:3', 'vel:3', 'col:3', 'life:3'].map((k) => { const [name, s] = k.split(':'), b = new THREE.BufferAttribute(new Float32Array(n * s), +s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return b; });
    this.a[3].array.fill(-99);
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uTime: time, ...light, map: { value: additive ? puff() : cloud() }, uH: { value: 900 }, uG: { value: additive ? 5 : 7 } },
      vertexShader: `attribute vec3 vel, col, life; uniform float uTime, uH, uG; varying vec4 c; varying vec3 s; void main(){ float t = uTime - life.x, k = t / life.y;
        if (k < 0. || k > 1.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
        float d = (1. - exp(-1.6 * t)) / 1.6; vec3 p = position + vel * d - vec3(0., uG * .5 * t * t * .6, 0.); vec4 q = viewMatrix * vec4(p, 1.);
        float h = fract(sin(dot(position.xz + life.x, vec2(12.9898, 78.233))) * 43758.5453), fine = step(life.z, .05); // drobne = pojedyncze kryształki, duże = obłok
        gl_Position = projectionMatrix * q; gl_PointSize = min(uH * .35, max(fine * 1.4, life.z * (1. + k * ${additive ? '.2' : '2.2 * (1. - fine)'}) * uH / -q.z)); c = vec4(col, (1. - k * k) * smoothstep(.3, 2.2, -q.z)); s = vec3(floor(h * 4.), h * 6.283 + t * (h - .5) * 2., fine); }`,
      fragmentShader: additive ? 'uniform sampler2D map; varying vec4 c; void main(){ float a = texture2D(map, gl_PointCoord).a * c.a; gl_FragColor = vec4(c.rgb, a); if (a < .004) discard; }' : `uniform sampler2D map; uniform vec3 uSun, uLit, uDim; varying vec4 c; varying vec3 s;
        void main(){ vec2 p = gl_PointCoord - .5; float r2 = dot(p, p) * 4.; if (r2 > 1.) discard; vec3 n = vec3(p.x * 2., -p.y * 2., sqrt(1. - r2)), L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
          // Oświetlony brzeg kłębu i prześwit, gdy patrzymy pod słońce.
          float d = clamp(dot(n, L) * .5 + .5, 0., 1.), thru = pow(max(-L.z, 0.), 2.) * .5; vec3 k = mix(uDim, uLit, d * d) + uLit * thru * .6; if (s.z > .5) { gl_FragColor = vec4(c.rgb * mix(k, uLit, .6), c.a * smoothstep(1., .5, r2) * .95); return; }
          float q = cos(s.y), w = sin(s.y); vec2 u = mat2(q, w, -w, q) * p * .94 + .5; float a = texture2D(map, (clamp(u, 0.02, .98) + vec2(mod(s.x, 2.), floor(s.x / 2.))) * .5).a; a *= c.a * .85; if (a < .004) discard; gl_FragColor = vec4(c.rgb * k, a); }`,
    });
    this.p = new THREE.Points(g, this.m); this.p.frustumCulled = false; this.p.renderOrder = 5; scene.add(this.p);
  }
  add(x, y, z, vx, vy, vz, c, life, size) {
    const i = (this.i = (this.i + 1) % this.n), [p, v, q, l] = this.a; p.setXYZ(i, x, y, z); v.setXYZ(i, vx, vy, vz); q.setXYZ(i, c.r, c.g, c.b); l.setXYZ(i, time.value, life, size); this.dirty = true;
  }
  burst(x, y, z, n, sp, c, life, size, up = 0.5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, e = Math.random(), s = sp * (0.3 + Math.random() * 0.7); this.add(x, y, z, Math.cos(a) * s * (1 - e * 0.5), s * (e * (1 - up) + up * Math.random()), Math.sin(a) * s * (1 - e * 0.5), c, life * (0.5 + Math.random() * 0.5), size * (0.6 + Math.random() * 0.8)); } }
  flush() { if (this.dirty) for (const b of this.a) b.needsUpdate = true; this.dirty = false; }
}

// Śnieg przepuszcza światło, więc strona w cieniu bryłki jest niebieskawa, a nie czarna.
const crumbMat = () => { const m = new THREE.MeshStandardMaterial({ roughness: 0.9 }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, light); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uDim;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * uDim * .5;'); }; return m; };
// Okruchy: bryłki śniegu, lodu, kory i skały. Lecą, odbijają się od stoku i staczają w dół.
export class Crumbs {
  constructor(scene, n) {
    let g = new THREE.IcosahedronGeometry(1, 2); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.85 + 0.2 * Math.sin(v[0] * 3.1 + v[1] * 2.7) * Math.cos(v[2] * 2.9 + v[1] * 2.1) + 0.07 * Math.sin(v[0] * 11 + v[2] * 9); p.setXYZ(i, v[0] * k * 1.15, v[1] * k * 0.8, v[2] * k); } g.computeVertexNormals();
    this.m = new THREE.InstancedMesh(g, crumbMat(), n); this.m.frustumCulled = false; this.m.receiveShadow = true; this.m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(this.m);
    this.n = n; this.i = 0; this.o = Array.from({ length: n }, () => ({ life: 0 })); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.f = 0; this.top = 0;
  }
  // long: wydłużenie (drzazgi i kawałki kory)
  add(x, y, z, vx, vy, vz, size, life, c, long = 1) { const i = (this.i = (this.i + 1) % this.n); Object.assign(this.o[i], { x, y, z, vx, vy, vz, size, life, age: 0, a: Math.random() * 6, b: Math.random() * 6, w: 4 + Math.random() * 14, g: -1e9, long, bounced: 0 }); this.m.setColorAt(i, c); this.m.instanceColor.needsUpdate = true; }
  burst(x, y, z, n, sp, size, c, { dir = [0, 0, 0], up = 0.6, life = 2.4, long = 1, spread = 0.15 } = {}) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = sp * (0.25 + Math.random() * 0.75), r = Math.random; this.add(x + (r() - 0.5) * spread * 2, y + (r() - 0.5) * spread * 2, z + (r() - 0.5) * spread * 2, Math.cos(a) * s + dir[0], s * up * (0.3 + r()) + dir[1], Math.sin(a) * s + dir[2], size * (0.3 + r() ** 2.2 * 1.3), life * (0.6 + r() * 0.6), c, long); } }
  clear() { for (const o of this.o) o.life = 0; }
  warm() { for (let i = 0; i < this.n; i++) this.m.setMatrixAt(i, this.M.makeScale(0, 0, 0)); this.m.instanceMatrix.needsUpdate = true; }
  step(dt, T) {
    this.f++; let any = -1;
    for (let i = 0; i < this.n; i++) {
      const o = this.o[i]; if (o.life <= 0) { if (o.shown) { o.shown = false; this.m.setMatrixAt(i, this.M.makeScale(0, 0, 0)); any = i; } continue; }
      o.life -= dt; o.age += dt; o.vy -= 11 * dt; const k = 1 - 0.35 * dt; o.vx *= k; o.vz *= k; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (o.g < -1e8 || (this.f + i) % 4 === 0) { o.g = T.ground(o.x, -o.z); o.sl = T.dcx(-o.z); } else o.g -= T.def.slope * -o.vz * dt;
      const h = o.g + o.size * 0.5; if (o.y < h) { o.y = h; o.vy = o.vy < -1.5 ? -o.vy * 0.28 : T.def.slope * o.vz; const f = o.bounced++ > 2 ? 1 - 2.2 * dt : 0.72; o.vx *= f; o.vz *= f; o.w *= 0.85; }
      const s = o.size * Math.min(1, o.life * 3); o.a += o.w * dt; o.b += o.w * 0.7 * dt; this.M.compose(this.P.set(o.x, o.y, o.z), this.Q.setFromEuler(this.E.set(o.a, o.b, 0)), this.S.set(s / Math.sqrt(o.long), s / Math.sqrt(o.long), s * o.long)); this.m.setMatrixAt(i, this.M); o.shown = true; any = i;
    }
    if (any >= 0) this.m.instanceMatrix.needsUpdate = true; this.m.visible = any >= 0;
  }
}

// Wstęga: ślad deski na śniegu albo smuga dopalacza.
export class Ribbon {
  constructor(scene, n, width, mat) {
    this.n = n; this.w = width; this.pts = []; const g = new THREE.BufferGeometry(), idx = []; this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3); this.al = new THREE.BufferAttribute(new Float32Array(n * 2), 1);
    g.setAttribute('position', this.pos); g.setAttribute('al', this.al); g.setAttribute('sd', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? 1 : -1)), 1));
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx);
    this.m = new THREE.Mesh(g, mat); this.m.frustumCulled = false; scene.add(this.m);
  }
  push(p, side, a) { const l = this.pts.at(-1); if (l && l.p.distanceToSquared(p) < 0.12) { l.a = Math.max(l.a, a); return; } this.pts.push({ p: p.clone(), s: side.clone(), a }); if (this.pts.length > this.n) this.pts.shift(); this.write(); }
  write() { const m = this.pts.length; for (let i = 0; i < m; i++) { const { p, s, a } = this.pts[i], f = Math.min(1, i / (m * 0.3)) * a; this.pos.setXYZ(i * 2, p.x - s.x * this.w, p.y - s.y * this.w, p.z - s.z * this.w); this.pos.setXYZ(i * 2 + 1, p.x + s.x * this.w, p.y + s.y * this.w, p.z + s.z * this.w); this.al.setX(i * 2, f); this.al.setX(i * 2 + 1, f); } this.m.geometry.setDrawRange(0, Math.max(0, m - 1) * 6); this.pos.needsUpdate = this.al.needsUpdate = true; }
  clear() { this.pts = []; this.write(); }
}
export const ribbonMat = (color, additive) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { c: { value: new THREE.Color(color) }, ...light },
  vertexShader: 'attribute float al, sd; varying float a, d; varying vec3 w; void main(){ a = al; d = sd; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
  // Rowek po desce: ocienione dno, jedna skarpa jasna od słońca, druga w cieniu, a na brzegach okruchy.
  fragmentShader: additive ? 'uniform vec3 c; varying float a, d; void main(){ float e = 1. - abs(d); gl_FragColor = vec4(c * 1.2, a * e * e); }' : `uniform vec3 c, uSun, uTone; varying float a, d; varying vec3 w; float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    void main(){ float s = abs(d), side = sign(d) * -uSun.x, wall = smoothstep(.5, .68, s) * smoothstep(.86, .74, s), berm = smoothstep(.72, .86, s) * smoothstep(1., .9, s), g = h(floor(w.xz * 34.));
      vec3 k = mix(c, c * (.72 + .5 * step(0., side)), wall); k = mix(k, mix(c, uTone, .7) * (.82 + .25 * g), berm); float al = mix(.62, .85, wall); al = mix(al, .35 + .5 * g, berm) * smoothstep(1., .96, s); gl_FragColor = vec4(k, a * al); }`,
});

export function snowfall(scene, n = 9000) {
  const p = new Float32Array(n * 3).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: time, uC: { value: new THREE.Vector3() }, uH: { value: 900 }, uA: { value: 0.7 }, uV: { value: new THREE.Vector3(0, -2.6, 0.9) }, uK: { value: new THREE.Vector3(0.95, 0.98, 1) } },
    vertexShader: 'uniform float uTime, uH; uniform vec3 uC, uV; varying float a; void main(){ vec3 B = vec3(46., 26., 46.); vec3 q = position * B + vec3(sin(uTime * .7 + position.y * 40.) * .8, 0., 0.) + uV * uTime; q = mod(q - uC, B) - B * .5 + uC; vec4 v = viewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * v; float d = -v.z; gl_PointSize = clamp(.045 * uH / d, 1., 14.); a = smoothstep(23., 12., d) * smoothstep(.6, 2.5, d); }',
    fragmentShader: 'uniform float uA; uniform vec3 uK; varying float a; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(uK, a * uA * smoothstep(.5, .1, r)); }',
  });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; scene.add(o); m.set = (f = { v: [0, -2.6, 0.9], c: [0.95, 0.98, 1], a: 0.7, n: 2600 }) => { m.uniforms.uV.value.set(...f.v); m.uniforms.uK.value.set(...f.c); m.uniforms.uA.value = f.a; g.setDrawRange(0, f.n); }; return m;
}

export class Sound {
  constructor() { this.on = localStorage.srMute !== '1'; }
  start() {
    if (this.c) return this.c.resume();
    const c = (this.c = new AudioContext()); this.out = c.createGain(); this.out.gain.value = this.on ? 0.6 : 0; const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const b = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect(l).connect(g).connect(this.out); s.start(); return { l, g }; };
    this.wind = loop('bandpass', 400, 0.6); this.carve = loop('highpass', 2500, 0.4); this.jet = loop('lowpass', 260, 2); this.grind = loop('bandpass', 3100, 9); this.rumble = loop('lowpass', 90, 1);
    this.music = c.createGain(); this.music.gain.value = 0.34; this.music.connect(this.out); this.beat = 0; this.next = c.currentTime + 0.1; setInterval(() => this.seq(), 60);
  }
  toggle() { this.on = !this.on; localStorage.srMute = this.on ? '0' : '1'; if (this.out) this.out.gain.value = this.on ? 0.6 : 0; return this.on; }
  tone(f0, f1, len, vol, type = 'sine', at = 0, out = this.out) { if (!this.c) return; const t = this.c.currentTime + at, o = this.c.createOscillator(), g = this.c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len); }
  hiss(f, len, vol, type = 'bandpass', at = 0, out = this.out) { if (!this.c) return; const t = this.c.currentTime + at, s = this.c.createBufferSource(), l = this.c.createBiquadFilter(), g = this.c.createGain(); s.buffer = this.noise; l.type = type; l.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(l).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len); }
  seq() {
    const c = this.c; if (!this.playing || c.state !== 'running') { this.next = c.currentTime + 0.1; return; }
    const S = 60 / 172 / 4, roots = [41.2, 41.2, 32.7, 36.7], lead = [0, 7, 12, 15, 19, 15, 12, 7];
    while (this.next < c.currentTime + 0.16) {
      const b = this.beat++, i = b % 16, at = this.next - c.currentTime, r = roots[(b >> 5) % 4], m = this.music; this.next += S;
      if (i === 0 || i === 10) this.tone(150, 42, 0.16, 0.9, 'sine', at, m); if (i === 4 || i === 12) { this.hiss(1900, 0.14, 0.55, 'bandpass', at, m); this.tone(210, 130, 0.08, 0.35, 'triangle', at, m); }
      if (i % 2 === 0) this.hiss(8500, 0.035, i % 4 ? 0.2 : 0.11, 'highpass', at, m);
      if ([0, 3, 6, 8, 11, 14].includes(i)) this.tone(r * 2, r * 1.96, 0.2, 0.34, 'sawtooth', at, m);
      if (b % 128 >= 32 && i % 2 === 0) this.tone(r * 8 * 2 ** (lead[(b >> 1) % 8] / 12), r * 8 * 2 ** (lead[(b >> 1) % 8] / 12), 0.17, 0.07, 'square', at, m);
    }
  }
  drive(r, roar = 0) { if (!this.c) return; const t = this.c.currentTime, v = r ? Math.hypot(r.vx, r.vs) : 0, g = (n, x) => n.g.gain.setTargetAtTime(x, t, 0.08); this.wind.l.frequency.setTargetAtTime(250 + v * 24, t, 0.1); g(this.wind, Math.min(0.4, v * 0.008)); g(this.carve, r?.state === 'ride' ? Math.min(0.16, 0.012 + (r.slip || 0) * 0.012 + Math.abs(r.lean) * 0.05) * Math.min(1, v / 15) : 0); g(this.jet, r?.boosting ? 0.9 : 0); g(this.rumble, roar * 1.6); g(this.grind, r?.state === 'rail' ? 0.5 : 0); }
  play(e, mine) {
    const k = mine ? 1 : 0.35;
    ({ count: () => this.tone(e.n ? 440 : 880, e.n ? 440 : 880, e.n ? 0.15 : 0.5, 0.35, 'square'), jump: () => this.hiss(900, 0.22, 0.3 * k), land: () => { this.hiss(420, 0.25, 0.6 * k, 'lowpass'); this.tone(90, 45, 0.15, 0.5 * k); }, swing: () => this.hiss(1500, 0.14, 0.3 * k),
      hit: () => { const h = { jab: 0.7, hook: 0.85, upper: 1.2, board: 1.2, ram: 1.15, sweep: 0.8 }[e.kind] || 1; this.hiss(1300 - h * 500, 0.07 + h * 0.07, 0.8 * k * h); this.tone(200 - h * 50, 42, 0.1 + h * 0.1, 0.85 * k * h, 'triangle'); if (e.kind === 'board') this.tone(620, 240, 0.09, 0.3 * k, 'square'); },
      // Drzewo: trzask drewna i sypiący się śnieg. Skała: krótki, twardy stuk.
      impact: () => { const p = k * clamp(e.v / 16, 0.15, 1.2); if (e.tree) { this.tone(130, 48, 0.2, 1.1 * p, 'triangle'); for (let i = 0; i < 4; i++) this.hiss(1500 + i * 500, 0.035, 0.7 * p, 'bandpass', i * 0.022 + Math.random() * 0.02); this.hiss(3400, 1.5, 0.22 * p, 'highpass', 0.18); } else { this.tone(300, 85, 0.07, 1.1 * p, 'square'); this.tone(75, 34, 0.26, 1.1 * p); this.hiss(2300, 0.16, 0.6 * p); } }, crash: () => this.hiss(600, 0.3, 0.5 * k), boom: () => { this.hiss(300, 0.7, 1 * k, 'lowpass'); this.tone(90, 25, 0.5, 0.9 * k); },
      thud: () => { const p = k * clamp(e.v / 12, 0.2, 1); this.hiss(e.tree ? 900 : 380, 0.1 + 0.25 * p, 1.1 * p, 'lowpass'); this.tone(e.tree ? 190 : 95, 38, 0.12 + 0.14 * p, 0.9 * p, 'triangle'); }, clash: () => { const p = k * clamp(e.v / 10, 0.25, 1); this.hiss(700, 0.14, 0.8 * p); this.tone(140, 60, 0.12, 0.7 * p, 'triangle'); },
      burn: () => this.hiss(2600, 0.3, 0.5 * k, 'highpass'), pad: () => this.tone(220, 900, 0.3, 0.2 * k, 'sawtooth'), ring: () => [660, 990, 1320].forEach((f, i) => this.tone(f, f, 0.2, 0.2 * k, 'sine', i * 0.06)), pickup: () => [520, 780].forEach((f, i) => this.tone(f, f, 0.12, 0.22 * k, 'triangle', i * 0.07)), item: () => this.tone(900, 160, 0.4, 0.25 * k, 'sawtooth'), block: () => this.tone(1400, 700, 0.25, 0.3 * k, 'sine'),
      trick: () => mine && [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.16, 0.12, 'triangle', i * 0.05)), finish: () => mine && [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.4, 0.25, 'triangle', i * 0.12)) })[e.type]?.();
  }
}
