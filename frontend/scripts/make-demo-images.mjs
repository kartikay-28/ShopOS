import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, '..');
const demoJsonDir = resolve(frontendRoot, '../backend/src/main/resources/demo');
const outputBase = resolve(frontendRoot, 'public/demo');

const PALETTES = {
  grocery: {
    Staples: ['#e2f4e9', '#0b6b35'],
    Pulses: ['#fff0cc', '#7c4a00'],
    Oils: ['#fef3c7', '#92400e'],
    Beverages: ['#e0f2f6', '#0e5a6e'],
    Snacks: ['#fde7ea', '#b00020'],
    'Personal Care': ['#e6ecfd', '#1740b8'],
    Household: ['#f1f5f9', '#334155'],
  },
  apparel: {
    Women: ['#f9e8fb', '#86198f'],
    Men: ['#e6ecfd', '#1740b8'],
    Kids: ['#fff0cc', '#7c4a00'],
    Accessories: ['#e0f2f6', '#0e5a6e'],
  },
  electronics: {
    Phones: ['#e6ecfd', '#1740b8'],
    Audio: ['#f9e8fb', '#86198f'],
    'Chargers & Cables': ['#e0f2f6', '#0e5a6e'],
    Power: ['#fff0cc', '#7c4a00'],
    Appliances: ['#e2f4e9', '#0b6b35'],
    'Computer Accessories': ['#f1f5f9', '#0f1b2d'],
    Lighting: ['#fef3c7', '#92400e'],
  },
};

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function initials(name) {
  const words = name.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'SP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function escapeXml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function makeSvg(product, shopType) {
  const palette = PALETTES[shopType]?.[product.category] ?? ['#eef1f5', '#0f1b2d'];
  const [bg, fg] = palette;
  const abbr = initials(product.name);
  const label = escapeXml(product.category ?? shopType);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <rect width="400" height="400" rx="28" fill="${bg}"/>
  <circle cx="200" cy="182" r="96" fill="${fg}" fill-opacity="0.12"/>
  <text x="200" y="206" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="88" font-weight="700" fill="${fg}">${escapeXml(abbr)}</text>
  <text x="200" y="330" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="600" fill="${fg}" fill-opacity="0.88">${label}</text>
</svg>`;
}

async function run() {
  let count = 0;
  for (const shopType of ['grocery', 'apparel', 'electronics']) {
    const raw = await readFile(join(demoJsonDir, `${shopType}.json`), 'utf8');
    const products = JSON.parse(raw);
    const outDir = join(outputBase, shopType);
    await mkdir(outDir, { recursive: true });

    for (const product of products) {
      const fileName = `${slugify(product.name)}.webp`;
      const outPath = join(outDir, fileName);
      const svg = Buffer.from(makeSvg(product, shopType));
      await sharp(svg).webp({ quality: 80 }).toFile(outPath);
      count += 1;
    }
  }
  console.log(`Generated ${count} demo WebP images under public/demo/`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
