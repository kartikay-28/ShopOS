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
    Staples: ['#e6f5ec', '#0b6b35', '#bce4cb'],
    Pulses: ['#fff3d6', '#7c4a00', '#f7d992'],
    Oils: ['#fef3c7', '#92400e', '#f5c76b'],
    Beverages: ['#e0f2f6', '#0e5a6e', '#a7dce8'],
    Snacks: ['#fde8ec', '#b00020', '#f7b9c4'],
    'Personal Care': ['#e6ecfd', '#1740b8', '#b8cbff'],
    Household: ['#eaeef4', '#2c3e55', '#c3ccd9'],
  },
  apparel: {
    Women: ['#fae9fc', '#86198f', '#e9b8ee'],
    Men: ['#e6ecfd', '#1740b8', '#b8cbff'],
    Kids: ['#fff2d4', '#7c4a00', '#f5d288'],
    Accessories: ['#e0f2f6', '#0e5a6e', '#a7dce8'],
  },
  electronics: {
    Phones: ['#e6ecfd', '#1740b8', '#b8cbff'],
    Audio: ['#fae9fc', '#86198f', '#e9b8ee'],
    'Chargers & Cables': ['#e0f2f6', '#0e5a6e', '#a7dce8'],
    Power: ['#fff2d4', '#7c4a00', '#f5d288'],
    Appliances: ['#e6f5ec', '#0b6b35', '#bce4cb'],
    'Computer Accessories': ['#e9edf3', '#0f1b2d', '#c3ccd9'],
    Lighting: ['#fef3c7', '#92400e', '#f5c76b'],
  },
};

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function escapeXml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function illustrationFor(slug, fg, accent) {
  // Grocery
  if (slug.includes('atta') || slug.includes('rice') || slug.includes('sugar') || slug.includes('salt')) {
    return `
      <path d="M132 108 L268 108 L280 132 L266 286 Q264 300 250 300 L150 300 Q136 300 134 286 L120 132 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="134" y="138" width="132" height="106" rx="10" fill="${accent}" fill-opacity="0.55"/>
      <path d="M150 108 L160 88 L240 88 L250 108" fill="none" stroke="${fg}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="200" cy="191" r="28" fill="${fg}" fill-opacity="0.16"/>
      <path d="M188 196 Q200 166 212 196 Q200 212 188 196 Z" fill="${fg}"/>
      <line x1="158" y1="264" x2="242" y2="264" stroke="${fg}" stroke-width="5" stroke-linecap="round" stroke-opacity="0.45"/>
    `;
  }
  if (slug.includes('dal') || slug.includes('jaggery')) {
    return `
      <rect x="148" y="88" width="104" height="24" rx="8" fill="${fg}"/>
      <rect x="134" y="114" width="132" height="184" rx="28" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="146" y="156" width="108" height="118" rx="18" fill="${accent}" fill-opacity="0.65"/>
      <circle cx="176" cy="200" r="10" fill="${fg}" fill-opacity="0.65"/>
      <circle cx="204" cy="190" r="11" fill="${fg}" fill-opacity="0.8"/>
      <circle cx="226" cy="212" r="9" fill="${fg}" fill-opacity="0.55"/>
      <circle cx="184" cy="230" r="11" fill="${fg}" fill-opacity="0.75"/>
      <circle cx="212" cy="240" r="10" fill="${fg}" fill-opacity="0.65"/>
      <circle cx="196" cy="214" r="8" fill="${fg}"/>
    `;
  }
  if (slug.includes('oil')) {
    return `
      <rect x="180" y="76" width="40" height="22" rx="6" fill="${fg}"/>
      <path d="M182 98 L218 98 L228 134 Q256 148 256 178 L256 278 Q256 298 236 298 L164 298 Q144 298 144 278 L144 178 Q144 148 172 134 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="156" y="182" width="88" height="84" rx="10" fill="${accent}" fill-opacity="0.65"/>
      <path d="M200 198 Q222 226 200 248 Q178 226 200 198 Z" fill="${fg}"/>
    `;
  }
  if (slug.includes('tea')) {
    return `
      <rect x="134" y="114" width="132" height="176" rx="14" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="134" y="114" width="132" height="44" rx="10" fill="${fg}"/>
      <path d="M170 228 Q200 168 232 198 Q210 248 170 228 Z" fill="${fg}" fill-opacity="0.85"/>
      <line x1="176" y1="224" x2="216" y2="202" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
    `;
  }
  if (slug.includes('biscuit')) {
    return `
      <rect x="112" y="138" width="176" height="114" rx="18" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="128" y="154" width="144" height="82" rx="10" fill="${accent}" fill-opacity="0.55"/>
      <circle cx="176" cy="195" r="24" fill="${fg}" fill-opacity="0.18" stroke="${fg}" stroke-width="4"/>
      <circle cx="222" cy="195" r="24" fill="#ffffff" stroke="${fg}" stroke-width="4"/>
      <circle cx="222" cy="187" r="2.5" fill="${fg}"/>
      <circle cx="214" cy="199" r="2.5" fill="${fg}"/>
      <circle cx="230" cy="199" r="2.5" fill="${fg}"/>
    `;
  }
  if (slug.includes('soap')) {
    return `
      <rect x="124" y="148" width="152" height="104" rx="34" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="142" y="166" width="116" height="68" rx="22" fill="${accent}" fill-opacity="0.6"/>
      <circle cx="136" cy="126" r="14" fill="#ffffff" stroke="${fg}" stroke-width="4"/>
      <circle cx="164" cy="108" r="9" fill="#ffffff" stroke="${fg}" stroke-width="4"/>
      <circle cx="264" cy="124" r="11" fill="#ffffff" stroke="${fg}" stroke-width="4"/>
    `;
  }
  if (slug.includes('toothpaste')) {
    return `
      <path d="M126 172 L252 152 L252 248 L126 228 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="252" y="182" width="24" height="36" rx="5" fill="${fg}"/>
      <path d="M150 186 L232 178 L232 222 L150 214 Z" fill="${accent}" fill-opacity="0.7"/>
      <path d="M168 198 L216 198" stroke="${fg}" stroke-width="6" stroke-linecap="round"/>
    `;
  }
  if (slug.includes('detergent')) {
    return `
      <path d="M140 100 L260 100 L274 288 Q274 298 262 298 L138 298 Q126 298 126 288 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="150" y="136" width="100" height="110" rx="16" fill="${accent}" fill-opacity="0.6"/>
      <circle cx="200" cy="191" r="28" fill="#ffffff" stroke="${fg}" stroke-width="5"/>
      <path d="M188 185 L200 173 L212 185 L200 205 Z" fill="${fg}"/>
    `;
  }

  // Apparel
  if (slug.includes('kurta') || slug.includes('shirt') || slug.includes('t-shirt')) {
    return `
      <path d="M154 96 Q200 122 246 96 L292 146 L264 176 L244 156 L244 292 L156 292 L156 156 L136 176 L108 146 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <path d="M184 108 L200 156 L216 108" fill="none" stroke="${fg}" stroke-width="5" stroke-linejoin="round"/>
      <line x1="200" y1="156" x2="200" y2="210" stroke="${fg}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="200" cy="176" r="3.5" fill="${fg}"/>
      <circle cx="200" cy="196" r="3.5" fill="${fg}"/>
      <rect x="170" y="226" width="60" height="44" rx="8" fill="${accent}" fill-opacity="0.5"/>
    `;
  }
  if (slug.includes('dupatta') || slug.includes('saree')) {
    return `
      <path d="M132 104 Q200 84 268 104 L268 292 Q200 272 132 292 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <path d="M132 160 Q200 140 268 160" fill="none" stroke="${accent}" stroke-width="26"/>
      <path d="M132 232 Q200 212 268 232" fill="none" stroke="${fg}" stroke-width="6" stroke-dasharray="10 8"/>
    `;
  }
  if (slug.includes('frock')) {
    return `
      <path d="M168 96 L186 128 L214 128 L232 96 L246 118 L228 168 L278 286 L122 286 L172 168 L154 118 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="166" y="162" width="68" height="16" rx="8" fill="${fg}"/>
      <path d="M150 256 Q200 242 250 256" fill="none" stroke="${accent}" stroke-width="14" stroke-linecap="round"/>
    `;
  }
  if (slug.includes('jeans')) {
    return `
      <path d="M144 96 L256 96 L268 292 L214 292 L200 176 L186 292 L132 292 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <line x1="146" y1="120" x2="254" y2="120" stroke="${fg}" stroke-width="5"/>
      <line x1="200" y1="120" x2="200" y2="176" stroke="${fg}" stroke-width="5"/>
      <rect x="150" y="132" width="32" height="26" rx="4" fill="${accent}" fill-opacity="0.7"/>
      <rect x="218" y="132" width="32" height="26" rx="4" fill="${accent}" fill-opacity="0.7"/>
    `;
  }
  if (slug.includes('sock')) {
    return `
      <path d="M160 98 L212 98 L212 204 Q212 224 236 232 L258 242 Q272 250 264 268 Q254 286 232 276 L170 248 Q152 240 152 216 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="160" y="114" width="52" height="16" fill="${fg}"/>
      <rect x="160" y="140" width="52" height="12" fill="${accent}"/>
    `;
  }
  if (slug.includes('belt')) {
    return `
      <rect x="108" y="164" width="184" height="58" rx="14" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="122" y="156" width="54" height="74" rx="10" fill="${accent}" stroke="${fg}" stroke-width="6"/>
      <line x1="150" y1="193" x2="176" y2="193" stroke="${fg}" stroke-width="6" stroke-linecap="round"/>
      <circle cx="216" cy="193" r="5" fill="${fg}"/>
      <circle cx="240" cy="193" r="5" fill="${fg}"/>
      <circle cx="264" cy="193" r="5" fill="${fg}"/>
    `;
  }

  // Electronics
  if (slug.includes('smartphone') || slug.includes('feature-phone')) {
    return `
      <rect x="142" y="80" width="116" height="214" rx="22" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="156" y="106" width="88" height="148" rx="8" fill="${accent}" fill-opacity="0.55"/>
      <line x1="184" y1="93" x2="216" y2="93" stroke="${fg}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="200" cy="274" r="8" fill="${fg}" fill-opacity="0.7"/>
      <path d="M174 166 L194 186 L228 148" fill="none" stroke="${fg}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    `;
  }
  if (slug.includes('charger')) {
    return `
      <rect x="166" y="86" width="14" height="38" rx="5" fill="${fg}"/>
      <rect x="220" y="86" width="14" height="38" rx="5" fill="${fg}"/>
      <rect x="144" y="124" width="112" height="122" rx="22" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <path d="M206 146 L180 190 L200 190 L194 226 L222 180 L202 180 Z" fill="${fg}"/>
      <path d="M200 246 L200 286" stroke="${fg}" stroke-width="8" stroke-linecap="round"/>
    `;
  }
  if (slug.includes('cable')) {
    return `
      <rect x="152" y="96" width="32" height="44" rx="6" fill="${fg}"/>
      <rect x="216" y="246" width="32" height="40" rx="6" fill="${fg}"/>
      <path d="M168 140 L168 190 Q168 214 200 214 Q232 214 232 246" fill="none" stroke="${fg}" stroke-width="10" stroke-linecap="round"/>
      <rect x="158" y="106" width="20" height="8" rx="2" fill="#ffffff"/>
    `;
  }
  if (slug.includes('earbud')) {
    return `
      <rect x="128" y="152" width="144" height="118" rx="34" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <line x1="128" y1="196" x2="272" y2="196" stroke="${fg}" stroke-width="5"/>
      <rect x="152" y="98" width="28" height="42" rx="14" fill="${fg}"/>
      <rect x="220" y="98" width="28" height="42" rx="14" fill="${fg}"/>
      <circle cx="200" cy="232" r="7" fill="${fg}" fill-opacity="0.7"/>
    `;
  }
  if (slug.includes('speaker')) {
    return `
      <rect x="116" y="130" width="168" height="130" rx="26" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <circle cx="166" cy="195" r="34" fill="${accent}" stroke="${fg}" stroke-width="6"/>
      <circle cx="166" cy="195" r="12" fill="${fg}"/>
      <circle cx="234" cy="195" r="34" fill="${accent}" stroke="${fg}" stroke-width="6"/>
      <circle cx="234" cy="195" r="12" fill="${fg}"/>
    `;
  }
  if (slug.includes('power-bank')) {
    return `
      <rect x="138" y="88" width="124" height="202" rx="22" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="158" y="122" width="84" height="120" rx="12" fill="${accent}" fill-opacity="0.55"/>
      <path d="M206 144 L180 184 L200 184 L194 218 L222 174 L202 174 Z" fill="${fg}"/>
      <circle cx="182" cy="264" r="5" fill="${fg}"/>
      <circle cx="200" cy="264" r="5" fill="${fg}"/>
      <circle cx="218" cy="264" r="5" fill="${fg}" fill-opacity="0.35"/>
    `;
  }
  if (slug.includes('tv')) {
    return `
      <rect x="92" y="106" width="216" height="138" rx="14" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="108" y="122" width="184" height="106" rx="6" fill="${accent}" fill-opacity="0.55"/>
      <path d="M168 244 L152 276 L248 276 L232 244" fill="none" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <line x1="138" y1="276" x2="262" y2="276" stroke="${fg}" stroke-width="7" stroke-linecap="round"/>
    `;
  }
  if (slug.includes('bulb')) {
    return `
      <path d="M200 84 Q256 84 256 142 Q256 178 232 204 L232 232 L168 232 L168 204 Q144 178 144 142 Q144 84 200 84 Z" fill="#ffffff" stroke="${fg}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="174" y="232" width="52" height="36" rx="8" fill="${fg}"/>
      <path d="M186 184 Q200 138 214 184" fill="none" stroke="${fg}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="200" cy="144" r="24" fill="${accent}" fill-opacity="0.45"/>
    `;
  }
  if (slug.includes('extension')) {
    return `
      <rect x="96" y="148" width="208" height="92" rx="18" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <circle cx="138" cy="194" r="16" fill="${accent}" stroke="${fg}" stroke-width="4"/>
      <circle cx="180" cy="194" r="16" fill="${accent}" stroke="${fg}" stroke-width="4"/>
      <circle cx="222" cy="194" r="16" fill="${accent}" stroke="${fg}" stroke-width="4"/>
      <circle cx="264" cy="194" r="16" fill="${accent}" stroke="${fg}" stroke-width="4"/>
    `;
  }
  if (slug.includes('mouse')) {
    return `
      <rect x="150" y="96" width="100" height="184" rx="50" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <line x1="150" y1="170" x2="250" y2="170" stroke="${fg}" stroke-width="5"/>
      <line x1="200" y1="96" x2="200" y2="170" stroke="${fg}" stroke-width="5"/>
      <rect x="192" y="122" width="16" height="32" rx="8" fill="${fg}"/>
    `;
  }
  if (slug.includes('battery')) {
    return `
      <rect x="148" y="92" width="44" height="14" rx="4" fill="${fg}"/>
      <rect x="132" y="106" width="76" height="168" rx="14" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="144" y="160" width="52" height="98" rx="8" fill="${accent}"/>
      <rect x="228" y="92" width="44" height="14" rx="4" fill="${fg}"/>
      <rect x="212" y="106" width="76" height="168" rx="14" fill="#ffffff" stroke="${fg}" stroke-width="6"/>
      <rect x="224" y="160" width="52" height="98" rx="8" fill="${fg}" fill-opacity="0.82"/>
    `;
  }

  return `<circle cx="200" cy="186" r="76" fill="#ffffff" stroke="${fg}" stroke-width="6"/>`;
}

function makeSvg(product, shopType) {
  const slug = slugify(product.name);
  const [bg, fg, accent] = PALETTES[shopType]?.[product.category] ?? ['#eef1f5', '#0f1b2d', '#c3ccd9'];
  const label = escapeXml((product.category ?? shopType).toUpperCase());
  const shortName = escapeXml(product.name.length > 22 ? `${product.name.slice(0, 20)}…` : product.name);
  const icon = illustrationFor(slug, fg, accent);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <rect width="400" height="400" fill="${bg}"/>
  <circle cx="200" cy="190" r="142" fill="${accent}" fill-opacity="0.32"/>
  <rect x="24" y="24" width="150" height="34" rx="17" fill="#ffffff" fill-opacity="0.92"/>
  <text x="99" y="47" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="13" font-weight="700" letter-spacing="0.6" fill="${fg}">${label.slice(0, 14)}</text>
  ${icon}
  <rect x="34" y="324" width="332" height="48" rx="24" fill="${fg}"/>
  <text x="200" y="355" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="19" font-weight="700" fill="#ffffff">${shortName}</text>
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
      await sharp(svg).webp({ quality: 82 }).toFile(outPath);
      count += 1;
    }
  }
  console.log(`Generated ${count} illustrated demo WebP images under public/demo/`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
