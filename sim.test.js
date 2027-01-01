import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from './src/track.js';
import { makeRace, step, damage, DT } from './src/sim.js';

const chars = ['a', 'b', 'c', 'd', 'e', 'f'];
const race = (o = {}) => { const w = makeRace({ def: TRACKS[0], chars, seed: 3, ...o }); w.count = 0; return w; };
const run = (w, sec, each) => { for (let i = 0; i < sec / DT && !w.over; i++) { each?.(w); step(w); } };

for (const def of TRACKS) test(`AI kończy trasę: ${def.name}`, () => {
  const w = race({ def }); w.riders[0].auto = true;
  const n = {}; let maxAir = 0;
  run(w, 240, () => { for (const e of w.events) n[e.type] = (n[e.type] || 0) + 1; w.events.length = 0; for (const r of w.riders) { maxAir = Math.max(maxAir, r.air); assert.ok(Number.isFinite(r.x + r.y + r.s)); } });
  assert.ok(w.over, 'wszyscy na mecie');
  console.log(def.id, w.riders.map((r) => `${r.time.toFixed(1)}s/${r.falls}f/${r.kos}ko/${r.score}`).join(' '), JSON.stringify(n), 'air', maxAir.toFixed(2));
  assert.deepEqual(w.riders.map((r) => r.place).sort(), [1, 2, 3, 4, 5, 6]);
  for (const k of ['trick', 'hit', 'rail', 'pickup', 'pad']) assert.ok(n[k] > 0, 'brak: ' + k);
  const best = Math.min(...w.riders.map((r) => r.time));
  assert.ok(best > 50 && best < 130, 'czas ' + best);
});

test('cios odbiera równowagę, a nokaut przewraca i nagradza', () => {
  const w = race({ chars: ['a', 'b'] }), [a, b] = w.riders;
  a.safe = b.safe = 0; b.x = a.x + 1.5; b.s = a.s;
  a.in.punch = true; run(w, 0.3);
  assert.ok(b.hp < 100);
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
