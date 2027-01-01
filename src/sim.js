// Logika wyścigu bez grafiki: fizyka, triki, walka, AI.
import { clamp, makeTrack, rng } from './track.js';
import { Ragdoll } from './ragdoll.js';

export const DT = 1 / 60;
const G = 14, TAU = Math.PI * 2;
export const ITEMS = ['rocket', 'emp', 'shield', 'mine'];
export const LEVELS = {
  easy: { name: 'Łatwy', speed: 0.91, aggro: 0.35 },
  normal: { name: 'Normalny', speed: 1, aggro: 0.7 },
  hard: { name: 'Trudny', speed: 1.11, aggro: 1.1 },
};
// hit: chwila trafienia, gap: odległość, na jaką atakujący doskakuje do celu, stun: na tyle cel traci sterowność.
export const ATTACKS = {
  jab: { hit: 0.1, len: 0.34, cool: 0.27, reach: 2.5, gap: 0.8, dmg: 20, push: 5, stun: 0.25 },
  hook: { hit: 0.14, len: 0.42, cool: 0.34, reach: 2.5, gap: 0.76, dmg: 26, push: 8, stun: 0.35 },
  upper: { hit: 0.2, len: 0.62, cool: 0.95, reach: 2.6, gap: 0.7, dmg: 54, push: 9, stun: 0.6 },
  board: { hit: 0.24, len: 0.64, cool: 1.1, reach: 3.2, gap: 1.35, dmg: 46, push: 14, stun: 0.5 },
  sweep: { hit: 0.24, len: 0.66, cool: 1.1, reach: 3, gap: 1.25, dmg: 36, push: 3, stun: 0.7 },
  ram: { hit: 0.06, len: 0.6, cool: 1.2, reach: 1.55, gap: 0, dmg: 30, push: 15, stun: 0.5 },
};
const CHAIN = ['jab', 'hook', 'upper'];
export const RISE = 0.85; // tyle trwa zwykłe wstawanie na desce
const wrap = (a) => a - TAU * Math.round(a / TAU);
const idle = () => ({ steer: 0, tuck: false, brake: false, jump: false, boost: false, punch: false, kick: false, item: false, grab: 0, flip: 0 });

export function makeRider(i, char, human) {
  return {
    i, char, human, x: 0, y: 0, s: 0, vx: 0, vy: 0, vs: 0, a: 0, state: 'ride', t: 0,
    spin: 0, flip: 0, spinV: 0, flipV: 0, air: 0, grab: 0, grabT: 0, switch: false, ramped: false,
    charge: 0, boost: 40, boosting: false, hp: 100, hurtT: 9, safe: 2, shield: 0, item: null,
    atk: null, cool: 0, side: 1, score: 0, combo: 1, comboT: 0, kos: 0, falls: 0, rail: null, railT: 0,
    time: 0, done: false, place: i + 1, lean: 0, lane: 0, laneT: 0, in: idle(), prev: idle(), skill: 1, plan: null, stuck: 0, doll: null, rise: 0, riseLen: RISE, jolt: [0, 0, 0], stun: 0, chain: 0, chainT: 0, want: null,
  };
}

export function makeRace({ def, chars, level = 'normal', humanIndex = 0, seed = 1 }) {
  const track = makeTrack(def), R = rng(seed);
  const riders = chars.map((c, i) => makeRider(i, c, i === humanIndex));
  riders.forEach((r, i) => {
    r.x = (i - (riders.length - 1) / 2) * 3.4; r.s = 6; r.y = track.ground(r.x, r.s);
    r.skill = r.human ? 1 : 0.965 + 0.07 * R();
    r.lane = r.x;
  });
  return { track, riders, level: LEVELS[level], R, time: 0, count: 3.6, shots: [], events: [], over: false, ava: def.avalanche ? { s: -110 } : null };
}

const emit = (w, type, o) => w.events.push({ type, ...o });
const speedOf = (r) => Math.hypot(r.vx, r.vs);

function award(w, r, name, pts) {
  const p = Math.round(pts * r.combo);
  r.score += p; r.boost = Math.min(100, r.boost + pts / 11); r.comboT = 4; r.combo = Math.min(5, r.combo + 0.5);
  emit(w, 'trick', { r, name, pts: p });
}

// Szturchnięcie: grafika zamienia je na wychylenie ciała w stronę, w którą poszła siła.
const jolt = (r, x, y, s) => { r.jolt[0] += x; r.jolt[1] += y; r.jolt[2] += s; };

// hit: przyczyna upadku. Od niej zależy, gdzie ciało dostaje siłę i czy zawodnik jest przytomny.
export function crash(w, r, by, hit = { kind: 'trip' }) {
  if (r.state === 'crash' || r.safe > 0) return;
  r.doll = new Ragdoll(w.track, r, hit, w.R);
  r.state = 'crash'; r.t = 0; r.falls++; r.combo = 1; r.rail = null; r.atk = null; r.charge = 0; r.boosting = false;
  r.grab = r.spin = r.flip = r.spinV = r.flipV = r.lean = 0; r.jolt.fill(0); r.stun = r.chain = 0; r.want = null; r.hard = hit.v || 0;
  if (by && by !== r) { by.kos++; award(w, by, 'NOKAUT', 350); by.boost = Math.min(100, by.boost + 25); }
  emit(w, 'crash', { r, by, kind: hit.kind });
}

export function damage(w, r, by, dmg, push, dir, kind = 'jab', at) {
  if (r.state === 'crash' || r.safe > 0 || r.done) return false;
  if (r.shield > 0) { emit(w, 'block', { r }); r.shield = Math.max(0, r.shield - 1.5); return false; }
  const A = ATTACKS[kind];
  r.hp -= dmg; r.hurtT = 0; r.vx += dir * push; r.vs *= kind === 'sweep' ? 0.8 : 0.92; r.stun = Math.max(r.stun, A?.stun ?? 0.4); r.charge = 0; if (kind !== 'jab') { r.atk = null; r.chain = 0; }
  jolt(r, dir * push * (kind === 'jab' ? 2.6 : 2), { upper: 8, board: 3, sweep: -7 }[kind] || 0, kind === 'hook' ? 5 : -2);
  emit(w, 'hit', { r, by, dmg, kind });
  if (r.hp <= 0) {
    const n = by ? Math.hypot(r.x - by.x, r.s - by.s) || 1 : 1;
    r.hp = 0; crash(w, r, by, { kind, x: by ? (r.x - by.x) / n : dir, z: by ? -(r.s - by.s) / n : 0, at });
  }
  return true;
}

function trickName(r) {
  const half = Math.round(Math.abs(r.spin) / Math.PI), flips = Math.round(Math.abs(r.flip) / TAU), n = [];
  let p = 0;
  if (flips) { n.push((flips > 1 ? ['', '', 'Double ', 'Triple '][Math.min(3, flips)] : '') + (r.flip > 0 ? 'Backflip' : 'Frontflip')); p += 260 * flips ** 1.3; }
  if (half) { n.push(half * 180 + '°'); p += 75 * half ** 1.25; }
  if (r.grabT > 0.25) { n.push(['', 'Indy', 'Method'][r.grabKind]); p += 90 + 130 * r.grabT; }
  if (r.air > 1.3) p += 60 * r.air;
  return { name: n.join(' + ') || (r.air > 1.3 ? 'Wielki lot' : ''), pts: p };
}

function land(w, r, impact) {
  const flipErr = Math.abs(wrap(r.flip)), spinErr = Math.abs(wrap(r.spin * 2)) / 2;
  r.y = w.track.ground(r.x, r.s);
  if (flipErr > 0.95 || spinErr > 1.15) {
    // Zły kąt deski decyduje o upadku: krawędź łapie śnieg, dziób się wbija albo zawodnik spada na plecy lub głowę.
    const e = wrap(r.flip); r.safe = 0; r.vy = -impact; crash(w, r, null, { kind: flipErr > 2.1 ? 'head' : flipErr > 0.95 ? (e < 0 ? 'nose' : 'back') : 'edge', v: impact });
  }
  else {
    // Krzywe lądowanie: zawodnik traci tempo i łapie równowagę.
    const bad = Math.max(flipErr / 0.95, spinErr / 1.15);
    jolt(r, 0, -impact, 0); if (bad > 0.45) { jolt(r, Math.sin(r.spin * 2) * bad * 7, 0, Math.sin(r.flip) * bad * 9); r.vx *= 1 - bad * 0.2; r.vs *= 1 - bad * 0.2; }
    const { name, pts } = trickName(r);
    if (Math.round(r.spin / Math.PI) % 2) r.switch = !r.switch;
    if (name && pts > 40) award(w, r, name, pts);
    r.state = 'ride';
    emit(w, 'land', { r, impact });
  }
  r.spin = r.flip = r.spinV = r.flipV = r.air = r.grab = r.grabT = 0;
}

function takeOff(r, vy) { r.state = 'air'; r.vy = vy; r.air = 0; r.spin = r.flip = r.spinV = r.flipV = 0; r.grabT = 0; r.grab = 0; }

// Przewidywany czas do lądowania: służy do wyrównania deski i planowania trików AI.
export function airTime(w, r) {
  let { x, y, s, vy } = r;
  for (let t = 0; t < 4; t += 0.05) {
    x += r.vx * 0.05; s += r.vs * 0.05; vy -= G * 0.05; y += vy * 0.05;
    if (y <= w.track.terrain(x, s)) return t;
  }
  return 4;
}

function useItem(w, r) {
  const k = r.item; r.item = null;
  emit(w, 'item', { r, kind: k });
  if (k === 'shield') r.shield = 7;
  if (k === 'rocket') w.shots.push({ kind: k, by: r, x: r.x, y: r.y + 1, s: r.s + 2, vx: r.vx, vs: r.vs + 24, t: 4 });
  if (k === 'mine') w.shots.push({ kind: k, by: r, x: r.x, y: w.track.ground(r.x, r.s - 3), s: r.s - 3, vx: 0, vs: 0, t: 40 });
  if (k === 'emp') for (const q of w.riders) {
    const dx = q.x - r.x, ds = q.s - r.s;
    if (q !== r && Math.hypot(dx, ds) < 17) damage(w, q, r, 55, 11, Math.sign(dx) || 1, 'emp');
  }
}

// J to seria prosty, sierp, podbródkowy, a w przysiadzie taran. K to zamach deską, a z hamulcem podcięcie.
function startAttack(w, r, key) {
  const kind = key === 'kick' ? (r.in.brake ? 'sweep' : 'board') : r.in.tuck && r.state === 'ride' ? 'ram' : CHAIN[r.chainT > 0 ? r.chain : 0], q = target(w, r);
  r.chain = CHAIN.includes(kind) ? (CHAIN.indexOf(kind) + 1) % 3 : 0; r.chainT = 0.95;
  r.atk = { kind, t: 0, q }; r.side = q ? Math.sign(q.x - r.x) || 1 : r.side; r.cool = ATTACKS[kind].cool; emit(w, 'swing', { r, kind });
}
export const target = (w, r, reach = 6.5) => nearest(w, r, reach, true);
function attack(w, r) {
  const k = r.atk.kind, A = ATTACKS[k], q = r.atk.q;
  const ok = q && q.state !== 'crash' && !q.done, dx = ok ? q.x - r.x : 0, ds = ok ? q.s - r.s : 0;
  // Zamach trwa, dopóki atakujący nie doskoczy na odległość ciosu (albo nie zabraknie mu czasu).
  const far = ok && r.state === 'ride' && k !== 'ram' && !r.atk.done && Math.hypot(dx, ds) > A.gap + 0.18 && r.atk.t + DT > A.hit * 0.5 && (r.atk.hold = (r.atk.hold || 0) + DT) < 0.3;
  if (!far) r.atk.t += DT;
  // Doskok: przed trafieniem atakujący zrównuje się z celem, więc cios naprawdę sięga ciała.
  if (ok && !r.atk.done && r.state === 'ride') {
    const side = Math.sign(dx) || r.side, ex = dx - side * A.gap, pull = k === 'ram' ? 1.5 : 1; r.side = side;
    r.vx += clamp(ex * 130 + (q.vx - r.vx) * 15, -110 * pull, 110 * pull) * DT; r.vs += clamp(ds * 70 + (q.vs - r.vs) * 12, -45, 55 * pull) * DT;
  }
  const d = Math.hypot(dx, ds * 0.8), due = k === 'ram' ? r.atk.t >= A.hit && (d < A.reach || r.atk.t > 0.42) : r.atk.t >= A.hit;
  if (!r.atk.done && due) {
    r.atk.done = true; r.cool = A.cool - A.hit; const e = ok ? q : nearest(w, r, A.reach, true);
    if (e && Math.hypot(e.x - r.x, (e.s - r.s) * 0.8) < A.reach && Math.abs(e.y - r.y) < 2) {
      const dir = Math.sign(e.x - r.x) || r.side, run = k === 'ram' ? clamp(Math.hypot(r.vx - e.vx, r.vs - e.vs) * 3, 0, 40) : 0;
      if (damage(w, e, r, A.dmg + run, A.push, dir, k)) { r.boost = Math.min(100, r.boost + 9); r.vx -= dir * (k === 'ram' ? 5 : 1.5); r.atk.hit = e; } else r.chain = 0;
    } else r.chain = 0;
  }
  if (r.atk && r.atk.t > A.len) r.atk = null;
}
export function nearest(w, r, reach, open) {
  let best = null, bd = reach;
  for (const q of w.riders) {
    if (q === r || q.state === 'crash' || q.done || (open && q.safe > 0)) continue;
    const d = Math.hypot(q.x - r.x, (q.s - r.s) * 0.8);
    if (d < bd && Math.abs(q.y - r.y) < 2) { bd = d; best = q; }
  }
  return best;
}

function respawn(w, r) {
  const t = w.track, x0 = r.x, s0 = r.s, lim = t.def.lava ? t.width(r.s) * 0.85 : t.width(r.s) - 1;
  r.x = t.cx(r.s) + clamp(r.x - t.cx(r.s), -lim, lim);
  // Nie wstaje z nosem w drzewie ani w skale.
  for (let k = 0; k < 12; k++) { const o = t.near(r.s).find((o) => Math.abs(o.x - r.x) < o.r + 1.3 && o.s - r.s > -o.r - 1 && o.s - r.s < 9); if (!o) break; r.x = o.x + (Math.sign(t.cx(r.s) - o.x) || 1) * (o.r + 1.4); }
  // Kto toczył się krótko i wylądował na desce, zrywa się w biegu. Po ciężkim uderzeniu podnosi się dłużej.
  const fast = r.doll?.quick, v = clamp(speedOf(r), 11, fast ? 23 : 18), dir = Math.atan(t.dcx(r.s)), fell = !!r.doll;
  r.y = t.ground(r.x, r.s); r.a = dir + clamp(wrap(Math.atan2(r.vx, r.vs) - dir), -0.5, 0.5) * (fell ? 1 : 0);
  r.vx = Math.sin(r.a) * v; r.vs = Math.cos(r.a) * v; r.vy = 0;
  r.state = 'ride'; r.hp = 100; r.safe = 2.2; r.spin = r.flip = 0; r.stuck = 0; r.doll = null; r.jolt.fill(0);
  // Wstaje w miejscu, w którym się zatrzymał. Przeniesienie z daleka pokazujemy bez płynnego przejścia.
  r.riseLen = fast ? 0.5 : r.hard > 15 ? 1.15 : RISE; r.rise = !fell || Math.hypot(r.x - x0, r.s - s0) > 8 ? 0 : r.riseLen;
  emit(w, 'respawn', { r });
}

function stepCrash(w, r) {
  const T = w.track, d = r.doll, push = [0, 0, 0], off = r.x - T.cx(r.s), lim = T.width(r.s) + 7;
  r.t += DT;
  if (Math.abs(off) > lim) push[0] = -Math.sign(off) * Math.min(14, (Math.abs(off) - lim) * 4);
  if (d.kind === 'snow' && r.t < 1.3) { // masy śniegu niosą i obracają ciało
    const k = 2.6; push[0] += -r.vx * k + Math.sin(r.t * 9 + r.i) * 14; push[1] += 11 + Math.sin(r.t * 13) * 12; push[2] += (-25 + r.vs) * k;
  }
  d.step(r, w.R, DT, push);
  for (const q of d.thuds.splice(0)) emit(w, 'thud', { r, v: q.v, x: q.x, y: q.y, s: -q.z, part: q.part, tree: q.tree });
  const near = r.y - T.ground(r.x, r.s) < 0.3;
  if (d.lucky && r.t > 0.65 && near && speedOf(r) < 20 && d.upright()) d.quick = true;
  if (d.quick || (r.t > 1.15 && near && speedOf(r) < 7) || (r.t > 2.5 && near) || r.t > 4) respawn(w, r);
}

function stepRider(w, r) {
  const T = w.track, I = r.in, P = r.prev, press = (k) => I[k] && !P[k];
  for (const k of ['safe', 'shield', 'cool', 'rise', 'stun', 'chainT']) r[k] = Math.max(0, r[k] - DT);
  r.hurtT += DT; if (r.hurtT > 3 && r.state !== 'crash') r.hp = Math.min(100, r.hp + 7 * DT);
  if (r.comboT > 0 && r.state !== 'air' && (r.comboT -= DT) <= 0) r.combo = 1;

  if (r.state === 'crash') {
    stepCrash(w, r);
    return;
  }

  // Klawisz wciśnięty pod koniec ciosu nie przepada: następny cios serii rusza od razu po poprzednim.
  const hitKey = press('kick') ? 'kick' : press('punch') ? 'punch' : null; if (hitKey) r.want = { k: hitKey, t: 0.3 };
  if (r.want && (!r.atk || r.atk.done) && (r.want.t -= DT) <= 0) r.want = null;
  if (r.want && (!r.atk || r.atk.done) && r.cool <= 0 && !r.rise && !I.grab && r.stun < 0.3 && r.state !== 'rail') { startAttack(w, r, r.want.k); r.want = null; }
  if (r.atk) attack(w, r);
  if (press('item') && r.item) useItem(w, r);

  const dir = Math.atan(T.dcx(r.s));
  r.boosting = I.boost && r.boost > 0 && !r.done && !r.rise;
  if (r.boosting) { r.boost = Math.max(0, r.boost - 21 * DT); }

  if (r.state === 'rail') {
    const q = r.rail, v = Math.max(14, r.vs) + (r.boosting ? 8 : 1) * DT, y0 = T.railPos(q, r.s).y;
    r.s += v * DT; const p = T.railPos(q, Math.min(r.s, q.s1)); r.vx = T.dcx(r.s) * v; r.vs = v; r.vy = (p.y - y0) / DT;
    r.x += (p.x - r.x) * 0.3; r.y = p.y; r.a = dir; r.railT += DT;
    const jump = P.jump && !I.jump;
    if (r.s >= q.s1 || jump) {
      award(w, r, 'Grind', 70 + 190 * r.railT);
      r.rail = null; takeOff(r, clamp(r.vy, -9, 3) + (jump ? 7 : 2));
    }
    return;
  }

  const ground = T.ground(r.x, r.s);
  if (r.state === 'ride') {
    let v = speedOf(r);
    const slope = (T.terrain(r.x + Math.sin(r.a) * 1.5, r.s + Math.cos(r.a) * 1.5) - T.terrain(r.x - Math.sin(r.a) * 1.5, r.s - Math.cos(r.a) * 1.5)) / 3;
    const cross = (T.terrain(r.x + 1, r.s) - T.terrain(r.x - 1, r.s)) / 2;
    r.lean += (I.steer - r.lean) * 0.14;
    r.a += r.lean * (r.stun > 0 ? 0.45 : 1) * (1.75 - Math.min(v, 45) * 0.018) * (I.brake ? 1.35 : 1) * DT;
    if (!I.steer) r.a += wrap(dir - r.a) * 1.3 * DT;
    r.a = clamp(r.a, dir - 1.15, dir + 1.15);
    let acc = -G * slope * 0.92 - 0.35 - (I.tuck ? 0.0023 : 0.003) * v * v;
    if (v < 14) acc += 4;
    if (I.brake) acc -= 9;
    if (r.boosting) acc += 11;
    if (r.charge > 0) acc -= 0.4;
    const off = Math.abs(r.x - T.cx(r.s)) - T.width(r.s);
    if (off > 2) acc -= Math.min(7, off * 0.5) * (v > 12 ? 1 : 0); // głęboki puch
    if (r.done) acc -= 11;
    // Rozkład prędkości na kierunek deski i ślizg boczny.
    let f = r.vx * Math.sin(r.a) + r.vs * Math.cos(r.a), l = r.vx * Math.cos(r.a) - r.vs * Math.sin(r.a);
    const slip = Math.abs(l);
    l *= Math.exp(-(I.brake ? 2.4 : 4.6) * DT); l -= G * 0.25 * cross * DT;
    f = Math.max(r.done ? 0 : 3, f + acc * DT + (0.75 * Math.max(0, slip * slip - l * l)) / (2 * Math.max(f, 8)));
    if (r.topSpeed && f > r.topSpeed) f += (r.topSpeed - f) * 1.5 * DT;
    r.vx = f * Math.sin(r.a) + l * Math.cos(r.a); r.vs = f * Math.cos(r.a) - l * Math.sin(r.a);
    r.slip = slip;
    if (I.jump) r.charge = Math.min(1, r.charge + DT * 1.9);
  }

  // Najazd na poręcz lekko prowadzi deskę w jej stronę, także na zakręcie i przy wietrze.
  const guide = T.rails.find((q) => r.s > q.s0 - 9.5 && r.s < q.s0 + 8 && Math.abs(r.x - T.cx(r.s) - q.d) < 2.6);
  if (guide && (r.state === 'air' || T.rampY(r.x, r.s) > 0)) r.vx += (T.dcx(r.s) * r.vs + (T.railPos(guide, Math.max(r.s, guide.s0)).x - r.x) * 5 - r.vx) * 0.2;
  r.vx += gust(w) * (r.state === 'air' ? 1 : 0.55) * DT;
  const ox = r.x, wasRamp = T.rampY(r.x, r.s) > 0;
  r.x += r.vx * DT; r.s += r.vs * DT;
  let g = T.ground(r.x, r.s);

  if (r.state === 'ride') {
    if (g - r.y > 0.8 && T.rampY(r.x, r.s) > 0.6) { r.x = ox; jolt(r, -r.vx * 1.4, 0, 0); r.vx *= -0.35; g = T.ground(r.x, r.s); } // bok skoczni
    const nvy = (r.y - ground) + r.vy - G * DT, gap = r.y + nvy * DT - g;
    const jump = P.jump && !I.jump;
    if (jump) { takeOff(r, Math.max(0, clamp(r.vy, -14, 12)) + clamp(r.vy, -14, 0) * 0.75 + 4.2 + r.charge * 3.6); r.y = Math.max(r.y, g) + 0.05; r.ramped = wasRamp; emit(w, 'jump', { r }); r.charge = 0; }
    else if ((wasRamp && gap > 0.15) || gap > 0.3) { takeOff(r, r.vy); r.y += r.vy * DT; r.ramped = wasRamp; if (wasRamp) emit(w, 'jump', { r }); }
    else { const vy = (g - r.y) / DT; r.vy = r.vy + (clamp(vy, -30, 20) - r.vy) * 0.5; r.y = g; }
  } else if (r.state === 'air') {
    r.air += DT; r.vy -= G * DT; r.y += r.vy * DT;
    const left = airTime(w, r), help = left < 0.42;
    const free = r.air > 0.06 && !r.atk;
    const wantS = free ? I.steer * 6.6 : 0, wantF = free ? I.flip * 6.4 : 0;
    r.spinV += (wantS - r.spinV) * 0.13; r.flipV += (wantF - r.flipV) * 0.13;
    if (help || !wantS) { const e = -wrap(r.spin * 2) / 2; if (help ? Math.abs(e) < 1.25 : Math.abs(r.spinV) < 2.5) { r.spinV *= 0.85; r.spin += e * (help ? 0.11 : 0.05); } }
    if (help || !wantF) { const e = -wrap(r.flip); if (help ? Math.abs(e) < 1.5 : Math.abs(r.flipV) < 2.5) { r.flipV *= 0.85; r.flip += e * (help ? 0.11 : 0.05); } }
    r.spin += r.spinV * DT; r.flip += r.flipV * DT;
    r.grab = I.grab && r.air > 0.12 && !r.atk ? I.grab : 0; if (r.grab) { r.grabT += DT; r.grabKind = r.grab; }
    if (r.boosting && speedOf(r) < 50) { r.vs += 5 * DT * Math.cos(r.a); r.vx += 5 * DT * Math.sin(r.a); }
    r.vx += (r.ramped ? 0 : I.steer * 3) * DT;
    if (r.vy < 2) for (const q of T.rails) {
      if (r.s < q.s0 || r.s > q.s1 - 3) continue;
      const p = T.railPos(q, r.s);
      if (Math.abs(r.x - p.x) < 1.3 && r.y < p.y + 0.5 && r.y > p.y - 0.75) {
        const n = trickName(r); if (n.name && n.pts > 40) award(w, r, n.name, n.pts);
        r.state = 'rail'; r.rail = q; r.railT = 0; r.spin = r.flip = 0; emit(w, 'rail', { r }); return;
      }
    }
    for (const q of T.rings) {
      if (q.by?.has(r.i) || Math.abs(r.s - q.s) > 1 || Math.hypot(r.x - q.x, r.y - T.terrain(q.x, q.s) - q.up) > 5) continue;
      (q.by ||= new Set()).add(r.i); r.boost = Math.min(100, r.boost + 30); award(w, r, 'Pierścień', 200); emit(w, 'ring', { r, q });
    }
    if (r.y <= g) land(w, r, -r.vy);
  }
  if (r.state === 'crash') return;
  const roof = T.roof(r.x, r.s) - 1.9;
  if (r.y > roof && r.y < roof + 6) { r.y = Math.max(g, roof); r.vy = Math.min(r.vy, 0); }

  for (const o of T.near(r.s)) {
    const dx = r.x - o.x, ds = r.s - o.s, d = Math.hypot(dx, ds), m = o.r + 0.45;
    if (d > m || r.y - T.terrain(o.x, o.s) > (o.r < 0.5 ? 8 : o.r * 1.1)) continue;
    const n = d || 1, into = -(r.vx * dx + r.vs * ds) / n, tree = o.r < 0.5, v = speedOf(r), lat = v > 1 ? (r.vx * ds - r.vs * dx) / n / v : 0, high = T.terrain(o.x, o.s) + o.r * 0.95 - r.y;
    const at = { o, tree, v: into, x: o.x + (dx / n) * o.r, y: r.y + (tree ? 0.9 : Math.min(0.5, high * 0.7)), s: o.s + (ds / n) * o.r };
    r.x = o.x + (dx / n) * m; r.s = o.s + (ds / n) * m;
    // Mocne uderzenie przejmuje ciało z pełnym pędem: owija się o drzewo albo przelatuje nad skałą.
    if (into > 9 && r.safe <= 0) {
      emit(w, 'impact', { r, ...at });
      // Zahaczenie barkiem obraca i odrzuca, ale da się je ustać, dopóki starcza równowagi.
      if (Math.abs(lat) > 0.8 && r.hp > into * 3) {
        r.hp -= into * 3; r.hurtT = 0; r.stun = 0.7; r.atk = null; r.vx += (dx / n) * into * 1.25; r.vs += (ds / n) * into * 1.25; r.vx *= 0.8; r.vs *= 0.8; r.a += Math.sign(lat) * 0.35;
        jolt(r, (dx / n) * into * 1.5, 3, (ds / n) * into * 1.5); emit(w, 'bump', { r }); continue;
      }
      crash(w, r, null, { kind: Math.abs(lat) > 0.62 ? 'clip' : tree ? 'tree' : high < 1.15 ? 'rock' : 'wall', v: into, lat, x: dx / n, z: -ds / n }); return;
    }
    if (into > 0) { r.vx += (dx / n) * into * 1.3; r.vs += (ds / n) * into * 1.3; }
    if (into > 2) { emit(w, 'impact', { r, ...at }); jolt(r, (dx / n) * into * 1.3, 0, (ds / n) * into * 1.3); emit(w, 'bump', { r }); }
  }
  const off = r.x - T.cx(r.s), lim = T.width(r.s) + 9;
  if (Math.abs(off) > lim) r.vx -= Math.sign(off) * (Math.abs(off) - lim) * 5 * DT;
  const edge = Math.abs(off) - T.width(r.s);
  if (T.inCave(r.s) && edge > 5.4) { r.x -= Math.sign(off) * (edge - 5.4); if (r.vx * off > 0) { if (Math.abs(r.vx) > 3) { jolt(r, -r.vx * 1.4, 0, 0); emit(w, 'bump', { r }); } r.vx *= -0.4; } }
  if (T.def.lava && edge > 3 && edge < 10 && r.state === 'ride' && r.safe <= 0 && !r.done) {
    if (r.hurtT > 0.3) { r.hurtT = 0; emit(w, 'burn', { r }); }
    r.hp -= 55 * DT; if (r.hp <= 0) { r.hp = 0; crash(w, r, null, { kind: 'lava', x: -Math.sign(off) }); return; }
  }
  r.stuck = speedOf(r) < 4 && !r.done ? r.stuck + DT : 0;
  if (Math.abs(off) > lim + 24 || r.stuck > 2.5) respawn(w, r);

  if (r.state !== 'air') for (const p of T.pads) if (Math.abs(r.s - p.s) < 2.4 && Math.abs(r.x - p.x) < 2.2 && r.pad !== p) {
    r.pad = p; r.boost = Math.min(100, r.boost + 18); r.vx += Math.sin(r.a) * 8; r.vs += Math.cos(r.a) * 8; emit(w, 'pad', { r });
  }
  for (const c of T.crates) if (c.t <= w.time && !r.item && Math.abs(r.s - c.s) < 1.7 && Math.abs(r.x - c.x) < 1.7 && r.y - T.terrain(c.x, c.s) < 3) {
    c.t = w.time + 5; r.item = ITEMS[(w.R() * ITEMS.length) | 0]; emit(w, 'pickup', { r, c });
  }
}

function think(w, r) {
  const T = w.track, I = (r.in = idle()), me = w.riders.find((q) => q.human), v = speedOf(r);
  if (r.done) return;
  const gap = me && !me.done ? r.s - me.s : 0;
  // Guma: uciekinierzy lekko zwalniają, maruderzy gonią.
  const rubber = clamp(1 - gap / 900, 0.9, 1.1);
  r.topSpeed = 36 * r.skill * w.level.speed * rubber + (r.boosting ? 7 : 0);
  const W = T.width(r.s);
  if ((r.laneT -= DT) <= 0) {
    r.laneT = 1.2 + w.R() * 2; r.lane = (w.R() - 0.5) * W * 1.25;
    const pick = [...T.ramps.flatMap((q) => Array(q.flat ? 3 : 1).fill({ s: q.s + 2, x: T.rampX(q, q.s + 2) })), ...T.pads, ...(r.item ? [] : T.crates)].filter((q) => q.s > r.s + 15 && q.s < r.s + 95);
    if (pick.length && w.R() < 0.75) { const q = pick[(w.R() * pick.length) | 0]; r.lane = q.x - T.cx(q.s); r.laneT = (q.s - r.s) / Math.max(10, v) + 0.2; }
  }
  const foe = nearest(w, r, 9);
  let lane = r.lane;
  if (foe && foe.safe <= 0 && w.R() < w.level.aggro) lane = foe.x - T.cx(r.s) - Math.sign(foe.x - r.x) * 1.5;
  const ahead = clamp(v * 0.75, 9, 30);
  let tx = T.cx(r.s + ahead) + clamp(lane, -W * 0.8, W * 0.8);
  // Omijanie przeszkód na linii jazdy.
  for (let k = 0; k < 2; k++) for (const o of [...T.near(r.s + 20 + k * 20), ...w.shots.filter((q) => q.kind === 'mine')]) {
    const ds = o.s - r.s; if (ds < 1 || ds > 42) continue;
    const at = r.x + ((tx - r.x) * ds) / ahead, rad = (o.r || 1) + 2;
    if (Math.abs(at - o.x) < rad) tx += (at > o.x ? 1 : -1) * (rad - Math.abs(at - o.x) + 1) * clamp(ahead / ds, 1, 2.2);
  }
  const want = Math.atan2(tx - r.x, ahead);
  if (r.state === 'ride') {
    I.steer = clamp(wrap(want - r.a) * 3.2, -1, 1); I.tuck = Math.abs(I.steer) < 0.5;
    I.boost = r.boost > 35 || (r.prev.boost && r.boost > 4); if (gap > 90) I.boost = false;
    const rp = T.ramps.find((q) => r.s > q.s && r.s < q.s + q.len && Math.abs(r.x - T.rampX(q, r.s)) < q.w / 2);
    I.jump = !!rp && !rp.flat && r.s < rp.s + rp.len * 0.9;
    r.plan = null;
  } else if (r.state === 'air') {
    if (!r.plan) {
      const t = airTime(w, r), k = w.R();
      r.plan = { flip: t > 1.25 && k < 0.5 ? (k < 0.3 ? 1 : -1) * Math.floor((t + 0.1) / 1.2) : 0, spin: t > 0.8 && k > 0.35 ? (k > 0.68 ? 1 : -1) * Math.floor((t - 0.1) / 0.62) : 0, grab: w.R() < 0.6 ? 1 + ((w.R() * 2) | 0) : 0 };
    }
    const p = r.plan;
    if (Math.abs(r.flip) < Math.abs(p.flip) * TAU - 0.9) I.flip = Math.sign(p.flip);
    if (Math.abs(r.spin) < Math.abs(p.spin) * Math.PI - 0.8) I.steer = Math.sign(p.spin);
    I.grab = airTime(w, r) > 0.4 ? p.grab : 0;
  }
  const close = nearest(w, r, 3.4, true), combo = r.chain > 0 && r.chainT > 0;
  if (close && !I.grab && r.cool <= 0 && w.R() < (combo ? 0.1 : 0.05) * w.level.aggro) { const k = w.R(); I[!combo && k < 0.32 ? 'kick' : 'punch'] = true; I.tuck = !combo && k > 0.78; I.brake = k < 0.13; }
  if (r.item && w.R() < 0.012 * (0.5 + w.level.aggro)) {
    const front = w.riders.some((q) => q !== r && !q.done && q.s > r.s + 4 && q.s < r.s + 80), back = w.riders.some((q) => q !== r && q.s < r.s && q.s > r.s - 40);
    I.item = r.item === 'rocket' ? front : r.item === 'emp' ? !!nearest(w, r, 14) : r.item === 'mine' ? back : true;
  }
}

function stepShots(w) {
  for (const q of w.shots) {
    q.t -= DT;
    if (q.kind === 'rocket') {
      let best = null, bd = 130;
      for (const r of w.riders) if (r !== q.by && !r.done && r.state !== 'crash' && r.s > q.s - 2) { const d = r.s - q.s + Math.abs(r.x - q.x); if (d < bd) { bd = d; best = r; } }
      const v = Math.max(48, Math.hypot(q.vx, q.vs)), tx = best ? best.x : w.track.cx(q.s + 20), ts = best ? Math.max(best.s, q.s + 1) : q.s + 20;
      const n = Math.hypot(tx - q.x, ts - q.s) || 1;
      q.vx += ((tx - q.x) / n * v - q.vx) * 0.12; q.vs += ((ts - q.s) / n * v - q.vs) * 0.12;
      q.x += q.vx * DT; q.s += q.vs * DT;
      const gy = w.track.ground(q.x, q.s) + 1, ty = best && bd < 25 ? best.y + 1 : gy; q.y += (Math.max(gy, ty) - q.y) * 0.2;
    }
    for (const r of w.riders) {
      if ((r === q.by && q.kind === 'rocket') || (r === q.by && q.t > 38.5) || r.state === 'crash') continue;
      if (Math.hypot(r.x - q.x, r.s - q.s) < 2.1 && Math.abs(r.y + 0.8 - q.y) < 2.4) {
        q.t = -1; damage(w, r, q.by, q.kind === 'rocket' ? 75 : 100, 7, Math.sign(r.x - q.x) || 1, 'blast', [q.x - q.vx * 0.02, q.y - 0.5, -q.s + q.vs * 0.02]); emit(w, 'boom', { x: q.x, y: q.y, s: q.s }); break;
      }
    }
  }
  w.shots = w.shots.filter((q) => q.t > 0);
}

// Lawina goni stawkę. Porwany zawodnik upada, a czoło lawiny na chwilę zostaje w tyle.
function stepAvalanche(w) {
  const a = w.ava, live = w.riders.filter((r) => !r.done), me = w.riders.find((r) => r.human); if (!live.length) return;
  a.s += 27 * DT; // Trzyma się blisko gracza, ale nie wpada przez to na zawodników daleko za nim.
  if (me && !me.done) a.s = Math.max(a.s, Math.min(me.s - 200, Math.min(...live.map((r) => r.s)) - 60));
  const hit = live.filter((r) => r.s < a.s && r.state !== 'crash' && r.safe <= 0);
  for (const r of hit) { emit(w, 'buried', { r }); crash(w, r, null, { kind: 'snow' }); }
  if (hit.length) a.s = Math.min(...hit.map((r) => r.s)) - 130;
}
export const gust = (w) => (w.track.def.wind || 0) * Math.max(0, Math.sin(w.time * 0.9)) ** 2 * Math.sign(Math.sin(w.time * 0.45));

// Zderzenie dwóch zawodników: wymiana pędu wzdłuż linii styku, więc liczy się kąt i różnica prędkości.
function collide(w, a, b) {
  const dx = b.x - a.x, ds = b.s - a.s, d = Math.hypot(dx, ds), ca = a.state === 'crash', cb = b.state === 'crash';
  const lim = a.atk?.q === b || b.atk?.q === a ? 0.68 : 1.15; // w zwarciu walczący stoją bliżej siebie
  if (d > lim || d === 0 || Math.abs(a.y - b.y) > 1.5 || a.state === 'rail' || b.state === 'rail' || (ca && cb)) return;
  const nx = dx / d, ns = ds / d, hit = (a.vx - b.vx) * nx + (a.vs - b.vs) * ns;
  if (ca || cb) { // najechanie na leżącego
    const [down, up, k] = ca ? [a, b, -1] : [b, a, 1];
    if (hit < 2 || w.time - (up.tripT ?? -9) < 0.6) return;
    up.tripT = w.time; down.doll.push(nx * k * hit * 0.35, 1.2, -ns * k * hit * 0.35);
    up.vx *= 0.88; up.vs *= 0.88; jolt(up, -nx * k * hit * 0.5, 2, -ns * k * hit * 0.5); emit(w, 'clash', { r: up, by: down, v: hit }); return;
  }
  const k = (lim - d) / 2; a.x -= nx * k; b.x += nx * k; a.vx -= nx * 0.5; b.vx += nx * 0.5;
  if (hit <= 0) return;
  const slower = speedOf(a) < speedOf(b), j = hit * 0.62; a.vx -= nx * j; a.vs -= ns * j; b.vx += nx * j; b.vs += ns * j;
  if (hit < 1.5) return;
  jolt(a, -nx * j * 1.6, 0, -ns * j * 1.6); jolt(b, nx * j * 1.6, 0, ns * j * 1.6);
  emit(w, 'clash', { r: a, by: b, v: hit });
  // Przy dużej różnicy prędkości przewraca się wolniejszy, bo to jego zmiata pęd.
  if (hit > 10) { const [q, by, m] = slower ? [a, b, -1] : [b, a, 1]; if (q.shield <= 0 && !q.done) crash(w, q, by, { kind: 'clash', x: nx * m * hit * 0.35, z: -ns * m * hit * 0.35 }); }
}

export function step(w) {
  if (w.count > 0) { const a = Math.ceil(w.count); w.count -= DT; if (Math.ceil(w.count) !== a) emit(w, 'count', { n: Math.ceil(w.count) }); if (w.count > 0) return; }
  w.time += DT;
  for (const r of w.riders) { if (!r.human || r.auto) think(w, r); stepRider(w, r); r.prev = { ...r.in }; }
  stepShots(w);
  if (w.ava) stepAvalanche(w);
  for (let i = 0; i < w.riders.length; i++) for (let j = i + 1; j < w.riders.length; j++) {
    collide(w, w.riders[i], w.riders[j]);
  }
  for (const r of w.riders) if (!r.done && r.s >= w.track.L) {
    r.done = true; r.time = w.time; r.place = w.riders.filter((q) => q.done).length; emit(w, 'finish', { r });
  }
  const live = w.riders.filter((r) => !r.done).sort((a, b) => b.s - a.s), n = w.riders.length - live.length;
  live.forEach((r, i) => (r.place = n + i + 1));
  w.over = live.length === 0;
}
