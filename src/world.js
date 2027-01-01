// Budowa świata 3D z danych trasy.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, rng, smooth, clamp } from './track.js';

const V = THREE.Vector3;
export const time = { value: 0 };
// Ostatnio trącone drzewa: [x, z, chwila, siła]. Shader nimi kołysze i zrzuca z nich śnieg.
const hits = { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)) }; let hitN = 0;
export const shakeTree = (o, k) => hits.value[hitN++ % 4].set(o.x, -o.s, time.value, k);
const ROCKS = ['rock_07', 'namaqualand_boulder_02', 'namaqualand_boulder_04', 'rock_face_02'];
const SHADOW = 3072;
export const SKIES = {
  day: { dir: [-0.62, -0.6], minEl: 0.55, el: 0.44, sun: 0xffe2b8, power: 3.3, env: 0.5, bg: 0.72, fog: 0.0009, exposure: 1.1, haze: 0x86a9d3, amb: [0.7, 0.9, 1.25], ray: 0.5, puff: 0xf2f7ff, accent: 0x23c8ff, accent2: 0xff5a2a },
  sunset: { dir: [0.5, -0.86], minEl: 0.3, sun: 0xff9350, power: 3.4, amb: [0.86, 0.84, 1.16], ray: 0.8, env: 0.5, bg: 0.75, fog: 0.0015, exposure: 0.98, haze: 0xe39a78, puff: 0xf0d3c8, tint: [[1.5, 0.8, 0.5], [0.95, 0.72, 1.0]], accent: 0xff7a2e, accent2: 0x35e0ff },
  night: { dir: [-0.5, -0.75], minEl: 0.7, sun: 0x86acff, power: 0.55, env: 0.1, bg: 0.1, fog: 0.0017, exposure: 1.1, haze: 0x101f3d, puff: 0x5a71a8, fill: 0.5, accent: 0x19f0ff, accent2: 0xff2bd6 },
  volcano: { file: 'night', dir: [0.45, -0.8], minEl: 0.6, sun: 0xffc4a4, power: 1.25, env: 0.16, bg: 0.16, fog: 0.0015, track: 0x2b1a1c, exposure: 1.1, haze: 0x43170f, puff: 0x9a6a5c, tint: [[3.2, 0.7, 0.25], [1.1, 0.5, 0.5]], snow: 0x8d858c, fill: 0.45, flakes: { v: [1.5, 3, 1], c: [3, 0.9, 0.2], a: 0.9, n: 1100 }, accent: 0xff5a14, accent2: 0xffc02e },
  dusk: { dir: [-0.55, -0.8], minEl: 0.5, el: 0.42, sun: 0xffb9b0, power: 2.1, amb: [0.85, 0.88, 1.15], ray: 0.45, env: 0.5, bg: 0.6, fog: 0.0015, exposure: 1.05, haze: 0x8a7fb8, puff: 0xd8d4f5, accent: 0x38d6ff, accent2: 0xb45cff },
  storm: { dir: [0.5, -0.7], minEl: 0.8, sun: 0xe9eef8, power: 0.75, amb: [0.9, 0.97, 1.08], env: 0.6, bg: 0.62, fog: 0.0088, veil: 0.8, exposure: 1.05, haze: 0xaebccd, puff: 0xe4ecf6, flakes: { v: [-17, -6, 3], c: [0.97, 0.99, 1.05], a: 0.95, n: 3500 }, accent: 0xff3b1f, accent2: 0xffb300 },
};

const texLoader = new THREE.TextureLoader(), gltf = new GLTFLoader(), hdrs = {};
let common;
const tex = async (url, srgb, repeat = true) => {
  const t = await texLoader.loadAsync(url);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; return t;
};
export const canvasTex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};

async function loadCommon() {
  const [snow, snowN, lumps, rock, rockN, twig, bark, ...rocks] = await Promise.all([
    tex('assets/tex/snow_diff.jpg', true), tex('assets/tex/snow_nor.jpg'), tex('assets/tex/lumps_nor.jpg'), tex('assets/tex/rock_diff.jpg', true), tex('assets/tex/rock_nor.jpg'),
    texLoader.loadAsync('assets/fir/twig.webp'), tex('assets/fir/bark.jpg', true), ...ROCKS.map((r) => gltf.loadAsync(`assets/models/${r}.glb`)),
  ]);
  // Cała gałąź złożona z wielu kopii zdjęcia jednej gałązki.
  const branch = canvasTex(512, 512, (c) => {
    const R = rng(5);
    for (let i = 0; i < 15; i++) {
      const t = i / 14, size = 250 - 90 * t, side = i % 2 ? 1 : -1;
      c.save(); c.translate(256, 505 - t * 350); c.rotate(i === 14 ? 0 : side * (0.95 - t * 0.45 + R() * 0.2));
      c.filter = `brightness(${0.62 + t * 0.38})`;
      c.drawImage(twig.image, -size / 2, -size, size, size); c.restore();
    }
  });
  branch.generateMipmaps = true;
  return { snow, snowN, lumps, rock, rockN, branch, bark, trees: [treeGeo(3, 17, 7), treeGeo(8, 10, 5)], rocks: rocks.map((g) => rockGeo(g)) };
}

function rockGeo(g) {
  let mesh; g.scene.traverse((o) => { if (o.isMesh) mesh ||= o; });
  const geo = mesh.geometry.clone(); mesh.updateWorldMatrix(true, false); geo.applyMatrix4(mesh.matrixWorld);
  geo.deleteAttribute('color'); geo.computeBoundingBox();
  const b = geo.boundingBox, c = b.getCenter(new V()), s = b.getSize(new V());
  geo.translate(-c.x, -b.min.y - s.y * 0.18, -c.z); const k = 2 / Math.max(s.x, s.z); geo.scale(k, k, k);
  const mat = mesh.material; mat.side = THREE.FrontSide; mat.vertexColors = false; mat.color.set(0xaab4c4);
  snowCap(mat, 0.42); return { geo, mat };
}
// Śnieg osiada na powierzchniach skierowanych w górę.
function snowCap(mat, at) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpN; varying vec3 vWp;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        mat3 snIm = mat3(1.0);
        #ifdef USE_INSTANCING
          snIm = mat3(instanceMatrix);
        #endif
        vUpN = normalize(mat3(modelMatrix) * snIm * objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wq = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq;
        #endif
        vWp = (modelMatrix * wq).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpN; varying vec3 vWp;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float g0 = dot(diffuseColor.rgb, vec3(.33)); diffuseColor.rgb = mix(vec3(g0), diffuseColor.rgb, .35);
        float cap = smoothstep(${at.toFixed(2)}, ${(at + 0.16).toFixed(2)}, normalize(vUpN).y + .22 * sin(vWp.x * 3.1) * sin(vWp.z * 2.7) * sin(vWp.y * 4.3));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .93, .98), cap);`);
  };
}

// Jodła: pień i piętra opadających gałęzi, wysokość 1, podstawa w zerze.
function treeGeo(seed, tiers, per) {
  const R = rng(seed), pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = 0.33 + 0.64 * t ** 0.95, len = (0.235 * (1 - t) ** 0.8 + 0.055) * (tiers < 12 ? 1.1 : 1), n = Math.max(4, Math.round(per * (1 - t * 0.4)));
    for (let j = 0; j < n; j++) {
      const a = (j / n + R() * 0.12 + i * 0.37) * 6.283, l = len * (0.82 + R() * 0.36), w = l * (tiers < 12 ? 0.95 : 0.72), droop = 0.1 - t * 0.42 + R() * 0.12;
      const c = Math.cos(a), s = Math.sin(a), b = pos.length / 3;
      for (let k = 0; k < 3; k++) for (const e of [-1, 1]) {
        const u = k / 2, r = l * u, yy = y - droop * l * u - 0.24 * l * u * u - Math.abs(e) * 0.05 * l, ww = w * 0.5 * e;
        pos.push(c * r - s * ww, yy + (e * 0.06 * l * ((j % 2) * 2 - 1)), s * r + c * ww);
        const nn = new V(c * (0.35 + u * 0.5), 0.75, s * (0.35 + u * 0.5)).normalize(); nor.push(nn.x, nn.y, nn.z);
        uv.push((e + 1) / 2, u);
      }
      for (let k = 0; k < 2; k++) { const q = b + k * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaf.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaf.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); leaf.setIndex(idx);
  // Goły pień z suchymi kikutami gałęzi: widać w niego uderzenie.
  const stubs = Array.from({ length: 9 }, (_, i) => { const l = 0.03 + R() * 0.05; return new THREE.CylinderGeometry(0.0007, 0.0022, l, 4, 1, true).translate(0, l / 2, 0).rotateZ(-1.2 - R() * 0.5).translate(0.016, 0, 0).rotateY(i * 2.4).translate(0, 0.1 + 0.02 * i, 0); });
  const trunk = mergeGeometries([new THREE.CylinderGeometry(0.0015, 0.0225, 0.94, 9, 1, true).translate(0, 0.45, 0), new THREE.CylinderGeometry(0.021, 0.036, 0.06, 9, 1, true).translate(0, 0.02, 0), ...stubs]);
  return { leaf, trunk };
}
// Trącone drzewo kołysze się od czubka i przez chwilę jest bez śniegu.
function sway(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    base?.(s, r); Object.assign(s.uniforms, { uTime: time, uHits: hits });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec4 uHits[4]; varying float vShed;').replace('#include <project_vertex>', `
      vShed = 0.;
      #ifdef USE_INSTANCING
        vec3 org = instanceMatrix[3].xyz; vec2 push = vec2(sin(uTime * .9 + org.x), cos(uTime * .7 + org.z)) * .05;
        for (int i = 0; i < 4; i++) { vec4 h = uHits[i]; if (distance(org.xz, h.xy) > .7) continue; float a = uTime - h.z;
          push += vec2(.75, .5) * h.w * exp(-a * 1.7) * sin(a * 15. + position.y * 2.); transformed.y += .012 * h.w * exp(-a * 2.5) * sin(a * 47. + position.x * 90.); vShed = max(vShed, h.w * smoothstep(0., .35, a) * exp(-a * .05)); }
        mat3 tim = mat3(instanceMatrix); vec3 w = vec3(push.x, 0., push.y) * pow(max(position.y, 0.), 1.6);
        transformed += vec3(dot(tim[0], w) / dot(tim[0], tim[0]), dot(tim[1], w) / dot(tim[1], tim[1]), dot(tim[2], w) / dot(tim[2], tim[2]));
      #endif
      #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShed;');
  }; return mat;
}
function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: common.branch, alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9, color: 0xb4c8b8 });
  snowCap(m, 9);
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    base(s);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .93, .98), cap);', `
        float sn = sin(vWp.x * 2.3 + vWp.y * 1.7) * sin(vWp.z * 2.9 - vWp.y * 2.1);
        float lum = dot(diffuseColor.rgb, vec3(.33));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .91, .97), smoothstep(-.35, .55, sn + lum * 1.6 - .12 - vShed) * (gl_FrontFacing ? .95 : .6));`);
  };
  return sway(m);
}

const GLSL_NOISE = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`;

function snowMaterial(def, sky, sunDir) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      tSnow: { value: common.snow }, tSnowN: { value: common.snowN }, tLump: { value: common.lumps }, uSun: { value: sunDir }, uAmb: { value: new V(...(sky.amb || [1, 1, 1])) }, uGlint: { value: new THREE.Color(sky.sun).multiplyScalar(Math.min(1, sky.power / 2)) }, tRock: { value: common.rock }, tRockN: { value: common.rockN }, uTime: time, uSnow: { value: new THREE.Color(sky.snow || 0xffffff) }, uLava: { value: def.lava ? 1 : 0 },
      uNeon: { value: def.neon }, uC1: { value: new THREE.Color(sky.accent) }, uC2: { value: new THREE.Color(sky.accent2) },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lane; varying vec2 vLane; varying vec3 vWp; varying vec3 vNw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = lane; vWp = position; vNw = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vLane; varying vec3 vWp; varying vec3 vNw;
        uniform sampler2D tSnow, tSnowN, tRock, tRockN, tLump; uniform float uTime, uNeon, uLava; uniform vec3 uC1, uC2, uSnow, uSun, uAmb, uGlint; ${GLSL_NOISE}
        float rockM, camD, groom, worn, tracks; vec2 tilt;
        // Lustrzane kryształki: w każdej komórce jeden, każdy pochylony w inną stronę.
        float glitter(vec2 p, float S, vec3 hv){ vec2 c = floor(p * S), f = fract(p * S); float a = h21(c), b = h21(c + 17.3), e = h21(c + 41.7); vec3 n = normalize(vec3(a - .5, .75, b - .5)); return step(.72, e) * smoothstep(.34, .1, length(f - vec2(a, b) * .6 - .2)) * pow(max(dot(n, hv), 0.), 130.); }`)
      .replace('#include <map_fragment>', `
        camD = distance(cameraPosition, vWp);
        vec3 nw = normalize(vNw);
        float big = vn(vWp.xz * .07) * .6 + vn(vWp.xz * .31) * .4;
        rockM = smoothstep(.19, .27, (1. - nw.y) - (big - .5) * .2) * smoothstep(3., 9., vLane.y);
        rockM = max(rockM, uLava * smoothstep(1.2, 3., vLane.y + (big - .5) * 2.));
        vec3 sn = texture2D(tSnow, vWp.xz * .11).rgb; float sl = dot(sn, vec3(.33));
        // Na środku trasy sztruks po ratraku, miejscami starty przez przejazdy; poza trasą nawiany puch i grudki.
        float scrape = smoothstep(.5, .72, vn(vWp.xz * vec2(.33, .09)) * .65 + vn(vWp.xz * vec2(.9, .31) + 7.) * .35);
        groom = (1. - smoothstep(-2.5, .8, vLane.y + (big - .5) * 2.)) * (1. - uLava * .4); worn = groom * scrape; float ribs = groom * (1. - scrape);
        float lump = max((1. - groom) * (.35 + .65 * smoothstep(.35, .65, big)), worn * .3); tilt = vec2(0.); tracks = 0.;
        // Stare ślady desek: wąskie łuki biegnące w dół trasy.
        if (camD < 60. && groom > .01) for (int i = 0; i < 4; i++) { float q = float(i), d = vLane.x - (q - 1.5) * 6.2 - 3.4 * sin(vWp.z * (.055 + q * .011) + q * 2.4) - 1.6 * sin(vWp.z * .021 + q * 5.); float w = .1 + .07 * sin(vWp.z * .11 + q), on = smoothstep(.3, .5, vn(vec2(vWp.z * .02, q * 9.)));
          float g = on * (1. - smoothstep(w, w + .1, abs(d))) * (1. - smoothstep(20., 60., camD)); tracks = max(tracks, g); tilt.x += on * clamp(d / w, -1., 1.) * smoothstep(w + .16, w, abs(d)) * smoothstep(w * .3, w, abs(d)) * .5 * (1. - smoothstep(20., 60., camD)); }
        float fq = 78.; float fr = vLane.x * fq, aa = 1. - smoothstep(.6, 2.2, fwidth(fr)), rib = sin(fr); tilt.x += cos(fr) * .4 * ribs * aa * (1. - tracks);
        vec2 l1 = texture2D(tLump, vWp.xz * .33).xy * 2. - 1., l2 = texture2D(tLump, vWp.zx * vec2(.045, .11)).xy * 2. - 1.;
        tilt += l1 * vec2(1., -1.) * .55 * lump * (1. - smoothstep(18., 70., camD)) + l2.yx * vec2(1., -1.) * (.34 * (1. - groom) + .07);
        vec3 snow = mix(vec3(.84, .89, .96), vec3(.97, .98, 1.), smoothstep(.2, .6, sl)) * mix(.95, 1.02, big);
        snow *= mix(1., .93 + .07 * rib, ribs * aa); snow = mix(snow, snow * vec3(.9, .945, .99), worn * .6 + tracks * .7);
        vec3 rk = vec3(0.); vec2 ua = vWp.zy * .075, ub = vWp.xz * .06, ax = dFdx(ua), ay = dFdy(ua), bx = dFdx(ub), by = dFdy(ub);
        if (rockM > .004) rk = mix(textureGrad(tRock, ua, ax, ay).rgb, textureGrad(tRock, ub, bx, by).rgb, .35); // skałę czytamy tylko tam, gdzie ją widać
        rk = mix(vec3(dot(rk, vec3(.33))), rk, .3) * vec3(.8, .87, 1.0) * 1.25;
        snow *= uSnow; rk *= mix(1., .38, uLava);
        diffuseColor.rgb = mix(snow, rk, rockM);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .95, rockM);')
      .replace('#include <normal_fragment_maps>', `
        {
          vec3 a = texture2D(tSnowN, vWp.xz * .11).xyz * 2. - 1., b = texture2D(tSnowN, vWp.zx * .55).xyz * 2. - 1.;
          vec3 r = vec3(0., 0., 1.); vec2 ra = vWp.zy * .075, rx = dFdx(ra), ry = dFdy(ra); if (rockM > .004) r = textureGrad(tRockN, ra, rx, ry).xyz * 2. - 1.;
          float near = 1. - smoothstep(15., 90., camD);
          vec2 d = mix(a.xy * .42 + b.xy * .34 * near, r.xy * 1.3, rockM);
          d += vec2(tilt.x, -tilt.y) * (1. - rockM);
          normal = normalize((viewMatrix * vec4(normalize(nw + vec3(d.x, 0., -d.y)), 0.)).xyz);
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          // Cień na śniegu jest niebieski od nieba, a słońce przenika przez wierzchnią warstwę i odbija się w kryształkach.
          reflectedLight.indirectDiffuse *= mix(uAmb, vec3(1.), rockM);
          vec3 vd = normalize(cameraPosition - vWp), hv = normalize(vd + uSun); float lit = smoothstep(.05, .5, dot(reflectedLight.directDiffuse, vec3(.33))), sm = 1. - rockM;
          float back = pow(max(dot(-vd, normalize(uSun + vec3(0., -.25, 0.))), 0.), 5.); reflectedLight.directDiffuse += uGlint * back * .3 * lit * sm;
          float lod = max(0., log2(camD / 5.)), S0 = 70. / exp2(floor(lod)), gl = camD < 90. && sm > .01 ? mix(glitter(vWp.xz, S0, hv), glitter(vWp.xz, S0 * .5, hv), fract(lod)) : 0.;
          reflectedLight.directSpecular += uGlint * gl * (.25 + lit) * sm * 16. * (1. - smoothstep(40., 90., camD));
        }`)
      .replace('#include <emissivemap_fragment>', `
        {
          if (uLava > .5) {
            // Rzeka lawy tuż za linią trasy i żarzące się pęknięcia wyżej.
            vec2 q = vec2(vLane.x * .32, vWp.z * .13 - uTime * .35);
            float n1 = vn(q + vn(q * 2.1) * 1.4), crust = smoothstep(.42, .62, vn(q * 2.6 + n1 * 2.));
            float river = smoothstep(2.6, 3.8, vLane.y + (n1 - .5) * 1.2) * (1. - smoothstep(8., 10.5, vLane.y + (n1 - .5) * 2.));
            vec2 vp = vWp.xz * .07 + vWp.y * vec2(.05, .09); vp += (vec2(vn(vp * 2.3 + 5.), vn(vp * 2.3 + 19.)) - .5) * 1.5;
            float vein = pow(1. - abs(vn(vp) * 2. - 1.), 22.) * smoothstep(9., 14., vLane.y) * (.2 + .7 * vn(vp * .7 + uTime * .15));
            float heat = river * mix(1., .1, crust) * (.75 + .5 * n1) + vein;
            totalEmissiveRadiance += mix(vec3(1.6, .1, .01), vec3(3.4, 1.25, .18), clamp(heat, 0., 1.)) * heat;
          }
          float e = abs(vLane.y - .6), w = fwidth(vLane.y) + .07;
          float line = (1. - smoothstep(w, w * 1.8, e)) + .16 * exp(-e * 1.5);
          float flow = .55 + .45 * smoothstep(.3, .9, sin(vWp.z * .22 + uTime * 9.));
          totalEmissiveRadiance += (vLane.x < 0. ? uC1 : uC2) * line * flow * 2.6 * step(.8, uNeon);
        }`);
  };
  return m;
}

function terrain(track, mat) {
  const ds = [0]; while (ds.at(-1) < 24) ds.push(ds.at(-1) + 0.9); while (ds.at(-1) < 68) ds.push(ds.at(-1) + 1.3); // gęsto aż za ukryte ścieżki for (let k = 1.1; ds.at(-1) < 230; k *= 1.13) ds.push(ds.at(-1) + k);
  const D = [...ds.slice(1).reverse().map((d) => -d), ...ds], C = D.length, step = 1.4, s0 = -130, N = Math.ceil((track.L + 420 - s0) / step), ROWS = 40;
  const H = new Float32Array((N + 1) * C), X = new Float32Array((N + 1) * C);
  for (let r = 0; r <= N; r++) { const s = s0 + r * step, c = track.cx(s); for (let i = 0; i < C; i++) { X[r * C + i] = c + D[i]; H[r * C + i] = track.terrain(c + D[i], s); } }
  const group = new THREE.Group();
  for (let r0 = 0; r0 < N; r0 += ROWS) {
    const r1 = Math.min(N, r0 + ROWS), n = (r1 - r0 + 1) * C, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), lane = new Float32Array(n * 2), idx = [];
    for (let r = r0, v = 0; r <= r1; r++) {
      const s = s0 + r * step, w = track.width(s), slant = track.dcx(s), way = track.secretAt(s);
      for (let i = 0; i < C; i++, v++) {
        const k = r * C + i, a = Math.max(0, i - 1), b = Math.min(C - 1, i + 1), p = Math.max(0, r - 1), q = Math.min(N, r + 1);
        const hx = (H[r * C + b] - H[r * C + a]) / (D[b] - D[a]), hs = (H[q * C + i] - H[p * C + i]) / ((q - p) * step) - hx * slant;
        const l = Math.hypot(hx, 1, hs);
        pos.set([X[k], H[k], -s], v * 3); nor.set([-hx / l, 1 / l, hs / l], v * 3); let e = Math.abs(D[i]) - w; if (way && e > 0) { const t = (Math.abs(X[k] - way.x(s)) - track.HW - (track.def.lava ? 1.5 : 0)) * (track.def.lava ? 16 : 2.5) + 1.9; e = Math.max(Math.min(e, 1.9), Math.min(e, t)); } // ścieżka to puch: bez skał, lawy i sztruksu
        lane.set([D[i], e], v * 2);
        if (r < r1 && i < C - 1) idx.push(v, v + 1, v + C, v + 1, v + C + 1, v + C);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('lane', new THREE.BufferAttribute(lane, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.userData.s = s0 + ((r0 + r1) / 2) * step; group.add(m);
  }
  return group;
}

// Instancje pogrupowane w odcinki: łatwe odcinanie i poziomy szczegółów.
function instanced(list, size, build) {
  const by = new Map();
  for (const o of list) { const k = Math.floor(o.s / size); if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
  return [...by].flatMap(([k, a]) => build(a).map((m) => { m.userData.s = (k + 0.5) * size; m.computeBoundingSphere(); return m; }));
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new V(), S = new V(), UP = new V(0, 1, 0);
function fill(geo, mat, a, place) {
  const m = new THREE.InstancedMesh(geo, mat, a.length); a.forEach((o, i) => { place(o); m.setMatrixAt(i, M.compose(P, Q, S)); }); m.instanceMatrix.needsUpdate = true; return m;
}

function mountains(sky, horizon) {
  const A = 640, B = 96, pos = [], idx = [];
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
    const a = (i / A) * Math.PI * 2, u = j / B, r = 1500 + 3400 * u, x = Math.cos(a) * r, z = Math.sin(a) * r;
    let h = 0, amp = 1, f = 1 / 1150;
    let w = 1; for (let o = 0; o < 8; o++) { const n = (1 - Math.abs(noise(x * f + 50 + o * 7.7, z * f + 50 - o * 3.1, o + 3))) ** 2; h += amp * n * w; w = Math.min(1, 0.25 + n); amp *= 0.47; f *= 2.13; }
    pos.push(x, -950 + h * 950 * smooth(0, 0.35, u) * (1 - 0.5 * smooth(0.75, 1, u)) - 300 * (1 - smooth(0, 0.3, u)) + 330 * u, z);
    if (j < B && i < A) { const q = j * (A + 1) + i; idx.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, fog: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tRock: { value: common.rock }, tRockN: { value: common.rockN }, uHaze: { value: horizon } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp, vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vNw = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp, vNw; uniform sampler2D tRock, tRockN; uniform vec3 uHaze; ${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `
        vec3 n0 = normalize(vNw); n0 *= sign(n0.y); float det = texture2D(tRock, vWp.xz * .0016 + vWp.y * .0011).g, d2 = texture2D(tRock, vWp.zy * .006).g;
        float sn = smoothstep(.36, .54, n0.y + (det - .3) * .5 + (d2 - .3) * .6 + vWp.y * .00012);
        diffuseColor.rgb = mix(vec3(.13, .15, .19) * (.5 + 2. * d2), vec3(.9, .94, 1.), sn);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mn = texture2D(tRockN, vWp.zy * .0042).xyz * 2. - 1. + (texture2D(tRockN, vWp.xz * .011).xyz * 2. - 1.) * .6;
        normal = normalize((viewMatrix * vec4(normalize(n0 + vec3(mn.x, 0., -mn.y) * mix(.75, .22, sn)), 0.)).xyz);`)
      .replace('#include <opaque_fragment>', `
        float hz = clamp(length(vWp.xz) / 6800., 0., 1.) * .62 + .06; hz = max(hz, ${(sky.veil || 0).toFixed(2)}); hz = max(hz, 1. - smoothstep(-620., -60., vWp.y + 120. * vn(vWp.xz * .004)));
        outgoingLight = mix(outgoingLight, uHaze, hz);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'far' + (sky.veil || 0);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -1;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(5200, 48).rotateX(-Math.PI / 2).translate(0, -640, 0), new THREE.MeshBasicMaterial({ color: horizon, fog: false }));
  floor.frustumCulled = false; const grp = new THREE.Group(); grp.add(mesh, floor); return grp;
}

function aurora() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false, uniforms: { uTime: time },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p; uniform float uTime; ${GLSL_NOISE}
      void main(){ float a = atan(p.x, -p.z) * 3.4, h = (p.y + 200.) / 2600.; vec3 c = vec3(0.);
        for (int i = 0; i < 3; i++) { float f = float(i); float w = a + .5 * vn(vec2(a * 1.3 + f * 7., uTime * .05 + f)) + f * .9;
          float b = pow(vn(vec2(w * 2.2, uTime * .08 + f * 3.)), 2.2) * (.55 + .45 * vn(vec2(w * 42., uTime * .5)));
          float base = .1 + .12 * vn(vec2(w * 1.4, f)); float v = smoothstep(base, base + .07, h) * exp(-(h - base) * 4.2);
          c += b * v * mix(vec3(.1, 1., .55), vec3(.65, .2, 1.), smoothstep(.1, .6, h + f * .1)); }
        gl_FragColor = vec4(c * 1.15, 1.); }`,
  });
  const o = new THREE.Mesh(new THREE.CylinderGeometry(4300, 4300, 2600, 64, 1, true).translate(0, 1100, 0), m); o.frustumCulled = false; return o;
}

// Wybuchający wulkan na horyzoncie.
function volcano(haze) {
  const pts = []; for (let i = 0; i <= 30; i++) { const u = i / 30; pts.push(new THREE.Vector2(170 + 1500 * (1 - u) ** 1.9, -900 + 2050 * u)); }
  const mat = (body, more) => new THREE.ShaderMaterial({ fog: false, uniforms: { uTime: time, hz: { value: haze } }, vertexShader: 'varying vec3 p; varying vec2 u; void main(){ p = position; u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 p; varying vec2 u; uniform float uTime; uniform vec3 hz; ${GLSL_NOISE} void main(){ ${body} }`, ...more });
  const cone = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), mat('float a = atan(p.x, p.z), h = (p.y + 900.) / 2050.; float w = a * 7. + vn(vec2(a * 9., h * 7.)) * 1.5; float s = pow(1. - abs(fract(w) * 2. - 1.), 10.) * smoothstep(.3, 1., h + .3 * vn(vec2(floor(w), 3.))) * (.6 + .6 * vn(vec2(w * 3., h * 26. + uTime * .7))); vec3 c = vec3(.035, .022, .024) * (.5 + vn(vec2(a * 40., h * 24.))) + vec3(3., .55, .06) * s + vec3(2.4, .5, .08) * smoothstep(.93, 1., h); gl_FragColor = vec4(mix(hz, c, smoothstep(.1, .75, h) * .85), 1.);', { side: THREE.DoubleSide }));
  const plume = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).translate(0, 2350, 0), mat('vec2 q = vec2(u.x - .5, u.y); float wd = .05 + .36 * pow(q.y, 1.3), d = abs(q.x + .1 * q.y * sin(q.y * 4.)) / wd; float n = vn(q * vec2(9., 7.) - vec2(0., uTime * .22)) * .6 + vn(q * 21. - vec2(0., uTime * .4)) * .4; float al = smoothstep(1.1, .25, d + (n - .5) * 1.1) * smoothstep(1., .55, q.y); vec3 c = mix(vec3(2.6, .6, .1), vec3(.07, .045, .05), smoothstep(0., .22, q.y + (n - .5) * .22)) * (.6 + n * .8); gl_FragColor = vec4(c, al);', { transparent: true, depthWrite: false }));
  const g = new THREE.Group(); g.add(cone, plume); g.position.set(250, 0, -3000); return g;
}

const glow = (color, k = 2.5) => new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: color, emissiveIntensity: k, roughness: 0.4 });
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function banner(text, c1, c2) {
  return canvasTex(1024, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, c1); g.addColorStop(1, c2); c.fillStyle = '#05080f'; c.fillRect(0, 0, w, h);
    c.fillStyle = g; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8);
    c.font = 'italic 800 96px "Barlow Condensed"'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 5);
  });
}

function furniture(track, sky, root) {
  const c1 = new THREE.Color(sky.accent), c2 = new THREE.Color(sky.accent2), at = (x, s, dy = 0) => new V(x, track.terrain(x, s) + dy, -s);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a222e, roughness: 0.35, metalness: 0.85 });
  const ice = new THREE.MeshStandardMaterial({ color: 0xa9d4ee, roughness: 0.25, metalness: 0.1 });
  const g1 = glow(c1), g2 = glow(c2);
  // Skocznie: rzeczywisty profil z fizyki, pokryty strzałkami.
  const chev = canvasTex(256, 256, (c) => {
    c.fillStyle = '#dfeaf4'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#' + c1.getHexString(); c.lineWidth = 26; c.lineJoin = 'miter';
    for (const y of [70, 198]) { c.beginPath(); c.moveTo(48, y + 44); c.lineTo(128, y - 36); c.lineTo(208, y + 44); c.stroke(); }
  });
  chev.wrapS = chev.wrapT = THREE.RepeatWrapping;
  const top = new THREE.MeshStandardMaterial({ map: chev, emissiveMap: chev, emissive: 0xffffff, emissiveIntensity: 0.12 + track.def.neon * 0.12, roughness: 0.4 });
  for (const r of track.ramps) {
    const n = 14, pos = [], uv = [], idx = [], side = [], si = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= 6; j++) {
      const s = r.s + (r.len * i) / n, x = track.rampX(r, s) + (j / 6 - 0.5) * r.w; pos.push(x, track.terrain(x, s) + track.rampH(r, i / n) + 0.03, -s); uv.push((j / 6) * Math.round(r.w / 4), (r.len * i) / n / 6);
      if (i < n && j < 6) { const q = i * 7 + j; idx.push(q, q + 1, q + 7, q + 1, q + 8, q + 7); }
    }
    const quad = (a, b) => { const k = side.length / 3; side.push(...a, ...b, a[0], a[1] - track.def.slope * 9 - r.h - 1, a[2], b[0], b[1] - track.def.slope * 9 - r.h - 1, b[2]); si.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); };
    const v = (i, j) => pos.slice((i * 7 + j) * 3, (i * 7 + j) * 3 + 3);
    for (let i = 0; i < n; i++) { quad(v(i, 0), v(i + 1, 0)); quad(v(i + 1, 6), v(i, 6)); }
    for (let j = 0; j < 6; j++) quad(v(n, j), v(n, j + 1));
    const mk = (p, ix, m, u) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (u) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; root.add(o); };
    mk(pos, idx, top, uv); mk(side, si, Object.assign(ice, { side: THREE.DoubleSide }));
    const tube = (j, m) => root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => new V(...v(i, j)))), 20, 0.07, 5), m));
    tube(0, g1); tube(6, g1); const a = v(n, 0), b = v(n, 6); root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new V(...a), new V(...b)), 1, 0.09, 5), g2));
  }
  for (const r of track.rails) {
    const pts = []; for (let s = r.s0; s <= r.s1; s += 3) { const p = track.railPos(r, s); pts.push(new V(p.x, p.y, -s)); }
    const curve = new THREE.CatmullRomCurve3(pts), pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, 0.11, 8), dark), strip = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, 0.045, 5).translate(0, -0.12, 0), g2);
    pipe.castShadow = true; root.add(pipe, strip, fill(box(0.1, 1.5, 0.1, 0, -0.75, 0), dark, pts.filter((_, i) => i % 2 === 0), (p) => { P.copy(p); Q.identity(); S.set(1, 1, 1); }));
  }
  // Doładowania prędkości.
  const padM = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, c: { value: c1 } }, polygonOffset: true, polygonOffsetFactor: -2,
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 u; uniform float uTime; uniform vec3 c; void main(){ float a = fract(u.y * 3. - abs(u.x - .5) * 1.6 * -1. - uTime * 2.2); float k = smoothstep(.45, .55, a) * (1. - smoothstep(.9, 1., a)); float e = smoothstep(.5, .46, abs(u.x - .5)); float b = smoothstep(.44, .47, abs(u.x - .5)) * e; gl_FragColor = vec4(c * (k * e * 1.7 + b * 3. + .25 * e), 1.); }',
  });
  root.add(...track.pads.map((p) => {
    const g = new THREE.PlaneGeometry(3.6, 5.4, 4, 5), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = p.x + a.getX(i), s = p.s + a.getY(i); a.setXYZ(i, x, track.terrain(x, s) + 0.07, -s); } g.computeBoundingSphere();
    return new THREE.Mesh(g, padM);
  }));
  // Pierścienie.
  const rings = track.rings.map((r) => { const o = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.13, 8, 56), g2.clone()); o.position.copy(at(r.x, r.s, r.up)); root.add(o); return o; });
  // Skrzynki z bronią.
  const crateM = new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: c2, emissiveIntensity: 0.5, metalness: 0.4, roughness: 0.15, transparent: true, opacity: 0.55 });
  const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 1.15, 1.15), crateM, track.crates.length), cores = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.36), glow(c1, 3.5), track.crates.length);
  crates.frustumCulled = cores.frustumCulled = false; root.add(crates, cores);
  // Tyczki wyznaczające trasę.
  const poles = []; for (let s = 20; s < track.L; s += 17) for (const k of [-1, 1]) if (!track.onPath(track.cx(s) + k * (track.width(s) + 0.6), s, 0)) poles.push({ s, x: track.cx(s) + k * (track.width(s) + 0.6), k });
  for (const k of [-1, 1]) root.add(...instanced(poles.filter((p) => p.k === k), 200, (a) => {
    const f = (o) => { P.copy(at(o.x, o.s)); Q.identity(); S.set(1, 1, 1); };
    const r = [fill(box(0.07, 1.9, 0.07, 0, 0.9, 0), dark, a, f), fill(mergeGeometries([box(0.1, 0.34, 0.1, 0, 1.75, 0), box(0.03, 0.45, 0.62, 0, 1.25, 0.3)]), k < 0 ? g1 : g2, a, f)]; r.forEach((m) => (m.castShadow = true)); return r;
  }));
  // Bramy.
  const gates = [[14, 'SNOWRUSH 3D'], [track.L, 'META']]; const G = Math.round(track.L / 450); for (let i = 1; i < G; i++) { const s = (track.L * i) / G; if (!track.inCave(s)) gates.push([s, `${Math.round(track.L - s)} m`]); }
  for (const [s, text] of gates) {
    const main = text === 'META' || s < 20, x = track.cx(s), w = track.width(s) + 2.5, y = Math.max(track.terrain(x, s), (track.terrain(x - w, s) + track.terrain(x + w, s)) / 2) + (main ? 8.5 : 9), grp = new THREE.Group();
    for (const k of [-1, 1]) {
      const gy = track.terrain(x + k * w, s), h = y - gy + 2;
      const p = new THREE.Mesh(box(0.9, h, 0.9, k * w, gy - 0.5 + h / 2 - y, 0), dark), l = new THREE.Mesh(box(0.12, h - 1, 0.12, k * (w - 0.5), gy - 0.5 + h / 2 - y, 0.42), k < 0 ? g1 : g2); p.castShadow = true; grp.add(p, l);
    }
    const t = banner(text, '#' + c1.getHexString(), '#' + c2.getHexString());
    const beam = new THREE.Mesh(box(w * 2 + 1, main ? 2.6 : 1.5, 0.7, 0, 0, 0), dark), bw = main ? 20 : 11, sign = new THREE.Mesh(new THREE.PlaneGeometry(bw, bw / 8), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) }));
    sign.position.z = 0.4; beam.castShadow = true; grp.add(beam, sign); grp.position.set(x, y, -s); root.add(grp);
    if (text === 'META') {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, 3, 30, 3), new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -2, map: canvasTex(512, 64, (c) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#0b0f16'; c.fillRect(i * 16, j * 16, 16, 16); } }) })), a = f.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { const px = x + a.getX(i), ps = s + a.getY(i); a.setXYZ(i, px, track.terrain(px, ps) + 0.06, -ps); } f.geometry.computeVertexNormals(); f.geometry.computeBoundingSphere(); root.add(f);
    }
  }
  // Lodowe tunele z neonowymi żebrami.
  const gateM = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9, normalMap: common.lumps, normalScale: new THREE.Vector2(0.5, 0.5) }); gateM.color.set(sky.snow || 0xf4f8ff);
  const caves = [...(track.def.caves || []).map(([a, b]) => ({ a, b, c: track.cx, w: (s) => track.width(s) + 7, h: 17 })), ...track.secrets.filter((q) => q.tunnel).map((q) => ({ a: q.in, b: q.out, c: q.x, w: () => track.HW + 2.6, h: 9, mound: true }))];
  {
    const im = new THREE.MeshStandardMaterial({ color: 0x86bfe8, emissive: 0x1a5f9e, emissiveIntensity: 0.38, emissiveMap: common.rock, normalMap: common.rockN, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.18, metalness: 0.1, side: THREE.DoubleSide }), SEG = 30;
    const arc = (q, s, j, rib) => { const a = (Math.PI * j) / SEG, w = q.w(s), c = q.c(s), u = -Math.cos(a) * 0.9999, x = c + u * w, l = track.terrain(c - w, s), r = track.terrain(c + w, s), n = rib === 2 ? 2.4 + 0.6 * noise(x / 3, s / 4, 33) : rib ? -0.5 : 1.1 * Math.abs(noise(x / 4, s / 5, 31)) + 0.5 * Math.abs(noise(x / 1.6 + j, s / 2, 32)); return [x + u * n, l + ((r - l) * (u + 1)) / 2 - 1 + q.h * Math.sin(a) + n * Math.sin(a), -s]; };
    for (const q of caves) for (let { a, b } = q, s0 = a; s0 < b; s0 += 60) {
      const s1 = Math.min(b, s0 + 60), rows = Math.ceil((s1 - s0) / 2.5), shell = (mode, mat) => {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= SEG; j++) { const s = s0 + ((s1 - s0) * i) / rows; pos.push(...arc(q, s, j, mode)); uv.push(j / 6, s / 9); if (i < rows && j < SEG) { const q = i * (SEG + 1) + j; idx.push(q, q + 1, q + SEG + 1, q + 1, q + SEG + 2, q + SEG + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = mode === 2; root.add(m); };
      shell(0, im); if (q.mound) shell(2, Object.assign(gateM, { side: THREE.DoubleSide })); // z zewnątrz tunel wygląda jak zaspa
      for (const s of [s0, s0 + 30]) if (s <= b) root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: SEG + 1 }, (_, j) => new V(...arc(q, s, j, 1)))), 48, s === a ? 0.3 : 0.12, 6), s === s0 ? g1 : g2));
    }
    const R = rng(44), open = caves.filter((q) => !q.mound), gems = Array.from({ length: open.length * 140 }, () => { const { a, b } = open[(R() * open.length) | 0], inside = R() < 0.75, s = inside ? a + R() * (b - a) : 60 + R() * (track.L - 60), k = R() < 0.5 ? -1 : 1; return { s, x: track.cx(s) + k * (track.width(s) + 2.6 + R() * (inside ? 3.6 : 16)), h: 0.8 + R() * 2.6, k, t: R(), r: R() * 6 }; }).filter((q) => !track.onPath(q.x, q.s, 2));
    // Kryształy w tunelach ukrytych ścieżek i po dwa przed każdym wejściem: to jedyna wskazówka.
    for (const q of track.secrets) {
      for (const k of [-1, 1]) { const s = q.gate + k * 2.5, x = q.x(s) + k * 5.6; if (Math.abs(x - track.cx(s)) > track.width(s) + 0.8) gems.push({ s, x, h: 1.3, k, t: 0.9, r: q.i }); }
      if (q.tunnel) for (let s = q.in + 4; s < q.out; s += 5) for (const k of [-1, 1]) if (R() < 0.7) gems.push({ s, x: q.x(s) + k * (track.HW + 1 + R() * 1.2), h: 0.6 + R() * 1.5, k, t: R(), r: R() * 6 });
    }
    const gem = mergeGeometries([[0, 0, 0, 1], [0.3, 0.1, 0.5, 0.6], [-0.25, 0.2, -0.45, 0.72]].map(([x, z, t, h]) => new THREE.ConeGeometry(0.2, h, 6).translate(0, h / 2, 0).rotateZ(-t).translate(x, 0, z)));
    for (const [m, half] of [[glow(c1, 0.35), 0], [glow(c2, 0.45), 1]]) { m.roughness = 0.08; m.color.copy(half ? c2 : c1); m.flatShading = true; root.add(...instanced(gems.filter((q) => +(q.t > 0.5) === half), 120, (a) => [fill(gem, m, a, (q) => { P.copy(at(q.x, q.s, -0.1)); Q.setFromEuler(new THREE.Euler(0, q.r, q.k * 0.25)); S.setScalar(q.h); })])); }
  }
  // Zaspa zasłaniająca wejście do ukrytej ścieżki; znika, gdy ktoś się przez nią przebije.
  const gatesM = track.secrets.map((q) => {
    // Siatka leży na stoku i wypiętrza się w środku, więc zaspa wyrasta ze śniegu.
    const g = new THREE.PlaneGeometry(1, 1, 44, 24), a = g.attributes.position, u = g.attributes.uv, k = (q.x(q.gate + 1) - q.x(q.gate - 1)) / 2;
    for (let i = 0; i < a.count; i++) { const px = a.getX(i) * 2, pz = a.getY(i) * 2, n = noise(px * 3 + 9, pz * 2, q.i + 40), c = px * 8.5, l = pz * 4.5, s = q.gate + l + c * k * -0.7, x = q.x(q.gate) + c + l * k, h = (1 - px ** 4) * (1 - pz * pz) ** 1.5 * (3.5 + 0.9 * n); a.setXYZ(i, x, track.terrain(x, s) + h - 0.06, -s); u.setXY(i, x * 0.3, s * 0.3); }
    g.computeVertexNormals(); g.computeBoundingSphere(); const o = new THREE.Mesh(g, gateM); o.castShadow = o.receiveShadow = true; root.add(o); return o;
  });
  // Drony nad trasą.
  const drones = []; for (let i = 0; i < track.L / 420 + track.def.neon * 26; i++) drones.push({ s: 90 + ((track.L - 100) * i) / (track.L / 420 + track.def.neon * 26), p: i * 2.4 });
  const dg = mergeGeometries([box(1.1, 0.16, 0.34, 0, 0, 0), box(0.34, 0.2, 1, 0, 0, 0)]), lg = new THREE.TorusGeometry(0.66, 0.04, 6, 24).rotateX(Math.PI / 2);
  const db = new THREE.InstancedMesh(dg, dark, drones.length), dl = new THREE.InstancedMesh(lg, g1, drones.length); db.frustumCulled = dl.frustumCulled = false; root.add(db, dl);
  // Futurystyczne wieże tylko na trasie przyszłości.
  if (track.def.neon === 1) {
    const R = rng(8), tm = new THREE.ShaderMaterial({
      uniforms: { uTime: time, c1: { value: c1 }, c2: { value: c2 }, fc: { value: root.userData.fog } },
      vertexShader: 'varying vec3 p, w, n; void main(){ p = position; n = normal; vec4 q = instanceMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
      fragmentShader: `varying vec3 p, w, n; uniform float uTime; uniform vec3 c1, c2, fc; ${GLSL_NOISE}
        void main(){ float a = atan(p.x, p.z) * 9.; vec2 g = vec2(a, w.y * .55); float lit = step(.62, h21(floor(g))) * step(.14, fract(g.x)) * step(.3, fract(g.y));
          float seam = smoothstep(.93, 1., abs(cos(a / 3.))); float pulse = smoothstep(.96, 1., sin(w.y * .06 - uTime * 2.));
          vec3 c = vec3(.012, .018, .035) + lit * mix(c1, vec3(1., .8, .5), h21(floor(g) + 3.)) * .5 + seam * (c2 * .7 + c1 * pulse * 4.);
          float f = exp(-distance(cameraPosition, w) * .0026); gl_FragColor = vec4(mix(fc, c, f), 1.); }`,
    });
    const list = Array.from({ length: 130 }, () => { const s = 100 + R() * (track.L + 100), k = R() < 0.5 ? -1 : 1; return { s, x: track.cx(s) + k * (55 + R() * 120), h: 50 + R() * 110, w: 5 + R() * 9, r: R() * 6 }; });
    const t = fill(new THREE.CylinderGeometry(0.55, 1, 1, 6).translate(0, 0.5, 0), tm, list, (o) => { P.copy(at(o.x, o.s, -12)); Q.setFromAxisAngle(UP, o.r); S.set(o.w, o.h, o.w); }); t.frustumCulled = false; root.add(t);
  }
  return (w, camS) => {
    const t = time.value;
    track.crates.forEach((c, i) => {
      P.copy(at(c.x, c.s, 1.15 + Math.sin(t * 2.4 + i) * 0.14)); const k = c.t <= w ? 1 : 0.001; S.setScalar(k); Q.setFromEuler(new THREE.Euler(0.5, t * 1.3 + i, 0.4)); crates.setMatrixAt(i, M.compose(P, Q, S));
      Q.setFromAxisAngle(UP, -t * 3); cores.setMatrixAt(i, M.compose(P, Q, S));
    });
    drones.forEach((d, i) => { const s = d.s + Math.sin(t * 0.4 + d.p) * 30; P.copy(at(track.cx(s) + Math.sin(t * 0.7 + d.p) * 11, s, 9 + Math.sin(t * 1.9 + d.p))); Q.setFromEuler(new THREE.Euler(0.15, t * 0.5 + d.p, 0.1 * Math.cos(t * 0.7 + d.p))); S.setScalar(1); M.compose(P, Q, S); db.setMatrixAt(i, M); dl.setMatrixAt(i, M); });
    for (const m of [crates, cores, db, dl]) m.instanceMatrix.needsUpdate = true;
    gatesM.forEach((o, i) => (o.userData.off = track.secrets[i].open));
    rings.forEach((o, i) => { o.rotation.z = t; o.material.emissiveIntensity = track.rings[i].by?.has(0) ? 0.2 : 2.4 + Math.sin(t * 5) * 0.7; });
  };
}

// Niebo: obracamy dane HDR tak, aby słońce było tam, gdzie chce tego trasa.
async function loadSky(name) {
  if (hdrs[name]) return hdrs[name];
  const t = await new HDRLoader().loadAsync(`assets/hdri/${SKIES[name].file || name}.hdr`), sky = SKIES[name], { width: w, height: h, data } = t.image, f = THREE.DataUtils.fromHalfFloat;
  let best = -1, bi = 0;
  for (let y = 0; y < h / 2; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, l = f(data[i]) + f(data[i + 1]) + f(data[i + 2]); if (l > best) { best = l; bi = y * w + x; } }
  const sx = bi % w, el = (0.5 - Math.floor(bi / w) / h) * Math.PI, want = Math.round((Math.atan2(sky.dir[1], sky.dir[0]) / (2 * Math.PI) + 0.5) * w);
  const shift = (((want - sx) % w) + w) % w, row = new Uint16Array(w * 4), hz = [0, 0, 0];
  for (let y = 0; y < h; y++) { const o = y * w * 4; row.set(data.subarray(o, o + w * 4)); data.set(row.subarray(0, (w - shift) * 4), o + shift * 4); data.set(row.subarray((w - shift) * 4), o); }
  const y0 = Math.floor(h * 0.47); for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) hz[c] += Math.min(3, f(data[(y0 * w + x) * 4 + c])) / w;
  // Barwienie nieba: inne przy horyzoncie, inne w zenicie.
  if (sky.tint) for (let y = 0; y < h; y++) { const k = smooth(0.02, 0.55, Math.abs(0.5 - y / h) * 2), m = [0, 1, 2].map((c) => sky.tint[0][c] * (1 - k) + sky.tint[1][c] * k); for (let i = y * w * 4; i < (y + 1) * w * 4; i++) if (i % 4 < 3) data[i] = THREE.DataUtils.toHalfFloat(Math.min(65000, f(data[i]) * m[i % 4])); }
  t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true;
  const e = Math.max(el, sky.minEl), dir = new V(sky.dir[0], 0, sky.dir[1]).normalize().multiplyScalar(Math.cos(e)).setY(Math.sin(e));
  return (hdrs[name] = { t, dir, el, seen: dir.clone().setY(0).normalize().multiplyScalar(Math.cos(el)).setY(Math.sin(el)), horizon: new THREE.Color(...hz) });
}

export async function buildWorld(scene, renderer, track) {
  common ||= await loadCommon();
  const sky = SKIES[track.def.sky], hdr = await loadSky(track.def.sky), root = new THREE.Group(); root.userData.fog = hdr.horizon;
  scene.background = hdr.t; scene.environment = hdr.t; scene.environmentIntensity = sky.env; scene.backgroundIntensity = sky.bg;
  const haze = sky.haze ? new THREE.Color(sky.haze) : hdr.horizon.clone().multiplyScalar(sky.bg); root.userData.fog = haze; scene.fog = new THREE.FogExp2(haze, sky.fog); renderer.toneMappingExposure = sky.exposure;
  const sun = new THREE.DirectionalLight(sky.sun, sky.power); sun.castShadow = true; sun.shadow.mapSize.set(SHADOW, SHADOW); const dir = sky.el ? hdr.dir.clone().setY(0).normalize().multiplyScalar(Math.cos(sky.el)).setY(Math.sin(sky.el)) : hdr.dir;
  const q = sun.shadow.camera; q.left = q.bottom = -44; q.right = q.top = 44; q.near = 1; q.far = 260; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.intensity = 0.92;
  root.add(sun, sun.target);
  // Nocą delikatne światło zza kamery, żeby zawodnicy nie ginęli w ciemności.
  if (sky.fill) { const fill = new THREE.DirectionalLight(sky.sun, sky.fill); fill.position.set(0.3, 0.35, 1); root.add(fill); }
  const ground = terrain(track, snowMaterial(track.def, sky, dir)), leafM = leafMaterial(), barkM = sway(new THREE.MeshStandardMaterial({ map: common.bark, roughness: 1 }));
  root.add(ground);
  const chunks = [...ground.children];
  const placeTree = (o) => { P.set(o.x, track.terrain(o.x, o.s) - 0.25, -o.s); Q.setFromAxisAngle(UP, o.rot); S.set(o.h * (0.9 + o.kind * 0.12), o.h, o.h * (0.9 + o.kind * 0.12)); };
  for (const [lod, g] of common.trees.entries()) for (const m of instanced(track.trees, 60, (a) => [fill(g.leaf, leafM, a, placeTree), ...(lod ? [] : [fill(g.trunk, barkM, a, placeTree)])])) { m.userData.lod = lod; m.castShadow = lod === 0; m.receiveShadow = lod === 0; root.add(m); chunks.push(m); }
  const place = (o) => { P.set(o.x, track.terrain(o.x, o.s), -o.s); Q.setFromAxisAngle(UP, o.rot); S.setScalar(o.r * (o.kind === 3 ? 1.5 : 1.15)); };
  common.rocks.forEach((g, k) => { for (const m of instanced(track.rocks.filter((r) => r.kind === k), 120, (a) => [fill(g.geo, g.mat, a, place)])) { m.castShadow = m.receiveShadow = true; root.add(m); chunks.push(m); } });
  const had = new Set(root.children), anim = furniture(track, sky, root);
  // Trasa ma ponad 5 km, więc skocznie, bramy i poręcze też rysujemy tylko w zasięgu mgły.
  const box3 = new THREE.Box3(); for (const o of root.children) if (!had.has(o) && !o.isLight && !(o.isInstancedMesh && !o.frustumCulled)) { box3.setFromObject(o); o.userData.s = -(box3.min.z + box3.max.z) / 2; o.userData.half = (box3.max.z - box3.min.z) / 2; chunks.push(o); }
  const far = mountains(sky, haze); root.add(far);
  if (track.def.sky === 'night') far.add(aurora());
  if (track.def.lava) far.add(volcano(haze));
  scene.add(root);
  const range = Math.min(1100, 2.2 / sky.fog);
  return {
    root, sky, sunDir: dir, sunSeen: hdr.seen, horizon: hdr.horizon,
    update(cam, focus, now) {
      const s = -cam.position.z;
      for (const m of chunks) { const d = m.userData.s - s, a = Math.abs(d); m.visible = d > -130 && d - (m.userData.half || 0) < range && !m.userData.off && (m.userData.lod === undefined || (m.userData.lod === 0 ? a < 95 : a >= 95)); }
      far.position.set(cam.position.x * 0.97, cam.position.y * 0.985, cam.position.z * 0.97);
      // Cień przesuwa się o całe teksele, więc nie drga.
      const k = 88 / SHADOW; P.copy(focus).add(new V(0, 0, -22)); P.set(Math.round(P.x / k) * k, Math.round(P.y / k) * k, Math.round(P.z / k) * k);
      sun.target.position.copy(P); sun.position.copy(P).addScaledVector(dir, 130);
      anim(now, s);
    },
    dispose() { scene.remove(root); root.traverse((o) => { if (o.isMesh && !common.rocks.some((r) => r.geo === o.geometry) && !common.trees.some((t) => t.leaf === o.geometry || t.trunk === o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); },
  };
}
