// Strój snowboardowy szyty z siatki ciała: każda część to zagęszczona powłoka z tym samym szkieletem.
// Duże kształty (pikowanie, fałdy) są w geometrii, a szwy, zamki, kieszenie i splot tkaniny w shaderze.
import * as THREE from 'three';
import { noise, smooth, clamp } from './track.js';

const V = THREE.Vector3;
const ZONE = (n) => (/Foot|Toe/.test(n) ? 'boot' : /Hand|Index|Little|Middle|Ring|Thumb/.test(n) ? 'glove' : /Leg/.test(n) ? 'pants' : /Hips/.test(n) ? 'hips' : /Head|Neck/.test(n) ? 'skin' : 'jacket');
const PUFF = 64; // gęstość pikowania: wspólna dla geometrii i shadera
let cloth;
const clothTex = () => { if (!cloth) { cloth = new THREE.TextureLoader().load('assets/tex/cloth.jpg'); cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; cloth.anisotropy = 8; } return cloth; };

// Nadruki: logo na piersi, numer na rękawie, imię na nogawce.
function prints(c, no) {
  const e = document.createElement('canvas'); e.width = e.height = 512; const x = e.getContext('2d'), f = (s, w = 800) => `italic ${w} ${s}px "Barlow Condensed"`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
  x.font = f(104); x.fillText(c.name.toUpperCase(), 256, 62); x.fillRect(40, 116, 432, 7);
  x.lineWidth = 12; x.strokeStyle = '#fff'; x.strokeRect(18, 146, 220, 220); x.font = f(190); x.fillText(no, 124, 264);
  x.beginPath(); x.moveTo(280, 350); x.lineTo(372, 150); x.lineTo(416, 245); x.lineTo(440, 205); x.lineTo(500, 350); x.lineTo(430, 350); x.lineTo(372, 262); x.lineTo(345, 350); x.fill();
  x.font = f(118); x.fillText('SNOWRUSH', 256, 448);
  const t = new THREE.CanvasTexture(e); t.anisotropy = 8; return t;
}

const COMMON = `
  varying vec3 vC, vB, vN0; uniform vec3 A, B, D; uniform sampler2D tCloth, tPrint; uniform float F, style, snowy; float px;
  float hh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }
  float ln(float d, float w){ return 1. - smoothstep(w, w + px * 1.2 + .0002, abs(d)); }
  float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
  float stitch(float d, float along){ return ln(d, .0006) * smoothstep(.25, .4, fract(along * 210.)) * (1. - smoothstep(.0012, .0035, px)); }
  vec2 flat2(vec3 b){ vec3 n = abs(vN0); return n.x > n.y && n.x > n.z ? b.zy : n.y > n.z ? b.xz : b.xy; }
  float weave(vec3 b, float ch, float s){ vec3 t = texture2D(tCloth, flat2(b) * s).rgb; return (ch < .5 ? t.r : ch < 1.5 ? t.g : t.b) - .5; }
  float ink(vec2 uv, vec4 r){ vec2 q = clamp(uv, 0., 1.); return q == uv ? texture2D(tPrint, mix(r.xy, r.zw, uv)).a : 0.; }
  // Zamek: taśma, ząbki i suwak. d: odległość od osi, a: miejsce wzdłuż.
  float teeth(float d, float a){ return ln(d, .0032) * mix(.55, step(.45, fract(a * 260. + step(0., d) * .5)), 1. - smoothstep(.0012, .003, px)); }`;

const LOOK = {
  jacket: {
    relief: `float arm = c.z, y = c.y, q = mix(b.y, abs(b.x), arm), f = step(0., b.z * F), h = 0.;
      float seam = abs(fract(q * ${(PUFF / Math.PI).toFixed(4)} + .5) - .5) / ${(PUFF / Math.PI).toFixed(4)};
      float quilt = style < .5 ? 1. : style > 1.5 ? step(.62, y) * (1. - arm) : 0.;
      h -= quilt * .0035 * exp(-seam * seam * 9e4);
      h += quilt * .0015 * nn(vec2(q * 60., mix(b.x, b.z + b.y, arm) * 95.)) * smoothstep(.026, .004, seam);
      h += (1. - quilt) * .004 * nn(vec2(q * 26. + nn(b.xy * 20.) * 2., (b.x + b.z) * 30.));
      h += (1. - arm) * f * (.0035 * ln(b.x, .011) - .002 * ln(b.x, .0045) + .002 * teeth(b.x, b.y));
      vec2 pk = vec2(abs(b.x) - .083, y - .3); pk.x += pk.y * .12; h += (1. - arm) * f * (.0022 * ln(pk.x, .006) + .001 * teeth(pk.x, b.y)) * step(abs(pk.y), .14);
      h += arm * .003 * smoothstep(.86, .875, c.x) * (1. - smoothstep(.93, .94, c.x)); h -= (1. - arm) * .003 * ln(y - .07, .008);
      h += weave(b, 0., 5.5) * .0011; return h;`,
    look: `float arm = c.z, y = c.y, u = c.x, f = step(0., b.z * F), q = mix(b.y, abs(b.x), arm); rg = .5;
      float s = ${(PUFF / Math.PI).toFixed(4)}, seam = (fract(q * s + .5) - .5) / s, al = mix(b.x, b.z + b.y, arm);
      if (style < .5) { k = mix(A, D, step(.74, y)); k = mix(k, B, step(.655, y) * step(y, .74)); k = mix(k, D, arm); k = mix(k, B, arm * step(.36, u) * step(u, .44)); k = mix(k, A, arm * step(.66, u)); rg = .38; }
      else if (style < 1.5) { float d = y + b.x * 1.5 * F; k = mix(D, A, step(.36, d)); k = mix(k, vec3(.82, .84, .88), step(.36, d) * step(d, .42)); k = mix(k, B, step(.86, y)); k = mix(k, A, arm); k = mix(k, D, arm * step(.5, u + b.z)); k = mix(k, B, arm * ln(u + b.z - .5, .012)); rg = .62; }
      else { float n = nn(b.xy * 22. + b.z * 14.) * .65 + nn(b.xy * 51. - b.z * 30.) * .35; vec3 camo = mix(mix(D * 1.6, A * .55, step(.42, n)), A, step(.56, n)); k = mix(camo, D, step(.62, y)); k = mix(k, B, arm * step(.3, u)); k = mix(k, camo, arm * step(.62, u)); rg = .7; }
      float quilt = style < .5 ? 1. : style > 1.5 ? step(.62, y) * (1. - arm) : 0.;
      k *= 1. - quilt * .5 * exp(-seam * seam * 1.6e5); k = mix(k, k * .45 + .25, quilt * (stitch(seam - .0022, al) + stitch(seam + .0022, al)));
      k *= .9 + .2 * nn(b.xy * 9. + b.z * 7.);
      // Ściągacze, patka mankietu i odblaskowa lamówka.
      float cuff = max(arm * step(.93, u), (1. - arm) * step(y, .07)); k = mix(k, D * .8 * (.75 + .5 * step(.5, fract((b.x + b.z * 1.7 + b.y * arm) * 150.))), cuff); rg = mix(rg, .9, cuff);
      k = mix(k, D * 1.5, arm * step(.86, u) * step(u, .93)); k = mix(k, vec3(.9), arm * step(.868, u) * step(u, .885) * .8 * step(0., b.z * F));
      float pipe = (1. - arm) * ln(y - .745, .004); k = mix(k, vec3(.85, .88, .9), pipe); em = pipe * .25;
      if (arm < .5 && f > .5) {
        k = mix(k, D * .7, ln(b.x, .011)); k = mix(k, k * .4 + .2, stitch(abs(b.x) - .014, b.y)); float t = teeth(b.x, b.y); k = mix(k, vec3(.78, .8, .84), t); mt = max(mt, t); rg = mix(rg, .25, t);
        vec2 pk = vec2(abs(b.x) - .083, y - .3); pk.x += pk.y * .12; float in1 = step(abs(pk.y), .14); k = mix(k, B, in1 * ln(pk.x, .006)); t = in1 * teeth(pk.x, b.y); k = mix(k, vec3(.15), t); rg = mix(rg, .3, t);
        vec2 pl = vec2(pk.x, (pk.y - .125) * .3); t = ln(box(pl, vec2(.0035, .012), .002), .0); k = mix(k, vec3(.9), t); mt = mix(mt, .8, t);
        pl = vec2(b.x, (y - .88) * .3); t = ln(box(pl, vec2(.004, .014), .002), .0); k = mix(k, vec3(.92), t); mt = mix(mt, .9, t);
        float i = ink(vec2((b.x * F + .118) / .085, .5 - (.66 - y) / .14), vec4(.05, .74, .95, 1.)); k = mix(k, vec3(.95), i);
      }
      if (arm > .5 && vN0.y > .25) { float i = ink(vec2((b.z * F + .036) / .072, .9 - (.335 - u) / .16), vec4(.02, .27, .48, .73)); k = mix(k, style > 1.5 ? D : vec3(.95), i); }`,
  },
  pants: {
    relief: `float y = c.y, h = .0035 * nn(vec2(b.y * 34. + nn(b.yx * 18.) * 3., (b.x + b.z) * 24.)) + .0015 * nn(vec2(b.y * 90., (b.x - b.z) * 40.));
      float a = atan(c.x, c.z) * .085; vec2 p = vec2(a - .125, b.y - K.x); float d = box(p, vec2(.045, .062), .008); h += .006 * smoothstep(.003, -.002, d); d = box(p - vec2(0., .047), vec2(.048, .019), .005); h += .003 * smoothstep(.002, -.001, d);
      p = vec2(a, b.y - K.y); d = box(p, vec2(.05, .085), .02); h += .0025 * smoothstep(.002, -.002, d) - .0015 * smoothstep(-.004, 0., d) * 0. + .0012 * smoothstep(.0, -.004, d) * abs(sin(p.y * 150.));
      h += .0016 * ln(a - .075, .004); h += weave(b, 0., 4.5) * .0013; return h;`,
    look: `float y = c.y, a = atan(c.x, c.z) * .085; rg = .74; k = mix(D * 1.7, A, step(.1, a) * step(a, .165)); if (style > .5) k = mix(k, style < 1.5 ? B * .8 : D * 2.6, step(a, .1)); if (style > 1.5) k = mix(k, B, step(.1, a) * step(a, .112));
      k *= .88 + .24 * nn(b.xy * 11. + b.z * 9.);
      vec2 p = vec2(a - .125, b.y - K.x); float d = box(p, vec2(.045, .062), .008), fl = box(p - vec2(0., .047), vec2(.048, .019), .005), line = stitch(d + .003, p.x + p.y);
      k = mix(k, k * .78, step(d, 0.)); k = mix(k, k * .35, ln(d, .0008)); k = mix(k, D * 1.25, smoothstep(px, 0., fl)); k = mix(k, k * .4 + .3, max(line, stitch(fl + .003, p.x + p.y)));
      float sn = ln(length(vec2(abs(p.x) - .03, p.y - .04)), .0042); k = mix(k, vec3(.75, .77, .8), sn); mt = sn; rg = mix(rg, .25, sn);
      p = vec2(a, b.y - K.y); d = box(p, vec2(.05, .085), .02); k = mix(k, D * 1.15, smoothstep(px, 0., d)); rg = mix(rg, .55, smoothstep(px, 0., d)); k = mix(k, k * .4 + .32, stitch(d + .004, p.x + p.y * 1.3));
      k = mix(k, D * .6, ln(a - .075, .005)); float t = teeth(a - .075, b.y); k = mix(k, vec3(.55), t); mt = max(mt, t * .8);
      k = mix(k, D * .85, step(.9, y)); float pp = ln(y - .9, .006); k = mix(k, vec3(.85, .88, .9), pp); em = pp * .2;
      float i = b.x * F > 0. ? 0. : ink(vec2((K.x - .085 - b.y) / .2, (a - .1) / .05), vec4(.02, .03, .98, .22)); k = mix(k, vec3(.95), i);`,
  },
  boot: {
    relief: `float h = .0; vec2 p = vec2(c.x, c.y); float sole = step(c.y, .026), fr = step(.0, c.z); h += .004 * sole * step(.45, fract(c.z * 42.)); h -= .003 * ln(c.y - .03, .002);
      float lace = fr * step(abs(c.x), .03) * step(.07, c.y); h += .004 * lace * smoothstep(.55, .9, abs(sin((c.y + abs(c.x) * .5) * 190.))); h -= .0025 * ln(abs(c.x) - .034, .002) * fr;
      h += .0025 * smoothstep(.0, .004, c.z - .07) * (1. - sole); h -= .002 * ln(c.y - .15, .0016); h += .0012 * nn(c.zy * 60.); h += weave(b, 0., 7.) * .001; return h;`,
    look: `float sole = step(c.y, .026), fr = step(.0, c.z); rg = .5; k = mix(D * 1.7, D * .9, step(c.y, .075)); k = mix(k, A, step(.15, c.y) * (1. - step(.19, c.y))); k = mix(k, B, step(.07, c.z) * (1. - sole) * step(c.y, .045));
      float lace = fr * step(abs(c.x), .03) * step(.07, c.y); k = mix(k, D * .7, lace); k = mix(k, vec3(.85), lace * smoothstep(.72, .86, abs(sin((c.y + abs(c.x) * .5) * 190.)))); k = mix(k, k * .4 + .25, (stitch(c.y - .146, c.z + c.x) + stitch(abs(c.x) - .038, c.y) * fr));
      k = mix(k, vec3(.78), ln(c.y - .029, .0035)); k = mix(k, D * .5, sole); rg = mix(rg, .9, sole);`,
  },
  glove: {
    relief: `float d = c.x, h = .003 * smoothstep(.055, .06, d) * smoothstep(.1, .095, d) * step(.3, vN0.y) * (.6 + .4 * abs(sin(c.z * 130.))); h += .003 * smoothstep(.0, .003, d + .005) * smoothstep(.022, .019, d); h += .0012 * nn(b.xz * 120.) + weave(b, 0., 8.) * .0008; return h;`,
    look: `float d = c.x; rg = .55; k = vN0.y > .1 ? D * 1.5 : D * .7; k = mix(k, A, step(.3, vN0.y) * smoothstep(.055, .057, d) * smoothstep(.1, .098, d)); k = mix(k, B, step(-.005, d) * step(d, .02)); k = mix(k, k * .4 + .3, stitch(d - .05, c.z) + stitch(d - .105, c.z)); k = mix(k, vec3(.9), step(.004, d) * step(d, .012) * step(abs(c.z), .014) * step(.2, vN0.y));`,
  },
  knit: { relief: 'return weave(b, 1., 3.2) * .004;', look: 'rg = .95; k = mix(A, B, step(.5, fract(b.y * 9. + .2)) * step(1., style)); k *= .72 + .7 * (weave(b, 1., 3.2) + .25);' },
};

function fabric(c, part, tx, F, K, state) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, sheen: part === 'boot' ? 0 : 0.35, sheenRoughness: 0.5, sheenColor: 0xbfd2e6 }), lin = (h) => new THREE.Color(h);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { A: { value: lin(c.c1).lerp(lin(0x777777), 0.16) }, B: { value: lin(c.c2).lerp(lin(0x777777), 0.1) }, D: { value: lin(c.dark || 0x141922) }, tCloth: { value: clothTex() }, tPrint: { value: tx }, F: { value: F }, style: { value: c.fit || 0 }, snowy: state.snowy, K: { value: K } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cut; varying vec3 vC, vB, vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = cut; vB = position; vN0 = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${COMMON} uniform vec2 K; float relief(vec3 b, vec3 c){ ${LOOK[part].relief} }
      void look(vec3 b, vec3 c, inout vec3 k, inout float rg, inout float mt, inout float em){ ${LOOK[part].look} }
      vec3 kk; float kr, km, ke, flake;`)
      .replace('#include <map_fragment>', `px = length(fwidth(vB)) * .7; kk = vec3(0.); kr = .7; km = 0.; ke = 0.; look(vB, vC, kk, kr, km, ke);
        // Śnieg przylepiony do ubrania: zawsze na butach i nogawkach, a po upadku wszędzie.
        float sb = nn(vB.xy * 38. + vB.z * 31.) * .6 + nn(vB.zy * 110. + vB.x * 90.) * .4, am = snowy * .42 + ${part === 'boot' ? '.3' : part === 'pants' ? '.34 * smoothstep(.55, 1., vC.y)' : '0.'};
        flake = smoothstep(1. - am, 1.06 - am, sb); kk = mix(kk, vec3(.9, .94, 1.), flake); diffuseColor.rgb = kk;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(kr, .9, flake);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = km * (1. - flake);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kk * ke * (1. - flake);')
      .replace('#include <normal_fragment_maps>', `
        { float h0 = relief(vB, vC) + flake * .003, hx = relief(vB + dFdx(vB), vC + dFdx(vC)) + flake * .003, hy = relief(vB + dFdy(vB), vC + dFdy(vC)) + flake * .003;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection, lim = abs(det) * 1.4;
          vec3 g = sign(det) * ((hx - h0) * r1 + (hy - h0) * r2); float gl = length(g); if (gl > lim) g *= lim / gl; if (abs(det) > 1e-12) normal = normalize(abs(det) * normal - g); }`);
  };
  m.customProgramCacheKey = () => 'cloth-' + part; return m;
}

// Podział każdego trójkąta na cztery z zaokrągleniem według normalnych.
function refine(d) {
  const mid = new Map(), out = [], n0 = d.n, pos = d.pos, a = new V(), b = new V(), na = new V(), nb = new V(), q = new V(), t = new V();
  const half = (i, j) => {
    const k = i < j ? i * 1e6 + j : j * 1e6 + i; if (mid.has(k)) return mid.get(k); const id = pos.length / 3; mid.set(k, id);
    a.fromArray(pos, i * 3); b.fromArray(pos, j * 3); na.fromArray(n0, i * 3); nb.fromArray(n0, j * 3); q.copy(a).add(b).multiplyScalar(0.5); const p = q.clone();
    for (const [o, n] of [[a, na], [b, nb]]) q.addScaledVector(n, -0.5 * 0.55 * t.copy(p).sub(o).dot(n)); pos.push(q.x, q.y, q.z); na.add(nb).normalize(); n0.push(na.x, na.y, na.z);
    for (let c = 0; c < 3; c++) d.cut.push((d.cut[i * 3 + c] + d.cut[j * 3 + c]) / 2);
    const w = new Map(); for (const v of [i, j]) for (let c = 0; c < 4; c++) { const s = d.si[v * 4 + c]; w.set(s, (w.get(s) || 0) + d.sw[v * 4 + c] / 2); }
    const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1; for (let c = 0; c < 4; c++) { d.si.push(top[c]?.[0] || 0); d.sw.push((top[c]?.[1] || 0) / sum); } return id;
  };
  for (let i = 0; i < d.idx.length; i += 3) { const [x, y, z] = d.idx.slice(i, i + 3), u = half(x, y), v = half(y, z), w = half(z, x); out.push(x, u, w, u, y, v, w, v, z, u, v, w); }
  d.idx = out;
}
function geometry(d) {
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3)); q.setAttribute('cut', new THREE.Float32BufferAttribute(d.cut, 3)); q.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(d.si, 4)); q.setAttribute('skinWeight', new THREE.Float32BufferAttribute(d.sw, 4)); q.setIndex(d.idx); q.computeVertexNormals(); return q;
}

// Szelki plecaka: taśma ułożona na kurtce i przypięta do tych samych kości.
function straps(d, chest, hips, F, sz) {
  const o = { pos: [], cut: [], si: [], sw: [], idx: [] }, P = []; for (let i = 0; i < d.pos.length / 3; i++) if (d.cut[i * 3 + 2] < 0.9) P.push(i);
  const near = (x, y, z) => { let b = P[0], m = 9; for (const i of P) { const q = (d.pos[i * 3] - x) ** 2 + (d.pos[i * 3 + 1] - y) ** 2 + (d.pos[i * 3 + 2] - z) ** 2; if (q < m) { m = q; b = i; } } return b; };
  const lay = (pts, w, lift) => { // pts: [położenie, kierunek na zewnątrz, kierunek w poprzek]
    const b = o.pos.length / 3; pts.forEach(([p, n, s], i) => { const k = near(p.x, p.y, p.z); for (const [a, h] of [[-1, 0], [-0.86, 1], [0.86, 1], [1, 0]]) { const q = p.clone().addScaledVector(s, a * w).addScaledVector(n, h * lift); o.pos.push(q.x, q.y, q.z); o.cut.push(a, i / pts.length, h); for (let c = 0; c < 4; c++) { o.si.push(d.si[k * 4 + c]); o.sw.push(d.sw[k * 4 + c]); } } if (i) for (let c = 0; c < 3; c++) { const u = b + (i - 1) * 4 + c; o.idx.push(u, u + 1, u + 4, u + 1, u + 5, u + 4); } });
  };
  const cy = chest.y, cz = (chest.z + hips.z) / 2, marks = [];
  for (const k of [-1, 1]) {
    const X = k * 0.083 * sz, N = 30, R = []; for (let i = 0; i <= N; i++) { const a = -0.5 + (i / N) * 4.3, c = Math.cos(a), s = Math.sin(a); let r = 0.1; for (const v of P) { const y = d.pos[v * 3 + 1] - cy, z = (d.pos[v * 3 + 2] - cz) * F; if (Math.abs(d.pos[v * 3] - X) > 0.022) continue; const l = z * c + y * s; if (l > 0 && Math.abs(-z * s + y * c) < 0.02) r = Math.max(r, l); } R.push(r); }
    for (let j = 0; j < 3; j++) for (let i = 1; i < N; i++) R[i] = Math.max(R[i], (R[i - 1] + R[i + 1]) / 2) * 0.5 + ((R[i - 1] + R[i + 1]) / 2) * 0.5;
    const pts = R.map((r, i) => { const a = -0.5 + (i / N) * 4.3, n = new V(0, Math.sin(a), Math.cos(a) * F); return [new V(X, cy, cz).addScaledVector(n, r + 0.002), n, new V(1, 0, 0)]; }); lay(pts, 0.019 * sz, 0.007); marks.push(pts[4][0]);
  }
  const [a, b] = marks, pts = []; for (let i = 0; i <= 8; i++) { const p = a.clone().lerp(b, i / 8); let z = 0; for (const v of P) if (Math.abs(d.pos[v * 3] - p.x) < 0.02 && Math.abs(d.pos[v * 3 + 1] - p.y) < 0.025) z = Math.max(z, (d.pos[v * 3 + 2] - cz) * F); p.z = cz + F * (z + 0.006); pts.push([p, new V(0, 0, F), new V(0, 1, 0)]); } lay(pts, 0.01 * sz, 0.005);
  return { o, buckle: pts[4][0] };
}

export function dress(vrm, c, no = '07') {
  const meshes = []; vrm.scene.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const name = (o) => [o.material].flat()[0].name, bone = (b) => vrm.humanoid.getRawBoneNode(b), tx = prints(c, no), state = { snowy: { value: 0 } };
  vrm.scene.updateWorldMatrix(true, true);
  const all = { jacket: [], pants: [], boot: [], glove: [] }; let ref;
  for (const o of meshes) {
    if (/CLOTH/.test(name(o))) { o.visible = false; continue; }
    if (!/Body_00_SKIN/.test(name(o))) continue;
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, J = g.attributes.skinIndex, W = g.attributes.skinWeight, I = g.index, bones = o.skeleton.bones;
    // Pozycje stawów w układzie siatki (poza T).
    const at = (b) => { const k = bones.indexOf(bone(b)); return k < 0 ? null : new V().setFromMatrixPosition(o.skeleton.boneInverses[k].clone().invert()); };
    const hips = at('hips'), neck = at('neck'), legs = ['left', 'right'].map((s) => [at(s + 'UpperLeg'), at(s + 'LowerLeg'), at(s + 'Foot')]), chestI = Math.max(bones.indexOf(bone('upperChest')), bones.indexOf(bone('chest'))), toe = at('leftToes');
    if (!hips || !neck) continue;
    const F = Math.sign((toe || at('leftEye') || new V(0, 0, 1)).z - (toe ? legs[0][2].z : 0)) || 1, armLen = Math.abs(at('leftHand').x), sh = at('leftUpperArm');
    ref ||= { o, F, hips, neck, chest: at('chest') || at('spine'), legs, K: new THREE.Vector2(legs[0][0].y - 0.2 * (legs[0][0].y - legs[0][2].y) - 0.075, legs[0][1].y + 0.01) };
    const dom = [], zone = []; for (let i = 0; i < P.count; i++) { let b = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k; dom[i] = J.getComponent(i, b); zone.push(ZONE(bones[dom[i]].name)); }
    // Wspólne normalne dla wierzchołków na szwach UV.
    const sum = new Map(), key = (i) => `${Math.round(P.getX(i) * 5e3)},${Math.round(P.getY(i) * 5e3)},${Math.round(P.getZ(i) * 5e3)}`, t = new V();
    for (let i = 0; i < P.count; i++) { const k = key(i); if (!sum.has(k)) sum.set(k, new V()); sum.get(k).add(t.fromBufferAttribute(N, i)); } for (const v of sum.values()) v.normalize();
    const hem = hips.y - 0.065, parts = { jacket: [], pants: [], boot: [], glove: [] }, keep = [];
    for (let q = 0; q < I.count; q += 3) {
      const v = [I.getX(q), I.getX(q + 1), I.getX(q + 2)], z = v.map((i) => zone[i]), y = Math.min(...v.map((i) => P.getY(i)));
      if (z.every((x) => x === 'skin')) { keep.push(...v); continue; }
      if (z.includes('boot')) parts.boot.push(...v); else if (z.includes('glove')) parts.glove.push(...v);
      if (z.some((x) => x === 'pants' || x === 'hips') && y < hem + 0.07) parts.pants.push(...v);
      if (z.includes('jacket') || (z.every((x) => x === 'hips') && y > hem)) parts.jacket.push(...v);
      if (z.includes('pants') && y < legs[0][2].y + 0.13 && !z.includes('boot')) parts.boot.push(...v);
    }
    const own = g.clone(); own.setIndex(keep); o.geometry = own; if (!keep.length) o.visible = false;
    for (const [part, list] of Object.entries(parts)) {
      if (!list.length) continue;
      const map = new Map(), d = { pos: [], n: [], cut: [], si: [], sw: [], idx: [] };
      for (const i of list) {
        const id = key(i);
        if (!map.has(id)) {
          map.set(id, d.pos.length / 3); const p = t.fromBufferAttribute(P, i).clone(), n = sum.get(id), arm = part === 'jacket' ? smooth(0.13, 0.17, Math.abs(p.x)) * smooth(0.14, 0.2, p.y - hips.y) : 0, cy = (p.y - hem) / (neck.y - hem), L = legs[p.x * legs[0][0].x > 0 ? 0 : 1]; let off = 0.012, e = [0, 0, 0];
          if (part === 'jacket') {
            // Tułów: pudełkowy krój, taki sam dla wszystkich.
            const a = 0.152, b = 0.128, cz = hips.z + (neck.z - hips.z) * cy * 0.5, x = p.x, z = p.z - cz, r = Math.hypot(x, z) || 1e-4, l = 1 / Math.hypot(x / r / a, z / r / b), f = smooth(0.72, 1.02, cy), want = Math.max(r * 0.55 + l * 0.5, l) * (1 - f) + (r + 0.022) * f, low = 1 + 0.1 * smooth(0.25, 0, cy), q = new V((x / r) * want * low, p.y, cz + (z / r) * want * low);
            p.lerp(q, 1 - arm); off = 0.006 + 0.018 * arm; e = [Math.abs(p.x) / armLen, cy, arm];
          } else if (part === 'pants') {
            const k = clamp((L[0].y - p.y) / (L[0].y - L[2].y), 0, 1); off = (0.018 + 0.03 * smooth(0.25, 0.95, k)) * smooth(0.05, -0.03, p.y - hem) + 0.001; const ax = L[0].x + (L[2].x - L[0].x) * k, az = (k < 0.5 ? L[0].z + (L[1].z - L[0].z) * k * 2 : L[1].z + (L[2].z - L[1].z) * (k * 2 - 1)), ox = (p.x - ax) * Math.sign(L[0].x), oz = (p.z - az) * F, l = Math.hypot(ox, oz) || 1;
            e = [ox / l, k, oz / l];
          } else if (part === 'boot') { off = 0.034; if (p.y < 0.03) { p.y = Math.max(0, p.y - 0.01); off *= 0.7; } e = [p.x - L[2].x, p.y, (p.z - L[2].z) * F]; } else { off = 0.01; e = [Math.abs(p.x) - armLen, 0, p.z - sh.z]; }
          p.addScaledVector(n, off); d.pos.push(p.x, p.y, p.z); d.n.push(n.x, n.y, n.z); if (part === 'boot') { e[0] = p.x - L[2].x; e[1] = p.y; e[2] = (p.z - L[2].z) * F; } d.cut.push(...e);
          for (let k = 0; k < 4; k++) { const b = J.getComponent(i, k); d.si.push(/Bust/.test(bones[b].name) ? chestI : b); d.sw.push(W.getComponent(i, k)); }
        }
        d.idx.push(map.get(id));
      }
      // Normalne po zmianie kroju, podział siatki i wypukłości: pikowanie albo fałdy.
      d.n = [...geometry(d).attributes.normal.array]; if (part !== 'glove') refine(d); const nn = geometry(d).attributes.normal.array, fit = c.fit || 0;
      for (let i = 0; i < d.pos.length / 3; i++) {
        const [x, y, z] = d.pos.slice(i * 3, i * 3 + 3), [u, v, w] = d.cut.slice(i * 3, i * 3 + 3); let h = 0;
        const fold = (1 - Math.abs(noise(y * 17 + noise(x * 9, z * 9, 3) * 1.5, (x + z) * 7, part === 'pants' ? 41 : 42))) ** 3;
        if (part === 'jacket') { const q = w > 0.5 ? Math.abs(x) : y, soft = smooth(1.05, 0.9, v) * (w > 0.5 ? smooth(0.95, 0.9, u) : smooth(0.02, 0.1, v)), puff = Math.abs(Math.sin(q * PUFF)) ** 0.55 * 0.013; h = soft * (fit === 0 || (fit === 2 && v > 0.62 && w < 0.5) ? puff : fold * 0.009); }
        if (part === 'pants') h = fold * 0.012 * (0.35 + smooth(0.3, 0.6, v) * 0.5 + smooth(0.7, 1, v) * 0.5) * smooth(0, 0.15, v);
        for (let k = 0; k < 3; k++) d.pos[i * 3 + k] += nn[i * 3 + k] * h;
      }
      all[part].push({ d, o });
    }
  }
  const add = (d, o, m) => { const q = new THREE.SkinnedMesh(geometry(d), m); q.bind(o.skeleton, o.bindMatrix); q.frustumCulled = false; q.receiveShadow = true; o.parent.add(q); return q; };
  for (const [part, list] of Object.entries(all)) { const m = fabric(c, part, tx, ref.F, ref.K, state); for (const { d, o } of list) add(d, o, m); }
  // Szelki z klamrą i dziergany komin.
  const big = all.jacket.sort((a, b) => b.d.pos.length - a.d.pos.length)[0], web = new THREE.MeshStandardMaterial({ color: 0x0c1017, roughness: 0.75, side: THREE.DoubleSide }), st = straps(big.d, ref.chest, ref.hips, ref.F, ref.neck.y / 1.24);
  web.onBeforeCompile = (s) => { s.uniforms.A = { value: new THREE.Color(c.c1) }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cut; varying vec3 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = cut;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; uniform vec3 A;').replace('#include <map_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb * (1. + .8 * step(.5, fract(vC.y * 60.))), A, smoothstep(.62, .66, abs(vC.x)) * (1. - smoothstep(.76, .8, abs(vC.x))));'); };
  add(st.o, big.o, web);
  const chestB = bone('upperChest') || bone('chest') || bone('spine'), ci = ref.o.skeleton.bones.indexOf(chestB);
  if (ci >= 0) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.026, 0.012), new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.35, metalness: 0.3 })); b.position.copy(st.buckle).applyMatrix4(ref.o.skeleton.boneInverses[ci]); b.position.z += ref.F * 0.004; chestB.add(b); }
  const prof = []; for (let i = 0; i <= 22; i++) { const u = i / 22; prof.push(new THREE.Vector2(0.084 - 0.02 * u + 0.011 * Math.abs(Math.sin(u * 8.2)), -0.035 + 0.092 * u)); } prof.push(new THREE.Vector2(0.05, 0.05), new THREE.Vector2(0.046, 0.02));
  const ng = new THREE.LatheGeometry(prof, 36), np = ng.attributes.position; for (let i = 0; i < np.count; i++) { const a = Math.atan2(np.getX(i), np.getZ(i)); np.setY(i, np.getY(i) + 0.006 * Math.sin(a * 3 + np.getY(i) * 60) + 0.008 * Math.cos(a) * ref.F); } ng.computeVertexNormals(); ng.setAttribute('cut', new THREE.Float32BufferAttribute(new Float32Array(np.count * 3), 3));
  const col = new THREE.Mesh(ng, fabric(c, 'knit', tx, ref.F, ref.K, state)); col.scale.set(1, 1, 1.06); col.position.y = 0.0; col.receiveShadow = true; bone('neck').add(col);
  return state;
}
