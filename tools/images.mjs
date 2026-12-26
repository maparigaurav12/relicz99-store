// Makes web-sized copies of every product photo listed in data/products.json.
// Originals are never changed. Photos are never enlarged past their real size.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const OUT = 'assets/products/', MANIFEST = 'data/images.json', WIDTHS = [400, 800, 1200, 1600, 2000];
// Bump this whenever the sizes, quality or studio layout below change, so every copy is made again.
const PIPELINE = 'hq-1';
// High quality for Retina screens: 92 up to 800px wide, 90 above, with clean transparent edges.
const webp = w => ({ quality: w > 800 ? 90 : 92, alphaQuality: 95, smartSubsample: true, effort: 5 });
const CUT_DIR = 'jersey imags/cutouts/';
const products = JSON.parse(fs.readFileSync('data/products.json'));
const store = JSON.parse(fs.readFileSync('data/store.json'));
const old = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST)) : {};
const manifest = {};
fs.mkdirSync(OUT, { recursive: true });

// Cut-out jerseys (transparent background) go onto one 4:5 canvas at one scale with one soft shadow, so every photo sits
// the same way on any page colour. A photo cropped by its own frame (a model shot) fills the canvas instead.
async function studio(file, base, hash) {
  const { width: W, height: H } = await sharp(file).metadata();
  const alpha = await sharp(file).extractChannel(3).raw().toBuffer();
  let l = W, r = 0, t = H, b = 0, edge = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha[y * W + x] > 24) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); if (x === W - 1) edge++; }
  const bleed = edge > H * .2;
  let canvas, width, height;
  if (bleed) {
    width = Math.min(W, Math.floor(H * .8)); height = Math.round(width * 1.25);
    canvas = sharp(file).resize(width, height, { fit: 'cover' });
  } else {
    const w = r - l + 1, h = b - t + 1;
    width = Math.ceil(Math.max(w / .92, h / .92 / 1.25)); // the shirt fills 92% of the canvas; 94% starts clipping the soft shadow
    height = Math.round(width * 1.25);
    const shirt = await sharp(file).extract({ left: l, top: t, width: w, height: h }).png().toBuffer();
    const left = Math.round((width - w) / 2), top = Math.round((height - h) / 2);
    const mask = await sharp({ create: { width, height, channels: 4, background: '#0000' } }).composite([{ input: shirt, left, top: Math.min(top + Math.round(width * .018), height - h) }]).png().toBuffer();
    const soft = await sharp(mask).extractChannel(3).blur(width * .016).linear(.34, 0).toColourspace('b-w').raw().toBuffer();
    const shadow = await sharp({ create: { width, height, channels: 3, background: '#1a1712' } }).joinChannel(soft, { raw: { width, height, channels: 1 } }).png().toBuffer();
    canvas = sharp(shadow).composite([{ input: shirt, left, top }]);
  }
  const full = await canvas.png().toBuffer(), top = Math.min(width, 2400), widths = [400, 600, 800, 1200, 1600, 2000].filter(w => w < top);
  widths.push(top); // always the full studio size, so high-res cut-outs are never capped
  for (const w of widths) await sharp(full).resize({ width: w }).webp(webp(w)).toFile(base + '-' + w + '.webp');
  return { hash, base, width, height, widths, ...(bleed && { bleed }) };
}

for (const p of products) {
  for (const [i, src] of (p.images || []).entries()) {
    if (!fs.existsSync(src)) { console.warn('Missing photo:', src, '(' + p.name + ')'); continue; }
    const hash = crypto.createHash('md5').update(PIPELINE).update(fs.readFileSync(src)).digest('hex');
    const base = OUT + p.slug + (i ? '-' + (i + 1) : '');
    const cutFile = CUT_DIR + p.slug + (i ? '-' + (i + 1) : '') + '.webp';
    const cutHash = fs.existsSync(cutFile) ? crypto.createHash('md5').update(PIPELINE).update(fs.readFileSync(cutFile)).digest('hex') : undefined;
    if (old[src]?.hash === hash && old[src].cut?.hash === cutHash && (old[src].cut?.widths || []).every(w => fs.existsSync(old[src].cut.base + '-' + w + '.webp')) && old[src].base === base && old[src].widths.every(w => fs.existsSync(base + '-' + w + '.webp'))) { manifest[src] = old[src]; continue; }
    const { width, height } = await sharp(src).metadata();
    const widths = WIDTHS.filter(w => w < width);
    if (widths.length < WIDTHS.length) widths.push(width);
    for (const w of widths) await sharp(src).resize({ width: w }).webp(webp(w)).toFile(base + '-' + w + '.webp');
    const cut = cutHash && await studio(cutFile, base + '-studio', cutHash);
    if (!i) await sharp(cut ? base + '-studio-' + cut.widths.at(-1) + '.webp' : src).resize({ width: 1000, withoutEnlargement: true }).flatten({ background: '#dad6cd' }).jpeg({ quality: 82, mozjpeg: true }).toFile(base + '-share.jpg');
    manifest[src] = { hash, base, width, height, widths, ...(cut && { cut }) };
    console.log('Built', base, widths.join(' '));
  }
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');

// Link preview image for the home and category pages: the middle three hero jerseys on black.
const heroes = store.hero.slice(1, 4).map(id => manifest[products.find(p => p.id === id)?.images?.[0]]?.cut).filter(Boolean);
if (heroes.length) {
  const tiles = await Promise.all(heroes.map(async (c, i) => ({ input: await sharp(c.base + '-' + c.widths.at(-1) + '.webp').resize({ height: 620 }).toBuffer(), left: 600 + Math.round((i - (heroes.length - 1) / 2) * 370) - 248, top: 5 })));
  await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#100f0d' } }).composite(tiles).jpeg({ quality: 82, mozjpeg: true }).toFile('assets/share.jpg');
}
await sharp('assets/icon.svg').resize(180, 180).png().toFile('assets/icon-180.png');

// Remove copies that no product uses any more, such as sizes dropped by an earlier pipeline.
const keep = new Set(['share.jpg']);
for (const m of Object.values(manifest)) for (const v of [m, m.cut].filter(Boolean)) for (const w of v.widths) keep.add(path.basename(v.base) + '-' + w + '.webp');
for (const m of Object.values(manifest)) keep.add(path.basename(m.base) + '-share.jpg');
for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) { fs.unlinkSync(OUT + f); console.log('Removed unused', OUT + f); }
