import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from './src/track.js';
import { makeRace, step, damage, crash, DT } from './src/sim.js';

const chars = ['a', 'b', 'c', 'd', 'e', 'f'];
const race = (o = {}) => { const w = makeRace({ def: TRACKS[0], chars, seed: 3, ...o }); w.count = 0; return w; };
const run = (w, sec, each) => { for (let i = 0; i < sec / DT && !w.over; i++) { each?.(w); step(w); } };

test('EMP odbiera równowagę, a nokaut przewraca i nagradza', () => {
  const w = race({ chars: ['a', 'b'] }), [a, b] = w.riders;
  a.safe = b.safe = 0; b.x = a.x + 5; b.s = a.s; a.item = 'emp'; a.in.item = true; step(w);
  assert.ok(b.hp < 100 && b.stun > 0);
  b.hp = 5; const boost = a.boost; damage(w, b, a, 20, 5, 1);
  assert.equal(b.state, 'crash'); assert.equal(a.kos, 1); assert.ok(a.boost > boost);
});

test('tarcza blokuje atak', () => {
  const w = race({ chars: ['a', 'b'] }), [a, b] = w.riders;
  b.safe = 0; b.shield = 5;
  assert.equal(damage(w, b, a, 50, 5, 1), false); assert.equal(b.hp, 100);
});

test('salto domknięte daje punkty, lądowanie na głowie to upadek', () => {
  for (const [flip, ok] of [[Math.PI * 2, true], [Math.PI, false]]) {
    const w = race({ chars: ['a'] }), r = w.riders[0];
    Object.assign(r, { safe: 0, state: 'air', flip, air: 1, vy: -5, vs: 15, y: w.track.ground(r.x, r.s) + 0.02 });
    step(w);
    assert.equal(r.state, ok ? 'ride' : 'crash'); assert.equal(r.score > 0, ok);
  }
});

test('puszczenie spacji wybija w powietrze', () => {
  const w = race({ chars: ['a'] }), r = w.riders[0];
  r.in.jump = true; run(w, 0.5); r.in.jump = false; step(w);
  assert.equal(r.state, 'air');
});

test('slalom nie dodaje prędkości ponad jazdę na wprost', () => {
  const top = (steer) => { const w = race({ chars: ['a'] }), r = w.riders[0]; let m = 0; for (let i = 0; i < 60 * 12; i++) { r.safe = 1; r.in.steer = steer(i); step(w); m = Math.max(m, Math.hypot(r.vx, r.vs)); } return m; };
  const wave = top((i) => (i % 50 < 25 ? 1 : -1));
  assert.ok(wave < top(() => 0) * 1.05 && wave < 45, 'max ' + wave);
});

test('najazd na poręcz kończy się grindem', () => {
  for (const def of TRACKS) {
    const w = race({ def, chars: ['a'] }), r = w.riders[0], q = w.track.rails[0], m = w.track.ramps.find((m) => m.flat);
    const s = m.s - 3, v = 30, k = w.track.dcx(s);
    Object.assign(r, { s, x: m.x - k * 12, y: w.track.ground(m.x - k * 12, s), vs: v, vx: v * k, a: Math.atan(k), safe: 0 });
    let hit = false; run(w, 2, () => (hit ||= r.state === 'rail'));
    assert.ok(hit, def.id + ' ' + q.s0);
  }
});

const def = (id) => TRACKS.find((t) => t.id === id);

test('lawa parzy za linią trasy, a na trasie nie', () => {
  for (const [out, burnt] of [[5, true], [-5, false]]) {
    const w = race({ def: def('volcano'), chars: ['a'] }), r = w.riders[0], T = w.track;
    Object.assign(r, { safe: 0, s: 100, x: T.cx(100) + T.width(100) + out }); r.y = T.ground(r.x, r.s);
    run(w, 0.2); assert.equal(r.hp < 100, burnt);
  }
});

test('w jaskini nie da się przelecieć przez strop ani ścianę', () => {
  const w = race({ def: def('caves'), chars: ['a'] }), r = w.riders[0], T = w.track, s = T.def.caves[0][0] + 20;
  Object.assign(r, { safe: 9, state: 'air', s, x: T.cx(s), y: T.ground(T.cx(s), s) + 8, vy: 22, vs: 15, vx: 14 });
  run(w, 2, () => { assert.ok(r.y < T.roof(r.x, r.s) + 0.5); assert.ok(Math.abs(r.x - T.cx(r.s)) < T.width(r.s) + 7); });
});

test('lawina porywa marudera i cofa się, żeby dało się uciec', () => {
  const w = race({ def: def('storm'), chars: ['a'] }), r = w.riders[0];
  Object.assign(r, { safe: 0, s: 300 }); r.x = w.track.cx(300); r.y = w.track.ground(r.x, 300); w.ava.s = 305;
  step(w); assert.equal(r.state, 'crash'); assert.ok(w.ava.s < r.s - 100);
});

const KINDS = ['trip', 'edge', 'nose', 'back', 'head', 'tree', 'rock', 'wall', 'clip', 'blast', 'emp', 'clash', 'snow', 'lava'];
const fall = (kind, seed = 3, o = {}) => {
  const w = race({ chars: ['a'], seed }), r = w.riders[0], T = w.track, track = [];
  Object.assign(r, { safe: 0, s: 150, x: T.cx(150), vs: 26, ...o }); r.y = T.ground(r.x, r.s) + (o.up || 0);
  crash(w, r, null, { kind, x: 1, z: 0, at: [r.x - 0.6, r.y - 0.3, -r.s] });
  run(w, 5, () => { if (r.doll) track.push({ d: r.doll, p: r.doll.p.map((a) => [...a]), v: r.doll.speed, h: r.y - T.ground(r.x, r.s) }); });
  return { w, r, track };
};

test('upadek: ciało się nie rozciąga, nie wpada pod śnieg i nie nabiera energii', () => {
  for (const k of KINDS) {
    const { w, r, track } = fall(k), T = w.track, last = track.at(-1);
    assert.equal(r.doll, null, k + ': wstał'); assert.ok(track.length * DT < 4.1, k);
    for (const { p, v, h } of track) {
      assert.ok(Math.abs(Math.hypot(...p[16].map((a, i) => a - p[17][i])) / 1.6 - 1) < 0.15, k + ': deska');
      for (const q of p) assert.ok(q[1] > T.ground(q[0], -q[2]) - 0.35, k + ': pod śniegiem');
      assert.ok(v < 40 && h < 6, `${k}: v ${v} h ${h}`);
    }
    assert.ok(last.v < 20, k + ': wyhamował');
  }
});

test('każda przyczyna i każde losowanie dają inny upadek', () => {
  const end = (k, seed) => fall(k, seed).track[50].p, diff = (a, b) => Math.max(...a.map((q, i) => Math.hypot(...q.map((v, j) => v - a[0][j] - (b[i][j] - b[0][j])))));
  const all = [...KINDS.map((k) => end(k, 3)), end('trip', 4), end('trip', 5)];
  for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) assert.ok(diff(all[i], all[j]) > 0.25, `${i} i ${j} są takie same`);
});

test('zderzenie zawodników: szturchnięcie przekazuje pęd, a wjazd z dużą prędkością przewraca', () => {
  for (const [v, down] of [[24, false], [34, true]]) {
    const w = race({ chars: ['a', 'b'] }), [a, b] = w.riders; w.riders.forEach((r) => (r.safe = 0));
    b.in.tuck = true; Object.assign(a, { x: 0, s: 20, vs: v }); Object.assign(b, { x: 0.1, s: 21.2, vs: 20 }); for (const r of [a, b]) r.y = w.track.ground(r.x, r.s);
    w.riders[1].human = true; run(w, 0.15);
    assert.equal(b.state === 'crash', down, 'v ' + v); assert.ok(a.vs < v - 1); if (!down) assert.ok(b.vs > 20.5);
  }
});

test('drzewo: środkiem to upadek, a zahaczenie barkiem da się ustać', () => {
  const w0 = race({ chars: ['a'] }), T = w0.track, o = T.trees.flatMap((t) => T.near(t.s).filter((q) => q.s === t.s && q.x === t.x)).find((t) => t.s > 200 && Math.abs(t.x - T.cx(t.s)) - T.width(t.s) < 9 && T.near(t.s).filter((q) => Math.hypot(q.x - t.x, q.s - t.s) < 5).length === 1);
  for (const [k, down] of [[0.05, true], [0.86, false]]) {
    const w = race({ chars: ['a'] }), r = w.riders[0]; Object.assign(r, { safe: 0, s: o.s - 2, x: o.x + k * (o.r + 0.45), vs: 24, vx: 0, a: 0 }); r.y = T.ground(r.x, r.s);
    let hit; run(w, 0.25, () => { for (const e of w.events.splice(0)) if (e.type === 'impact') hit ||= e; });
    assert.ok(hit?.tree, 'uderzenie ' + k); assert.equal(r.state === 'crash', down, 'przesunięcie ' + k);
  }
});

test('ukryte ścieżki: trzy na trasę, z dala od rynien i jaskiń, bez przeszkód na drodze', () => {
  for (const d of TRACKS) {
    const T = race({ def: d }).track; assert.equal(T.secrets.length, 3);
    for (const q of T.secrets) for (let s = q.a; s <= q.b; s += 4) {
      assert.ok(s < T.L - 40 && !T.inCave(s) && T.pipe(s) === 0, `${d.id} ${q.i} @${s}`);
      for (const o of T.near(s)) assert.ok(Math.abs(o.s - s) > 4 || Math.abs(o.x - q.x(o.s)) > o.r + 2, `${d.id} ${q.i}: przeszkoda @${s}`);
      assert.ok(Math.abs(T.terrain(q.x(s + 1), s + 1) - T.terrain(q.x(s), s)) < 0.9, `${d.id} ${q.i}: uskok @${s}`);
    }
  }
});

// Ten sam zawodnik: raz trasą, raz ukrytą ścieżką.
const ride = (d, i, hidden) => {
  const w = race({ def: d, chars: ['a'] }), r = w.riders[0], T = w.track, q = T.secrets[i], seen = []; r.human = false; r.auto = true; r.skill = 1.4; // bez limitu prędkości AI
  Object.assign(r, { safe: 0, s: q.a - 20, x: T.cx(q.a - 20) + (hidden ? q.side * (T.width(q.a) - 5) : 0), vs: 28 }); r.a = Math.atan(T.dcx(r.s)); r.vx = Math.sin(r.a) * 28; r.vs = Math.cos(r.a) * 28; r.y = T.ground(r.x, r.s); r.secT = q; r.sec = hidden ? q : null;
  let t = 0; run(w, 60, () => { if (r.s < q.b) { t += DT; if (hidden) r.sec = r.s < q.b - 30 ? q : null; } for (const e of w.events.splice(0)) seen.push(e.type === 'trick' ? e.name : e.type); if (r.s > q.b + 20) w.over = true; });
  return { t, seen, q, r };
};
test('ukryta ścieżka: zaspa pęka, przejazd jest nagradzany i średnio szybszy niż trasa', () => {
  let a = 0, b = 0;
  for (const d of TRACKS) for (let i = 0; i < 3; i++) {
    const h = ride(d, i, true), m = ride(d, i, false); a += h.t; b += m.t;
    console.log(d.id, i, h.t.toFixed(1), m.t.toFixed(1), 'upadki', h.r.falls, m.r.falls);
    for (const k of ['burst', 'secret', 'Ukryta ścieżka']) assert.ok(h.seen.includes(k), `${d.id} ${i}: brak ${k}`);
    assert.ok(h.q.open, `${d.id} ${i}: zaspa`);
  }
  assert.ok(a < b, `${a} < ${b}`);
});
