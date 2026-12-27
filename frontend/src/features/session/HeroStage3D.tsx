import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ShopType } from '@/types/enums';

export type HeroShopType = Exclude<ShopType, 'GENERAL'>;

export interface HeroStage3DProps {
  highlightedShop?: ShopType | null;
  onSelectShop?: (shopType: HeroShopType) => void;
  onHoverShop?: (shopType: HeroShopType | null) => void;
}

interface StoreConfig {
  type: HeroShopType;
  x: number;
  width: number;
  height: number;
  depth: number;
  doorOffsetX: number;
  wallColor: number;
  trimColor: number;
  awningA: number;
  awningB: number;
  accentHex: string;
  signBg: string;
  signTitle: string;
  signSub: string;
  lightColor: number;
  baseLightIntensity: number;
  bagColor: number;
}

interface NotificationTemplate {
  storeIndex: number;
  text: string;
  dotColor: string;
}

const NOTIFICATION_QUEUE: readonly NotificationTemplate[] = [
  { storeIndex: 0, text: '✓ Bill SKS/042 · ₹620 Paid (UPI)', dotColor: 'bg-emerald-500' },
  { storeIndex: 1, text: '🏷️ Tag SHP-000012 · Size M · -1', dotColor: 'bg-amber-500' },
  { storeIndex: 2, text: '🛡️ IMEI #8841 Verified · 12m Warranty', dotColor: 'bg-[#1740b8]' },
  { storeIndex: 0, text: '⚠ Low stock: Sunflower Oil (6 left)', dotColor: 'bg-amber-500' },
  { storeIndex: 2, text: '📲 Digital Receipt Sent on WhatsApp', dotColor: 'bg-emerald-500' },
  { storeIndex: 1, text: '📲 Digital Receipt Sent on WhatsApp', dotColor: 'bg-emerald-500' },
];

// Midnight-Slate & Warm Golden Streetlight Evening Palette (zero purple/magenta)
const STORES: readonly StoreConfig[] = [
  {
    type: 'GROCERY',
    x: -4.1,
    width: 3.3,
    height: 3.2,
    depth: 3.15,
    doorOffsetX: -0.45,
    wallColor: 0x162d28,
    trimColor: 0x0a4d3a,
    awningA: 0x059669,
    awningB: 0xf59e0b,
    accentHex: '#34d399',
    signBg: '#08211b',
    signTitle: 'SHARMA KIRANA',
    signSub: 'GROCERY · LOOSE WT.',
    lightColor: 0xffd584,
    baseLightIntensity: 6.2,
    bagColor: 0x10b981,
  },
  {
    type: 'APPAREL',
    x: 0.15,
    width: 3.4,
    height: 3.5,
    depth: 3.25,
    doorOffsetX: -0.45,
    wallColor: 0x1a283d,
    trimColor: 0x1e3a5f,
    awningA: 0x1e4068,
    awningB: 0xd96b43,
    accentHex: '#fbbf24',
    signBg: '#0d1b2d',
    signTitle: 'RANG BOUTIQUE',
    signSub: 'APPAREL · SIZE & TAGS',
    lightColor: 0xffe0ad,
    baseLightIntensity: 6.5,
    bagColor: 0xe07a5f,
  },
  {
    type: 'ELECTRONICS',
    x: 4.4,
    width: 3.3,
    height: 3.28,
    depth: 3.15,
    doorOffsetX: -0.45,
    wallColor: 0x101e30,
    trimColor: 0x0f324d,
    awningA: 0x0f1f33,
    awningB: 0x0284c7,
    accentHex: '#38bdf8',
    signBg: '#071322',
    signTitle: 'VOLT ELECTRONICS',
    signSub: 'IMEI · WARRANTY POS',
    lightColor: 0xcbeeff,
    baseLightIntensity: 6.3,
    bagColor: 0x0ea5e9,
  },
];

// Dedicated separated sidewalk lanes so shoppers never clip through each other
const LANE_EAST_Z = 0.72; // dir = +1 (walking left -> right)
const LANE_WEST_Z = 1.56; // dir = -1 (walking right -> left)
const MIN_HEADWAY_X = 1.45;

interface PulseEffect {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coin: THREE.Mesh;
  coinMat: THREE.MeshStandardMaterial;
  active: boolean;
  age: number;
  duration: number;
  startY: number;
}

interface BubbleSlot {
  active: boolean;
  storeIndex: number;
  age: number;
  duration: number;
  el: HTMLDivElement;
  textEl: HTMLSpanElement;
  dotEl: HTMLSpanElement;
}

interface StoreRuntime {
  config: StoreConfig;
  group: THREE.Group;
  interiorLight: THREE.PointLight;
  doorPoolMat: THREE.MeshBasicMaterial;
  entryGlowMat: THREE.MeshBasicMaterial;
  laptopScreenMat: THREE.MeshStandardMaterial;
  signMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  parapetMat: THREE.MeshStandardMaterial;
  shopkeeperHead: THREE.Mesh;
  shopkeeperPhase: number;
  nodTimer: number;
  flashTimer: number;
  highlightBlend: number;
  occupiedBy: number | null;
  pulse: PulseEffect;
  roofAnchor: THREE.Vector3;
}

type ShopperState = 'stroll' | 'enter' | 'checkout' | 'exit';

interface Shopper {
  id: number;
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  body: THREE.Group;
  carryBag: THREE.Group;
  bagBodyMat: THREE.MeshStandardMaterial;
  dir: 1 | -1;
  speed: number;
  laneZ: number;
  state: ShopperState;
  targetStore: number | null;
  stateTimer: number;
  checkedOut: boolean;
  cooldown: number;
  stridePhase: number;
  lastVisitedStore: number;
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

function canCreateWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const testCanvas = document.createElement('canvas');
    const ctx =
      testCanvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ??
      testCanvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return Boolean(ctx);
  } catch {
    return false;
  }
}

function createSignTexture(title: string, subtitle: string, bg: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, 'rgba(255,255,255,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 40px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, canvas.width / 2, 58);

    ctx.fillStyle = accent;
    ctx.font = '700 21px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.fillText(subtitle, canvas.width / 2, 104);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createLaptopScreenTexture(accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#09152b';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#1740b8';
    ctx.fillRect(10, 10, 236, 26);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(20, 19, 68, 8);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(184, 17, 50, 12);

    ctx.fillStyle = '#e8eef9';
    ctx.fillRect(10, 44, 152, 68);
    ctx.fillStyle = '#0f2744';
    ctx.fillRect(18, 56, 90, 8);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(18, 70, 62, 6);
    ctx.fillStyle = '#0f2744';
    ctx.fillRect(18, 88, 104, 8);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(170, 44, 76, 68);
    ctx.fillStyle = '#0f1b2d';
    ctx.fillRect(184, 54, 48, 48);
    ctx.fillStyle = accent;
    ctx.fillRect(198, 68, 20, 18);

    ctx.fillStyle = '#0b1424';
    ctx.fillRect(10, 118, 236, 32);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(18, 130, 68, 8);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(166, 125, 70, 18);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSidewalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#121b2d';
    ctx.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 64) {
      for (let y = 0; y < 256; y += 64) {
        ctx.fillStyle = (x / 64 + y / 64) % 2 === 0 ? '#162136' : '#101829';
        ctx.fillRect(x + 2, y + 2, 60, 60);
      }
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.fillRect(0, 126, 512, 3);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
    ctx.fillRect(0, 62, 512, 2);
    ctx.fillRect(0, 190, 512, 2);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.36)';
    ctx.fillRect(0, 248, 512, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 1);
  return tex;
}

function createRoadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090e1a';
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 600; i++) {
      const px = (i * 97) % 512;
      const py = (i * 53) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(251,191,36,0.03)' : 'rgba(56,189,248,0.03)';
      ctx.fillRect(px, py, 3, 2);
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.34)';
    ctx.fillRect(0, 18, 512, 3);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.48)';
    for (let x = 20; x < 512; x += 96) {
      ctx.fillRect(x, 124, 52, 6);
    }
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fillRect(0, 232, 512, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

function createTvScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 144);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.55, '#0ea5e9');
    grad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 144);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(62, 72, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#070b14';
    ctx.fillRect(118, 38, 108, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(118, 62, 84, 10);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(118, 84, 64, 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialGlowTexture(inner: string, mid: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.42, mid);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createEveningBackdrop(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(92, 42);
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {},
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        vec3 zenith = vec3(0.027, 0.043, 0.078);  // #070b14
        vec3 mid    = vec3(0.051, 0.082, 0.149);  // #0d1526
        vec3 low    = vec3(0.067, 0.110, 0.200);  // #111c33
        vec3 amber  = vec3(0.961, 0.620, 0.043);  // #f59e0b
        vec3 moon   = vec3(0.220, 0.741, 0.973);  // #38bdf8

        vec3 col = mix(low, mid, smoothstep(0.0, 0.45, vUv.y));
        col = mix(col, zenith, smoothstep(0.45, 0.95, vUv.y));

        // Soft warm amber horizon glow centered gently behind the market row
        float dAmber = length((vUv - vec2(0.55, 0.24)) * vec2(1.05, 1.9));
        col += amber * exp(-dAmber * dAmber * 3.8) * 0.22;

        // Subtle cool moonlight wash upper-left
        float dMoon = length((vUv - vec2(0.2, 0.75)) * vec2(1.1, 1.4));
        col += moon * exp(-dMoon * dMoon * 3.2) * 0.09;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0.15, 8.2, -16.5);
  return mesh;
}

function disposeObjectSubtree(obj: THREE.Object3D, uniqueTextures: Set<THREE.Texture>): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Points || child instanceof THREE.Line) {
      seenGeos.add(child.geometry);
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) seenMats.add(m);
    } else if (child instanceof THREE.Sprite) {
      seenMats.add(child.material);
    }
  });
  for (const g of seenGeos) g.dispose();
  for (const m of seenMats) m.dispose();
  for (const t of uniqueTextures) t.dispose();
}

function findShopType(obj: THREE.Object3D | null): HeroShopType | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    const candidate = curr.userData.shopType as HeroShopType | undefined;
    if (candidate) return candidate;
    curr = curr.parent;
  }
  return null;
}

export function HeroStage3D({ highlightedShop = null, onSelectShop, onHoverShop }: HeroStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<ShopType | null>(highlightedShop);
  const onSelectRef = useRef(onSelectShop);
  const onHoverRef = useRef(onHoverShop);
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    highlightRef.current = highlightedShop;
  }, [highlightedShop]);

  useEffect(() => {
    onSelectRef.current = onSelectShop;
    onHoverRef.current = onHoverShop;
  }, [onSelectShop, onHoverShop]);

  useEffect(() => {
    const container = containerRef.current;
    const overlay = overlayRef.current;
    if (!container || !overlay) return;

    if (!canCreateWebGL()) {
      setWebglReady(false);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    setWebglReady(true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const textures = new Set<THREE.Texture>();
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.add(t);
      return t;
    };

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x090f1d, 0.022);

    const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 100);
    const baseCamPos = new THREE.Vector3(0.15, 6.2, 16.8);
    const baseTarget = new THREE.Vector3(0.15, 1.75, -0.75);

    // ── Midnight-Slate & Warm Golden Lighting (ONLY 1 shadow-casting DirectionalLight!) ──
    scene.add(new THREE.HemisphereLight(0x7dd3fc, 0x172033, 0.78));

    const keyAmber = new THREE.DirectionalLight(0xfbbf24, 1.28);
    keyAmber.position.set(10, 12, 10);
    keyAmber.castShadow = true;
    keyAmber.shadow.mapSize.set(1024, 1024);
    keyAmber.shadow.bias = -0.0005;
    keyAmber.shadow.camera.near = 2;
    keyAmber.shadow.camera.far = 42;
    keyAmber.shadow.camera.left = -12;
    keyAmber.shadow.camera.right = 12;
    keyAmber.shadow.camera.top = 10;
    keyAmber.shadow.camera.bottom = -6;
    scene.add(keyAmber);

    const moonRim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    moonRim.castShadow = false;
    moonRim.position.set(-10, 8, -6);
    scene.add(moonRim);

    scene.add(createEveningBackdrop());

    // ── Shared Geometries & Materials ──
    const haloTex = trackTex(createRadialGlowTexture('rgba(253,230,138,0.95)', 'rgba(245,158,11,0.32)'));
    const bokehTex = trackTex(createRadialGlowTexture('rgba(255,236,179,1)', 'rgba(245,158,11,0.38)'));
    const tvTex = trackTex(createTvScreenTexture());
    const sidewalkTex = trackTex(createSidewalkTexture());
    const roadTex = trackTex(createRoadTexture());

    const sharedPulseRingGeo = new THREE.RingGeometry(0.18, 0.3, 24);
    const sharedPulseCoinGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16);
    const sharedFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });
    const sharedFloorMat = new THREE.MeshStandardMaterial({ color: 0x1e2533, roughness: 0.72 });
    const sharedGlassMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.16,
      roughness: 0.12,
      metalness: 0.4,
      depthWrite: false,
    });
    const sharedAluMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.25 });
    const sharedCounterBodyMat = new THREE.MeshStandardMaterial({ color: 0x111a2b, roughness: 0.45, metalness: 0.3 });
    const sharedCounterTopMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32 });
    const sharedSkinMat = new THREE.MeshStandardMaterial({ color: 0xe7b690, roughness: 0.55 });
    const sharedHairMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.72 });
    const sharedPoleMat = new THREE.MeshStandardMaterial({ color: 0x151e2e, metalness: 0.8, roughness: 0.34 });
    const sharedBulbMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    const sharedWireMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const sharedShadowDiscMat = new THREE.MeshBasicMaterial({ color: 0x04070e, transparent: true, opacity: 0.52, depthWrite: false });
    const sharedShadowDiscGeo = new THREE.CircleGeometry(0.28, 14);
    const sharedLegGeo = new THREE.CapsuleGeometry(0.068, 0.42, 4, 8);
    const sharedArmGeo = new THREE.CapsuleGeometry(0.054, 0.32, 4, 8);
    const sharedTorsoGeo = new THREE.CapsuleGeometry(0.17, 0.36, 5, 10);
    const sharedHeadGeo = new THREE.SphereGeometry(0.148, 12, 10);
    const sharedHairGeo = new THREE.SphereGeometry(0.153, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const sharedBgWinWarm = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.62 });
    const sharedBgWinAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.48 });
    const sharedBgWinCool = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.46 });
    const sharedBgWinGeo = new THREE.PlaneGeometry(0.24, 0.33);

    // ── Dark Evening City Skyline with Warm & Cool Lit Windows ──
    const skylineMat = new THREE.MeshStandardMaterial({ color: 0x0a1120, roughness: 0.96 });
    const skylineSpecs: [number, number, number, number][] = [
      [-11.8, 5.2, 3.6, -10.2],
      [-7.4, 6.6, 3.7, -11.0],
      [-2.9, 5.8, 3.5, -11.4],
      [1.6, 7.2, 3.9, -11.2],
      [6.1, 6.1, 3.6, -10.6],
      [10.4, 6.5, 4.0, -9.9],
    ];
    for (const [bx, bh, bw, bz] of skylineSpecs) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 2.6), skylineMat);
      b.position.set(bx, bh / 2 - 0.3, bz);
      scene.add(b);
      for (let wy = 1.4; wy < bh - 0.55; wy += 0.95) {
        for (let wx = -bw * 0.34; wx <= bw * 0.34; wx += 0.58) {
          const seed = Math.sin(bx * 3.1 + wy * 2.3 + wx * 4.7);
          if (Math.abs(seed) > 0.38) {
            const mat = seed > 0.65 ? sharedBgWinCool : seed > 0 ? sharedBgWinWarm : sharedBgWinAmber;
            const win = new THREE.Mesh(sharedBgWinGeo, mat);
            win.position.set(bx + wx, wy, bz + 1.32);
            scene.add(win);
          }
        }
      }
    }

    // ── Dark Slate Sidewalk & Reflective Wet-Sheen Evening Asphalt ──
    const sidewalk = new THREE.Mesh(
      new THREE.BoxGeometry(40, 0.14, 5.9),
      new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.58, metalness: 0.18 }),
    );
    sidewalk.position.set(0.15, 0.07, -0.65);
    sidewalk.receiveShadow = true;
    scene.add(sidewalk);

    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(40, 0.14, 0.16),
      new THREE.MeshStandardMaterial({
        color: 0x1f2b42,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.24,
        roughness: 0.4,
      }),
    );
    curb.position.set(0.15, 0.07, 2.3);
    scene.add(curb);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 9.6),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.35, metalness: 0.18 }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0.15, 0.0, 7.12);
    road.receiveShadow = true;
    scene.add(road);

    // ── 3 Illuminated Storefronts (clickable via Raycaster!) ──
    const storeRuntimes: StoreRuntime[] = [];
    const storeGroups: THREE.Group[] = [];

    for (const cfg of STORES) {
      const group = new THREE.Group();
      group.position.set(cfg.x, 0.14, -1.9);
      group.userData.shopType = cfg.type;
      storeGroups.push(group);

      const w = cfg.width;
      const h = cfg.height;
      const d = cfg.depth;
      const frontZ = d / 2;

      const wallMat = new THREE.MeshStandardMaterial({ color: cfg.wallColor, roughness: 0.8 });
      const trimMat = new THREE.MeshStandardMaterial({
        color: cfg.trimColor,
        roughness: 0.42,
        metalness: 0.34,
        emissive: new THREE.Color(cfg.accentHex),
        emissiveIntensity: 0.08,
      });
      const parapetMat = new THREE.MeshStandardMaterial({
        color: 0x0c1424,
        emissive: new THREE.Color(cfg.accentHex),
        emissiveIntensity: 0.3,
        roughness: 0.4,
        metalness: 0.5,
      });

      const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.06, d - 0.08), sharedFloorMat);
      floor.position.set(0, 0.03, 0);
      floor.receiveShadow = true;
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.18), wallMat);
      backWall.position.set(0, h / 2, -d / 2 + 0.09);
      backWall.castShadow = true;
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, d), wallMat);
      leftWall.position.set(-w / 2 + 0.09, h / 2, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, d), wallMat);
      rightWall.position.set(w / 2 - 0.09, h / 2, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.24, d + 0.18), trimMat);
      roof.position.set(0, h + 0.08, 0.02);
      roof.castShadow = true;
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.14, d + 0.24), parapetMat);
      parapet.position.set(0, h + 0.25, 0.02);
      group.add(floor, backWall, leftWall, rightWall, roof, parapet);

      for (const sx of [-1, 1]) {
        const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.24, h, 0.26), trimMat);
        pilaster.position.set(sx * (w / 2 - 0.06), h / 2, frontZ - 0.04);
        group.add(pilaster);
      }

      const fascia = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, 0.24), trimMat);
      fascia.position.set(0, h - 0.22, frontZ - 0.02);
      group.add(fascia);

      const awningCount = 8;
      const stripeW = (w - 0.16) / awningCount;
      const awningMatA = new THREE.MeshStandardMaterial({
        color: cfg.awningA,
        roughness: 0.55,
        emissive: new THREE.Color(cfg.awningA),
        emissiveIntensity: 0.16,
      });
      const awningMatB = new THREE.MeshStandardMaterial({
        color: cfg.awningB,
        roughness: 0.55,
        emissive: new THREE.Color(cfg.awningB),
        emissiveIntensity: 0.16,
      });
      for (let i = 0; i < awningCount; i++) {
        const m = i % 2 === 0 ? awningMatA : awningMatB;
        const slat = new THREE.Mesh(new THREE.BoxGeometry(stripeW + 0.005, 0.08, 0.94), m);
        slat.position.set(-w / 2 + 0.08 + stripeW * (i + 0.5), h - 0.52, frontZ + 0.35);
        slat.rotation.x = 0.34;
        const valance = new THREE.Mesh(new THREE.BoxGeometry(stripeW - 0.02, 0.14, 0.05), m);
        valance.position.set(-w / 2 + 0.08 + stripeW * (i + 0.5), h - 0.73, frontZ + 0.78);
        group.add(slat, valance);
      }

      const rightPane = new THREE.Mesh(new THREE.BoxGeometry(1.7, h - 0.94, 0.04), sharedGlassMat);
      rightPane.position.set(0.66, (h - 0.94) / 2 + 0.06, frontZ - 0.02);
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.07, h - 0.76, 0.09), sharedFrameMat);
      mullion.position.set(-0.2, (h - 0.76) / 2 + 0.06, frontZ - 0.02);
      const knee = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 0.16), trimMat);
      knee.position.set(0.66, 0.12, frontZ - 0.02);
      group.add(rightPane, mullion, knee);

      // Doorway threshold glow + warm radial spill pool onto sidewalk
      const entryGlowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cfg.accentHex),
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      const entryGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.85), entryGlowMat);
      entryGlow.rotation.x = -Math.PI / 2;
      entryGlow.position.set(cfg.doorOffsetX, 0.014, frontZ + 0.42);

      const doorPoolMat = new THREE.MeshBasicMaterial({
        map: haloTex,
        color: new THREE.Color(cfg.lightColor),
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const doorPool = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.7), doorPoolMat);
      doorPool.rotation.x = -Math.PI / 2;
      doorPool.position.set(cfg.doorOffsetX, 0.018, frontZ + 1.02);
      group.add(entryGlow, doorPool);

      // Glowing Rooftop Signboard
      const signTex = trackTex(createSignTexture(cfg.signTitle, cfg.signSub, cfg.signBg, cfg.accentHex));
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 1.0,
        roughness: 0.35,
      });
      const signHousing = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 0.84, 0.16), sharedFrameMat);
      signHousing.position.set(0, h + 0.72, frontZ - 0.32);
      const signFace = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.26, 0.76), signMat);
      signFace.position.set(0, h + 0.72, frontZ - 0.235);
      group.add(signHousing, signFace);

      for (const sx of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), sharedFrameMat);
        strut.position.set(sx * (w / 2 - 0.52), h + 0.28, frontZ - 0.32);
        group.add(strut);
      }

      // Ceiling panel + non-shadow-casting PointLight
      const ceilingLamp = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.75, 0.06, 0.88),
        new THREE.MeshBasicMaterial({ color: cfg.lightColor }),
      );
      ceilingLamp.position.set(0, h - 0.18, 0.08);
      const interiorLight = new THREE.PointLight(cfg.lightColor, cfg.baseLightIntensity, 7.6, 1.5);
      interiorLight.castShadow = false;
      interiorLight.position.set(0.05, h - 0.62, 0.48);
      group.add(ceilingLamp, interiorLight);

      // Unique Store Interiors
      if (cfg.type === 'GROCERY') {
        const shelfWood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.7 });
        for (const row of [0, 1, 2]) {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.06, 0.4), shelfWood);
          shelf.position.set(0, 0.6 + row * 0.56, -d / 2 + 0.4);
          group.add(shelf);
        }
        const itemMats = [0xf59e0b, 0xef4444, 0x22c55e, 0xfef3c7, 0x0ea5e9, 0xd97706].map(
          (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }),
        );
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 8; c++) {
            const boxH = 0.22 + ((r + c) % 3) * 0.06;
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(0.24, boxH, 0.22),
              itemMats[(r * 3 + c) % itemMats.length]!,
            );
            box.position.set(-1.05 + c * 0.3, 0.63 + r * 0.56 + boxH / 2, -d / 2 + 0.4);
            group.add(box);
          }
        }
        for (let i = 0; i < 2; i++) {
          const sack = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2, 0.24, 0.48, 10),
            new THREE.MeshStandardMaterial({ color: i === 0 ? 0xd9a773 : 0xc68a52, roughness: 0.85 }),
          );
          sack.position.set(-1.08 + i * 0.46, 0.3, -0.15);
          group.add(sack);
        }
      } else if (cfg.type === 'APPAREL') {
        const rackMetal = new THREE.MeshStandardMaterial({ color: 0xf4c977, metalness: 0.82, roughness: 0.24 });
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 8), rackMetal);
        bar.rotation.z = Math.PI / 2;
        bar.position.set(-0.08, 1.68, -d / 2 + 0.56);
        group.add(bar);
        for (const sx of [-1.08, 0.98]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.68, 8), rackMetal);
          leg.position.set(sx, 0.84, -d / 2 + 0.56);
          group.add(leg);
        }
        const garmentColors = [0x1d4ed8, 0xe07a5f, 0xf59e0b, 0x0d9488, 0xfef3c7, 0xd97706, 0x38bdf8];
        garmentColors.forEach((col, i) => {
          const kurta = new THREE.Mesh(
            new THREE.BoxGeometry(0.2, 0.9, 0.22),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.62 }),
          );
          kurta.position.set(-0.9 + i * 0.29, 1.15, -d / 2 + 0.56);
          group.add(kurta);
        });
        const pedestal = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.3, 0.24, 12),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 }),
        );
        pedestal.position.set(-1.08, 0.16, -0.05);
        const torso = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.2, 0.72, 10),
          new THREE.MeshStandardMaterial({ color: 0xe07a5f, roughness: 0.55 }),
        );
        torso.position.set(-1.08, 0.66, -0.05);
        group.add(pedestal, torso);
      } else {
        const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.08, 0.08), sharedFrameMat);
        tvFrame.position.set(-0.08, 1.68, -d / 2 + 0.24);
        const tvScreen = new THREE.Mesh(
          new THREE.PlaneGeometry(1.86, 0.94),
          new THREE.MeshStandardMaterial({
            map: tvTex,
            emissive: 0xffffff,
            emissiveMap: tvTex,
            emissiveIntensity: 1.05,
            roughness: 0.2,
          }),
        );
        tvScreen.position.set(-0.08, 1.68, -d / 2 + 0.29);
        group.add(tvFrame, tvScreen);
        const ledMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        for (const sy of [0.85, 2.48]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.04, 0.04), ledMat);
          strip.position.set(0, sy, -d / 2 + 0.22);
          group.add(strip);
        }
        const podMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.5 });
        const phoneMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x38bdf8, emissiveIntensity: 1.05 });
        for (let i = 0; i < 2; i++) {
          const pod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.9, 0.34), podMat);
          pod.position.set(-1.12 + i * 0.46, 0.49, -0.15);
          const phone = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.02), phoneMat);
          phone.position.set(-1.12 + i * 0.46, 1.02, -0.12);
          phone.rotation.x = -0.32;
          group.add(pod, phone);
        }
      }

      // Billing Counter + Glowing ShopOS Laptop + Shopkeeper
      const counterX = 0.58;
      const counterZ = 0.42;
      const counterBody = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.86, 0.56), sharedCounterBodyMat);
      counterBody.position.set(counterX, 0.47, counterZ);
      const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 0.64), sharedCounterTopMat);
      counterTop.position.set(counterX, 0.93, counterZ);
      const counterStrip = new THREE.Mesh(
        new THREE.BoxGeometry(1.28, 0.05, 0.04),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.accentHex) }),
      );
      counterStrip.position.set(counterX, 0.78, counterZ + 0.29);
      group.add(counterBody, counterTop, counterStrip);

      const laptopGroup = new THREE.Group();
      laptopGroup.position.set(counterX - 0.16, 0.97, counterZ + 0.05);
      laptopGroup.rotation.y = 0.35;
      const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.025, 0.31), sharedAluMat);
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.012, -0.15);
      lidPivot.rotation.x = -0.3;
      const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.022), sharedAluMat);
      lidBack.position.set(0, 0.15, 0);
      const laptopTex = trackTex(createLaptopScreenTexture(cfg.accentHex));
      const laptopScreenMat = new THREE.MeshStandardMaterial({
        map: laptopTex,
        emissive: new THREE.Color(0x38bdf8),
        emissiveMap: laptopTex,
        emissiveIntensity: 1.5,
        roughness: 0.15,
      });
      const laptopScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), laptopScreenMat);
      laptopScreen.position.set(0, 0.15, 0.013);
      lidPivot.add(lidBack, laptopScreen);
      laptopGroup.add(laptopBase, lidPivot);
      group.add(laptopGroup);

      const qrStand = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8dc, emissiveIntensity: 0.5 }),
      );
      qrStand.position.set(counterX + 0.34, 1.06, counterZ + 0.12);
      qrStand.rotation.x = -0.15;
      group.add(qrStand);

      const keeper = new THREE.Group();
      keeper.position.set(counterX + 0.08, 0.06, counterZ - 0.52);
      const keeperTorso = new THREE.Mesh(sharedTorsoGeo, awningMatA);
      keeperTorso.position.y = 1.06;
      const keeperHead = new THREE.Mesh(sharedHeadGeo, sharedSkinMat);
      keeperHead.position.y = 1.54;
      const keeperHair = new THREE.Mesh(sharedHairGeo, sharedHairMat);
      keeperHair.position.y = 1.56;
      keeper.add(keeperTorso, keeperHead, keeperHair);
      group.add(keeper);

      scene.add(group);

      // Single reusable checkout pulse per store
      const pulseGroup = new THREE.Group();
      pulseGroup.visible = false;
      const pulseRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cfg.accentHex),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const pulseRing = new THREE.Mesh(sharedPulseRingGeo, pulseRingMat);
      pulseRing.rotation.x = -Math.PI / 2;
      const pulseCoinMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.5,
        metalness: 0.85,
        roughness: 0.2,
        transparent: true,
        opacity: 0,
      });
      const pulseCoin = new THREE.Mesh(sharedPulseCoinGeo, pulseCoinMat);
      pulseCoin.rotation.z = Math.PI / 2;
      pulseCoin.position.y = 0.22;
      pulseGroup.add(pulseRing, pulseCoin);
      const pulseStartY = 0.14 + h + 0.45;
      pulseGroup.position.set(cfg.x + counterX, pulseStartY, -1.9 + counterZ);
      scene.add(pulseGroup);

      storeRuntimes.push({
        config: cfg,
        group,
        interiorLight,
        doorPoolMat,
        entryGlowMat,
        laptopScreenMat,
        signMat,
        trimMat,
        parapetMat,
        shopkeeperHead: keeperHead,
        shopkeeperPhase: cfg.x * 0.7,
        nodTimer: 0,
        flashTimer: 0,
        highlightBlend: 0,
        occupiedBy: null,
        pulse: {
          group: pulseGroup,
          ring: pulseRing,
          ringMat: pulseRingMat,
          coin: pulseCoin,
          coinMat: pulseCoinMat,
          active: false,
          age: 0,
          duration: 1.15,
          startY: pulseStartY,
        },
        roofAnchor: new THREE.Vector3(cfg.x, 0.14 + h + 1.5, -0.5),
      });
    }

    // Overhead warm cafe string-lights draped between the 3 storefronts
    const bulbGeo = new THREE.SphereGeometry(0.056, 7, 6);
    for (let i = 0; i < 2; i++) {
      const left = STORES[i]!;
      const right = STORES[i + 1]!;
      const x1 = left.x + left.width / 2 - 0.1;
      const x2 = right.x - right.width / 2 + 0.1;
      const yBase = Math.min(left.height, right.height) - 0.04;
      for (let b = 0; b <= 6; b++) {
        const t = b / 6;
        const bx = THREE.MathUtils.lerp(x1, x2, t);
        const sag = Math.sin(t * Math.PI) * 0.32;
        const bulb = new THREE.Mesh(bulbGeo, sharedBulbMat);
        bulb.position.set(bx, yBase - sag, 0.08);
        scene.add(bulb);
      }
      const wire = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x2 - x1), 0.02, 0.02), sharedWireMat);
      wire.position.set((x1 + x2) / 2, yBase - 0.12, 0.08);
      scene.add(wire);
    }

    // 4 Golden Streetlamps with radial ground pools (castShadow = false on ALL point lights!)
    const lampHaloMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lampPoolMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lampBaseGeo = new THREE.CylinderGeometry(0.1, 0.15, 0.42, 8);
    const lampShaftGeo = new THREE.CylinderGeometry(0.045, 0.068, 3.6, 8);
    const lampArmGeo = new THREE.BoxGeometry(0.07, 0.06, 0.72);
    const lampShadeGeo = new THREE.CylinderGeometry(0.12, 0.22, 0.12, 10);
    const lampBulbGeo = new THREE.SphereGeometry(0.1, 8, 8);
    const lampPoolGeo = new THREE.PlaneGeometry(3.6, 2.9);

    for (const lx of [-6.65, -1.98, 2.28, 6.85]) {
      const g = new THREE.Group();
      g.position.set(lx, 0.14, 2.04);
      const base = new THREE.Mesh(lampBaseGeo, sharedPoleMat);
      base.position.y = 0.21;
      const shaft = new THREE.Mesh(lampShaftGeo, sharedPoleMat);
      shaft.position.y = 2.0;
      const arm = new THREE.Mesh(lampArmGeo, sharedPoleMat);
      arm.position.set(0, 3.76, -0.3);
      const shade = new THREE.Mesh(lampShadeGeo, sharedPoleMat);
      shade.position.set(0, 3.68, -0.62);
      const bulb = new THREE.Mesh(lampBulbGeo, sharedBulbMat);
      bulb.position.set(0, 3.6, -0.62);
      const light = new THREE.PointLight(0xfbbf24, 8.6, 9.0, 1.65);
      light.castShadow = false;
      light.position.set(0, 3.4, -0.58);
      const halo = new THREE.Sprite(lampHaloMat);
      halo.position.set(0, 3.58, -0.62);
      halo.scale.set(1.7, 1.7, 1);
      const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(0, 0.012, -0.58);
      g.add(base, shaft, arm, shade, bulb, light, halo, pool);
      scene.add(g);
    }

    // Floating warm golden evening dust/bokeh particles
    const moteCount = 42;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 18;
      motePositions[i * 3 + 1] = 0.9 + Math.random() * 5.6;
      motePositions[i * 3 + 2] = -2.2 + Math.random() * 6.0;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        map: bokehTex,
        color: 0xfcd34d,
        size: 0.26,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(motes);

    // ── 6 Shoppers in Well-Separated Eastbound / Westbound Lanes (Zero Clipping!) ──
    const sharedBagGeo = new THREE.BoxGeometry(0.24, 0.26, 0.14);
    const sharedBagHandleGeo = new THREE.TorusGeometry(0.056, 0.012, 5, 12, Math.PI);
    const sharedBagHandleMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.4 });

    const shopperSpecs: [number, number, number, 1 | -1, number, number, number][] = [
      // Eastbound lane (z = 0.72, staggered evenly)
      [0xf59e0b, 0x0f172a, -7.8, 1, LANE_EAST_Z, 2.05, 0.4],
      [0x34d399, 0x1e293b, -2.1, 1, LANE_EAST_Z, 2.05, 0.0],
      [0x60a5fa, 0x0f172a, 3.6, 1, LANE_EAST_Z, 2.05, 1.2],
      // Westbound lane (z = 1.56, staggered evenly)
      [0xe07a5f, 0x1e293b, 7.6, -1, LANE_WEST_Z, 2.0, 0.2],
      [0x38bdf8, 0x0f172a, 1.8, -1, LANE_WEST_Z, 2.0, 0.8],
      [0xfbbf24, 0x1e293b, -4.4, -1, LANE_WEST_Z, 2.0, 1.4],
    ];
    const shoppers: Shopper[] = shopperSpecs.map(([shirtCol, pantsCol, startX, dir, laneZ, speed, cooldown], id) => {
      const root = new THREE.Group();
      root.position.set(startX, 0.14, laneZ);
      root.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;

      const body = new THREE.Group();
      const shadowDisc = new THREE.Mesh(sharedShadowDiscGeo, sharedShadowDiscMat);
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.y = 0.014;
      root.add(body, shadowDisc);

      const shirtMat = new THREE.MeshStandardMaterial({ color: shirtCol, roughness: 0.52 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: pantsCol, roughness: 0.75 });

      const leftLeg = new THREE.Group();
      leftLeg.position.set(-0.09, 0.62, 0);
      const lLegMesh = new THREE.Mesh(sharedLegGeo, pantsMat);
      lLegMesh.position.y = -0.3;
      leftLeg.add(lLegMesh);

      const rightLeg = new THREE.Group();
      rightLeg.position.set(0.09, 0.62, 0);
      const rLegMesh = new THREE.Mesh(sharedLegGeo, pantsMat);
      rLegMesh.position.y = -0.3;
      rightLeg.add(rLegMesh);

      const torso = new THREE.Mesh(sharedTorsoGeo, shirtMat);
      torso.position.y = 0.94;
      torso.castShadow = true;

      const head = new THREE.Mesh(sharedHeadGeo, sharedSkinMat);
      head.position.y = 1.4;
      const hair = new THREE.Mesh(sharedHairGeo, sharedHairMat);
      hair.position.y = 1.42;

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.225, 1.13, 0);
      const lArmMesh = new THREE.Mesh(sharedArmGeo, shirtMat);
      lArmMesh.position.y = -0.2;
      leftArm.add(lArmMesh);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.225, 1.13, 0);
      const rArmMesh = new THREE.Mesh(sharedArmGeo, shirtMat);
      rArmMesh.position.y = -0.2;

      const carryBag = new THREE.Group();
      carryBag.visible = false;
      carryBag.position.set(0.04, -0.4, 0.04);
      const bagBodyMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.44 });
      const bagMesh = new THREE.Mesh(sharedBagGeo, bagBodyMat);
      bagMesh.position.y = -0.13;
      const bagHandle = new THREE.Mesh(sharedBagHandleGeo, sharedBagHandleMat);
      carryBag.add(bagMesh, bagHandle);
      rightArm.add(rArmMesh, carryBag);

      body.add(leftLeg, rightLeg, torso, head, hair, leftArm, rightArm);
      scene.add(root);

      return {
        id,
        root,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        body,
        carryBag,
        bagBodyMat,
        dir,
        speed,
        laneZ,
        state: 'stroll',
        targetStore: null,
        stateTimer: 0,
        checkedOut: false,
        cooldown,
        stridePhase: id * 1.15,
        lastVisitedStore: -1,
      };
    });

    // Fixed reusable pool of 3 crisp light-glass ShopOS pop-ups (`bg-white/95 ...`)
    const bubblePool: BubbleSlot[] = Array.from({ length: 3 }, () => {
      const el = document.createElement('div');
      el.style.opacity = '0';
      el.style.transform = 'translate3d(-9999px,-9999px,0)';
      el.className =
        'pointer-events-none absolute left-0 top-0 inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-200/95 bg-white/95 px-3.5 py-1.5 text-[11px] font-semibold text-[#0f1b2d] shadow-lg will-change-transform sm:text-xs';
      const dotEl = document.createElement('span');
      dotEl.className = 'size-2 shrink-0 rounded-full bg-emerald-500';
      const textEl = document.createElement('span');
      el.append(dotEl, textEl);
      overlay.appendChild(el);
      return { active: false, storeIndex: 0, age: 0, duration: 3.1, el, textEl, dotEl };
    });

    let queueCursor = 0;
    let ambientBubbleTimer = 0.45;

    const triggerBubble = (preferredStoreIndex?: number) => {
      let tmpl: NotificationTemplate | undefined;
      if (preferredStoreIndex !== undefined) {
        for (let tries = 0; tries < NOTIFICATION_QUEUE.length; tries++) {
          const cand = NOTIFICATION_QUEUE[(queueCursor + tries) % NOTIFICATION_QUEUE.length]!;
          if (cand.storeIndex === preferredStoreIndex) {
            tmpl = cand;
            queueCursor = (queueCursor + tries + 1) % NOTIFICATION_QUEUE.length;
            break;
          }
        }
      }
      if (!tmpl) {
        tmpl = NOTIFICATION_QUEUE[queueCursor % NOTIFICATION_QUEUE.length]!;
        queueCursor = (queueCursor + 1) % NOTIFICATION_QUEUE.length;
      }

      let slot = bubblePool.find((b) => !b.active);
      if (!slot) {
        slot = bubblePool.reduce((oldest, curr) => (curr.age > oldest.age ? curr : oldest), bubblePool[0]!);
      }
      slot.active = true;
      slot.storeIndex = tmpl.storeIndex;
      slot.age = 0;
      slot.duration = 3.1;
      slot.textEl.textContent = tmpl.text;
      slot.dotEl.className = `size-2 shrink-0 rounded-full ${tmpl.dotColor}`;
    };

    // ── Symmetrical Centered Camera Framing ──
    const pointerTarget = { x: 0, y: 0 };
    const pointerSmooth = { x: 0, y: 0 };
    let viewW = Math.max(container.clientWidth, 1);
    let viewH = Math.max(container.clientHeight, 1);

    const updateSize = () => {
      viewW = Math.max(container.clientWidth, 1);
      viewH = Math.max(container.clientHeight, 1);
      camera.aspect = viewW / viewH;
      if (viewW < 640) {
        baseCamPos.set(0.15, 7.6, 25.6);
        baseTarget.set(0.15, 1.65, -0.6);
      } else if (viewW < 1024) {
        baseCamPos.set(0.15, 6.8, 19.8);
        baseTarget.set(0.15, 1.72, -0.75);
      } else {
        baseCamPos.set(0.15, 6.1, 16.6);
        baseTarget.set(0.15, 1.75, -0.75);
      }
      camera.updateProjectionMatrix();
      renderer.setSize(viewW, viewH, false);
    };
    updateSize();

    // ── Raycaster for Click-to-Launch & Hover Spotlight on 3D Storefronts ──
    const raycaster = new THREE.Raycaster();
    const ndcPointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let rayHoveredShop: HeroShopType | null = null;

    const updatePointerAndRaycast = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      pointerTarget.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTarget.y = THREE.MathUtils.clamp(-ny, -1, 1);

      ndcPointer.set(nx, ny);
      raycaster.setFromCamera(ndcPointer, camera);
      const hits = raycaster.intersectObjects(storeGroups, true);
      const hitShop = hits.length > 0 ? findShopType(hits[0]!.object) : null;
      if (hitShop !== rayHoveredShop) {
        rayHoveredShop = hitShop;
        container.style.cursor = hitShop ? 'pointer' : 'default';
        onHoverRef.current?.(hitShop);
      }
    };

    const onPointerLeave = () => {
      if (rayHoveredShop !== null) {
        rayHoveredShop = null;
        container.style.cursor = 'default';
        onHoverRef.current?.(null);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndcPointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -(((e.clientY - rect.top) / rect.height) * 2 - 1),
      );
      raycaster.setFromCamera(ndcPointer, camera);
      const hits = raycaster.intersectObjects(storeGroups, true);
      const hitShop = hits.length > 0 ? findShopType(hits[0]!.object) : null;
      if (hitShop) {
        onSelectRef.current?.(hitShop);
      }
    };

    container.addEventListener('pointermove', updatePointerAndRaycast, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });
    container.addEventListener('pointerdown', onPointerDown, { passive: true });
    container.addEventListener('pointerup', onPointerUp, { passive: true });

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateSize()) : null;
    resizeObserver?.observe(container);

    const projected = new THREE.Vector3();
    const emerald = new THREE.Color(0x10b981);
    const gold = new THREE.Color(0xfbbf24);
    const shopBlue = new THREE.Color(0x38bdf8);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let contextLost = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
      setWebglReady(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const onVisibilityChange = () => {
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const stepScene = (dt: number) => {
      elapsed += dt;

      pointerSmooth.x += (pointerTarget.x - pointerSmooth.x) * Math.min(1, dt * 4);
      pointerSmooth.y += (pointerTarget.y - pointerSmooth.y) * Math.min(1, dt * 4);
      camera.position.set(
        baseCamPos.x + pointerSmooth.x * 0.45 + Math.sin(elapsed * 0.34) * 0.14,
        baseCamPos.y - pointerSmooth.y * 0.16 + Math.sin(elapsed * 0.48) * 0.06,
        baseCamPos.z,
      );
      camera.lookAt(baseTarget.x + pointerSmooth.x * 0.12, baseTarget.y, baseTarget.z);

      motes.rotation.y = Math.sin(elapsed * 0.15) * 0.08;
      motes.position.y = Math.sin(elapsed * 0.6) * 0.14;

      ambientBubbleTimer -= dt;
      if (ambientBubbleTimer <= 0) {
        ambientBubbleTimer = 2.4;
        triggerBubble();
      }

      const activeHighlight = rayHoveredShop ?? highlightRef.current;
      for (const st of storeRuntimes) {
        const targetH = activeHighlight === st.config.type ? 1 : 0;
        st.highlightBlend += (targetH - st.highlightBlend) * Math.min(1, dt * 6);

        let flashGlow = 0;
        if (st.flashTimer > 0) {
          st.flashTimer = Math.max(0, st.flashTimer - dt);
          const p = st.flashTimer / 0.95;
          flashGlow = Math.sin(p * Math.PI);
          st.laptopScreenMat.emissive.lerpColors(shopBlue, p > 0.35 ? emerald : gold, flashGlow);
          st.laptopScreenMat.emissiveIntensity = 1.5 + flashGlow * 2.4;
        } else {
          st.laptopScreenMat.emissive.copy(shopBlue);
          st.laptopScreenMat.emissiveIntensity = 1.5 + st.highlightBlend * 0.65;
        }

        st.interiorLight.intensity = st.config.baseLightIntensity + st.highlightBlend * 4.5 + flashGlow * 5.0;
        st.entryGlowMat.opacity = 0.22 + st.highlightBlend * 0.42 + flashGlow * 0.32;
        st.doorPoolMat.opacity = 0.32 + st.highlightBlend * 0.3 + flashGlow * 0.26;
        st.signMat.emissiveIntensity = 1.0 + st.highlightBlend * 0.6 + flashGlow * 0.35;
        st.trimMat.emissiveIntensity = 0.08 + st.highlightBlend * 0.32 + flashGlow * 0.2;
        st.parapetMat.emissiveIntensity = 0.3 + st.highlightBlend * 0.4 + flashGlow * 0.22;

        if (st.nodTimer > 0) {
          st.nodTimer = Math.max(0, st.nodTimer - dt);
          st.shopkeeperHead.rotation.x = Math.sin(st.nodTimer * 18) * 0.25;
        } else {
          st.shopkeeperHead.rotation.x += (0 - st.shopkeeperHead.rotation.x) * Math.min(1, dt * 8);
          st.shopkeeperHead.position.y = 1.54 + Math.sin(elapsed * 2.2 + st.shopkeeperPhase) * 0.022;
        }

        if (st.pulse.active) {
          st.pulse.age += dt;
          const t = st.pulse.age / st.pulse.duration;
          if (t >= 1) {
            st.pulse.active = false;
            st.pulse.group.visible = false;
          } else {
            const ease = easeOutCubic(t);
            st.pulse.group.position.y = st.pulse.startY + ease * 1.1;
            const ringScale = 0.8 + ease * 2.1;
            st.pulse.ring.scale.set(ringScale, ringScale, 1);
            st.pulse.ringMat.opacity = (1 - t) * 0.85;
            st.pulse.coin.rotation.x += dt * 4.8;
            st.pulse.coinMat.opacity = 1 - Math.max(0, (t - 0.45) * 1.85);
          }
        }
      }

      // 6 shoppers with strict separated lane headway so they never overlap or clip
      for (const s of shoppers) {
        s.cooldown = Math.max(0, s.cooldown - dt);
        let moving = false;

        if (s.state === 'stroll') {
          let blocked = false;
          for (const other of shoppers) {
            if (other.id === s.id || other.state !== 'stroll' || other.laneZ !== s.laneZ) continue;
            const ahead = (other.root.position.x - s.root.position.x) * s.dir;
            if (ahead > 0 && ahead < MIN_HEADWAY_X) {
              blocked = true;
              break;
            }
          }

          if (!blocked) {
            moving = true;
            s.root.position.x += s.dir * s.speed * dt;
          }
          s.root.rotation.y = s.dir === 1 ? Math.PI / 2 : -Math.PI / 2;

          if (!blocked && s.cooldown <= 0 && !s.carryBag.visible) {
            for (let idx = 0; idx < storeRuntimes.length; idx++) {
              if (idx === s.lastVisitedStore) continue;
              const st = storeRuntimes[idx]!;
              if (st.occupiedBy !== null) continue;
              const doorX = st.config.x + st.config.doorOffsetX;
              if (Math.abs(s.root.position.x - doorX) < 0.34) {
                s.state = 'enter';
                s.targetStore = idx;
                s.checkedOut = false;
                st.occupiedBy = s.id;
                break;
              }
            }
          }

          if (s.root.position.x > 10.6) {
            s.root.position.x = -10.2;
            s.carryBag.visible = false;
            s.lastVisitedStore = -1;
          } else if (s.root.position.x < -10.6) {
            s.root.position.x = 10.2;
            s.carryBag.visible = false;
            s.lastVisitedStore = -1;
          }
        } else if (s.state === 'enter' && s.targetStore !== null) {
          moving = true;
          const st = storeRuntimes[s.targetStore]!;
          const doorX = st.config.x + st.config.doorOffsetX;
          const dx = doorX - s.root.position.x;
          const dz = -0.82 - s.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.14) {
            s.state = 'checkout';
            s.stateTimer = 1.05;
            st.nodTimer = 0.95;
            s.root.rotation.y = Math.PI * 0.72;
          } else {
            const step = Math.min(dist, s.speed * 0.95 * dt);
            s.root.position.x += (dx / dist) * step;
            s.root.position.z += (dz / dist) * step;
            s.root.rotation.y = Math.atan2(dx, dz);
          }
        } else if (s.state === 'checkout' && s.targetStore !== null) {
          const st = storeRuntimes[s.targetStore]!;
          s.stateTimer -= dt;
          if (!s.checkedOut && s.stateTimer < 0.6) {
            s.checkedOut = true;
            st.flashTimer = 0.95;
            st.pulse.active = true;
            st.pulse.age = 0;
            st.pulse.group.visible = true;
            st.pulse.group.position.y = st.pulse.startY;
            ambientBubbleTimer = 2.5;
            triggerBubble(s.targetStore);
            s.bagBodyMat.color.setHex(st.config.bagColor);
            s.carryBag.visible = true;
          }
          if (s.stateTimer <= 0) {
            s.state = 'exit';
            st.occupiedBy = null;
          }
        } else if (s.state === 'exit' && s.targetStore !== null) {
          moving = true;
          const st = storeRuntimes[s.targetStore]!;
          const doorX = st.config.x + st.config.doorOffsetX;
          const dx = doorX - s.root.position.x;
          const dz = s.laneZ - s.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.14) {
            s.root.position.z = s.laneZ;
            s.lastVisitedStore = s.targetStore;
            s.targetStore = null;
            s.state = 'stroll';
            s.cooldown = 2.8 + Math.random() * 1.4;
          } else {
            const step = Math.min(dist, s.speed * 0.94 * dt);
            s.root.position.x += (dx / dist) * step;
            s.root.position.z += (dz / dist) * step;
            s.root.rotation.y = Math.atan2(dx, dz);
          }
        }

        if (moving) {
          s.stridePhase += dt * s.speed * 7.2;
          const swing = Math.sin(s.stridePhase) * 0.48;
          s.leftLeg.rotation.x = swing;
          s.rightLeg.rotation.x = -swing;
          s.leftArm.rotation.x = -swing * 0.88;
          s.rightArm.rotation.x = s.carryBag.visible ? 0.2 : swing * 0.88;
          s.body.position.y = Math.abs(Math.sin(s.stridePhase)) * 0.05;
        } else {
          const lerpAmt = Math.min(1, dt * 9);
          s.leftLeg.rotation.x += (0 - s.leftLeg.rotation.x) * lerpAmt;
          s.rightLeg.rotation.x += (0 - s.rightLeg.rotation.x) * lerpAmt;
          s.leftArm.rotation.x += (0.24 - s.leftArm.rotation.x) * lerpAmt;
          s.rightArm.rotation.x += (0.28 - s.rightArm.rotation.x) * lerpAmt;
          s.body.position.y = Math.sin(elapsed * 2.4 + s.id) * 0.016;
        }
      }
    };

    const updateBubbles = (dt: number) => {
      for (const b of bubblePool) {
        if (!b.active) continue;
        b.age += dt;
        const t = b.age / b.duration;
        if (t >= 1) {
          b.active = false;
          b.el.style.opacity = '0';
          continue;
        }
        const st = storeRuntimes[b.storeIndex]!;
        projected.copy(st.roofAnchor).project(camera);
        if (projected.z > 1) {
          b.el.style.opacity = '0';
          continue;
        }
        const rawX = (projected.x * 0.5 + 0.5) * viewW;
        const rawY = (-projected.y * 0.5 + 0.5) * viewH;
        const halfW = Math.max(96, (b.el.offsetWidth || 230) * 0.5 + 10);
        const minX = Math.min(halfW, viewW * 0.5);
        const maxX = Math.max(minX, viewW - halfW);
        const clampedX = Math.max(minX, Math.min(maxX, rawX));
        const eased = easeOutCubic(t);
        const floatY = Math.max(44, rawY - eased * 44);
        const opacity = t < 0.14 ? easeOutCubic(t / 0.14) : t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
        const scale = t < 0.14 ? 0.9 + easeOutCubic(t / 0.14) * 0.1 : 1;
        b.el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${floatY.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
        b.el.style.opacity = opacity.toFixed(3);
      }
    };

    stepScene(0.016);
    renderer.render(scene, camera);
    updateBubbles(0.016);

    const animate = (now: number) => {
      if (contextLost) return;
      rafId = requestAnimationFrame(animate);
      if (document.hidden) {
        lastTime = now;
        return;
      }
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      stepScene(dt);
      renderer.render(scene, camera);
      updateBubbles(dt);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      container.removeEventListener('pointermove', updatePointerAndRaycast);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      for (const b of bubblePool) b.el.remove();
      disposeObjectSubtree(scene, textures);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-gradient-to-b from-[#070b14] via-[#0d1526] to-[#111c33]"
      role="img"
      aria-label="Interactive 3D evening ShopOS street with Sharma Kirana, Rang Boutique, and Volt Electronics storefronts"
    >
      <div
        ref={containerRef}
        data-webgl={webglReady ? 'active' : 'fallback'}
        className="absolute inset-0 h-full w-full"
      />
      <div ref={overlayRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
