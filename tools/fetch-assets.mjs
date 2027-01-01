// Pobiera i kompresuje zasoby CC0 do assets/. Uruchom: npm i --no-save sharp @gltf-transform/core @gltf-transform/functions meshoptimizer && node tools/fetch-assets.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { weld, simplify, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const OUT = path.resolve(import.meta.dirname, '../assets');
const PH = 'https://api.polyhaven.com/files/';
const VRM = 'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/';
const HDRIS = { day: 'kloofendal_48d_partly_cloudy_puresky', sunset: 'industrial_sunset_02_puresky', night: 'kloppenheim_02_puresky', dusk: 'qwantani_dusk_2_puresky', storm: 'snow_field_2_puresky' };
const TEXTURES = { snow: 'snow_02', rock: 'rock_face_03' };
const MODELS = ['namaqualand_boulder_02', 'namaqualand_boulder_04', 'rock_07', 'rock_face_02'];
const AVATARS = ['Vita', 'Vivi', 'Victoria_Rubin', 'Sendagaya_Shino', 'Sendagaya_Shibu', 'Darkness_Shibu', 'Sakurada_Fumiriya', 'HairSample_Male'];

const get = async (url) => {
  const r = await fetch(url, { headers: { 'User-Agent': 'game-asset-fetch' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
};
const info = async (id) => JSON.parse(await get(PH + id));
const save = async (rel, buf) => {
  const f = path.join(OUT, rel);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, buf);
  console.log(rel, (buf.length / 1e6).toFixed(2) + ' MB');
};
const jpg = (b, size, q = 84) => sharp(b).resize(size, size, { withoutEnlargement: true }).jpeg({ quality: q }).toBuffer();

async function hdri([name, id]) {
  await save(`hdri/${name}.hdr`, await get((await info(id)).hdri['2k'].hdr.url));
}
async function texture([name, id]) {
  const j = await info(id);
  await Promise.all([['diff', 'Diffuse'], ['nor', 'nor_gl']].map(async ([s, k]) =>
    save(`tex/${name}_${s}.jpg`, await jpg(await get(j[k]['2k'].jpg.url), 2048))));
}
// Grudki śniegu: z tekstury z ziemią bierzemy tylko wypukłości.
async function lumps() { await save('tex/lumps_nor.jpg', await jpg(await get((await info('snow_03')).nor_gl['1k'].jpg.url), 1024)); }
// Wysokości tkanin w jednym obrazie: R = nylon, G = dzianina, B = polar.
async function cloth() {
  const h = await Promise.all(['terlenka', 'knitted_fleece', 'polar_fleece'].map(async (id) =>
    sharp(await get((await info(id)).Displacement['1k'].jpg.url)).resize(512, 512).extractChannel(0).normalise().raw().toBuffer()));
  const px = Buffer.alloc(512 * 512 * 3); for (let i = 0; i < 512 * 512; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = h[c][i];
  await save('tex/cloth.jpg', await sharp(px, { raw: { width: 512, height: 512, channels: 3 } }).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer());
}
// Skały mają do 98 tys. trójkątów; zostawiamy ok. 2 tys., detal niesie mapa normalnych.
async function model(id) {
  const g = (await info(id)).gltf['1k'].gltf;
  const resources = Object.fromEntries(await Promise.all(Object.entries(g.include).map(async ([rel, f]) => [rel, new Uint8Array(await get(f.url))])));
  const doc = await new NodeIO().readJSON({ json: JSON.parse(await get(g.url)), resources });
  const tris = doc.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3;
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 2000 / tris, error: 0.05 }), prune());
  await save(`models/${id}.glb`, Buffer.from(await new NodeIO().writeBinary(doc)));
}
// Jodła: pełny model ma setki MB, więc bierzemy tylko fotograficzne tekstury igieł i kory.
async function fir() {
  const j = await info('fir_sapling_medium');
  const [diff, alpha, bark] = await Promise.all([j.twigs_diff, j.twigs_alpha, j.branches_diff].map((m) => get(m['2k'].jpg.url)));
  const crop = { left: 600, top: 790, width: 730, height: 810 }; // największa gałązka w atlasie
  const mask = await sharp(alpha).extract(crop).resize(512, 512, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
  await save('fir/twig.webp', await sharp(await sharp(diff).extract(crop).resize(512, 512, { fit: 'fill' }).removeAlpha().toBuffer())
    .joinChannel(mask, { raw: { width: 512, height: 512, channels: 1 } }).webp({ quality: 90, exact: true }).toBuffer());
  await save('fir/bark.jpg', await jpg(bark, 512));
}
// VRM = GLB. Zmniejszamy tekstury i wyrzucamy miniaturę; geometria i rig zostają bez zmian.
async function avatar(name) {
  const b = await get(VRM + name + '.vrm');
  const n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const meta = j.extensions.VRM.meta;
  if (meta.licenseName !== 'CC0') throw new Error(name + ': licencja ' + meta.licenseName);
  const byView = new Map(j.images.map((im) => [im.bufferView, im]));
  const chunks = []; let off = 0;
  for (const [i, v] of j.bufferViews.entries()) {
    let d = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
    const im = byView.get(i);
    if (im) {
      const size = /Thumbnail/.test(im.name) ? 128 : /nml|Body|Shoes/.test(im.name) ? 512 : 1024;
      d = await sharp(d).resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
      im.mimeType = 'image/webp';
    }
    v.byteOffset = off; v.byteLength = d.length;
    const pad = (4 - (d.length % 4)) % 4;
    chunks.push(d, Buffer.alloc(pad)); off += d.length + pad;
  }
  j.buffers = [{ byteLength: off }];
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(off); bh.write('BIN\0', 4);
  await save(`riders/${name}.vrm`, Buffer.concat([h, js, bh, ...chunks]));
}

await Promise.all([
  ...Object.entries(HDRIS).map(hdri), ...Object.entries(TEXTURES).map(texture),
  ...MODELS.map(model), lumps(), cloth(), fir(), ...AVATARS.map(avatar),
]);
