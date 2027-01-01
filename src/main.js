import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { TRACKS, makeTrack, clamp } from './track.js';
import { makeRace, step, target, DT, LEVELS } from './sim.js';
import { buildWorld, time, shakeTree } from './world.js';
import { CHARS, loadAvatar } from './riders.js';
import { Particles, Crumbs, light, Ribbon, ribbonMat, snowfall, Sound } from './fx.js';

const $ = (q) => document.querySelector(q), V = THREE.Vector3, url = new URLSearchParams(location.search);
const mode = (m) => (document.body.className = m);
const ITEM = { rocket: 'Rakieta', emp: 'Fala EMP', shield: 'Tarcza', mine: 'Mina' };
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.15, 9000);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.5, 1.45);
const bloomSize = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => bloomSize(w / 2, h / 2); // poświata jest rozmyta, więc wystarczy jej połowa rozdzielczości
const lens = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, k: { value: 0 }, hurt: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float k, hurt; varying vec2 u; void main(){ vec2 d = u - vec2(.5, .48); float r = dot(d, d); vec3 c = vec3(0.); if (k * r < .004) c = texture2D(tDiffuse, u).rgb * 7.; else {
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); for (int i = 0; i < 7; i++) { float s = (float(i) + j) / 7. * k * r * .55; vec2 p = u - d * s; c += vec3(texture2D(tDiffuse, p - d * k * r * .012).r, texture2D(tDiffuse, p).g, texture2D(tDiffuse, p + d * k * r * .012).b); } }
    c /= 7.; c *= 1. - r * .36; c = mix(c, c * vec3(1.25, .35, .3), hurt * smoothstep(.08, .5, r)); gl_FragColor = vec4(c, 1.); }`,
});
// Snopy światła i poświata słońca: próbkujemy jasne niebo wzdłuż linii do słońca, więc drzewa i góry je przecinają.
const rays = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, sun: { value: new THREE.Vector3() }, tone: { value: new THREE.Color() }, k: { value: 0 }, asp: { value: 1 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 sun, tone; uniform float k, asp; varying vec2 u; void main(){ vec3 c = texture2D(tDiffuse, u).rgb; vec2 d = sun.xy - u; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), s = 0.;
    for (int i = 0; i < 8; i++) { float t = (float(i) + j) / 8.; vec2 p = u + d * t; if (p.y < 1. && p.x > 0. && p.x < 1.) s += smoothstep(2.2, 7., dot(texture2D(tDiffuse, p).rgb, vec3(.33))) * (1. - t * .6); }
    float r = length(d * vec2(asp, 1.)); c += tone * k * (s / 8. * 1.1 * exp(-r * 1.3) + .2 * exp(-r * 2.4) + .05 * exp(-r * .9)); gl_FragColor = vec4(c, 1.); }`,
});
composer.addPass(new RenderPass(scene, cam)); composer.addPass(rays); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(lens);
let scale = Math.min(devicePixelRatio, 1.5);
function resize() { const w = innerWidth, h = innerHeight; cam.aspect = w / h; cam.updateProjectionMatrix(); renderer.setPixelRatio(scale); renderer.setSize(w, h, false); composer.setPixelRatio(scale); composer.setSize(w, h); for (const m of [snow.m, spark.m]) m.uniforms.uH.value = h * scale; flakes.uniforms.uH.value = h * scale; }
const snow = new Particles(scene, 14000, false), crumbs = new Crumbs(scene, 900), spark = new Particles(scene, 3000, true), flakes = snowfall(scene), sound = new Sound();
addEventListener('resize', resize);

const avatars = {};
const avatar = async (c) => (avatars[c.id] ||= loadAvatar(c));
const pick = { char: localStorage.srChar || 'vita', track: localStorage.srTrack || 'alps', level: localStorage.srLevel || 'normal' };
if (!CHARS.some((c) => c.id === pick.char)) pick.char = 'vita'; if (!TRACKS.some((t) => t.id === pick.track)) pick.track = 'alps'; if (!LEVELS[pick.level]) pick.level = 'normal';
const chunk = new THREE.Color(1, 1, 1);
let world, race, me, cast = [], ready = false, paused = false, shown, shake = 0, slow = 0, punch = 0, hurt = 0, camPos = new V(), camDir = 0, endT = 0, worldId, acc = 0;

// ——— Sterowanie ———
const keys = new Set(), MAP = { ArrowLeft: 'KeyA', ArrowRight: 'KeyD', ArrowUp: 'KeyW', ArrowDown: 'KeyS', ShiftRight: 'ShiftLeft' };
addEventListener('keydown', (e) => {
  const k = MAP[e.code] || e.code, playing = document.body.className === 'race';
  if (playing && (k === 'Space' || e.code.startsWith('Arrow') || e.altKey)) e.preventDefault();
  if (e.repeat) return; keys.add(k);
  if (k === 'Escape' && race && !race.ended) setPause(!paused);
  if (k === 'KeyM') feed(sound.toggle() ? 'Dźwięk włączony' : 'Dźwięk wyłączony');
});
addEventListener('keyup', (e) => keys.delete(MAP[e.code] || e.code));
addEventListener('blur', () => { keys.clear(); if (race && !race.ended && race.time > 0 && !url.has('demo')) setPause(true); });
function readInput(r) {
  const p = [...(navigator.getGamepads?.() || [])].find((g) => g?.connected), b = (i) => !!p?.buttons[i]?.pressed, ax = (i) => (Math.abs(p?.axes[i] || 0) > 0.2 ? p.axes[i] : 0), d = (k) => keys.has(k), air = r.state === 'air';
  const near = air && race.riders.some((q) => q !== r && Math.hypot(q.x - r.x, q.s - r.s) < 2.6 && Math.abs(q.y - r.y) < 2), j = d('KeyJ') || b(2), k = d('KeyK') || b(3), up = d('KeyW') || ax(1) < -0.5 || b(12), down = d('KeyS') || ax(1) > 0.5 || b(13);
  // W powietrzu J i K to chwyty, chyba że rywal leci tuż obok.
  r.in = { steer: clamp((d('KeyD') || b(15) ? 1 : 0) - (d('KeyA') || b(14) ? 1 : 0) + ax(0), -1, 1), tuck: up, brake: down, flip: (down ? 1 : 0) - (up ? 1 : 0), jump: d('Space') || b(0), boost: d('ShiftLeft') || b(7), punch: (!air || near) && j, kick: (!air || near) && k, grab: air && !near ? (j ? 1 : k ? 2 : 0) : 0, item: d('KeyL') || b(1) };
}

// ——— Wczytywanie i menu ———
async function setWorld(id) { if (worldId === id) return; world?.dispose(); const t = makeTrack(TRACKS.find((d) => d.id === id)); world = await buildWorld(scene, renderer, t); world.track = t; worldId = id; white.set(world.sky.puff); flakes.set(world.sky.flakes); crumbs.clear();
  const k = world.sky, day = Math.min(1, k.power / 2.4), sun = new THREE.Color(k.sun); light.uSun.value.copy(world.sunDir); light.uLit.value.setRGB(1, 1, 1).lerp(sun, 0.45).multiplyScalar(0.5 + 0.7 * day); light.uTone.value.copy(white); light.uDim.value.set(0xffffff).lerp(new THREE.Color(0x7f9fd0), 0.2 + 0.25 * day); chunk.copy(white).lerp(new THREE.Color(1, 1, 1), 0.3); rays.uniforms.tone.value.copy(sun); rays.enabled = !!k.ray; }
async function showChar() {
  const c = CHARS.find((q) => q.id === pick.char); $('#cname').textContent = c.name; $('#cbio').textContent = c.bio; document.documentElement.style.setProperty('--a', c.c1);
  const a = await avatar(c); if (race || pick.char !== c.id) return;
  if (shown && shown !== a) scene.remove(shown.root); shown = a; scene.add(a.root); a.vrm.springBoneManager?.reset();
}
function buttons(el, list, key, html) {
  $(el).replaceChildren(...list.map((o) => { const b = document.createElement('button'); b.innerHTML = html(o); b.dataset.id = o.id; if (o.c1) b.style.setProperty('--c', o.c1); b.onclick = () => { pick[key] = o.id; localStorage['sr' + key[0].toUpperCase() + key.slice(1)] = o.id; mark(); if (key === 'char') showChar(); }; return b; }));
}
function mark() { for (const [el, k] of [['#chars', 'char'], ['#tracks', 'track'], ['#levels', 'level']]) for (const b of $(el).children) b.setAttribute('aria-pressed', b.dataset.id === pick[k]); }
buttons('#chars', CHARS, 'char', (c) => c.name); buttons('#levels', Object.entries(LEVELS).map(([id, l]) => ({ id, ...l })), 'level', (l) => l.name);
function trackButtons() { buttons('#tracks', TRACKS, 'track', (t) => { const b = +localStorage['srBest_' + t.id]; return `${t.name}<small>${t.desc}${b ? ` Rekord ${fmt(b)}` : ''}</small>`; }); mark(); }
function toMenu() { clearRace(); race = me = null; paused = false; sound.playing = false; trackButtons(); mode('menu'); showChar(); $('#go').focus(); }
function clearRace() { for (const a of cast) { scene.remove(a.root); for (const r of a.ribbons) { scene.remove(r.m); r.m.geometry.dispose(); } a.bubble && a.root.remove(a.bubble); } cast = []; for (const m of shotMeshes) scene.remove(m); shotMeshes.length = 0; }

// Shadery kompilujemy na ekranie wczytywania, rysując do tego samego bufora co gra. Inaczej jazda przycina przy pierwszym użyciu efektu.
async function warm() {
  renderer.setRenderTarget(composer.renderTarget1); await renderer.compileAsync(scene, cam); renderer.setRenderTarget(null);
  crumbs.warm(); world.update(cam, new V(me.x, me.y, -me.s), 0); camera(0.016); const on = rays.enabled; rays.enabled = true; crumbs.m.visible = true; composer.render(0.016); rays.enabled = on;
}
const load = (msg, k) => { $('#loadmsg').textContent = msg; $('#loadbar').style.width = k * 100 + '%'; };
async function startRace() {
  sound.start(); mode('loading'); ready = false; load('Ratrakujemy trasę', 0.1); await new Promise((r) => setTimeout(r, 30));
  const mine = CHARS.find((c) => c.id === pick.char), others = CHARS.filter((c) => c !== mine).sort(() => Math.random() - 0.5).slice(0, 5), chars = [...others.slice(0, 2), mine, ...others.slice(2)];
  await setWorld(pick.track); let n = 0;
  const avs = await Promise.all(chars.map(async (c) => { const a = await avatar(c); load('Zawodnicy wchodzą na start', 0.3 + (0.6 * ++n) / 6); return a; }));
  if (shown) scene.remove(shown.root); shown = null; clearRace();
  race = makeRace({ def: world.track.def, chars, level: pick.level, humanIndex: 2, seed: (Math.random() * 1e9) | 0 }); me = race.riders[2]; me.auto = url.has('demo');
  // Fizyka używa tej samej trasy co obraz.
  for (const c of world.track.crates) c.t = 0; for (const r of world.track.rings) delete r.by; race.track = world.track;
  cast = avs; cast.forEach((a, i) => { scene.add(a.root); a.ribbons = [new Ribbon(scene, 260, 0.17, ribbonMat(world.sky.track || (world.track.def.sky === 'night' ? 0x1a2c4a : 0x7f9dbd), false)), new Ribbon(scene, 30, 0.12, ribbonMat(a.c.c1, true))]; a.up.set(0, 1, 0); a.vrm.springBoneManager?.reset(); a.last = null; a.r = race.riders[i]; });
  $('#board').replaceChildren(...race.riders.map((r) => { const l = document.createElement('li'); l.style.setProperty('--c', r.char.c1); if (r === me) l.className = 'me'; l.textContent = r.char.name; r.li = l; return l; }));
  $('#prog').replaceChildren(...race.riders.map((r) => { const l = document.createElement('i'); l.style.setProperty('--c', r.char.c1); if (r === me) l.className = 'me'; r.dot = l; return l; }));
  $('#feed').replaceChildren(); endT = 0; acc = 0; paused = false; camDir = 0; camPos.set(me.x, me.y + 3, -me.s + 9);
  cast.forEach((a) => a.update(a.r, normal(a.r), 0.016)); load('Ostrzymy krawędzie', 0.95); await warm(); load('Gotowe', 1); await new Promise((r) => setTimeout(r, 60));
  sound.playing = true; mode('race'); document.activeElement?.blur(); ready = true;
}
function setPause(p) { paused = p; sound.playing = !p; sound.drive(null); mode(p ? 'race paused' : 'race'); if (p) $('#resume').focus(); else document.activeElement?.blur(); }
$('#go').onclick = startRace; $('#again').onclick = startRace; $('#restart').onclick = startRace; $('#resume').onclick = () => setPause(false); $('#quit').onclick = toMenu; $('#tomenu').onclick = toMenu;

// ——— Obraz wyścigu ———
const normal = (r) => { const T = world.track, e = 0.7, hx = (T.ground(r.x + e, r.s) - T.ground(r.x - e, r.s)) / (2 * e), a = T.ground(r.x, r.s - e), b = T.ground(r.x, r.s + e), hs = Math.abs(b - a) > 2 ? -T.def.slope : (b - a) / (2 * e); return new V(-hx, 1, hs).normalize(); };
const dumps = [], bark = new THREE.Color(0x4a3526), wood = new THREE.Color(0xb58a58), needle = new THREE.Color(0x1f3524), stone = new THREE.Color(0x6d727b);
const white = new THREE.Color(), fire = new THREE.Color(2.2, 1.1, 0.3), cols = {}; for (const c of CHARS) cols[c.id] = new THREE.Color(c.c1).multiplyScalar(1.6);
const replay = (el) => { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
function feed(t) { const p = document.createElement('p'); p.textContent = t; $('#feed').append(p); setTimeout(() => p.remove(), 3600); }
const shotMeshes = [], waves = [];
function wave(x, y, z, color, size) { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.set(x, y, z); scene.add(m); waves.push({ m, t: 0, size }); }

function onEvent(e) {
  const r = e.r, mine = r === me || e.by === me, d = r ? Math.hypot(r.x - me.x, r.s - me.s) : 0; if (!r || d < 60) sound.play(e, mine);
  if (r && d > 120 && e.type !== 'finish' && e.type !== 'crash') return;
  const [x, y, z] = r ? [r.x, r.y, -r.s] : [e.x, e.y, -e.s];
  if (e.type === 'count') { $('#count').textContent = e.n || 'JAZDA!'; replay($('#count')); }
  if (e.type === 'land') { snow.burst(x, y, z, clamp(e.impact * 4, 8, 60), 4 + e.impact * 0.3, white, 0.8, 0.28, 0.25); snow.burst(x, y, z, clamp(e.impact * 6, 10, 90), 5 + e.impact * 0.3, white, 0.7, 0.03, 0.4); crumbs.burst(x, y + 0.05, z, clamp(e.impact * 2, 2, 30), 3 + e.impact * 0.15, 0.06, chunk, { dir: [r.vx * 0.6, 0, -r.vs * 0.6], spread: 0.5 }); if (r === me) shake = Math.max(shake, clamp(e.impact / 40, 0, 0.35)); }
  if (e.type === 'hit') {
    // Śnieg strzepnięty z ubrania leci w stronę ciosu, a mocniejszy cios dłużej zatrzymuje obraz.
    const big = { jab: 0.5, hook: 0.7, upper: 1.2, board: 1.2, ram: 1.1, sweep: 0.8 }[e.kind] || 1, by = e.by || r, n = Math.hypot(r.x - by.x, r.s - by.s) || 1, dx = (r.x - by.x) / n, dz = -(r.s - by.s) / n, h = y + (e.kind === 'sweep' ? 0.25 : e.kind === 'board' || e.kind === 'ram' ? 0.9 : 1.25), hx = x - dx * 0.22, hz = z - dz * 0.22;
    for (let i = 0; i < 50 * big; i++) { const a = (Math.random() - 0.5) * 7, b = Math.random() * 6 - 1.5, s = 3 + Math.random() * 9 * big; snow.add(hx, h, hz, r.vx * 0.8 + dx * s - dz * a, b, -r.vs * 0.8 + dz * s + dx * a, white, 0.3 + Math.random() * 0.5, Math.random() < 0.7 ? 0.015 + Math.random() * 0.03 : 0.12 + Math.random() * 0.16); }
    crumbs.burst(hx, h, hz, 10 * big, 3.5, 0.035, chunk, { dir: [r.vx * 0.8 + dx * 4, 1, -r.vs * 0.8 + dz * 4] }); if (e.kind === 'sweep') crumbs.burst(x, y + 0.1, z, 26, 5, 0.06, chunk, { dir: [r.vx * 0.7, 2, -r.vs * 0.7] });
    spark.burst(hx, h, hz, 10 * big, 7, fire, 0.25, 0.07); if (mine) { shake = Math.max(shake, 0.28 + 0.3 * big); slow = 0.035 + 0.055 * big; punch = 0.6 * big; } if (r === me) hurt = 0.5 + 0.4 * big;
  }
  if (e.type === 'impact') {
    const k = clamp(e.v / 20, 0.12, 1.2), n = Math.hypot(r.x - e.o.x, r.s - e.o.s) || 1, nx = (r.x - e.o.x) / n, nz = -(r.s - e.o.s) / n, X = e.x, Y = e.y, Z = -e.s, dir = [nx * 3 + r.vx * 0.25, 1.5, nz * 3 - r.vs * 0.25];
    if (e.tree) {
      // Kora i drzazgi z pnia, potem śnieg spada z całej korony.
      shakeTree(e.o, Math.min(1, k * 1.1)); crumbs.burst(X, Y, Z, 30 * k, 5, 0.045, bark, { dir, long: 2.2 }); crumbs.burst(X, Y, Z, 14 * k, 6, 0.032, wood, { dir, long: 3.2 }); for (let i = 0; i < 60 * k; i++) snow.add(X, Y + Math.random() * 2, Z, dir[0] + (Math.random() - 0.5) * 7, Math.random() * 4, dir[2] + (Math.random() - 0.5) * 7, needle, 0.7 + Math.random(), 0.02 + Math.random() * 0.02);
      dumps.push({ o: e.o, t: 0, k, y: world.track.terrain(e.o.x, e.o.s) });
    } else { crumbs.burst(X, Y, Z, 26 * k, 7, 0.055, stone, { dir, up: 0.9 }); crumbs.burst(X, Y + 0.2, Z, 46 * k, 5.5, 0.09, chunk, { dir, spread: 0.4 }); spark.burst(X, Y, Z, 16 * k, 8, fire, 0.3, 0.05); snow.burst(X, Y + 0.2, Z, 70 * k, 7, white, 0.9, 0.4, 0.5); }
    snow.burst(X, Y, Z, 40 * k, 5, white, 0.7, 0.3, 0.4); if (r === me) { shake = Math.max(shake, 0.9 * k); slow = Math.max(slow, 0.16 * k); hurt = Math.max(hurt, k * 0.6); punch = k; }
  }
  if (e.type === 'crash') { if (r === me) { shake = Math.max(shake, 0.45); hurt = Math.max(hurt, 0.5); slow = Math.max(slow, 0.14); } if (e.by && e.by !== r) feed(`${e.by.char.name} nokautuje: ${r.char.name}`); }
  // Każde uderzenie ciała o śnieg albo przeszkodę wzbija śnieg dokładnie w miejscu styku.
  if (e.type === 'thud') { const k = clamp(e.v / 14, 0.15, 1); snow.burst(e.x, e.y, -e.s, 8 + 26 * k, 3 + 6 * k, white, 0.5 + 0.5 * k, 0.14 + 0.2 * k, 0.45); snow.burst(e.x, e.y, -e.s, 20 + 50 * k, 4 + 7 * k, white, 0.6 + 0.4 * k, 0.03, 0.55); crumbs.burst(e.x, e.y, -e.s, 6 + 26 * k, 2.5 + 3.5 * k, 0.03 + 0.035 * k, chunk, { dir: [r.vx * 0.5, 0.5, -r.vs * 0.5], spread: 0.25 }); if (r === me) { shake = Math.max(shake, 0.75 * k); hurt = Math.max(hurt, k * 0.35); } }
  if (e.type === 'clash') { const q = e.by, k = clamp(e.v / 12, 0, 1); snow.burst((r.x + q.x) / 2, y + 0.2, -(r.s + q.s) / 2, 10 + 40 * k, 3 + 5 * k, white, 0.8, 0.3); if (mine) shake = Math.max(shake, 0.15 + 0.5 * k); }
  if (e.type === 'boom') { spark.burst(x, y, z, 90, 15, fire, 0.8, 0.3); snow.burst(x, y, z, 50, 9, white, 1.2, 0.5); wave(x, y, z, 0xffa040, 8); shake = Math.max(shake, clamp(1.2 - Math.hypot(e.x - me.x, e.s - me.s) / 40, 0, 0.7)); }
  if (e.type === 'item' && e.kind === 'emp') { wave(x, y + 0.6, z, r.char.c1, 17); wave(x, y + 1, z, r.char.c2, 13); }
  if (e.type === 'pickup') spark.burst(x, y + 1, z, 24, 6, cols[r.char.id], 0.5, 0.12);
  if (e.type === 'pad' || e.type === 'ring') spark.burst(x, y + 0.6, z, 34, 8, cols[r.char.id], 0.6, 0.12);
  if (e.type === 'burn') { spark.burst(x, y + 0.3, z, 40, 6, fire, 0.7, 0.2); if (r === me) { hurt = 0.8; shake = 0.2; } }
  if (e.type === 'buried') { snow.burst(x, y + 1, z, 220, 16, white, 2, 1.1, 0.6); feed(`Lawina porywa: ${r.char.name}`); }
  if (e.type === 'bump' && r === me) shake = 0.25;
  if (e.type === 'trick' && r === me) { $('#trick strong').textContent = e.name; $('#trick span').textContent = `+${e.pts}${r.combo > 1.5 ? `  seria ×${(r.combo - 0.5).toFixed(1)}` : ''}`; replay($('#trick')); }
  if (e.type === 'finish' && r === me) { const k = 'srBest_' + world.track.def.id, b = +localStorage[k]; race.best = !b || r.time < b; if (race.best && !r.auto) localStorage[k] = r.time; }
}

const avaNear = () => (race?.ava && !me.done ? clamp(1 - (me.s - race.ava.s) / 90, 0, 1) : 0);
function drawFx(dt) {
  for (const a of cast) {
    const r = a.r, v = Math.hypot(r.vx, r.vs), n = a.up, far = Math.abs(r.s - me.s) > 110, side = new V(Math.cos(r.a), 0, Math.sin(r.a)), on = r.state === 'ride';
    side.addScaledVector(n, -side.dot(n)).normalize(); const p = new V(r.x, r.y, -r.s);
    const moved = a.last ? a.last.distanceTo(p) : 0; if (moved > 12) a.ribbons.forEach((q) => q.clear()); a.last = p.clone();
    a.ribbons[0].push(p.clone().addScaledVector(n, 0.045), side, on && v > 1 ? 0.5 : 0);
    a.ribbons[1].push(p.clone().addScaledVector(n, 0.5).add(new V(-Math.sin(r.a), 0, Math.cos(r.a)).multiplyScalar(0.5)), new V(0, 1, 0), r.boosting ? 0.28 : 0); a.ribbons[1].m.visible = r.boosting || a.ribbons[1].pts.some((q) => q.a > 0);
    if (far) continue;
    if (r.state === 'ride' && v > 5) {
      // Pióropusz śniegu spod krawędzi, po zewnętrznej stronie skrętu.
      const carve = Math.abs(r.lean) + (r.in.brake ? 1.3 : 0) + Math.min(1, (r.slip || 0) / 6), rate = (0.4 + carve * 3.2) * Math.min(1, v / 20) * (dt * 60), k = -Math.sign(r.lean || Math.random() - 0.5), c = Math.sin(r.a), q = Math.cos(r.a);
      for (let i = Math.random() < rate % 1 ? Math.ceil(rate) : Math.floor(rate); i > 0; i--) {
        const t = Math.random() * 1.3 - 0.8, sp = (1.5 + Math.random() * 5) * carve, X = r.x + c * t + side.x * k * 0.12, Z = -r.s - q * t + side.z * k * 0.12, put = (f, u, size) => snow.add(X, r.y + 0.05, Z, r.vx * f + side.x * k * sp * u, 0.6 + Math.random() * 3.6 * carve * u, -r.vs * f + side.z * k * sp * u, white, 0.45 + Math.random() * 0.6, size);
        for (let j = 0; j < 2; j++) put(0.4 + Math.random() * 0.2, 0.5 + Math.random() * 0.6, 0.12 + 0.2 * carve * Math.random()); for (let j = 0; j < 3; j++) put(0.4 + Math.random() * 0.25, 0.7 + Math.random() * 0.7, 0.012 + Math.random() * 0.028);
        // Okruchy spod krawędzi staczają się po stoku.
        if (Math.random() < 0.1 + 0.16 * carve) crumbs.add(X, r.y + 0.06, Z, r.vx * 0.5 + side.x * k * sp * 0.75, 0.8 + Math.random() * 2.6 * carve, -r.vs * 0.5 + side.z * k * sp * 0.75, 0.01 + 0.03 * Math.random() ** 2.5 * (1 + carve * 0.5), 1.2 + Math.random() * 1.4, chunk);
      }
    }
    // Sunące ciało orze śnieg tymi częściami, które go dotykają.
    if (r.doll && v > 3) r.doll.p.forEach((q, i) => { if (r.doll.on[i] === 1 && Math.random() < v * 0.009 * dt * 60) snow.add(q[0], q[1], q[2], r.vx * 0.5 + (Math.random() - 0.5) * v * 0.25, 1 + Math.random() * v * 0.16, -r.vs * 0.5 + (Math.random() - 0.5) * v * 0.25, white, 0.35 + Math.random() * 0.5, Math.random() < 0.65 ? 0.015 + Math.random() * 0.03 : 0.1 + Math.random() * 0.17); if (r.doll.on[i] === 1 && Math.random() < v * 0.0035 * dt * 60) crumbs.add(q[0], q[1] + 0.05, q[2], r.vx * 0.6 + (Math.random() - 0.5) * 4, 1 + Math.random() * 2.5, -r.vs * 0.6 + (Math.random() - 0.5) * 4, 0.02 + Math.random() ** 2 * 0.07, 1.6 + Math.random(), chunk); });
    if (r.state === 'rail') for (let i = 0; i < 3; i++) spark.add(r.x, r.y, -r.s, r.vx * 0.5 + (Math.random() - 0.5) * 7, 1 + Math.random() * 4, -r.vs * 0.5 + (Math.random() - 0.5) * 7, fire, 0.5, 0.07);
    if (r.boosting && Math.random() < 0.7) spark.add(r.x - Math.sin(r.a) * 0.4, r.y + 0.65, -r.s + Math.cos(r.a) * 0.4, r.vx * 0.62 + (Math.random() - 0.5) * 2, -1 - Math.random() * 2, -r.vs * 0.62 + (Math.random() - 0.5) * 2, cols[r.char.id], 0.28, 0.07);
    if (r.shield > 0 && !a.bubble) { a.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 3).translate(0, 0.85, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: cols[r.char.id] }, uTime: time }, vertexShader: 'varying vec3 n, e, p; void main(){ p = position; vec4 q = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -q.xyz; gl_Position = projectionMatrix * q; }', fragmentShader: 'uniform vec3 c; uniform float uTime; varying vec3 n, e, p; void main(){ float f = pow(1. - abs(dot(normalize(n), normalize(e))), 2.5); float s = smoothstep(.9, 1., sin(p.y * 14. - uTime * 6.)); gl_FragColor = vec4(c * (f * 1.2 + s * .12), 1.); }' })); a.root.add(a.bubble); }
    if (a.bubble) a.bubble.visible = r.shield > 0;
  }
  if (race.ava && race.count <= 0 && me.s - race.ava.s < 130) {
    // Kłęby śniegu na czole lawiny; im bliżej, tym mocniej trzęsie.
    const T = world.track, near = avaNear();
    for (let i = 0; i < 9; i++) { const s = race.ava.s - Math.random() * 14, x = T.cx(s) + (Math.random() - 0.5) * (T.width(s) + 12) * 2; snow.add(x, T.terrain(x, s) + Math.random() * 5, -s, (Math.random() - 0.5) * 9, 3 + Math.random() * 9, -30 - Math.random() * 16, white, 1.1 + Math.random(), 1.3 + Math.random() * 1.6); }
    // Gdy lawina jest tuż za plecami, jej pył wyprzedza gracza po bokach.
    if (near > 0.45) for (let i = 0; i < near * 7; i++) { const k = Math.random() < 0.5 ? -1 : 1, s = me.s - 6 + Math.random() * 16, x = me.x + k * (3.5 + Math.random() * 11 + (1 - near) * 6); snow.add(x, T.terrain(x, s) + Math.random() * 2.5, -s, me.vx - k * 3, 2 + Math.random() * 5, -me.vs * 1.35, white, 0.8 + Math.random() * 0.7, 0.7 + Math.random() * 1.1); }
    shake = Math.max(shake, near * 0.22);
  }
  // Śnieg z trąconego drzewa: najpierw ciężkie czapy, potem długo sypie się pył.
  for (let i = dumps.length - 1; i >= 0; i--) {
    const d = dumps[i], f = Math.exp(-d.t * 1.9) * d.k * dt * 60, H = d.o.h || 9; d.t += dt; if (d.t > 2.6) { dumps.splice(i, 1); continue; }
    for (let j = Math.floor(f * 9 + Math.random()); j > 0; j--) { const u = 0.15 + Math.random() * 0.7, R = H * 0.24 * (1 - u) + 0.2, a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * R, X = d.o.x + Math.cos(a) * q, Y = d.y + u * H * Math.exp(-d.t * 0.2), Z = -d.o.s + Math.sin(a) * q; snow.add(X, Y, Z, (Math.random() - 0.5) * 1.5, -1.5 - Math.random() * 3, (Math.random() - 0.5) * 1.5, white, 0.9 + Math.random() * 0.9, Math.random() < 0.6 ? 0.02 + Math.random() * 0.03 : 0.3 + Math.random() * 0.5); if (Math.random() < 0.34) crumbs.add(X, Y, Z, (Math.random() - 0.5) * 1.4, -1 - Math.random() * 2, (Math.random() - 0.5) * 1.4, 0.03 + Math.random() ** 2 * 0.13, 2.4 + Math.random(), chunk); }
  }
  while (shotMeshes.length < race.shots.length) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), new THREE.MeshBasicMaterial()); scene.add(m); shotMeshes.push(m); }
  shotMeshes.forEach((m, i) => { const s = race.shots[i]; m.visible = !!s; if (!s) return; m.position.set(s.x, s.y + (s.kind === 'mine' ? 0.25 : 0), -s.s); m.material.color.set(s.kind === 'mine' ? 0xff2a1a : 0xffb347).multiplyScalar(s.kind === 'mine' ? 1.5 + Math.sin(time.value * 14) : 3); if (s.kind === 'rocket') for (let j = 0; j < 3; j++) spark.add(s.x, s.y, -s.s, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, fire, 0.5, 0.26); });
  for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.t += dt * 2.4; w.m.scale.setScalar(0.2 + w.size * (1 - (1 - w.t) ** 3)); w.m.material.opacity = 1 - w.t; if (w.t >= 1) { scene.remove(w.m); w.m.geometry.dispose(); waves.splice(i, 1); } }
}

function camera(dt) {
  const r = me, T = world.track, look = (me.lookF = (me.lookF ?? 5) + ((me.doll ? 1.2 : 5) - (me.lookF ?? 5)) * Math.min(1, dt * 4)), v = Math.hypot(r.vx, r.vs), travel = v > 3 ? Math.atan2(r.vx, r.vs) : r.a, air = r.state === 'air', p = new V(r.x, r.y, -r.s);
  if (!r.doll || v > 6) camDir += (travel * 0.85 + r.a * (air ? 0 : 0.15) + (air ? travel * 0.15 : 0) - camDir) * (1 - Math.exp(-dt * 5));
  const orbit = endT > 0 ? Math.min(2.6, endT * 0.5) : 0, a = camDir + orbit, dist = 3.35 + v * 0.018 + (r.fallCam = (r.fallCam || 0) + ((r.doll ? -0.5 : air ? 1.1 : 0) - (r.fallCam || 0)) * Math.min(1, dt * (r.doll || !air ? 4 : 60))), want = new V(r.x - Math.sin(a) * dist, 0, -r.s + Math.cos(a) * dist);
  const gy = T.terrain(want.x, -want.z); want.y = Math.max(r.y + (orbit ? 1.6 : 1.72 + (air ? 0.5 : 0)) + Math.max(0, gy - r.y) * 0.25, gy + 1.15);
  const k = 1 - Math.exp(-dt * 16), ky = 1 - Math.exp(-dt * 8), rel = v * dt; camPos.x += r.vx * dt; camPos.z -= r.vs * dt; camPos.y += (r.state === 'ride' ? r.vy : r.vy) * dt;
  camPos.x += (want.x - camPos.x) * k; camPos.z += (want.z - camPos.z) * k; camPos.y += (want.y - camPos.y) * ky; camPos.y = Math.max(camPos.y, T.terrain(camPos.x, -camPos.z) + 0.8);
  const roof = T.roof(camPos.x, -camPos.z); if (roof < Infinity) camPos.y = Math.min(camPos.y, Math.max(roof - 2.2, T.terrain(camPos.x, -camPos.z) + 0.8));
  cam.position.copy(camPos); const tgt = p.clone().add(new V(Math.sin(a) * look * (orbit ? 0 : 1), (orbit ? 1 : 0.55), -Math.cos(a) * look * (orbit ? 0 : 1))); cam.lookAt(tgt);
  cam.rotateZ(-r.lean * 0.045 * (air ? 0.3 : 1)); shake *= Math.exp(-dt * 6); const q = time.value * 50; cam.position.x += Math.sin(q * 1.3) * shake * 0.25; cam.position.y += Math.sin(q * 1.9) * shake * 0.25;
  punch *= Math.exp(-dt * 9); const fov = (r.doll ? 50 : 56) + clamp(v - 18, 0, 34) * 0.55 + (r.boosting ? 4 : 0) - punch * 9; cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
  lens.uniforms.k.value += (clamp((v - 26) / 26, 0, 1) * 0.26 + (r.boosting ? 0.24 : 0) - lens.uniforms.k.value) * Math.min(1, dt * 6);
}

const sunAt = new V();
// Cel ataku: znacznik nad najbliższym rywalem, pełny, gdy da się już do niego doskoczyć.
function aim() {
  const el = $('#aim'), q = !me.done && me.state !== 'crash' && race.count <= 0 ? target(race, me, 11) : null; el.classList.toggle('on', !!q); if (!q) return;
  const p = new V(q.x, q.y + 1.9, -q.s).project(cam), near = Math.hypot(q.x - me.x, (q.s - me.s) * 0.8) < 4.5; el.classList.toggle('on', p.z < 1); el.classList.toggle('near', near);
  el.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px,${((1 - p.y) / 2) * innerHeight}px)`; el.firstElementChild.firstElementChild.style.transform = `scaleX(${q.hp / 100})`;
}
let hudT = 0;
function hud(dt) {
  aim();
  $('#speed').textContent = Math.round(Math.hypot(me.vx, me.vs) * 3.6); $('#clock').textContent = fmt(me.done ? me.time : race.time);
  $('#hp').style.transform = `scaleX(${me.hp / 100})`; $('#hp').parentNode.classList.toggle('low', me.hp < 35); $('#bo').style.transform = `scaleX(${me.boost / 100})`;
  if ((hudT -= dt) > 0) return; hudT = 0.12;
  $('#place b').textContent = me.place; $('#score').textContent = `${me.score} pkt`; $('#item').classList.toggle('on', !!me.item); if (me.item) $('#item span').textContent = ITEM[me.item];
  const rocket = race.shots.some((s) => s.kind === 'rocket' && s.by !== me && s.s < me.s && me.s - s.s < 60), ava = avaNear() > 0.15;
  $('#warn').textContent = rocket ? 'Rakieta!' : `Lawina! ${race.ava ? Math.max(0, me.s - race.ava.s).toFixed(0) : ''} m`; $('#warn').classList.toggle('on', rocket || ava);
  for (const r of race.riders) { r.dot.style.left = clamp(r.s / world.track.L, 0, 1) * 100 + '%'; const d = r.s - me.s, t = r === me ? `${r.place}. ${r.char.name}` : `${r.place}. ${r.char.name}  ${r.done ? fmt(r.time) : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(0) + ' m'}`; if (r.li.textContent !== t) r.li.textContent = t; }
  const o = [...race.riders].sort((a, b) => a.place - b.place); if (o.some((r, i) => $('#board').children[i] !== r.li)) $('#board').append(...o.map((r) => r.li));
}
function finish() {
  race.ended = true; sound.playing = false; while (!race.over && race.time < 400) step(race); race.events.length = 0;
  $('#rtitle').textContent = me.place === 1 ? 'Zwycięstwo!' : `${me.place}. miejsce`; $('#rsub').textContent = `${world.track.def.name}, czas ${fmt(me.time)}${race.best ? ', nowy rekord trasy!' : ''}`;
  $('#rows').replaceChildren(...[...race.riders].sort((a, b) => a.place - b.place).map((r) => { const t = document.createElement('tr'); if (r === me) t.className = 'me'; for (const c of [r.place, r.char.name, fmt(r.time), r.score, r.kos]) t.insertCell().textContent = c; return t; }));
  mode('result'); $('#again').focus();
}

// ——— Pętla ———
let last = performance.now(), slowF = 0, fastF = 0, fastF0 = 0, maxScale = scale; const stat = (window.__sr = { fps: 0 });
function frame(now) {
  requestAnimationFrame(frame); const real = (now - last) / 1000, dt = Math.min(real, 0.05); last = now; if (!world) return;
  if (document.body.className === 'loading') return;
  if (!paused) time.value += dt; stat.fps += (1 / Math.max(real, 0.001) - stat.fps) * 0.05;
  // Rozdzielczość dopasowuje się do wydajności komputera.
  // Liczymy dopiero od 2. sekundy jazdy, bo na starcie przycina kompilacja shaderów.
  if (race && !paused && race.time > 2 && real < 0.2) {
    slowF = real > 0.0215 ? slowF + 1 : Math.max(0, slowF - 1); fastF = real < 0.0215 ? fastF + 1 : Math.max(0, fastF - 20);
    if (slowF > 45 && scale > 0.6) { maxScale = fastF0 && now - fastF0 < 15000 ? scale * 0.85 : maxScale; scale = Math.max(0.6, scale * 0.85); slowF = fastF = 0; resize(); }
    else if (fastF > 500 && scale < maxScale) { scale = Math.min(maxScale, scale / 0.85); slowF = fastF = 0; fastF0 = now; resize(); }
  }
  if (race && ready) {
    if (!paused) {
      slow = Math.max(0, slow - dt); acc += dt * (slow > 0 ? 0.15 : 1); if (!me.auto) readInput(me);
      while (acc >= DT) { acc -= DT; if (!race.ended) step(race); for (const e of race.events.splice(0)) onEvent(e); }
      // Kamera i postacie rysują stan wyprzedzony o resztę kroku, dzięki czemu ruch jest płynny.
      const save = race.ended ? [] : race.riders.map((r) => [r.x, r.y, r.s]); if (!race.ended && race.count <= 0) for (const r of race.riders) { r.x += r.vx * acc; r.y += r.vy * acc; r.s += r.vs * acc; }
      for (const a of cast) { const d = a.r.s - me.s; a.root.visible = d > -14 && d < 260; if (a.root.visible) a.update(a.r, normal(a.r), dt); }
      camera(dt); drawFx(dt); race.riders.forEach((r, i) => save[i] && ([r.x, r.y, r.s] = save[i])); hud(dt); sound.drive(race.ended ? null : me, race.ended ? 0 : avaNear()); hurt *= Math.exp(-dt * 3); lens.uniforms.hurt.value = Math.max(hurt, me.hp < 35 && !me.done ? 0.2 : 0);
      if (me.done && !race.ended && (endT += dt) > 3.4) finish();
    }
    world.update(cam, new V(me.x, me.y, -me.s), race.time);
  } else if (shown) {
    const T = world.track, s = 34, x = T.cx(s), p = new V(x, T.ground(x, s), -s), t = time.value * 0.25; shown.show(p, 0.35 + Math.sin(t) * 0.35 + Math.PI * -0.5 - 0.3, dt);
    cam.position.set(x - 0.25, p.y + 1.25, -s + 3.9); cam.lookAt(x - 0.25, p.y + 0.98, -s); cam.fov = 40; cam.updateProjectionMatrix(); lens.uniforms.k.value = lens.uniforms.hurt.value = 0; world.update(cam, p, 0);
  }
  if (rays.enabled) { const s = rays.uniforms, d = sunAt.copy(world.sunSeen), f = cam.getWorldDirection(new V()).dot(d); s.sun.value.copy(d).multiplyScalar(4000).add(cam.position).project(cam).multiplyScalar(0.5).addScalar(0.5); s.asp.value = cam.aspect; s.k.value = world.sky.ray * clamp((f - 0.1) * 2.5, 0, 1) * (world.track.inCave(-cam.position.z) ? 0 : 1); }
  if (!paused) crumbs.step(dt, world.track);
  flakes.uniforms.uC.value.copy(cam.position); snow.flush(); spark.flush(); composer.render(dt);
}

(async () => {
  resize(); await Promise.all(['500 20px', 'italic 700 20px', 'italic 800 20px'].map((f) => document.fonts.load(`${f} "Barlow Condensed"`, 'Aż')));
  load('Pada śnieg', 0.25); await setWorld(pick.track); load('Zapinamy wiązania', 0.75); await showChar(); load('Gotowe', 1); trackButtons(); mode('menu'); $('#go').focus(); requestAnimationFrame(frame);
  Object.defineProperties(stat, Object.getOwnPropertyDescriptors({ get race() { return race; }, get me() { return me; }, startRace, pick, step: (n) => { while (n--) step(race); race.events.length = 0; }, renderer, cam, get scale() { return scale; } }));
  if (url.has('demo')) startRace();
})().catch((e) => { console.error(e); $('#loadmsg').textContent = 'Nie udało się wczytać gry: ' + e.message; });
