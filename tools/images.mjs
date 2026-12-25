// Makes web-sized copies of every product photo listed in data/products.json.
// Originals are never changed. Photos are never enlarged past their real size.
import fs from 'node:fs';
import crypto from 'node:crypto';
import sharp from 'sharp';

const OUT = 'assets/products/', MANIFEST = 'data/images.json', WIDTHS = [400, 800, 1200, 1600];
const products = JSON.parse(fs.readFileSync('data/products.json'));
const store = JSON.parse(fs.readFileSync('data/store.json'));
const old = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST)) : {};
const manifest = {};
fs.mkdirSync(OUT, { recursive: true });

for (const p of products) {
  for (const [i, src] of (p.images || []).entries()) {
    if (!fs.existsSync(src)) { console.warn('Missing photo:', src, '(' + p.name + ')'); continue; }
    const hash = crypto.createHash('md5').update(fs.readFileSync(src)).digest('hex');
    const base = OUT + p.slug + (i ? '-' + (i + 1) : '');
    if (old[src]?.hash === hash && old[src].base === base && old[src].widths.every(w => fs.existsSync(base + '-' + w + '.webp'))) { manifest[src] = old[src]; continue; }
    const { width, height } = await sharp(src).metadata();
    const widths = WIDTHS.filter(w => w < width);
    if (widths.length < WIDTHS.length) widths.push(width);
    for (const w of widths) await sharp(src).resize({ width: w }).webp({ quality: w > 800 ? 76 : 80 }).toFile(base + '-' + w + '.webp');
    if (!i) await sharp(src).resize({ width: Math.min(width, 1000) }).jpeg({ quality: 80, mozjpeg: true }).toFile(base + '-share.jpg');
    manifest[src] = { hash, base, width, height, widths };
    console.log('Built', base, widths.join(' '));
  }
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');

// Link preview image for the home and category pages: the hero line-up.
const heroes = store.hero.map(id => products.find(p => p.id === id)?.images?.[0]).filter(s => s && fs.existsSync(s));
if (heroes.length) {
  const w = Math.ceil(1200 / heroes.length);
  const tiles = await Promise.all(heroes.map(async (s, i) => ({ input: await sharp(s).resize(w, 630, { fit: 'cover' }).toBuffer(), left: i * w, top: 0 })));
  await sharp({ create: { width: w * heroes.length, height: 630, channels: 3, background: '#0d0e11' } }).composite(tiles).jpeg({ quality: 82, mozjpeg: true }).toFile('assets/share.jpg');
}
await sharp('assets/icon.svg').resize(180, 180).png().toFile('assets/icon-180.png');
