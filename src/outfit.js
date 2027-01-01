// Strój snowboardowy szyty z siatki ciała: każda część to odsunięta na zewnątrz powłoka z tym samym szkieletem.
import * as THREE from 'three';

const V = THREE.Vector3;
const ZONE = (n) => (/Foot|Toe/.test(n) ? 'boot' : /Hand|Index|Little|Middle|Ring|Thumb/.test(n) ? 'glove' : /Leg/.test(n) ? 'pants' : /Hips/.test(n) ? 'hips' : /Head|Neck/.test(n) ? 'skin' : 'jacket');

function fabric(c, part) {
  const m = new THREE.MeshStandardMaterial({ roughness: part === 'boot' ? 0.45 : 0.68, metalness: 0.02, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { A: { value: new THREE.Color(c.c1).lerp(new THREE.Color(0x888888), 0.12) }, B: { value: new THREE.Color(c.c2) }, D: { value: new THREE.Color(0x12161f) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cut; varying vec3 vC; varying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = cut; vB = position;');
    const body = {
      jacket: 'float arm = smoothstep(.15, .17, abs(vB.x)); float y = vC.y; k = mix(A, D, step(.74, y)); k = mix(k, B, step(.66, y) * step(y, .74)); k = mix(k, D, arm * step(.3, fract(vC.x * 1.0)) * 0.); k = mix(k, B, arm * step(.58, vC.x) * step(vC.x, .66)); k = mix(k, D, arm * step(.66, vC.x)); h = pow(abs(sin(mix(vB.y, abs(vB.x), arm) * 62.)), .55) * .011; k = mix(k, D, (1. - arm) * step(abs(vB.x), .006) * step(y, .74));',
      pants: 'k = mix(D * 1.9, A, step(.82, vC.z)); k = mix(k, B, step(.55, vC.y) * step(vC.y, .6)); h = .004 * sin(vB.y * 46. + sin(vB.x * 50.) * 1.6 + vB.z * 30.) + .0025 * sin(vB.y * 110. + vB.z * 60.);',
      boot: 'k = mix(D * 1.5, A, step(.5, vC.y) * step(vC.y, .68)); h = .003 * sin(vB.y * 130.);',
      glove: 'k = D * 1.3; h = .002 * sin(vB.x * 190.);',
    }[part];
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vC, vB; uniform vec3 A, B, D; float cutH; void paint(out vec3 k, out float h){ k = A; h = 0.; ${body} }`)
      .replace('#include <map_fragment>', 'vec3 kk; paint(kk, cutH); diffuseColor.rgb = kk * .92;')
      .replace('#include <normal_fragment_maps>', `
        { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * faceDirection;
          vec3 g = sign(det) * (dFdx(cutH) * r1 + dFdy(cutH) * r2); vec3 nn = abs(det) * normal - clamp(g, -abs(det) * 1.2, abs(det) * 1.2); if (abs(det) > 1e-12) normal = normalize(nn); }`);
  };
  m.customProgramCacheKey = () => 'fabric-' + part; return m;
}

export function dress(vrm, c) {
  const meshes = []; vrm.scene.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const name = (o) => [o.material].flat()[0].name, bone = (b) => vrm.humanoid.getRawBoneNode(b);
  vrm.scene.updateWorldMatrix(true, true);
  const mats = {}, out = [];
  for (const o of meshes) {
    if (/CLOTH/.test(name(o))) { o.visible = false; continue; }
    if (!/Body_00_SKIN/.test(name(o))) continue;
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, J = g.attributes.skinIndex, W = g.attributes.skinWeight, I = g.index, bones = o.skeleton.bones;
    // Pozycje stawów w układzie siatki (poza T).
    const at = (b) => { const k = bones.indexOf(bone(b)); return k < 0 ? null : new V().setFromMatrixPosition(o.skeleton.boneInverses[k].clone().invert()); };
    const hips = at('hips'), neck = at('neck'), legs = ['left', 'right'].map((s) => [at(s + 'UpperLeg'), at(s + 'LowerLeg'), at(s + 'Foot')]), chestI = Math.max(bones.indexOf(bone('upperChest')), bones.indexOf(bone('chest')));
    if (!hips || !neck) continue;
    const dom = new Uint16Array(P.count), zone = []; for (let i = 0; i < P.count; i++) { let b = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k; dom[i] = J.getComponent(i, b); zone.push(ZONE(bones[dom[i]].name)); }
    // Wspólne normalne dla wierzchołków na szwach UV.
    const sum = new Map(), key = (i) => `${Math.round(P.getX(i) * 5e3)},${Math.round(P.getY(i) * 5e3)},${Math.round(P.getZ(i) * 5e3)}`, t = new V();
    for (let i = 0; i < P.count; i++) { const k = key(i); if (!sum.has(k)) sum.set(k, new V()); sum.get(k).add(t.fromBufferAttribute(N, i)); } for (const v of sum.values()) v.normalize();
    const hem = hips.y - 0.055, parts = { jacket: [], pants: [], boot: [], glove: [] }, keep = [];
    for (let q = 0; q < I.count; q += 3) {
      const v = [I.getX(q), I.getX(q + 1), I.getX(q + 2)], z = v.map((i) => zone[i]), y = Math.min(...v.map((i) => P.getY(i)));
      if (z.every((x) => x === 'skin')) { keep.push(...v); continue; }
      if (z.includes('boot')) parts.boot.push(...v); else if (z.includes('glove')) parts.glove.push(...v);
      if (z.some((x) => x === 'pants' || x === 'hips')) parts.pants.push(...v);
      if (z.includes('jacket') || (z.every((x) => x === 'hips') && y > hem)) parts.jacket.push(...v);
      if (z.includes('pants') && y < legs[0][2].y + 0.13 && !z.includes('boot')) parts.boot.push(...v);
    }
    const own = g.clone(); own.setIndex(keep); o.geometry = own; if (!keep.length) o.visible = false;
    const armLen = Math.abs(at('leftHand').x);
    for (const [part, list] of Object.entries(parts)) {
      if (!list.length) continue;
      const map = new Map(), idx = [], pos = [], cut = [], si = [], sw = [];
      for (const i of list) {
        if (!map.has(i)) {
          map.set(i, pos.length / 3); const p = t.fromBufferAttribute(P, i).clone(), n = sum.get(key(i)), arm = Math.abs(p.x) > 0.16 && p.y > hips.y + 0.2; let d = 0.012;
          const cy = (p.y - hem) / (neck.y - hem);
          if (part === 'jacket' && arm) d = 0.026;
          else if (part === 'jacket') {
            // Tułów: pudełkowy krój, taki sam dla wszystkich.
            const a = 0.152, b = 0.128, cz = hips.z + (neck.z - hips.z) * cy * 0.5, x = p.x, z = p.z - cz, r = Math.hypot(x, z) || 1e-4, e = 1 / Math.hypot(x / r / a, z / r / b), f = THREE.MathUtils.smoothstep(cy, 0.72, 1.02), want = Math.max(r * 0.55 + e * 0.5, e) * (1 - f) + (r + 0.022) * f, low = 1 + 0.07 * THREE.MathUtils.smoothstep(0.25 - cy, 0, 0.25);
            p.x = (x / r) * want * low; p.z = cz + (z / r) * want * low; d = 0.006; if (zone[i] === 'hips') d += 0.006;
          } else if (part === 'pants') {
            const L = legs[p.x * legs[0][0].x > 0 ? 0 : 1], k = THREE.MathUtils.clamp((L[0].y - p.y) / (L[0].y - L[2].y), 0, 1); d = 0.016 + 0.03 * THREE.MathUtils.smoothstep(k, 0.25, 0.95);
          } else if (part === 'boot') d = 0.034; else if (part === 'glove') d = 0.01;
          if (part === 'boot' && p.y < 0.03) p.y = Math.max(0, p.y - 0.01), (d *= 0.7);
          p.addScaledVector(n, d); pos.push(p.x, p.y, p.z);
          const side = Math.abs(n.x);
          cut.push(part === 'jacket' ? Math.abs(p.x) / armLen : 0, part === 'jacket' ? cy : part === 'pants' ? (hips.y - p.y) / hips.y : p.y / 0.24, part === 'pants' ? side * Math.sign(p.x * n.x) : 0);
          for (let k = 0; k < 4; k++) { const b = J.getComponent(i, k); si.push(/Bust/.test(bones[b].name) ? chestI : b); sw.push(W.getComponent(i, k)); }
        }
        idx.push(map.get(i));
      }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('cut', new THREE.Float32BufferAttribute(cut, 3)); q.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); q.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); q.setIndex(idx); q.computeVertexNormals();
      // Wygładzenie normalnych na szwach.
      const nn = q.attributes.normal, acc = new Map(), kk = (i) => `${Math.round(pos[i * 3] * 2e3)},${Math.round(pos[i * 3 + 1] * 2e3)},${Math.round(pos[i * 3 + 2] * 2e3)}`;
      for (let i = 0; i < nn.count; i++) { const k = kk(i); if (!acc.has(k)) acc.set(k, new V()); acc.get(k).add(t.fromBufferAttribute(nn, i)); } for (const v of acc.values()) v.normalize(); for (let i = 0; i < nn.count; i++) { const v = acc.get(kk(i)); nn.setXYZ(i, v.x, v.y, v.z); }
      const m = new THREE.SkinnedMesh(q, (mats[part] ||= fabric(c, part))); m.bind(o.skeleton, o.bindMatrix); m.frustumCulled = false; m.receiveShadow = true; o.parent.add(m); out.push(m);
    }
  }
  const col = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.027, 10, 28).rotateX(Math.PI / 2).scale(1, 1.25, 1.08), new THREE.MeshStandardMaterial({ color: c.c1, roughness: 0.7 })); col.position.y = 0.012; bone('neck').add(col);
  return out;
}
