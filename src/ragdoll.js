// Upadki liczone fizyką: ciało to punkty z masą połączone kośćmi, a deska zostaje przypięta do butów.
// Układ jak w grafice: x w prawo, y w górę, z = -s. Plik nie zależy od three.js, więc działa też w testach.
import { clamp } from './track.js';

const G = 14, SUB = 2;
// nazwa: [masa, promień, tarcie, pozycja na desce: x = przód postaci, y = góra, z = tył deski]
const P = {
  pelvis: [12, 0.12, 0.42, -0.06, 0.72, 0], belly: [11, 0.12, 0.42, 0, 0.9, 0], neck: [7, 0.09, 0.45, 0.12, 1.1, 0],
  shL: [4, 0.08, 0.45, 0.1, 1.07, -0.13], shR: [4, 0.08, 0.45, 0.1, 1.07, 0.13], hipL: [5, 0.1, 0.42, -0.06, 0.69, -0.08], hipR: [5, 0.1, 0.42, -0.06, 0.69, 0.08],
  head: [5, 0.13, 0.4, 0.17, 1.28, 0], elL: [2.4, 0.05, 0.5, 0.12, 0.99, -0.34], elR: [2.4, 0.05, 0.5, 0.05, 0.97, 0.32], haL: [1.5, 0.05, 0.55, 0.24, 0.98, -0.52], haR: [1.5, 0.05, 0.55, 0.16, 0.9, 0.49],
  knL: [5, 0.07, 0.5, 0.17, 0.43, -0.22], knR: [5, 0.07, 0.5, 0.17, 0.43, 0.22], foL: [3.5, 0.09, 0.3, -0.02, 0.13, -0.27], foR: [3.5, 0.09, 0.3, -0.02, 0.13, 0.27],
  nose: [1.6, 0.03, 0.3, 0, 0.08, -0.8], tail: [1.6, 0.03, 0.3, 0, 0.08, 0.8],
};
export const NAMES = Object.keys(P), ID = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const N = NAMES.length, D = NAMES.map((n) => P[n]), W = D.map((d) => 1 / d[0]), MASS = D.reduce((a, d) => a + d[0], 0);
const rest = (a, b) => Math.hypot(D[a][3] - D[b][3], D[a][4] - D[b][4], D[a][5] - D[b][5]);
// Połączenia: [a, b, najmniejsza długość, największa długość]. Równe = kość, różne = staw z zakresem ruchu.
const LINKS = [
  ...['pelvis belly', 'belly neck', 'neck shL', 'neck shR', 'shL shR', 'belly shL', 'belly shR', 'pelvis hipL', 'pelvis hipR', 'hipL hipR', 'belly hipL', 'belly hipR', 'neck head',
    'shL elL', 'shR elR', 'elL haL', 'elR haR', 'hipL knL', 'hipR knR', 'knL foL', 'knR foR', 'foL foR', 'foL nose', 'foL tail', 'foR nose', 'foR tail', 'nose tail'].map((k) => [k, 1, 1]),
  ['pelvis neck', 0.82, 1.04], ['shL hipL', 0.72, 1.1], ['shR hipR', 0.72, 1.1], ['shL hipR', 0.72, 1.1], ['shR hipL', 0.72, 1.1], ['head shL', 0.8, 1.25], ['head shR', 0.8, 1.25], ['head belly', 0.8, 1.06],
  ['knL nose', 0.72, 1.16], ['knL tail', 0.86, 1.08], ['knR tail', 0.72, 1.16], ['knR nose', 0.86, 1.08],
].map(([k, lo, hi]) => { const [a, b] = k.split(' ').map((n) => ID[n]), l = rest(a, b); return [a, b, l * lo, l * hi]; }).concat(
  // Części ciała nie przenikają się, a kolana i łokcie nie składają się do zera.
  [['hipL', 'foL', 0.4], ['hipR', 'foR', 0.4], ['shL', 'haL', 0.17], ['shR', 'haR', 0.17], ['knL', 'knR', 0.17], ['knL', 'neck', 0.36], ['knR', 'neck', 0.36], ['knL', 'belly', 0.24], ['knR', 'belly', 0.24], ['knL', 'head', 0.25], ['knR', 'head', 0.25],
    ['haL', 'belly', 0.19], ['haR', 'belly', 0.19], ['haL', 'pelvis', 0.19], ['haR', 'pelvis', 0.19], ['haL', 'head', 0.17], ['haR', 'head', 0.17], ['elL', 'belly', 0.19], ['elR', 'belly', 0.19], ['elL', 'head', 0.17], ['elR', 'head', 0.17], ['haL', 'haR', 0.1],
    ['head', 'foL', 0.42], ['head', 'foR', 0.42], ['head', 'nose', 0.34], ['head', 'tail', 0.34]].map(([a, b, l]) => [ID[a], ID[b], l, 9]));
const { pelvis, belly, neck, head, shL, shR, hipL, hipR, elL, elR, haL, haR, knL, knR, foL, foR, nose, tail } = ID;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rot = (v, ax, a) => { const c = Math.cos(a), s = Math.sin(a), i = (ax + 1) % 3, j = (ax + 2) % 3, o = [...v]; o[i] = v[i] * c - v[j] * s; o[j] = v[i] * s + v[j] * c; return o; };

// Jaki cios dostaje ciało: f(punkt, siła) zwraca zmianę prędkości punktu.
const near = (i, list, k = 1) => (list.includes(i) ? k : 0);
const HITS = {
  punch: (i, h) => { const k = 0.3 + near(i, [head], 2) + near(i, [neck, shL, shR], 0.9) - near(i, [foL, foR, nose, tail], 0.3); return [h.x * 6 * k, 1.8 * k, h.z * 6 * k]; },
  kick: (i, h) => { const k = 0.5 + near(i, [pelvis, belly, hipL, hipR], 0.9) + near(i, [neck], 0.5); return [h.x * 8 * k, 2.6 * k + 1, h.z * 8 * k]; },
  blast: (i, h, p) => { const d = sub(p, h.at), l = Math.max(0.5, Math.hypot(...d)), k = 8 / l; return [(d[0] / l) * k, Math.abs(d[1] / l) * k * 0.5 + 5.5, (d[2] / l) * k]; },
  clash: (i, h) => { const k = 0.6 + near(i, [shL, shR, neck, belly], 0.5); return [h.x * k, 1.2 * k, h.z * k]; },
  lava: (i, h) => [h.x * 7, 6.5 + near(i, [foL, foR, nose, tail], 2), 0],
};

export class Ragdoll {
  // r: zawodnik w chwili upadku, hit: { kind, x, z, at }, R: generator liczb losowych.
  constructor(T, r, hit, R) {
    this.T = T; this.kind = hit.kind; this.t = 0; this.cool = 0; this.p = []; this.v = []; this.on = new Uint8Array(N); this.thuds = [];
    this.ph = [R() * 6, R() * 6]; this.rate = 9 + R() * 6; this.side = R() < 0.5 ? -1 : 1;
    // Napięcie mięśni: przytomny się zasłania, ogłuszony leci bezwładnie.
    this.tone = { trip: 1, tree: 0.5, punch: 0.25, kick: 0.55, blast: 0.5, emp: 0, lava: 1.1, snow: 0.7, clash: 0.8 }[hit.kind] ?? 0.8;
    const lift = r.state === 'air' ? 0.75 : 0, yaw = -r.spin + (r.switch ? Math.PI : 0), c = [r.x, r.y + lift, -r.s];
    const turn = (v) => rot(rot(rot(rot(v, 1, yaw), 2, -r.lean * 0.5), 0, r.flip), 1, -r.a);
    // Prędkość obrotu z salta i śruby przechodzi na ciało.
    const spin = rot([r.flipV, 0, 0], 1, -r.a); spin[1] -= r.spinV;
    const tw = [(R() - 0.5) * 3, (R() - 0.5) * 4, (R() - 0.5) * 3]; if (hit.kind === 'blast') for (let i = 0; i < 3; i++) tw[i] *= 3.5;
    for (let i = 0; i < 3; i++) spin[i] = clamp(spin[i] + tw[i], -11, 11);
    for (let i = 0; i < N; i++) {
      const q = turn([D[i][3], D[i][4] - lift, D[i][5]]), at = [c[0] + q[0], c[1] + q[1], c[2] + q[2]], w = cross(spin, q), h = HITS[hit.kind]?.(i, hit, at) || [0, 0, 0];
      this.p.push(at); this.v.push([r.vx + w[0] + h[0], r.vy + w[1] + h[1], -r.vs + w[2] + h[2]]);
    }
    this.sync(r);
  }

  energy() { let e = 0; for (let i = 0; i < N; i++) { const a = this.v[i]; e += D[i][0] * (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); } return e; }
  get speed() { const v = this.mean(this.v); return Math.hypot(v[0], v[1], v[2]); }
  mean(a) { const o = [0, 0, 0]; for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) o[k] += (a[i][k] * D[i][0]) / MASS; return o; }
  push(x, y, z, top = 0) { for (let i = 0; i < N; i++) { const k = top && i > head ? 1 - top : 1; this.v[i][0] += x * k; this.v[i][1] += y * k; this.v[i][2] += z * k; } }

  // Symulacja wyścigu widzi leżącego jako jeden punkt na śniegu.
  sync(r) {
    const c = this.mean(this.p), v = this.mean(this.v), g = this.T.ground(c[0], -c[2]);
    r.x = c[0]; r.s = -c[2]; r.y = Math.max(g, c[1] - 0.55); r.vx = v[0]; r.vs = -v[2]; r.vy = v[1]; this.o = [r.x, r.y, -r.s];
  }

  // Przesunięcie punktu względem przeciwwagi: mięśnie nie zmieniają pędu całego ciała.
  pull(i, j, to, k) {
    const p = this.p[i], q = this.p[j], m = D[i][0] / (D[i][0] + D[j][0] * 2);
    for (let a = 0; a < 3; a++) { const d = clamp(to[a] - p[a], -0.3, 0.3) * k; p[a] += d * (1 - m); q[a] -= d * m; }
  }

  muscles(h, alt) {
    const p = this.p, t = this.t, k = this.tone * h * (alt > 0.5 ? 9 : 5); if (k <= 0) return;
    const up = unit(sub(p[neck], p[belly])), left = unit(sub(p[shL], p[shR])), f = unit(cross(left, up)), fall = this.v[pelvis][1] < -1.5;
    for (const [sh, ha, s, ph] of [[shL, haL, 1, this.ph[0]], [shR, haR, -1, this.ph[1]]]) {
      const o = p[sh], w = t * this.rate * (s * this.side > 0 ? 1 : 0.8) + ph;
      const to = alt > 1.5 || (alt > 0.7 && !fall) ? [0, 1, 2].map((a) => o[a] + left[a] * s * 0.28 + up[a] * 0.3 * Math.sin(w) + f[a] * 0.26 * Math.cos(w)) // szuka równowagi
        : alt > 0.35 && fall ? [o[0] + f[0] * 0.2 + left[0] * s * 0.1, o[1] - 0.36, o[2] + f[2] * 0.2 + left[2] * s * 0.1] // podpiera się
          : [0, 1, 2].map((a) => p[head][a] + f[a] * 0.2 + left[a] * s * 0.13 - up[a] * 0.06); // chroni głowę
      this.pull(ha, sh, to, k);
    }
    const mid = [0, 1, 2].map((a) => (p[foL][a] + p[foR][a]) / 2), b = alt > 1 ? 0.5 + 0.14 * Math.sin(t * 7 + this.ph[0]) : 0.52, to = [0, 1, 2].map((a) => p[pelvis][a] - up[a] * b + f[a] * 0.2);
    for (const i of [foL, foR]) this.pull(i, pelvis, [0, 1, 2].map((a) => p[i][a] + to[a] - mid[a]), k * 0.45);
  }

  step(r, R, dt, extra = [0, 0, 0]) {
    const { p, v, T, on } = this, h = dt / SUB, c0 = this.mean(p); this.t += dt; this.cool -= dt;
    // Nachylenie stoku pod ciałem; wysokość każdego punktu liczymy osobno.
    const e = 0.4, gx = (T.terrain(c0[0] + e, -c0[2]) - T.terrain(c0[0] - e, -c0[2])) / (2 * e), gz = (T.terrain(c0[0], -c0[2] - e) - T.terrain(c0[0], -c0[2] + e)) / (2 * e), n = unit([-gx, 1, -gz]);
    const rocks = T.near(-c0[2]).filter((o) => Math.hypot(o.x - c0[0], o.s + c0[2]) < o.r + 3).map((o) => ({ ...o, y: T.terrain(o.x, o.s) }));
    const grip = v.map(() => 0.4 + R() * 1.5), bump = v.map(() => (R() < 0.07 ? R() * 0.22 : 0));
    on.fill(0); let hard = null;
    const alt = c0[1] - T.ground(c0[0], -c0[2]);
    if (this.kind === 'emp' && this.t < 0.8) for (const i of [haL, haR, elL, elR, knL, knR, head]) for (let a = 0; a < 3; a++) v[i][a] += (R() - 0.5) * 5; // drgawki od impulsu
    // Opór powietrza i cięższe opadanie z dużej wysokości: upadek nie zamienia się w szybowanie.
    const mv0 = this.mean(v), drag = 0.005 * Math.hypot(...mv0), fallG = G * (1 + 0.8 * clamp((alt - 2) / 3, 0, 1));
    extra = extra.map((a, i) => a - mv0[i] * drag);
    for (let q = 0; q < SUB; q++) {
      const old = p.map((a) => [...a]), was = v.map((a) => [...a]), touch = new Map();
      for (let i = 0; i < N; i++) { v[i][1] -= fallG * h; for (let a = 0; a < 3; a++) { v[i][a] += extra[a] * h; p[i][a] += v[i][a] * h; } }
      const e0 = this.energy();
      this.muscles(h, alt);
      for (let it = 0; it < 9; it++) {
        for (const [a, b, lo, hi] of LINKS) {
          const A = p[a], B = p[b], dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, l = d < lo ? lo : d > hi ? hi : d; if (l === d) continue;
          const k = (d - l) / d / (W[a] + W[b]), ka = k * W[a], kb = k * W[b]; A[0] += dx * ka; A[1] += dy * ka; A[2] += dz * ka; B[0] -= dx * kb; B[1] -= dy * kb; B[2] -= dz * kb;
        }
        this.joints();
        for (let i = 0; i < N; i++) this.contact(i, old[i], n, rocks, touch, it < 4);
      }
      for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) v[i][a] = (p[i][a] - old[i][a]) / h;
      const mv = this.mean(v);
      for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) v[i][a] = mv[a] + clamp((v[i][a] - mv[a]) * (1 - 0.9 * h), -16, 16);
      // Tarcie: deska ślizga się wzdłuż, a na boku wbija krawędź i przewraca ciało dalej.
      const ax = unit(sub(p[tail], p[nose]));
      for (const [i, c] of touch) {
        const m = c.n, vi = dot(was[i], m), vn = dot(v[i], m), out = Math.max(vi < -1 ? -vi * (c.tree ? 0.22 : 0.12) : 0, Math.min(vn, c.tree ? 2 : 0.6));
        let t = [0, 1, 2].map((a) => v[i][a] - m[a] * vn); const run = Math.hypot(...t), load = (Math.max(0, -vi) + G * h * 1.2) * (c.tree ? 1 : grip[i]);
        const slow = (u, mu, drag) => { const l = Math.hypot(...u), k = l > 1e-6 ? Math.max(0, 1 - (mu * load) / l) * Math.exp(-drag * h) : 0; return u.map((a) => a * k); };
        if (i >= foL && !c.tree) { const al = dot(t, ax), g = ax.map((a) => a * al); t = slow(g, 0.05, 0.1).map((a, j) => a + slow(t.map((b, l) => b - g[l]), 0.75, 1.6)[j]); } else t = slow(t, D[i][2], c.tree ? 0 : 1.1);
        const hop = c.tree || i >= foL ? 0 : bump[i] * run; // grudy śniegu podbijają i szarpią ciało
        for (let a = 0; a < 3; a++) v[i][a] = t[a] + m[a] * (out + hop);
        on[i] = c.tree ? 2 : 1; if (-vi > (hard?.v || 3.2)) hard = { v: -vi, x: p[i][0], y: p[i][1], z: p[i][2], part: NAMES[i], tree: !!c.tree };
      }
      // Uderzenie może tylko zabrać energię. Bez tego wypychanie z przeszkody działałoby jak trampolina.
      const e1 = this.energy(), k = e1 > e0 ? Math.sqrt(e0 / e1) : 1, up = this.mean(v)[1] * k, cut = touch.size && up > 5 ? (up - 5) * 0.5 : 0;
      for (const a of v) { a[0] *= k; a[1] = a[1] * k - cut; a[2] *= k; }
    }
    if (hard && this.cool <= 0) { this.thuds.push(hard); this.cool = 0.13; if (i0(hard.part) && hard.v > 6) this.tone *= 0.35; }
    this.tone = Math.min(0.9, this.tone + dt * 0.35);
    this.sync(r);
  }

  // Kolana zginają się tylko do przodu, łokcie do tyłu, a głowa nie odwraca się za plecy.
  joints() {
    const p = this.p, hipsF = unit(cross(sub(p[hipL], p[hipR]), sub(p[belly], p[pelvis]))), chF = unit(cross(sub(p[shL], p[shR]), sub(p[neck], p[belly])));
    const bend = (a, b, c, f, s, min) => {
      const A = p[a], B = p[b], C = p[c]; let o = 0; for (let k = 0; k < 3; k++) o += (B[k] - (A[k] + C[k]) / 2) * f[k] * s;
      if (o < min) for (let k = 0; k < 3; k++) { const d = f[k] * s * (min - o) * 0.3; B[k] += d; A[k] -= d * 0.3; C[k] -= d * 0.5; }
    };
    bend(hipL, knL, foL, hipsF, 1, 0.03); bend(hipR, knR, foR, hipsF, 1, 0.03); bend(shL, elL, haL, chF, -1, -0.02); bend(shR, elR, haR, chF, -1, -0.02);
    // Tułów nie łamie się do tyłu, uda nie wyginają się za biodra.
    bend(pelvis, belly, neck, chF, -1, -0.035);
    for (const [a, b] of [[hipL, knL], [hipR, knR]]) { const o = dot(sub(p[b], p[a]), hipsF); if (o < -0.1) for (let k = 0; k < 3; k++) { const d = hipsF[k] * (-0.1 - o) * 0.4; p[b][k] += d; p[a][k] -= d * 0.5; } }
    const o = dot(sub(p[head], p[neck]), chF); if (o < -0.07) for (let k = 0; k < 3; k++) p[head][k] += chF[k] * (-0.07 - o) * 0.5;
  }

  contact(i, old, n, rocks, touch, wall) {
    const T = this.T, p = this.p[i], r = D[i][1];
    for (const o of rocks) {
      const dx = p[0] - o.x, dz = p[2] + o.s, tree = o.r < 0.5, dy = tree ? 0 : p[1] - o.y, R = (tree ? 0.24 : o.r) + r; if (tree && p[1] > o.y + 8) continue;
      const d = Math.hypot(dx, dy, dz); if (d >= R || d < 1e-6) continue;
      const m = [dx / d, dy / d, dz / d]; for (let a = 0; a < 3; a++) p[a] += m[a] * (R - d); touch.set(i, { n: m, tree: true });
    }
    const s = -p[2], c = T.cx(s), off = p[0] - c, w = T.width(s) + 6;
    if (T.inCave(s) && Math.abs(off) > w && Math.abs(off) < w + 2) { p[0] = c + Math.sign(off) * w; touch.set(i, { n: [-Math.sign(off), 0, 0], tree: true }); }
    const g = T.ground(p[0], s) + r, pen = g - p[1]; if (pen <= 0) return;
    // Pionowy bok skoczni działa jak ściana; z głębszego wejścia ciało wychodzi bez wystrzału.
    if (wall && pen > 0.55 && T.ground(old[0], -old[2]) + r - old[1] < 0.2) { const k = unit([old[0] - p[0], 0, old[2] - p[2]]); p[0] = old[0]; p[2] = old[2]; touch.set(i, { n: k, tree: true }); return; }
    const k = pen > 0.3 ? 0.3 : pen; p[1] += k; old[1] += Math.max(0, k - 0.12); if (!touch.get(i)?.tree) touch.set(i, { n });
  }
}
const i0 = (n) => ['head', 'neck', 'belly', 'pelvis'].includes(n);
