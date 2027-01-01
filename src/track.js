// Trasa jako pole wysokości. Układ: x w bok, y w górę, s w dół stoku (w renderze z = -s).
const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x, y, k) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, k = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(xi, yi, k), hash(xi + 1, yi, k), u), lerp(hash(xi, yi + 1, k), hash(xi + 1, yi + 1, k), u), v) * 2 - 1;
}

export const TRACKS = [
  {
    id: 'alps', name: 'Alpejski Grzbiet', desc: 'Słońce, puch i gęsty las. Dobra na początek.', sky: 'day', seed: 11,
    length: 2300, slope: 0.27, width: 15, bends: [[30, 620, 0], [10, 230, 1.3]], rolls: [[3.2, 210, 0.4]],
    pipes: [[1180, 1480]], ramps: 9, rails: 4, rocks: 10, trees: 1, neon: 0.35,
  },
  {
    id: 'sunset', name: 'Kanion Zachodu', desc: 'Strome ściany, wielkie skocznie i dużo skał.', sky: 'sunset', seed: 27,
    length: 2600, slope: 0.31, width: 13.5, bends: [[38, 560, 0.5], [13, 240, 2.2]], rolls: [[4, 190, 1.1]],
    pipes: [[700, 980], [1750, 2050]], ramps: 12, rails: 4, rocks: 20, trees: 0.45, neon: 0.5,
  },
  {
    id: 'neon', name: 'Neo-Lodowiec 2099', desc: 'Noc, zorza i neonowa trasa przyszłości.', sky: 'night', seed: 53,
    length: 2900, slope: 0.32, width: 14, bends: [[40, 600, 1], [14, 250, 0.2]], rolls: [[4.2, 220, 2]],
    pipes: [[520, 900], [1500, 1750], [2250, 2500]], ramps: 14, rails: 7, rocks: 9, trees: 0.35, neon: 1,
  },
  {
    id: 'volcano', name: 'Gniew Wulkanu', desc: 'Rzeki lawy przy trasie. Wyjedziesz za linię, płoniesz.', sky: 'volcano', seed: 71,
    length: 2700, slope: 0.32, width: 14.5, bends: [[36, 590, 2], [12, 260, 0.7]], rolls: [[4, 200, 0.3]],
    pipes: [[1300, 1560]], ramps: 14, rails: 5, rocks: 16, trees: 0, neon: 0.85, lava: true,
  },
  {
    id: 'caves', name: 'Kryształowe Jaskinie', desc: 'Lodowe tunele i świecące kryształy.', sky: 'dusk', seed: 88,
    length: 2800, slope: 0.29, width: 14, bends: [[34, 570, 0.9], [12, 250, 3]], rolls: [[3.4, 230, 1.6]],
    pipes: [[1180, 1420]], ramps: 13, rails: 7, rocks: 9, trees: 0.4, neon: 0.6, caves: [[380, 760], [1560, 1900], [2240, 2540]],
  },
  {
    id: 'storm', name: 'Przełęcz Zamieci', desc: 'Boczny wiatr, słaba widoczność i lawina za plecami.', sky: 'storm', seed: 104,
    length: 2500, slope: 0.34, width: 15, bends: [[34, 640, 1.7], [10, 260, 2.4]], rolls: [[4.4, 205, 0.8]],
    pipes: [[900, 1160]], ramps: 12, rails: 4, rocks: 12, trees: 0.7, neon: 0.9, wind: 7, avalanche: true,
  },
];

export function makeTrack(def) {
  const R = rng(def.seed), { length: L, seed } = def;
  // Oś trasy i jej pochodne; początek wygładzony, żeby start był prosty.
  const bend = (s, d) => def.bends.reduce((a, [A, W, p]) => {
    const k = (2 * Math.PI) / W;
    return a + A * (d === 0 ? Math.sin(k * s + p) - Math.sin(p) : d === 1 ? k * Math.cos(k * s + p) : -k * k * Math.sin(k * s + p));
  }, 0);
  const cx = (s) => bend(s, 0) * smooth(0, 240, s);
  const dcx = (s) => (cx(s + 0.5) - cx(s - 0.5));
  const pipe = (s) => def.pipes.reduce((a, [p, q]) => Math.max(a, smooth(p, p + 50, s) * (1 - smooth(q - 50, q, s))), 0);
  const width = (s) => def.width + 2.2 * Math.sin(s / 97 + seed) - 2 * pipe(s);
  const base = (s) => {
    let y = -def.slope * s;
    for (const [A, W, p] of def.rolls) y += A * Math.sin((2 * Math.PI * s) / W + p) * smooth(40, 200, s);
    // Wybieg za metą wypłaszcza się.
    if (s > L) y += def.slope * 0.8 * (s - L) * smooth(L, L + 120, s);
    return y;
  };
  const wall = (s, side) => 0.1 + 0.75 * smooth(-0.35, 0.45, noise(s / 210, side * 7.3, seed));

  function terrain(x, s) {
    const c = cx(s), d = x - c, w = width(s), ad = Math.abs(d), p = pipe(s);
    let y = base(s);
    const dc = clamp(d, -w - 6, w + 6);
    y -= 22 * bend(s, 2) * smooth(0, 240, s) * dc; // pochylenie zakrętów
    y += p * 0.021 * Math.min(ad, w + 4) ** 2;
    y += 0.16 * noise(x / 9, s / 13, seed) * (1 - p * 0.5);
    const e = ad - w;
    if (e > 0) {
      const k = Math.max(wall(s, Math.sign(d)), p * 0.55);
      y += e < 16 ? (k * e * e) / 32 : k * (e - 8);
      const far = smooth(0, 45, e);
      y += far * (7 * noise(x / 46, s / 46, seed + 1) + 2.4 * noise(x / 15, s / 15, seed + 2)) + 0.35 * smooth(0, 6, e) * noise(x / 3.1, s / 3.1, seed + 3);
      y += smooth(70, 190, e) * 32 * (0.6 + noise(x / 90, s / 90, seed + 4));
    }
    return y;
  }

  const inCave = (s) => (def.caves || []).some(([a, b]) => s >= a && s <= b);
  // Wysokość lodowego stropu; poza tunelem nie ma ograniczenia.
  const roof = (x, s) => {
    const c = cx(s), w = width(s) + 7, u = (x - c) / w;
    if (!inCave(s) || Math.abs(u) >= 1) return Infinity;
    const l = terrain(c - w, s), r = terrain(c + w, s);
    return l + ((r - l) * (u + 1)) / 2 - 1 + 17 * Math.sqrt(1 - u * u);
  };

  // Rozmieszczenie skoczni, poręczy, doładowań, skrzynek i skał w stałym rytmie.
  const ramps = [], rails = [], pads = [], crates = [], rocks = [], trees = [], rings = [];
  const ramp = (s, d, w, len, h, big, flat = false) => { const r = { s, x: cx(s + len) + d, w, len, h, big, flat, k: dcx(s + len) }; ramps.push(r); return r; };
  const slots = def.ramps + def.rails, gap = (L - 420) / slots;
  const railAt = new Set(Array.from({ length: def.rails }, (_, i) => Math.round(((i + 0.6) * slots) / def.rails)));
  for (let i = 0; i < slots; i++) {
    const s = 190 + gap * (i + R() * 0.3);
    if (railAt.has(i)) {
      const d = (R() - 0.5) * 9, len = 34 + R() * 22;
      ramp(s, d, 4, 9, 1.4, false, true);
      // Poręcz podąża za osią trasy, zaczyna się tuż za małym najazdem.
      rails.push({ s0: s + 9.5, s1: s + 9.5 + len, d: ramps.at(-1).x - cx(s + 9.5), h: 1.15 });
    } else {
      const big = i % 3 === 1 && !inCave(s) && !inCave(s + 110);
      if (big) ramp(s, 0, 13, 19, 4.6, true);
      else ramp(s, (R() < 0.5 ? -1 : 1) * (2.5 + R() * 4), 6.5, 13, 2.7, false);
      if (big || R() < 0.4) {
        // Pierścień wisi na torze lotu kogoś, kto jedzie ok. 35 m/s.
        const q = ramps.at(-1), lip = s + q.len, v = 35, t = big ? 0.75 : 0.55, rs = lip + v * t, dir = dcx(lip);
        const vy = v * ((terrain(q.x, lip) - terrain(q.x - dir * 2, lip - 2)) / 2 + (1.6 * q.h) / q.len);
        const x = q.x + dir * v * t;
        rings.push({ s: rs, x, up: terrain(q.x, lip) + q.h + vy * t - 7 * t * t - terrain(x, rs) + 0.6 });
      }
    }
  }
  const clear = (s, d, r) => !ramps.some((q) => s > q.s - 45 && s < q.s + q.len + 75 && Math.abs(cx(s) + d - q.x) < q.w / 2 + r + 2)
    && !rails.some((q) => s > q.s0 - 20 && s < q.s1 + 15 && Math.abs(d - q.d) < r + 2.5);
  for (let s = 130; s < L - 60; s += 150 + R() * 60) { const d = (R() - 0.5) * width(s) * 1.3; if (clear(s, d, 1)) pads.push({ s, d, x: cx(s) + d }); }
  for (let s = 200; s < L - 100; s += 210) for (const d of [-7, 0, 7]) crates.push({ s, d, x: cx(s) + d, t: 0 });
  for (let i = 0, n = 0; i < 600 && n < def.rocks; i++) {
    const s = 260 + R() * (L - 360), d = (R() - 0.5) * 1.7 * width(s), r = 0.9 + R() * 1.1;
    if (!clear(s, d, r) || rocks.some((q) => Math.abs(q.s - s) < 30) || pads.some((q) => Math.abs(q.s - s) < 14) || crates.some((q) => Math.abs(q.s - s) < 10)) continue;
    rocks.push({ s, x: cx(s) + d, r, kind: (R() * 3) | 0, rot: R() * 6.28 }); n++;
  }
  // Skały i drzewa poza trasą.
  for (let i = 0; i < L / 14; i++) {
    const s = R() * (L + 150), side = R() < 0.5 ? -1 : 1, e = 5 + R() * 50;
    if (inCave(s) && e < 16) continue;
    rocks.push({ s, x: cx(s) + side * (width(s) + e), r: 1.2 + R() * 3.2, kind: (R() * 4) | 0, rot: R() * 6.28 });
  }
  for (let i = 0; i < L * 1.05 * def.trees; i++) {
    const s = -60 + R() * (L + 260), side = R() < 0.5 ? -1 : 1, e = 4.5 + R() ** 1.7 * 95;
    if (noise(s / 60, side * 9 + e / 60, seed + 9) < -0.25 && e > 12) continue;
    if (inCave(s) && e < 16) continue;
    trees.push({ s, x: cx(s) + side * (width(s) + e), h: 7 + R() * 9, rot: R() * 6.28, kind: (R() * 3) | 0 });
  }
  // Kubełki co 20 m: kolizje sprawdzają tylko najbliższe przeszkody.
  const buckets = new Map();
  const put = (o, r) => { const k = Math.floor(o.s / 20); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push({ x: o.x, s: o.s, r, h: o.h }); };
  for (const r of rocks) put(r, r.r * 0.85);
  for (const t of trees) put(t, 0.45);
  const near = (s) => { const k = Math.floor(s / 20); return [k - 1, k, k + 1].flatMap((i) => buckets.get(i) || []); };

  const rampH = (r, u) => r.h * (r.flat ? smooth(0, 0.9, u) : u ** 1.6);
  // Skocznia biegnie ukośnie, zgodnie z kierunkiem trasy; r.x to środek progu.
  const rampX = (r, s) => r.x + r.k * (s - r.s - r.len);
  function rampY(x, s) {
    for (const r of ramps) {
      if (s < r.s || s > r.s + r.len || Math.abs(x - rampX(r, s)) > r.w / 2) continue;
      return rampH(r, (s - r.s) / r.len);
    }
    return 0;
  }
  const ground = (x, s) => terrain(x, s) + rampY(x, s);
  const railPos = (r, s) => { const x = cx(s) + r.d; return { x, y: terrain(x, s) + r.h }; };
  return { def, L, inCave, roof, cx, dcx, width, pipe, terrain, ground, rampY, railPos, ramps, rails, pads, crates, rocks, trees, rings, rampH, rampX, near };
}
