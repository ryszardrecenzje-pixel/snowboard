// Postacie anime (VRM) z pozami liczonymi w kodzie: stopy trzymają się deski dzięki IK.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from 'three-vrm';
import { clamp, smooth } from './track.js';
import { canvasTex, time } from './world.js';
import { dress } from './outfit.js';
import { ID } from './ragdoll.js';
import { RISE } from './sim.js';

const V = THREE.Vector3, QN = THREE.Quaternion;
export const CHARS = [
  { id: 'vita', name: 'Vita', file: 'Vita', c1: '#19e3ff', c2: '#ff2f92', bio: 'Mistrzyni rotacji' },
  { id: 'ren', name: 'Ren', file: 'HairSample_Male', c1: '#ff4b2b', c2: '#ffd23f', bio: 'Uliczny wojownik' },
  { id: 'victoria', name: 'Victoria', file: 'Victoria_Rubin', c1: '#ff2448', c2: '#f4f1ff', bio: 'Szybka i bezlitosna' },
  { id: 'fumiriya', name: 'Fumiriya', file: 'Sakurada_Fumiriya', c1: '#5b7cff', c2: '#9dffea', bio: 'Zimna głowa' },
  { id: 'shino', name: 'Shino', file: 'Sendagaya_Shino', c1: '#39ff88', c2: '#1b2cff', bio: 'Królowa poręczy' },
  { id: 'shibu', name: 'Shibu', file: 'Sendagaya_Shibu', c1: '#ffb300', c2: '#ff3d00', bio: 'Zawsze na krawędzi' },
  { id: 'darkness', name: 'Darkness', file: 'Darkness_Shibu', c1: '#b04bff', c2: '#ff2bd6', bio: 'Mroczna rywalka' },
  { id: 'vivi', name: 'Vivi', file: 'Vivi', c1: '#ff7ad9', c2: '#6be7ff', bio: 'Uśmiech i nokaut' },
];
const loader = new GLTFLoader(); loader.register((p) => new VRMLoaderPlugin(p));
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'];
const basis = (d, h) => { const y = d.clone().normalize(), z = h.clone().addScaledVector(y, -h.dot(y)).normalize(), x = y.clone().cross(z); return new QN().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
const SIDE = new QN().setFromAxisAngle(new V(0, 1, 0), Math.PI / 2), FLIP = new QN().setFromAxisAngle(new V(0, 1, 0), Math.PI);
const axes = (x, y) => { const u = y.clone().normalize(), z = x.clone().cross(u).normalize(); return new QN().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u.clone().cross(z), u, z)); };
const eul = (x, y, z, o = 'XYZ') => new QN().setFromEuler(new THREE.Euler(x, y, z, o));

function boardMesh(c) {
  const g = new THREE.BoxGeometry(0.3, 0.022, 1.62, 6, 1, 40), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), u = Math.abs(z) / 0.81, tip = Math.max(0, (u - 0.72) / 0.28);
    uv.setXY(i, p.getX(i) / 0.3 + 0.5, z / 1.62 + 0.5);
    p.setX(i, p.getX(i) * (0.84 + 0.16 * smooth(0, 0.6, u)) * Math.sqrt(Math.max(0.02, 1 - tip ** 2.6)));
    p.setY(i, p.getY(i) + tip * tip * 0.13);
  }
  g.computeVertexNormals();
  const draw = (under) => canvasTex(128, 640, (x, w, h) => {
    const k = x.createLinearGradient(0, 0, w, h); k.addColorStop(0, c.c1); k.addColorStop(1, c.c2); x.fillStyle = under ? k : '#0b0e16'; x.fillRect(0, 0, w, h);
    x.fillStyle = under ? '#0b0e16' : k; for (let i = 0; i < 5; i++) { x.beginPath(); const y = 60 + i * 120; x.moveTo(0, y + 50); x.lineTo(w, y - 30); x.lineTo(w, y + 8); x.lineTo(0, y + 88); x.fill(); }
    x.save(); x.translate(w / 2, h / 2); x.rotate(-Math.PI / 2); x.font = 'italic 800 104px "Barlow Condensed"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(c.name.toUpperCase(), 0, 4); x.restore();
  });
  const mk = (under) => { const t = draw(under); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: under ? 0.35 : 0.12, roughness: 0.25, metalness: 0.3 }); };
  const edge = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c.c1, emissiveIntensity: 1.6 }), grp = new THREE.Group();
  const m = new THREE.Mesh(g, [edge, edge, mk(false), mk(true), edge, edge]); m.castShadow = true; m.position.y = 0.03; grp.add(m);
  const bind = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.5, metalness: 0.4 });
  for (const z of [-0.27, 0.27]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.035, 0.13), bind), hb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.12), bind); b.position.set(0, 0.055, z); hb.position.set(-0.13, 0.13, z); hb.rotation.z = 0.15; b.castShadow = true; grp.add(b, hb); }
  return grp;
}

function gear(c, head, chest, s) {
  const frame = new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.35, metalness: 0.5 });
  const lens = new THREE.MeshPhysicalMaterial({ color: c.c1, emissive: c.c2, emissiveIntensity: 0.35, metalness: 0.9, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide });
  const arc = (r, h, a, m) => new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, h, 28, 1, true, -a / 2, a), m), g = new THREE.Group();
  g.add(arc(0.118, 0.058, 1.75, frame), arc(0.1195, 0.044, 1.6, lens), arc(0.116, 0.026, 6.283, frame));
  g.position.set(0, 0.155 * s, 0.012 * s); g.rotation.x = -0.3; g.scale.set(s, s, 1.08 * s); head.add(g);
  // Plecak odrzutowy: źródło dopalacza.
  const p = new THREE.Group(), shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.15, 6, 14), frame); shell.scale.set(1.25, 1, 0.62);
  const core = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.13, 4, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: c.c1, emissiveIntensity: 3 })); core.position.z = -0.053;
  const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(c.c1).multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); p.userData.flames = [];
  for (const x of [-0.085, 0.085]) { const n = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 0.1, 12), frame); n.position.set(x, -0.13, -0.01); const f = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.5, 10, 1, true).rotateX(Math.PI).translate(0, -0.25, 0), flame); f.position.set(x, -0.17, -0.01); p.userData.flames.push(f); p.add(n, f); }
  p.add(shell, core); p.position.set(0, 0.06 * s, -0.145 * s); p.scale.setScalar(s); chest.add(p); return p;
}

export async function loadAvatar(c) {
  const g = await loader.loadAsync(`assets/riders/${c.file}.vrm`), vrm = g.userData.vrm;
  VRMUtils.removeUnnecessaryVertices(g.scene); VRMUtils.combineSkeletons(g.scene); dress(vrm, c); VRMUtils.rotateVRM0(vrm);
  const body = new THREE.Group(); body.add(vrm.scene); body.rotation.y = Math.PI / 2; // bokiem do kierunku jazdy
  const pivot = new THREE.Group(), lift = new THREE.Group(), root = new THREE.Group(), board = boardMesh(c); lift.add(body, board); pivot.add(lift); root.add(pivot);
  vrm.scene.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; for (const m of [o.material].flat()) { if (m.isMToonMaterial) { m.giEqualizationFactor = 0.9; if (m.outlineWidthFactor) m.outlineWidthFactor *= 0.7; } } } });
  // Szkielet w przestrzeni VRM1 (twarz w +Z, lewa strona +X); modele VRM0 mają ją obróconą o 180°.
  const flip = vrm.meta.metaVersion === '0', f = (v) => (flip ? v.set(-v.x, v.y, -v.z) : v), node = {}, rest = {};
  vrm.humanoid.resetNormalizedPose(); vrm.humanoid.normalizedHumanBonesRoot.updateWorldMatrix(true, true);
  for (const b of BONES) { const n = vrm.humanoid.getNormalizedBoneNode(b); if (!n) continue; node[b] = n; const inv = new THREE.Matrix4().copy(vrm.humanoid.normalizedHumanBonesRoot.matrixWorld).invert(); rest[b] = f(n.getWorldPosition(new V()).applyMatrix4(inv)); }
  const raw = (b) => { const n = vrm.humanoid.getRawBoneNode(b), h = new THREE.Group(); n.add(h); if (flip) h.rotation.y = Math.PI; return h; };
  const size = rest.head.y / 1.33, pack = gear(c, raw('head'), raw(node.chest ? 'chest' : 'spine'), size);
  // Włosy i ubranie liczą bezwładność względem postaci, a pęd powietrza dodajemy sami.
  const joints = []; for (const j of vrm.springBoneManager?.joints || []) { j.center = root; joints.push({ j, g: j.settings.gravityPower, d: j.settings.gravityDir.clone() }); }
  vrm.springBoneManager?.setInitState();
  return new Avatar(c, { vrm, root, pivot, lift, body, board, flip, node, rest, pack, joints, size });
}

const PARENT = [['spine', 'hips'], ['chest', 'spine'], ['neck', 'chest'], ['head', 'neck'], ...['left', 'right'].flatMap((s) => [['UpperArm', 'chest'], ['LowerArm', s + 'UpperArm'], ['Hand', s + 'LowerArm'], ['UpperLeg', 'hips'], ['LowerLeg', s + 'UpperLeg'], ['Foot', s + 'LowerLeg']].map(([b, p]) => [s + b, p]))];

class Avatar {
  constructor(c, o) { Object.assign(this, o); this.c = c; this.p = {}; this.blink = Math.random() * 3; this.up = new V(0, 1, 0); this.pose('ride', {}); }

  set(b, q) { if (!this.node[b]) return; if (this.flip) q.set(-q.x, q.y, -q.z, q.w); this.node[b].quaternion.copy(q); }

  // Dwukościowe IK; zwraca obroty obu kości.
  solve(a, b, c, from, target, pole) {
    const R = this.rest, l1 = R[b].distanceTo(R[a]), l2 = R[c].distanceTo(R[b]), d = target.clone().sub(from), L = clamp(d.length(), 0.08, (l1 + l2) * 0.998), dir = d.normalize();
    const k = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const u = dir.clone().multiplyScalar(k).addScaledVector(side, Math.sqrt(1 - k * k)), knee = from.clone().addScaledVector(u, l1), w = from.clone().addScaledVector(dir, L).sub(knee);
    const hinge = dir.clone().cross(side), r1 = R[b].clone().sub(R[a]), r2 = R[c].clone().sub(R[b]), rh = this.restHinge(a);
    const q1 = basis(u, hinge).multiply(basis(r1, rh).invert()), q2 = basis(w, hinge).multiply(basis(r2, rh).invert());
    return [q1, q2];
  }
  ik(a, b, c, from, parentQ, target, pole) {
    const [q1, q2] = this.solve(a, b, c, from, target, pole); this.set(a, parentQ.clone().invert().multiply(q1)); this.set(b, q1.clone().invert().multiply(q2)); return q2;
  }
  // Noga zgina się do przodu, łokieć do tyłu.
  restHinge(a) { const d = a.includes('Leg') ? new V(0, -1, 0) : new V(a.startsWith('left') ? 1 : -1, 0, 0), p = a.includes('Leg') ? new V(0, 0, 1) : new V(0, 0, -1); return d.cross(p); }

  pose(kind, o, dt = 1) {
    const T = { drop: 0.16, hz: -0.03, hx: 0, pitch: 0.26, roll: 0, twist: 0.25, head: 1.05, nod: -0.1, lx: 0.42, ly: 1.02, lz: 0.22, rx: -0.5, ry: 0.98, rz: 0.12, legs: 0, ...o };
    const k = 1 - Math.exp(-dt * (o.fast ? 26 : 11)); for (const n in T) if (typeof T[n] === 'number') this.p[n] = (this.p[n] ?? T[n]) + (T[n] - (this.p[n] ?? T[n])) * k;
    const p = this.p, R = this.rest, sz = this.size, hips = new V(p.hx, R.hips.y - p.drop * sz + 0.06, p.hz), hq = eul(p.pitch * 0.35, p.twist * 0.5, p.roll * 0.5, 'YXZ');
    const n = hips.clone(); if (this.flip) n.set(-n.x, n.y, -n.z); this.node.hips.position.copy(n); this.set('hips', hq.clone());
    const sp = eul(p.pitch * 0.4, p.twist * 0.25, p.roll * 0.25, 'YXZ'), ch = eul(p.pitch * 0.35, p.twist * 0.25, p.roll * 0.25, 'YXZ'); this.set('spine', sp.clone()); this.set('chest', ch.clone());
    const sq = hq.clone().multiply(sp), cq = sq.clone().multiply(ch), spine = R.spine.clone().sub(R.hips).applyQuaternion(hq).add(hips), chest = R.chest.clone().sub(R.spine).applyQuaternion(sq).add(spine);
    const look = eul(p.nod, p.head, 0, 'YXZ'), local = cq.clone().invert().multiply(look); this.set('neck', new QN().slerp(local, 0.4)); this.set('head', new QN().slerp(local, 0.6));
    for (const [s, k2] of [['left', 1], ['right', -1]]) {
      const L = s + 'UpperLeg', ank = new V(k2 * 0.27, R[s + 'Foot'].y * 0.95 + 0.07 + p.legs, -0.045), at = R[L].clone().sub(R.hips).applyQuaternion(hq).add(hips), toe = eul(0, k2 * 0.24, 0);
      const q = this.ik(L, s + 'LowerLeg', s + 'Foot', at, hq, ank, new V(k2 * 0.42, 0, 1)); this.set(s + 'Foot', q.clone().invert().multiply(toe));
      const A = s + 'UpperArm', sh = R[A].clone().sub(R.chest).applyQuaternion(cq).add(chest), t = new V(p[s[0] + 'x'], p[s[0] + 'y'] * sz - p.drop * 0.9, p[s[0] + 'z']);
      if (o.abs?.[s]) t.y = p[s[0] + 'y'];
      const aq = this.ik(A, s + 'LowerArm', s + 'Hand', sh, cq, t, new V(k2 * 0.5, -0.5, -0.8)); this.set(s + 'Hand', aq ? new QN() : new QN());
    }
  }

  // r: zawodnik z symulacji, n: normalna stoku.
  update(r, n, dt) {
    const sw = r.switch ? -1 : 1, air = r.state === 'air', o = {}, t = time.value + r.i * 1.7, v = Math.hypot(r.vx, r.vs); let extraYaw = 0, tilt = 0, hop = 0;
    o.head = 1.05 * sw; o.lx = 0.44 + 0.03 * Math.sin(t * 5); o.ly = 1.0 + 0.04 * Math.sin(t * 7);
    if (r.state === 'ride') {
      const c = r.lean * sw; o.drop = 0.17 + Math.abs(r.lean) * 0.13 + 0.012 * Math.sin(t * 13) * Math.min(1, v / 25); o.pitch = 0.3 + c * 0.25; o.hz = -0.04 - c * 0.1; o.rz = 0.12 + c * 0.3; o.ly += c < 0 ? 0.18 : 0; o.ry = 0.98 + Math.max(0, c) * -0.35;
      if (r.in.tuck) Object.assign(o, { drop: 0.36, pitch: 0.72, lx: 0.4, ly: 0.95, lz: 0.3, rx: -0.42, ry: 0.98, rz: -0.12, nod: -0.05 });
      if (r.in.brake) Object.assign(o, { drop: 0.32, pitch: 0.35, hz: -0.16 }), (extraYaw = 0.75 * sw);
      if (r.charge > 0) o.drop = 0.3 + 0.16 * r.charge, (o.pitch = 0.6), (o.ry = 0.85), (o.ly = 0.9), (o.lz = -0.2);
    }
    if (air) { Object.assign(o, { drop: 0.3, pitch: 0.42, lx: 0.55, ly: 1.22, lz: 0.1, rx: -0.55, ry: 1.25, rz: 0 }); if (Math.abs(r.spinV) + Math.abs(r.flipV) > 2) Object.assign(o, { drop: 0.45, pitch: 0.75, lx: 0.25, ly: 0.95, lz: 0.3, rx: -0.25, ry: 0.95, rz: 0.3 }); }
    if (r.grab) { o.abs = {}; o.drop = 0.64; o.pitch = 1.15; if (r.grab === 1) { o.abs.right = true; Object.assign(o, { rx: -0.06, ry: 0.08, rz: 0.17, roll: 0.3, lx: 0.6, ly: 1.35, lz: -0.25 }); tilt = 0.25; } else { o.abs.left = true; Object.assign(o, { lx: 0.12, ly: 0.08, lz: -0.16, pitch: 0.55, roll: -0.75, hz: 0.08, rx: -0.5, ry: 1.5, rz: 0.1 }); tilt = -0.55; } }
    if (r.state === 'rail') Object.assign(o, { drop: 0.3, pitch: 0.35, lx: 0.6, ly: 1.15 + 0.1 * Math.sin(t * 9), rx: -0.6, ry: 1.15 - 0.1 * Math.sin(t * 9) });
    if (r.atk) {
      const a = r.atk, d = r.side * sw; o.fast = true;
      if (a.kind === 'punch') { const e = smooth(0, 0.11, a.t) * (1 - smooth(0.2, 0.42, a.t)), z = d > 0 ? 0.2 + 0.62 * e : -0.15 - 0.55 * e; Object.assign(o, { twist: 0.25 + (d > 0 ? 0.9 : -0.9) * e, rx: -0.2 + 0.22 * e, ry: 1.3, rz: z, drop: 0.2, pitch: 0.2, head: (1.05 - 0.6 * e) * sw }); }
      else { const u = smooth(0.04, 0.5, a.t); extraYaw += -r.side * u * Math.PI * 2; hop = Math.sin(Math.min(1, a.t / 0.6) * Math.PI) * 0.45; Object.assign(o, { drop: 0.4, lx: 0.7, rx: -0.7, ly: 1.2, ry: 1.2 }); }
    }
    this.sway(r, o, dt);
    if (r.done && r.state === 'ride') Object.assign(o, { ly: 1.75, lx: 0.3, ry: 1.75, rx: -0.3, lz: 0, rz: 0, drop: 0.1 + 0.05 * Math.sin(t * 9), pitch: 0 });
    // Wstawanie: najpierw przysiad z podparciem, potem wyprost.
    const up = r.rise > 0 ? r.rise / RISE : 0; if (up > 0) { const c = smooth(0, 0.7, up); o.drop += 0.34 * c; o.pitch += 0.45 * c; o.ly -= 0.3 * c; o.ry -= 0.35 * c; }
    if (r.doll) { this.fallen(r, dt); this.finish(r, t, v, dt); return; }
    if (this.fell && !(up > 0)) this.reset();
    this.pose('', o, dt);
    this.up.lerp(air ? new V(0, 1, 0) : n, 1 - Math.exp(-dt * (air ? 3 : 14))).normalize();
    this.root.position.set(r.x, r.y, -r.s);
    this.root.quaternion.setFromUnitVectors(new V(0, 1, 0), this.up).multiply(eul(0, -r.a, 0));
    const h = air ? 0.75 : 0; this.pv = (this.pv || 0) + (h - (this.pv || 0)) * Math.min(1, dt * 14);
    this.pivot.position.y = this.pv + hop; this.lift.position.y = -this.pv;
    this.swYaw = r.switch ? Math.PI : 0;
    this.pivot.quaternion.copy(eul(r.flip, 0, -r.lean * (r.state === 'ride' ? 0.5 : 0.1))).multiply(eul(0, -r.spin + this.swYaw - extraYaw, tilt * 0.6));
    if (up > 0 && this.fell) this.standUp(1 - up);
    this.finish(r, t, v, dt);
  }

  finish(r, t, v, dt) {
    const boost = r.boosting ? 1 : 0; this.fl = (this.fl || 0) + (boost - (this.fl || 0)) * Math.min(1, dt * 12);
    for (const f of this.pack.userData.flames) { f.scale.set(1, Math.max(0.001, this.fl * (1 + 0.35 * Math.sin(t * 60))), 1); f.visible = this.fl > 0.03; }
    this.face(r.atk || r.state === 'crash' ? 'angry' : r.comboT > 3 || r.done ? 'happy' : null, dt);
    const back = new V(-r.vx, -2, r.vs).normalize(); for (const s of this.joints) { s.j.settings.gravityDir.copy(back); s.j.settings.gravityPower = s.g + Math.min(0.5, v * 0.011) * (0.8 + 0.3 * Math.sin(t * 21)); }
    this.vrm.update(Math.min(dt, 1 / 30));
  }

  // Wytrącenie z równowagi: ciało odchyla się jak na sprężynie w stronę ciosu, a ręce łapią balans.
  sway(r, o, dt) {
    const w = (this.sw ||= { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }), c = Math.cos(r.a), s = Math.sin(r.a), j = r.jolt, sw = r.switch ? -1 : 1;
    w.vx += (j[0] * c - j[2] * s) * 0.55; w.vz += (j[0] * s + j[2] * c) * 0.55; w.vy += j[1] * 0.3; j.fill(0);
    for (let n = Math.ceil(dt / 0.01), h = dt / n; n-- > 0;) for (const [k, K, D, m] of [['x', 70, 6.5, 0.95], ['z', 70, 6.5, 0.8], ['y', 190, 15, 0.32]]) { const q = 'v' + k; w[q] += (-K * w[k] - D * w[q]) * h; w[k] = clamp(w[k] + w[q] * h, -m, m); }
    const a = Math.min(1, Math.hypot(w.x, w.z) * 1.5), fx = w.x * sw, fz = w.z * sw; if (a < 0.02 && Math.abs(w.y) < 0.01) return;
    // Zawodnik stoi bokiem: pchnięcie w prawo to skłon w przód, a w przód trasy to przechył na lewo.
    o.pitch = (o.pitch ?? 0.26) + fx * 1.1; o.roll = (o.roll ?? 0) + fz * 1.0; o.hz = (o.hz ?? -0.03) - fx * 0.16; o.hx = (o.hx ?? 0) - fz * 0.12; o.nod = (o.nod ?? -0.1) - fx * 0.5;
    o.drop = clamp((o.drop ?? 0.16) - w.y + a * 0.12, 0.03, 0.62); o.fast = true;
    if (!r.atk) { const p = Math.atan2(w.vz, w.vx); o.lx = (o.lx ?? 0.42) + a * 0.15; o.rx = (o.rx ?? -0.5) - a * 0.1; o.ly = (o.ly ?? 1.02) + a * (0.3 + 0.35 * Math.sin(p)) - Math.max(0, -w.y) * 0.4; o.ry = (o.ry ?? 0.98) + a * (0.3 - 0.35 * Math.sin(p)) - Math.max(0, -w.y) * 0.4; o.lz = (o.lz ?? 0.22) - fx * 0.7; o.rz = (o.rz ?? 0.12) - fx * 0.7; }
  }

  // Obroty kości w świecie, położenie bioder i deski: wspólny zapis dla pozy i dla ciała z fizyki.
  capture() {
    this.root.updateWorldMatrix(true, true); const q = {};
    for (const b of BONES) if (this.node[b]) { q[b] = this.node[b].getWorldQuaternion(new QN()); if (this.flip) q[b].multiply(FLIP); }
    return { q, hips: this.node.hips.getWorldPosition(new V()).sub(this.root.position), bp: this.board.getWorldPosition(new V()).sub(this.root.position), bq: this.board.getWorldQuaternion(new QN()) };
  }
  place(A, B, k, strap) {
    this.pivot.position.set(0, 0, 0); this.lift.position.set(0, 0, 0); this.pivot.quaternion.identity();
    const q = {}, inv = this.root.quaternion.clone().invert(), body = inv.clone().premultiply(SIDE.clone().invert());
    for (const b in B.q) q[b] = A.q[b].clone().slerp(B.q[b], k);
    const hips = A.hips.clone().lerp(B.hips, k), bp = A.bp.clone().lerp(B.bp, k), bq = A.bq.clone().slerp(B.bq, k);
    // Podczas wstawania nogi sięgają do wiązań, więc buty nie odrywają się od deski.
    if (strap) for (const [s, m] of [['left', 1], ['right', -1]]) {
      const R = this.rest, L = s + 'UpperLeg', hip = R[L].clone().sub(R.hips).applyQuaternion(q.hips).add(hips), ank = new V(-0.045, R[s + 'Foot'].y * 0.95 + 0.07, -m * 0.27).applyQuaternion(bq).add(bp);
      [q[L], q[s + 'LowerLeg']] = this.solve(L, s + 'LowerLeg', s + 'Foot', hip, ank, new V(m * 0.42, 0, 1).applyQuaternion(q.hips)); q[s + 'Foot'] = bq.clone().multiply(SIDE).multiply(eul(0, m * 0.24, 0));
    }
    const n = hips.clone().applyQuaternion(body); if (this.flip) n.set(-n.x, n.y, -n.z); this.node.hips.position.copy(n);
    this.set('hips', body.clone().multiply(q.hips));
    for (const [b, p] of PARENT) if (q[b]) this.set(b, q[p].clone().invert().multiply(q[b]));
    this.board.position.copy(bp).applyQuaternion(inv); this.board.quaternion.copy(inv).multiply(bq); return { q, hips, bp, bq };
  }
  reset() { this.fell = null; this.board.position.set(0, 0, 0); this.board.quaternion.identity(); this.up.set(0, 1, 0); }

  // Ciało prowadzone przez fizykę upadku.
  fallen(r, dt) {
    const d = r.doll; if (this.fell?.d !== d) this.fell = { d, t: 0, from: this.capture() }; this.fell.t += dt;
    const P = (n) => new V(...d.p[ID[n]]), D = (a, b) => P(a).sub(P(b)), R = this.rest, q = {}, o = new V(...d.o);
    q.hips = axes(D('hipL', 'hipR'), D('belly', 'pelvis')); q.chest = axes(D('shL', 'shR'), D('neck', 'belly')); q.spine = q.hips.clone().slerp(q.chest, 0.5);
    q.head = axes(D('shL', 'shR'), D('head', 'neck')); q.neck = q.chest.clone().slerp(q.head, 0.5);
    const hips = P('pelvis'), at = (b, p, from, w) => R[b].clone().sub(R[p]).applyQuaternion(w).add(from), chest = at('chest', 'spine', at('spine', 'hips', hips, q.hips), q.spine), fw = new V(0, 0, 1).applyQuaternion(q.chest), fh = new V(0, 0, 1).applyQuaternion(q.hips);
    // Deska: oś z dziobu i ogona, góra z kierunku goleni.
    const z = D('tail', 'nose').normalize(), mid = P('foL').add(P('foR')).multiplyScalar(0.5), sh = P('knL').add(P('knR')).multiplyScalar(0.5).sub(mid), y = sh.addScaledVector(z, -sh.dot(z)).normalize(), bq = axes(y.clone().cross(z), y), bp = mid.addScaledVector(y, -0.1);
    // Dłuższe nogi niż w modelu fizycznym odsuwają biodra od deski, żeby kolana nie pękały.
    hips.addScaledVector(y, (this.size - 1) * 0.3);
    const reach = (a, b, c, from, to, pole) => { const mark = D(...pole.at), dir = to.clone().sub(from).normalize(); mark.addScaledVector(dir, -mark.dot(dir)).multiplyScalar(6).add(pole.f); return this.solve(a, b, c, from, to, mark); };
    for (const [s, k, S] of [['left', 1, 'L'], ['right', -1, 'R']]) {
      const ank = new V(-0.045, R[s + 'Foot'].y * 0.95 + 0.07, -k * 0.27).applyQuaternion(bq).add(bp), hip = at(s + 'UpperLeg', 'hips', hips, q.hips);
      [q[s + 'UpperLeg'], q[s + 'LowerLeg']] = reach(s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', hip, ank, { at: ['kn' + S, 'hip' + S], f: fh.clone().multiplyScalar(0.5) });
      q[s + 'Foot'] = bq.clone().multiply(SIDE).multiply(eul(0, k * 0.24, 0));
      const sho = at(s + 'UpperArm', 'chest', chest, q.chest), hand = D('ha' + S, 'sh' + S).add(sho);
      [q[s + 'UpperArm'], q[s + 'LowerArm']] = reach(s + 'UpperArm', s + 'LowerArm', s + 'Hand', sho, hand, { at: ['el' + S, 'sh' + S], f: fw.clone().multiplyScalar(-0.4) }); q[s + 'Hand'] = q[s + 'LowerArm'].clone();
    }
    this.root.position.set(r.x, r.y, -r.s); const to = { q, hips: hips.sub(o), bp: bp.sub(o), bq };
    this.fell.last = { ...this.place(this.fell.from, to, smooth(0, 0.14, this.fell.t)), at: this.root.position.clone() };
    this.up.copy(y.y > 0 ? y : new V(0, 1, 0)); this.pv = 0; this.sw = null;
  }

  // Płynne przejście z leżenia do jazdy.
  standUp(k) {
    const f = this.fell; if (!f.rise) { f.rise = f.last; const d = f.last.at.sub(this.root.position); f.rise.hips.add(d); f.rise.bp.add(d); }
    const to = (this.board.position.set(0, 0, 0), this.board.quaternion.identity(), this.capture()); this.place(f.rise, to, smooth(0, 1, k), true);
  }
  face(e, dt) { const x = this.vrm.expressionManager; if (!x) return; this.ex ||= {}; for (const k of ['happy', 'angry']) { this.ex[k] = (this.ex[k] || 0) + ((k === e ? 0.8 : 0) - (this.ex[k] || 0)) * Math.min(1, dt * 9); x.setValue(k, this.ex[k]); } this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 3; x.setValue('blink', this.blink < 0 && !e ? 1 : 0); }

  // Poza prezentacyjna w menu.
  show(pos, yaw, dt) {
    if (this.fell) this.reset(); this.sw = null;
    const t = time.value; this.pose('', { drop: 0.07 + 0.012 * Math.sin(t * 2), pitch: 0.05, twist: 0, head: 0.12 * Math.sin(t * 0.6), nod: 0, lx: 0.3, ly: 0.86, lz: 0.06, rx: -0.3, ry: 0.86, rz: 0.06, hz: 0 }, dt);
    this.root.position.copy(pos); this.root.quaternion.copy(eul(0, yaw, 0)); this.pivot.position.y = 0; this.lift.position.y = 0; this.pivot.quaternion.identity(); this.up.set(0, 1, 0); this.pv = 0;
    for (const f of this.pack.userData.flames) f.visible = false; for (const s of this.joints) { s.j.settings.gravityDir.copy(s.d); s.j.settings.gravityPower = s.g; } this.face('happy', dt); this.vrm.update(Math.min(dt, 1 / 30));
  }
}
