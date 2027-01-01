// Pełne wyścigi AI. Osobny plik, bo node --test uruchamia pliki równolegle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from './src/track.js';
import { makeRace, step, DT } from './src/sim.js';

const chars = ['a', 'b', 'c', 'd', 'e', 'f'];
const race = (o = {}) => { const w = makeRace({ def: TRACKS[0], chars, seed: 3, ...o }); w.count = 0; return w; };
const run = (w, sec, each) => { for (let i = 0; i < sec / DT && !w.over; i++) { each?.(w); step(w); } };

for (const def of TRACKS) test(`AI kończy trasę: ${def.name}`, () => {
  const w = race({ def }); w.riders[0].auto = true;
  const n = {}; let maxAir = 0;
  run(w, 400, () => { for (const e of w.events) n[e.type] = (n[e.type] || 0) + 1; w.events.length = 0; for (const r of w.riders) { maxAir = Math.max(maxAir, r.air); assert.ok(Number.isFinite(r.x + r.y + r.s)); } });
  assert.ok(w.over, 'wszyscy na mecie');
  console.log(def.id, w.riders.map((r) => `${r.time.toFixed(1)}s/${r.falls}f/${r.kos}ko/${r.score}`).join(' '), JSON.stringify(n), 'air', maxAir.toFixed(2));
  assert.deepEqual(w.riders.map((r) => r.place).sort(), [1, 2, 3, 4, 5, 6]);
  for (const k of ['trick', 'hit', 'rail', 'pickup', 'pad']) assert.ok(n[k] > 0, 'brak: ' + k);
  const best = Math.min(...w.riders.map((r) => r.time));
  assert.ok(best > 110 && best < 220, 'czas ' + best);
});
