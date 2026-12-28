import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ShopType } from '@/types/enums';
import type { StageHandle } from './components/PublicStageContext';
import { frameStreet, streetRegion } from './frameStreet';
import { createPopupDirector, type EventKind, type StoreId } from './popupDirector';
import {
  clamp01,
  computeAwningUnfurl,
  computeDayEndCounters,
  computeShutterClosed,
  computeStockValues,
  easeTowards,
  playWindow,
  rangeProgress,
  scrollProgressForElement,
  smoothstep01,
} from './shopDayJourney';
import { createQueueSimulation, type ShopperAgent } from './shopperRoute';

export type HeroShopType = Exclude<ShopType, 'GENERAL'>;

export interface HeroStage3DProps {
  route: 'landing' | 'login' | 'register';
  signText?: string;
  highlightedShop?: HeroShopType | null;
  loadingShop?: HeroShopType | null;
  motionPaused?: boolean;
  onStoreSelect?: (shopType: HeroShopType) => void;
  onHoverShop?: (shopType: HeroShopType | null) => void;
  onStoreHoverPreload?: () => void;
  signPulseHandlerRef?: MutableRefObject<(() => void) | null>;
  stageHandleRef?: MutableRefObject<StageHandle | null>;
  stageHostRef?: MutableRefObject<HTMLDivElement | null>;
  copyColumnRef?: MutableRefObject<HTMLElement | null>;
  heroContainerRef?: MutableRefObject<HTMLElement | null>;
  heroBoundsRef?: MutableRefObject<HTMLElement | null>;
  journeyTrackRef?: MutableRefObject<HTMLElement | null>;
  chapterRefs?: MutableRefObject<(HTMLElement | null)[]>;
  deckRef?: MutableRefObject<HTMLElement | null>;
  footerRef?: MutableRefObject<HTMLElement | null>;
}

interface StoreConfig {
  id: StoreId;
  type: HeroShopType;
  label: string;
  x: number;
  awningHex: string;
  awningColor: number;
  wallColor: number;
  backGlowColor: number;
  trimColor: number;
  accentHex: string;
  signBg: string;
  signTitle: string;
  billTotal: string;
  bagColor: number;
  keeperPhase: number;
}

const STORES: readonly StoreConfig[] = [
  {
    id: 'kirana',
    type: 'GROCERY',
    label: 'Sharma Kirana',
    x: -4.2,
    awningHex: '#0fa66b',
    awningColor: 0x0fa66b,
    wallColor: 0x223240,
    backGlowColor: 0x5e4a30,
    trimColor: 0x0a6e46,
    accentHex: '#22C98A',
    signBg: '#0b2f24',
    signTitle: 'Sharma Kirana',
    billTotal: '₹695',
    bagColor: 0x0fa66b,
    keeperPhase: 0,
  },
  {
    id: 'apparel',
    type: 'APPAREL',
    label: 'Rang Boutique',
    x: 0,
    awningHex: '#e05d47',
    awningColor: 0xe05d47,
    wallColor: 0x283049,
    backGlowColor: 0x5e3d32,
    trimColor: 0x9e3a24,
    accentHex: '#F0705A',
    signBg: '#361b15',
    signTitle: 'Rang Boutique',
    billTotal: '₹1,348',
    bagColor: 0xe05d47,
    keeperPhase: 2.1,
  },
  {
    id: 'electronics',
    type: 'ELECTRONICS',
    label: 'Volt Electronics',
    x: 4.2,
    awningHex: '#0ea5c6',
    awningColor: 0x0ea5c6,
    wallColor: 0x1e324a,
    backGlowColor: 0x15354c,
    trimColor: 0x0a6f87,
    accentHex: '#22D3EE',
    signBg: '#082936',
    signTitle: 'Volt Electronics',
    billTotal: '₹13,798',
    bagColor: 0x0ea5c6,
    keeperPhase: 4.2,
  },
];

// Event-driven chips triggered strictly when shoppers actually arrive or pay at that counter
const POPUP_DEFS: readonly { id: string; store: StoreId; kind: EventKind; text: string; dot: string }[] = [
  { id: 'k-arr', store: 'kirana', kind: 'arrive', text: 'Atta 5kg × 2 added to bill', dot: '#22C98A' },
  { id: 'k-pay', store: 'kirana', kind: 'paid', text: '₹695 marked paid by UPI', dot: '#f5b530' },
  { id: 'a-arr', store: 'apparel', kind: 'arrive', text: 'Hang-tag printed, size M', dot: '#F0705A' },
  { id: 'a-pay', store: 'apparel', kind: 'paid', text: '₹1,348 paid · Rang Boutique', dot: '#f5b530' },
  { id: 'e-arr', store: 'electronics', kind: 'arrive', text: 'IMEI saved, 12-month warranty', dot: '#22D3EE' },
  { id: 'e-pay', store: 'electronics', kind: 'paid', text: 'GST report ready', dot: '#3b82f6' },
];

const FOV_DEG = 28;
const FRONT_Z = 1.1;
const LAMP_XS = [-6.2, -2.1, 2.1, 6.2] as const;
const TWEEN_MS = 900;
const LEFT_STORE_WALL = -5.9;
const RIGHT_STORE_WALL = 5.9;
const FRAME_MIN_MS = 15.2;
const MOTE_COUNT = 38;
const STRING_BULB_COUNT = 27;

interface StoreRuntime {
  cfg: StoreConfig;
  group: THREE.Group;
  hitBox: THREE.Mesh;
  signCanvas: HTMLCanvasElement;
  signTex: THREE.CanvasTexture;
  signMat: THREE.MeshBasicMaterial;
  signGlowMat: THREE.SpriteMaterial;
  awnA: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  laptopScreenMat: THREE.MeshBasicMaterial;
  backWallMat: THREE.MeshStandardMaterial;
  doorPoolMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  keeperRoot: THREE.Group;
  keeperNeck: THREE.Group;
  keeperShoulder: THREE.Group;
  boutiqueDecor?: THREE.Group;
  registerDecor?: THREE.Group;
  hoverBlend: number;
  paidPulse: number; // 1 -> 0 over ~900ms on 'paid'
  nodTimer: number; // 1 -> 0 over ~1.1s on 'arrive'
  signPulse: number; // 1 -> 0 over 600ms on typing (register only)
}

interface ShopperMesh {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  bag: THREE.Group;
}

declare global {
  interface Window {
    __SHOPOS_STAGE_STATS__?: () => { calls: number; triangles: number; lights: number; pixelRatio: number };
  }
}

function canCreateWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [text.trim() || 'Your Shop'];
  const lines: string[] = [];
  let line = words[0]!;
  for (let i = 1; i < words.length; i++) {
    const next = `${line} ${words[i]}`;
    if (ctx.measureText(next).width <= maxW) line = next;
    else {
      lines.push(line);
      line = words[i]!;
    }
  }
  lines.push(line);
  return lines;
}

function splitGraphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('en-IN', { granularity: 'grapheme' });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

function clipEllipsis(ctx: CanvasRenderingContext2D, line: string, maxW: number): string {
  if (ctx.measureText(line).width <= maxW) return line;
  const parts = splitGraphemes(line);
  while (parts.length > 1 && ctx.measureText(`${parts.join('')}…`).width > maxW) {
    parts.pop();
  }
  return `${parts.join('')}…`;
}

function drawSignCanvas(
  canvas: HTMLCanvasElement,
  rawText: string,
  bg: string,
  accent: string,
  allowWrap: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  const fontFam = '"Anek Latin Variable", "Noto Sans Devanagari", "Nirmala UI", system-ui, -apple-system, sans-serif';
  const maxW = w - 116;
  const text = rawText.trim() || 'Your Shop';

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';

  if (!allowWrap) {
    let fs = 142;
    ctx.font = `700 ${fs}px ${fontFam}`;
    while (fs > 80 && ctx.measureText(text).width > maxW) {
      fs -= 5;
      ctx.font = `700 ${fs}px ${fontFam}`;
    }
    ctx.fillText(clipEllipsis(ctx, text, maxW), w / 2, h / 2 + 4);
    return;
  }

  let fs = 136;
  ctx.font = `700 ${fs}px ${fontFam}`;
  while (fs > 84 && ctx.measureText(text).width > maxW) {
    fs -= 6;
    ctx.font = `700 ${fs}px ${fontFam}`;
  }
  if (ctx.measureText(text).width <= maxW) {
    ctx.fillText(text, w / 2, h / 2 + 4);
    return;
  }

  let lines: string[] = [];
  for (fs = 92; fs >= 48; fs -= 4) {
    ctx.font = `700 ${fs}px ${fontFam}`;
    lines = wrapLines(ctx, text, maxW);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  if (lines.length > 2) lines = [lines[0]!, clipEllipsis(ctx, lines.slice(1).join(' '), maxW)];
  else if (lines.length === 2) lines = [clipEllipsis(ctx, lines[0]!, maxW), clipEllipsis(ctx, lines[1]!, maxW)];
  else lines = [clipEllipsis(ctx, lines[0] ?? text, maxW)];

  const lineGap = fs * 1.12;
  const startY = h / 2 - ((lines.length - 1) * lineGap) / 2 + 2;
  lines.forEach((ln, idx) => ctx.fillText(ln, w / 2, startY + idx * lineGap));
}

function createLaptopTexture(accent: string, totalText: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 200;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c152b';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(10, 10, 300, 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('ShopOS', 24, 30);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(236, 20, 62, 20);

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(12, 60, 296, 66);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(24, 76, 134, 12);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(24, 98, 92, 9);
    ctx.fillStyle = accent;
    ctx.fillRect(228, 72, 62, 42);

    ctx.fillStyle = '#060913';
    ctx.fillRect(10, 138, 300, 50);
    ctx.fillStyle = '#f5b530';
    ctx.font = '700 30px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(totalText, 294, 164);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('PAID', 24, 164);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHaloTexture(inner: string, mid: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, mid);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPavementTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#222c46';
    ctx.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 64) {
      for (let y = 0; y < 256; y += 64) {
        ctx.fillStyle = (x / 64 + y / 64) % 2 === 0 ? '#283452' : '#1d263d';
        ctx.fillRect(x + 2, y + 2, 60, 60);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, 126, 512, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 2);
  return tex;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141c2e';
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) {
      const px = (i * 97) % 512;
      const py = (i * 53) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(px, py, 2, 2);
    }
    ctx.fillStyle = 'rgba(245,184,31,0.52)';
    for (let x = 24; x < 512; x += 128) ctx.fillRect(x, 60, 64, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(10, 1);
  return tex;
}

function createShutterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#364156';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      ctx.fillStyle = '#47556d';
      ctx.fillRect(0, y, 256, 9);
      ctx.fillStyle = '#242d3e';
      ctx.fillRect(0, y + 12, 256, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStatePlateTexture(code: string): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 96;
  drawStatePlate(canvas, code);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, tex };
}

function drawStatePlate(canvas: HTMLCanvasElement, code: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GST', canvas.width / 2, 28);
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 40px ui-monospace, Consolas, monospace';
  ctx.fillText(code || '27', canvas.width / 2, 64);
}

function disposeSceneResources(scene: THREE.Scene, textures: Set<THREE.Texture>): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  scene.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.InstancedMesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.Points
    ) {
      geos.add(obj.geometry);
      const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of ms) mats.add(m);
    } else if (obj instanceof THREE.Sprite) {
      mats.add(obj.material);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of textures) t.dispose();
}

export function HeroStage3D({
  route,
  signText = '',
  highlightedShop = null,
  loadingShop = null,
  motionPaused = false,
  onStoreSelect,
  onHoverShop,
  onStoreHoverPreload,
  signPulseHandlerRef,
  stageHandleRef,
  stageHostRef,
  copyColumnRef,
  heroContainerRef,
  heroBoundsRef,
  journeyTrackRef,
  chapterRefs,
  deckRef,
  footerRef,
}: HeroStage3DProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const popupElsRef = useRef<(HTMLDivElement | null)[]>([]);
  const hitBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hoverBadgeRef = useRef<HTMLDivElement | null>(null);
  const streetHintRef = useRef<HTMLDivElement | null>(null);

  const routeRef = useRef<'landing' | 'login' | 'register'>(route);
  const prevRouteRef = useRef<'landing' | 'login' | 'register'>(route);
  const signTextRef = useRef<string>(signText);
  const highlightRef = useRef<HeroShopType | null>(highlightedShop);
  const loadingRef = useRef<HeroShopType | null>(loadingShop);
  const pausedRef = useRef<boolean>(motionPaused);
  const rayHoverRef = useRef<HeroShopType | null>(null);
  const onSelectRef = useRef(onStoreSelect);
  const onHoverRef = useRef(onHoverShop);
  const onPreloadRef = useRef(onStoreHoverPreload);

  const onRouteChangeRef = useRef<((prev: 'landing' | 'login' | 'register') => void) | null>(null);
  const onSignChangeRef = useRef<(() => void) | null>(null);

  const [webglOk, setWebglOk] = useState(true);
  const [fallbackRemoved, setFallbackRemoved] = useState(false);
  const [canvasShown, setCanvasShown] = useState(false);
  const [isCoarse] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false,
  );

  useEffect(() => {
    highlightRef.current = highlightedShop;
  }, [highlightedShop]);

  useEffect(() => {
    loadingRef.current = loadingShop;
  }, [loadingShop]);

  useEffect(() => {
    pausedRef.current = motionPaused;
  }, [motionPaused]);

  useEffect(() => {
    onSelectRef.current = onStoreSelect;
    onHoverRef.current = onHoverShop;
    onPreloadRef.current = onStoreHoverPreload;
  }, [onStoreSelect, onHoverShop, onStoreHoverPreload]);

  useLayoutEffect(() => {
    const prev = prevRouteRef.current;
    prevRouteRef.current = route;
    routeRef.current = route;
    rayHoverRef.current = null;
    document.body.style.cursor = '';
    onRouteChangeRef.current?.(prev);
  }, [route]);

  useEffect(() => {
    signTextRef.current = signText;
    onSignChangeRef.current?.();
  }, [signText]);

  useEffect(() => {
    const root = rootRef.current;
    const canvasBox = canvasBoxRef.current;
    if (!root || !canvasBox) return;

    if (!canCreateWebGL()) {
      setWebglOk(false);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      console.error('[HeroStage3D] Failed to create WebGLRenderer:', err);
      setWebglOk(false);
      return;
    }

    setWebglOk(true);
    const computePixelRatio = (cssW: number) =>
      Math.min(window.devicePixelRatio || 1, cssW > 1200 ? 1 : 1.25);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Keep NeutralToneMapping; deeper twilight exposure 1.08 (from 1.28)
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(computePixelRatio(root.clientWidth || window.innerWidth));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    canvasBox.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = new Set<THREE.Texture>();
    const track = <T extends THREE.Texture>(t: T): T => {
      textures.add(t);
      return t;
    };

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b1224, 0.015);

    const camera = new THREE.PerspectiveCamera(FOV_DEG, 16 / 9, 0.1, 130);

    // 3 lights ONLY (0 PointLights!): Hemi reduced ~20% (1.9 -> 1.52), frontFill reduced ~25% (0.72 -> 0.54)
    const hemiLight = new THREE.HemisphereLight(0xcce2ff, 0x45537a, 1.52);
    scene.add(hemiLight);

    const sunDir = new THREE.DirectionalLight(0xffe0ad, 1.95);
    sunDir.position.set(7, 12, 11);
    sunDir.castShadow = true;
    sunDir.shadow.mapSize.set(1024, 1024);
    sunDir.shadow.radius = 3;
    sunDir.shadow.bias = -0.0005;
    sunDir.shadow.camera.near = 2;
    sunDir.shadow.camera.far = 36;
    sunDir.shadow.camera.left = -10;
    sunDir.shadow.camera.right = 10;
    sunDir.shadow.camera.top = 7;
    sunDir.shadow.camera.bottom = -3;
    scene.add(sunDir);

    const frontFill = new THREE.DirectionalLight(0xe0ecff, 0.54);
    frontFill.position.set(-2, 4.5, 14);
    frontFill.castShadow = false;
    scene.add(frontFill);

    const haloTex = track(createHaloTexture('rgba(245,184,31,0.92)', 'rgba(245,184,31,0.22)'));
    const doorPoolTex = track(createHaloTexture('rgba(255,214,128,0.62)', 'rgba(245,184,31,0.14)'));
    const pavementTex = track(createPavementTexture());
    const asphaltTex = track(createAsphaltTexture());

    const pavement = new THREE.Mesh(
      new THREE.BoxGeometry(64, 0.14, 4.6),
      new THREE.MeshStandardMaterial({ map: pavementTex, roughness: 0.92, metalness: 0.03 }),
    );
    pavement.position.set(0, -0.07, 0.45);
    pavement.receiveShadow = true;
    scene.add(pavement);

    const kerb = new THREE.Mesh(
      new THREE.BoxGeometry(64, 0.14, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x3b4a69, roughness: 0.88, metalness: 0.04 }),
    );
    kerb.position.set(0, -0.06, 2.78);
    kerb.receiveShadow = true;
    scene.add(kerb);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 28),
      new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.95, metalness: 0.02 }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.14, 16.8);
    road.receiveShadow = true;
    scene.add(road);

    const bgSpecs: [number, number, number, number, number][] = [
      [-10.4, 5.0, 3.8, 2.4, -5.0],
      [-6.0, 5.5, 3.2, 2.2, -5.0],
      [-1.8, 6.1, 3.4, 2.2, -4.9],
      [2.4, 7.4, 3.8, 2.4, -5.4],
      [6.6, 6.3, 3.6, 2.2, -4.9],
      [10.8, 5.3, 3.8, 2.4, -4.7],
      [14.8, 4.9, 3.6, 2.2, -5.0],
    ];
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    const bgInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x1b2640, roughness: 0.94 }),
      bgSpecs.length,
    );
    bgSpecs.forEach(([bx, bh, bw, bd, bz], i) => {
      dummy.position.set(bx, bh / 2 - 0.14, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      bgInst.setMatrixAt(i, dummy.matrix);
    });
    bgInst.instanceMatrix.needsUpdate = true;
    scene.add(bgInst);

    const winWarmPositions: [number, number, number][] = [];
    const winCoolPositions: [number, number, number][] = [];
    for (const [bx, bh, bw, bd, bz] of bgSpecs) {
      if (bx < -8) continue;
      for (let wy = 1.2; wy < bh - 0.6; wy += 0.95) {
        for (let wx = -bw * 0.34; wx <= bw * 0.34; wx += 0.62) {
          const s = Math.sin(bx * 2.9 + wy * 3.3 + wx * 4.7);
          if (s > 0.42) winWarmPositions.push([bx + wx, wy, bz + bd / 2 + 0.02]);
          else if (s < -0.58) winCoolPositions.push([bx + wx, wy, bz + bd / 2 + 0.02]);
        }
      }
    }
    const winGeo = new THREE.PlaneGeometry(0.26, 0.36);
    const makeWindowInst = (coords: [number, number, number][], color: number, opacity: number) => {
      if (coords.length === 0) return;
      const inst = new THREE.InstancedMesh(
        winGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity }),
        coords.length,
      );
      coords.forEach(([x, y, z], i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      scene.add(inst);
    };
    makeWindowInst(winWarmPositions, 0xfcd34d, 0.56);
    makeWindowInst(winCoolPositions, 0x93c5fd, 0.42);

    const sharedFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.55 });
    const sharedStepMat = new THREE.MeshStandardMaterial({ color: 0x2c3852, roughness: 0.82 });
    const sharedCounterBodyMat = new THREE.MeshStandardMaterial({ color: 0x1b2742, roughness: 0.55 });
    const sharedCounterTopMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.42 });
    const sharedAluMat = new THREE.MeshStandardMaterial({ color: 0xbac7d6, metalness: 0.72, roughness: 0.3 });
    const sharedSkinMat = new THREE.MeshStandardMaterial({ color: 0xe3b088, roughness: 0.6 });
    const sharedHairMat = new THREE.MeshStandardMaterial({ color: 0x181c28, roughness: 0.75 });
    const sharedShadowMat = new THREE.MeshBasicMaterial({ color: 0x050812, transparent: true, opacity: 0.5, depthWrite: false });
    const sharedShadowGeo = new THREE.CircleGeometry(0.28, 12);
    const sharedLegGeo = new THREE.CapsuleGeometry(0.064, 0.36, 4, 8);
    const sharedArmGeo = new THREE.CapsuleGeometry(0.05, 0.28, 4, 8);
    const sharedTorsoGeo = new THREE.CapsuleGeometry(0.16, 0.34, 5, 10);
    const sharedHeadGeo = new THREE.SphereGeometry(0.135, 10, 10);
    const sharedBagGeo = new THREE.BoxGeometry(0.22, 0.24, 0.12);
    const sharedBagHandleGeo = new THREE.TorusGeometry(0.05, 0.011, 5, 10, Math.PI);
    const sharedBagHandleMat = new THREE.MeshStandardMaterial({ color: 0xfdf8ee, roughness: 0.5 });

    const roofCapGeo = new RoundedBoxGeometry(3.54, 0.16, 2.34, 2, 0.04);
    const awningStripeGeo = new THREE.BoxGeometry(0.41, 0.08, 0.7);
    const awningValanceGeo = new THREE.BoxGeometry(0.39, 0.14, 0.04);
    const ringGeo = new THREE.RingGeometry(0.18, 0.25, 24);
    const hitBoxGeo = new THREE.BoxGeometry(3.52, 4.18, 2.5);
    const hitBoxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

    const storeRuntimes: StoreRuntime[] = [];
    const hitBoxes: THREE.Mesh[] = [];

    for (const cfg of STORES) {
      const group = new THREE.Group();
      group.position.set(cfg.x, 0, 0);

      const wallMat = new THREE.MeshStandardMaterial({ color: cfg.wallColor, roughness: 0.8 });
      const floorMat = new THREE.MeshStandardMaterial({ color: 0x423830, roughness: 0.75 });
      const backWallMat = new THREE.MeshStandardMaterial({ color: cfg.backGlowColor, roughness: 0.75, fog: false });
      const trimMat = new THREE.MeshStandardMaterial({ color: cfg.trimColor, roughness: 0.48, fog: false });
      const awnA = new THREE.MeshStandardMaterial({
        color: cfg.awningColor,
        emissive: new THREE.Color(cfg.awningColor),
        emissiveIntensity: 0.18,
        roughness: 0.5,
        fog: false,
      });
      const awnB = new THREE.MeshStandardMaterial({
        color: 0xeae3d5,
        emissive: 0x1c1711,
        emissiveIntensity: 0.06,
        roughness: 0.56,
        fog: false,
      });

      const intFloor = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.08, 2.18), floorMat);
      intFloor.position.set(0, 0.04, 0);
      intFloor.receiveShadow = true;

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.36, 3.05, 0.16), backWallMat);
      backWall.position.set(0, 1.525, -1.04);
      backWall.receiveShadow = true;

      const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.05, 2.2), wallMat);
      sideWallL.position.set(-1.61, 1.525, 0);
      sideWallL.castShadow = true;
      sideWallL.receiveShadow = true;

      const sideWallR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.05, 2.2), wallMat);
      sideWallR.position.set(1.61, 1.525, 0);
      sideWallR.castShadow = true;
      sideWallR.receiveShadow = true;

      const pierL = new THREE.Mesh(new THREE.BoxGeometry(0.84, 3.05, 0.16), wallMat);
      pierL.position.set(-1.27, 1.525, 1.02);
      const pierR = new THREE.Mesh(new THREE.BoxGeometry(0.84, 3.05, 0.16), wallMat);
      pierR.position.set(1.27, 1.525, 1.02);
      const transom = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.68, 0.18), trimMat);
      transom.position.set(0, 2.71, 1.02);
      const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.38, 0.18), sharedFrameMat);
      doorFrameL.position.set(-0.85, 1.19, 1.02);
      const doorFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.38, 0.18), sharedFrameMat);
      doorFrameR.position.set(0.85, 1.19, 1.02);

      const ceilingGlow = new THREE.Mesh(
        new THREE.BoxGeometry(2.7, 0.06, 0.9),
        new THREE.MeshBasicMaterial({ color: cfg.id === 'electronics' ? 0x99d6ee : 0xf5d69d, fog: false }),
      );
      ceilingGlow.position.set(0, 2.94, 0.12);

      const roof = new THREE.Mesh(roofCapGeo, trimMat);
      roof.position.set(0, 3.12, 0);
      roof.castShadow = true;

      const step = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.36), sharedStepMat);
      step.position.set(0, 0.04, 1.2);
      step.receiveShadow = true;

      group.add(
        intFloor, backWall, sideWallL, sideWallR, pierL, pierR,
        transom, doorFrameL, doorFrameR, ceilingGlow, roof, step,
      );

      // Instanced awning stripes
      const slatA = new THREE.InstancedMesh(awningStripeGeo, awnA, 4);
      const slatB = new THREE.InstancedMesh(awningStripeGeo, awnB, 4);
      const valA = new THREE.InstancedMesh(awningValanceGeo, awnA, 4);
      const valB = new THREE.InstancedMesh(awningValanceGeo, awnB, 4);
      slatA.castShadow = true;
      slatB.castShadow = true;
      for (let i = 0; i < 4; i++) {
        dummy.position.set(-1.435 + i * 2 * 0.41, 2.58, 1.4);
        dummy.rotation.set(0.28, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slatA.setMatrixAt(i, dummy.matrix);
        dummy.position.set(-1.435 + i * 2 * 0.41, 2.41, 1.72);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        valA.setMatrixAt(i, dummy.matrix);

        dummy.position.set(-1.435 + (i * 2 + 1) * 0.41, 2.58, 1.4);
        dummy.rotation.set(0.28, 0, 0);
        dummy.updateMatrix();
        slatB.setMatrixAt(i, dummy.matrix);
        dummy.position.set(-1.435 + (i * 2 + 1) * 0.41, 2.41, 1.72);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        valB.setMatrixAt(i, dummy.matrix);
      }
      slatA.instanceMatrix.needsUpdate = true;
      slatB.instanceMatrix.needsUpdate = true;
      valA.instanceMatrix.needsUpdate = true;
      valB.instanceMatrix.needsUpdate = true;
      group.add(slatA, slatB, valA, valB);

      // Signboard: fog false, toneMapped false
      const signCanvas = document.createElement('canvas');
      signCanvas.width = 1280;
      signCanvas.height = 320;
      const isRegCenter = routeRef.current === 'register' && cfg.id === 'apparel';
      drawSignCanvas(
        signCanvas,
        isRegCenter ? (signTextRef.current.trim() || 'Your Shop') : cfg.signTitle,
        isRegCenter ? '#0b1120' : cfg.signBg,
        isRegCenter ? '#f59e0b' : cfg.accentHex,
        isRegCenter,
      );

      const signTex = track(new THREE.CanvasTexture(signCanvas));
      signTex.colorSpace = THREE.SRGBColorSpace;
      signTex.anisotropy = maxAniso;
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, fog: false });
      const signBox = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.84, 0.14), sharedFrameMat);
      signBox.position.set(0, 3.68, 1.02);
      const signFace = new THREE.Mesh(new THREE.PlaneGeometry(3.14, 0.78), signMat);
      signFace.position.set(0, 3.68, 1.095);
      const struts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), sharedFrameMat, 2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(-1.12, 3.22, 1.02);
      dummy.updateMatrix();
      struts.setMatrixAt(0, dummy.matrix);
      dummy.position.set(1.12, 3.22, 1.02);
      dummy.updateMatrix();
      struts.setMatrixAt(1, dummy.matrix);
      struts.instanceMatrix.needsUpdate = true;
      group.add(signBox, signFace, struts);

      // Pre-allocated glow sprite behind signboard (also powers /register typing pulse!)
      const signGlowMat = new THREE.SpriteMaterial({
        map: haloTex,
        color: new THREE.Color(cfg.accentHex),
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const signGlow = new THREE.Sprite(signGlowMat);
      signGlow.position.set(0, 3.68, 0.92);
      signGlow.scale.set(4.2, 1.6, 1);
      group.add(signGlow);

      const doorPoolMat = new THREE.MeshBasicMaterial({
        map: doorPoolTex,
        color: cfg.id === 'electronics' ? 0x67c8ea : 0xffd27f,
        transparent: true,
        opacity: cfg.id === 'electronics' ? 0.36 : 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const doorPool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.8), doorPoolMat);
      doorPool.rotation.x = -Math.PI / 2;
      doorPool.position.set(0, 0.015, 1.72);
      group.add(doorPool);

      let boutiqueDecor: THREE.Group | undefined;
      let registerDecor: THREE.Group | undefined;

      if (cfg.id === 'kirana') {
        const shelves = new THREE.InstancedMesh(
          new THREE.BoxGeometry(2.4, 0.06, 0.34),
          new THREE.MeshStandardMaterial({ color: 0x7c5532, roughness: 0.72 }),
          3,
        );
        [0.88, 1.46, 2.02].forEach((sy, i) => {
          dummy.position.set(0, sy, -0.72);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          shelves.setMatrixAt(i, dummy.matrix);
        });
        shelves.instanceMatrix.needsUpdate = true;
        group.add(shelves);

        const pkts = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.26, 0.3, 0.2),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x241d11, emissiveIntensity: 0.28, roughness: 0.5, fog: false }),
          18,
        );
        const packCols = [0x0fa66b, 0xf59e0b, 0xe05d47, 0xfef3c7, 0x3b82f6];
        let pi = 0;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 6; c++) {
            dummy.position.set(-0.92 + c * 0.36, 1.06 + r * 0.56, -0.72);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            pkts.setMatrixAt(pi, dummy.matrix);
            pkts.setColorAt(pi, tmpColor.setHex(packCols[(r * 2 + c) % packCols.length]!));
            pi++;
          }
        }
        pkts.instanceMatrix.needsUpdate = true;
        if (pkts.instanceColor) pkts.instanceColor.needsUpdate = true;
        group.add(pkts);

        const sacks = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(0.16, 0.2, 0.46, 10),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }),
          2,
        );
        [0xc49562, 0xb07c49].forEach((col, i) => {
          dummy.position.set(-0.82, 0.23, -0.34 + i * 0.42);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          sacks.setMatrixAt(i, dummy.matrix);
          sacks.setColorAt(i, tmpColor.setHex(col));
        });
        sacks.instanceMatrix.needsUpdate = true;
        if (sacks.instanceColor) sacks.instanceColor.needsUpdate = true;
        group.add(sacks);
      } else if (cfg.id === 'apparel') {
        boutiqueDecor = new THREE.Group();
        const foldShelf = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.06, 0.38),
          new THREE.MeshStandardMaterial({ color: 0x704b2d, roughness: 0.72 }),
        );
        foldShelf.position.set(0.75, 1.48, -0.72);
        boutiqueDecor.add(foldShelf);

        const folds = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.42, 0.14, 0.3),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x241b16, emissiveIntensity: 0.25, fog: false }),
          4,
        );
        [0xf59e0b, 0x2563eb, 0xe05d47, 0x0fa66b].forEach((col, i) => {
          dummy.position.set(0.75, 1.58 + i * 0.145, -0.72);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          folds.setMatrixAt(i, dummy.matrix);
          folds.setColorAt(i, tmpColor.setHex(col));
        });
        folds.instanceMatrix.needsUpdate = true;
        if (folds.instanceColor) folds.instanceColor.needsUpdate = true;
        boutiqueDecor.add(folds);

        const rail = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 1.45, 8),
          new THREE.MeshStandardMaterial({ color: 0xe6bc68, metalness: 0.72, roughness: 0.3 }),
        );
        rail.rotation.z = Math.PI / 2;
        rail.position.set(-0.6, 1.82, -0.68);
        boutiqueDecor.add(rail);

        const kurtas = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.22, 0.85, 0.16),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x241915, emissiveIntensity: 0.22, fog: false }),
          5,
        );
        [0xe05d47, 0x2563eb, 0xf59e0b, 0x0fa66b, 0xeae3d5].forEach((col, i) => {
          dummy.position.set(-1.08 + i * 0.26, 1.35, -0.68);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          kurtas.setMatrixAt(i, dummy.matrix);
          kurtas.setColorAt(i, tmpColor.setHex(col));
        });
        kurtas.instanceMatrix.needsUpdate = true;
        if (kurtas.instanceColor) kurtas.instanceColor.needsUpdate = true;
        boutiqueDecor.add(kurtas);

        const mannequins = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(0.11, 0.15, 0.72, 10),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x201511, emissiveIntensity: 0.22, fog: false }),
          2,
        );
        [[-0.28, 0xe05d47], [0.06, 0x2563eb]].forEach(([mz, col], i) => {
          dummy.position.set(-0.78, 0.44, mz!);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          mannequins.setMatrixAt(i, dummy.matrix);
          mannequins.setColorAt(i, tmpColor.setHex(col!));
        });
        mannequins.instanceMatrix.needsUpdate = true;
        if (mannequins.instanceColor) mannequins.instanceColor.needsUpdate = true;
        boutiqueDecor.add(mannequins);

        registerDecor = new THREE.Group();
        const neutralShelves = new THREE.InstancedMesh(
          new THREE.BoxGeometry(2.5, 0.06, 0.34),
          new THREE.MeshStandardMaterial({ color: 0x76859b, roughness: 0.55 }),
          3,
        );
        [0.88, 1.48, 2.04].forEach((sy, i) => {
          dummy.position.set(0, sy, -0.72);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          neutralShelves.setMatrixAt(i, dummy.matrix);
        });
        neutralShelves.instanceMatrix.needsUpdate = true;
        registerDecor.add(neutralShelves);

        const genInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.26, 0.28, 0.22),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, emissive: 0x241a0d, emissiveIntensity: 0.26, fog: false }),
          18,
        );
        const genPalette = [0xf59e0b, 0x0fa66b, 0x0ea5c6, 0xeae3d5, 0x94a3b8, 0xe05d47];
        let gi = 0;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 6; c++) {
            dummy.position.set(-0.95 + c * 0.38, 1.05 + r * 0.58, -0.72);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 0.85 + ((r + c) % 3) * 0.12, 1);
            dummy.updateMatrix();
            genInst.setMatrixAt(gi, dummy.matrix);
            genInst.setColorAt(gi, tmpColor.setHex(genPalette[(r * 2 + c) % genPalette.length]!));
            gi++;
          }
        }
        genInst.instanceMatrix.needsUpdate = true;
        if (genInst.instanceColor) genInst.instanceColor.needsUpdate = true;
        registerDecor.add(genInst);

        boutiqueDecor.visible = !isRegCenter;
        registerDecor.visible = isRegCenter;
        group.add(boutiqueDecor, registerDecor);
      } else {
        // Volt blue panel toned down from washed #66c7f4 toward deeper rich #3f8fc0 on screen
        const tv = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.78, 0.06),
          new THREE.MeshStandardMaterial({ color: 0x10283d, emissive: 0x2b7cb0, emissiveIntensity: 0.92, fog: false }),
        );
        tv.position.set(-0.36, 1.98, -0.88);
        group.add(tv);

        const eShelves = new THREE.InstancedMesh(
          new THREE.BoxGeometry(2.5, 0.05, 0.34),
          new THREE.MeshStandardMaterial({ color: 0x52647d, roughness: 0.48 }),
          2,
        );
        [0.84, 1.34].forEach((sy, i) => {
          dummy.position.set(0, sy, -0.72);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          eShelves.setMatrixAt(i, dummy.matrix);
        });
        eShelves.instanceMatrix.needsUpdate = true;
        group.add(eShelves);

        const instBoxes = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.26, 0.28, 0.2),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0c3c57, emissiveIntensity: 0.25, roughness: 0.44, fog: false }),
          14,
        );
        const boxPalette = [0x0ea5c6, 0xcbd5e1, 0x2563eb, 0x3f8fc0, 0x1e293b, 0xe2e8f0];
        let bi = 0;
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 7; c++) {
            dummy.position.set(-1.02 + c * 0.34, 1.0 + r * 0.5, -0.74);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 0.9 + ((r + c) % 2) * 0.16, 1);
            dummy.updateMatrix();
            instBoxes.setMatrixAt(bi, dummy.matrix);
            instBoxes.setColorAt(bi, tmpColor.setHex(boxPalette[(r * 3 + c) % boxPalette.length]!));
            bi++;
          }
        }
        instBoxes.instanceMatrix.needsUpdate = true;
        if (instBoxes.instanceColor) instBoxes.instanceColor.needsUpdate = true;
        group.add(instBoxes);

        const pods = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.26, 0.78, 0.24),
          new THREE.MeshStandardMaterial({ color: 0x1a2538, roughness: 0.44 }),
          2,
        );
        const instPhones = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.11, 0.2, 0.024),
          new THREE.MeshStandardMaterial({ color: 0x0ea5c6, emissive: 0x3f8fc0, emissiveIntensity: 0.92, fog: false }),
          10,
        );
        for (let i = 0; i < 8; i++) {
          dummy.position.set(-0.98 + i * 0.28, 1.46, -0.58);
          dummy.rotation.set(-0.18, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          instPhones.setMatrixAt(i, dummy.matrix);
        }
        for (let p = 0; p < 2; p++) {
          const pz = -0.34 + p * 0.34;
          dummy.position.set(-0.78, 0.39, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          pods.setMatrixAt(p, dummy.matrix);
          dummy.position.set(-0.78, 0.89, pz + 0.02);
          dummy.rotation.set(-0.32, 0, 0);
          dummy.scale.set(1.1, 1.1, 1);
          dummy.updateMatrix();
          instPhones.setMatrixAt(8 + p, dummy.matrix);
        }
        pods.instanceMatrix.needsUpdate = true;
        instPhones.instanceMatrix.needsUpdate = true;
        group.add(pods, instPhones);
      }

      // Billing counter + per-store laptop screen (fog false, toneMapped false) + articulated shopkeeper
      const counter = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.82, 0.46), sharedCounterBodyMat);
      counter.position.set(0.42, 0.41, -0.18);
      const counterTop = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.52), sharedCounterTopMat);
      counterTop.position.set(0.42, 0.85, -0.18);

      const laptopTex = track(createLaptopTexture(cfg.accentHex, cfg.billTotal));
      const laptopScreenMat = new THREE.MeshBasicMaterial({
        map: laptopTex,
        color: 0xffffff,
        toneMapped: false,
        fog: false,
      });
      const laptopGroup = new THREE.Group();
      laptopGroup.position.set(0.4, 0.89, -0.1);
      const lBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.3), sharedAluMat);
      const lLid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.022), sharedAluMat);
      lLid.position.set(0, 0.16, -0.14);
      lLid.rotation.x = -0.12;
      const lScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), laptopScreenMat);
      lScreen.position.set(0, 0.16, -0.125);
      lScreen.rotation.x = -0.12;
      laptopGroup.add(lBase, lLid, lScreen);

      // Pre-allocated additive payment ring rising from the counter on 'paid'
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        side: THREE.DoubleSide,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(0.4, 0.94, -0.05);
      ringMesh.visible = false;

      // Shopkeeper with neck & shoulder pivot groups (breathing, head turn, nod, welcome gesture)
      const keeperRoot = new THREE.Group();
      keeperRoot.position.set(0.4, 1.04, -0.58);
      const kTorso = new THREE.Mesh(sharedTorsoGeo, awnA);
      const keeperNeck = new THREE.Group();
      keeperNeck.position.set(0, 0.32, 0);
      const kHead = new THREE.Mesh(sharedHeadGeo, sharedSkinMat);
      kHead.position.set(0, 0.12, 0);
      keeperNeck.add(kHead);

      const keeperShoulder = new THREE.Group();
      keeperShoulder.position.set(-0.2, 0.18, 0.02);
      const kArm = new THREE.Mesh(sharedArmGeo, awnA);
      kArm.position.set(0, -0.15, 0);
      const kHand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), sharedSkinMat);
      kHand.position.set(0, -0.32, 0);
      keeperShoulder.add(kArm, kHand);

      keeperRoot.add(kTorso, keeperNeck, keeperShoulder);

      const hitBox = new THREE.Mesh(hitBoxGeo, hitBoxMat);
      hitBox.position.set(0, 2.09, 0.55);
      hitBox.userData.shopType = cfg.type;
      hitBoxes.push(hitBox);

      group.add(counter, counterTop, laptopGroup, ringMesh, keeperRoot, hitBox);
      scene.add(group);

      storeRuntimes.push({
        cfg,
        group,
        hitBox,
        signCanvas,
        signTex,
        signMat,
        signGlowMat,
        awnA,
        trimMat,
        laptopScreenMat,
        backWallMat,
        doorPoolMat,
        ringMesh,
        ringMat,
        keeperRoot,
        keeperNeck,
        keeperShoulder,
        boutiqueDecor,
        registerDecor,
        hoverBlend: 0,
        paidPulse: 0,
        nodTimer: 0,
        signPulse: 0,
      });
    }

    const syncCenterStoreMode = () => {
      const centerRt = storeRuntimes[1];
      if (!centerRt) return;
      const isReg = routeRef.current === 'register';
      drawSignCanvas(
        centerRt.signCanvas,
        isReg ? (signTextRef.current.trim() || 'Your Shop') : centerRt.cfg.signTitle,
        isReg ? '#0b1120' : centerRt.cfg.signBg,
        isReg ? '#f59e0b' : centerRt.cfg.accentHex,
        isReg,
      );
      centerRt.signTex.needsUpdate = true;

      const awnHex = isReg ? 0xd98a0b : centerRt.cfg.awningColor;
      const trimHex = isReg ? 0x995f08 : centerRt.cfg.trimColor;
      centerRt.awnA.color.setHex(awnHex);
      centerRt.awnA.emissive.setHex(awnHex);
      centerRt.trimMat.color.setHex(trimHex);
      centerRt.signGlowMat.color.setHex(isReg ? 0xf5b530 : 0xf0705a);

      if (centerRt.boutiqueDecor) centerRt.boutiqueDecor.visible = !isReg;
      if (centerRt.registerDecor) centerRt.registerDecor.visible = isReg;
      statePlateMesh.visible = isReg;
    };

    // ── Pre-created Journey Props inside Sharma Kirana (created at startup; zero light toggles!) ──
    const kiranaGroup = storeRuntimes[0]!.group;
    const shutterTex = track(createShutterTexture());
    const shutterPivot = new THREE.Group();
    shutterPivot.position.set(0, 2.38, 1.05);
    const shutterMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 2.38, 0.05),
      new THREE.MeshStandardMaterial({ map: shutterTex, metalness: 0.45, roughness: 0.55 }),
    );
    shutterMesh.position.y = -1.19;
    shutterPivot.add(shutterMesh);
    shutterPivot.scale.y = 0.001;
    shutterPivot.visible = false;
    kiranaGroup.add(shutterPivot);

    // Lifting Atta 5kg bag (Ch2 Stock & Barcode)
    const attaBagMat = new THREE.MeshStandardMaterial({ color: 0xd9a773, emissive: 0x1a140c, emissiveIntensity: 0.16, roughness: 0.72 });
    const attaBagMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.22), attaBagMat);
    attaBagMesh.position.set(-0.28, 1.06, -0.68);
    attaBagMesh.visible = false;
    const attaBand = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.1, 0.23), new THREE.MeshBasicMaterial({ color: 0x22c98a, toneMapped: false, fog: false }));
    attaBand.position.y = 0.12;
    attaBagMesh.add(attaBand);
    kiranaGroup.add(attaBagMesh);

    // Shopkeeper barcode phone + green laser plane (Ch2)
    const scanPhone = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.2, 0.024),
      new THREE.MeshBasicMaterial({ color: 0x0f172a }),
    );
    scanPhone.position.set(-0.08, -0.22, 0.16);
    scanPhone.visible = false;
    const scanBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.03),
      new THREE.MeshBasicMaterial({
        color: 0x22c98a,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    scanBeam.position.set(-0.26, -0.22, 0.2);
    scanBeam.visible = false;
    storeRuntimes[0]!.keeperShoulder.add(scanPhone, scanBeam);

    // 3 hopping basket-to-counter items (Ch3 Busy Counter)
    const hopItems: THREE.Mesh[] = [0x22c98a, 0xf59e0b, 0xe05d47].map((col) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.22, 0.14),
        new THREE.MeshBasicMaterial({ color: col, toneMapped: false, fog: false }),
      );
      m.visible = false;
      kiranaGroup.add(m);
      return m;
    });

    // Small 3D GST State Code plate on /register center counter (flips when state changes)
    const statePlate = createStatePlateTexture('27');
    track(statePlate.tex);
    const statePlateMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.2, 0.02),
      new THREE.MeshBasicMaterial({ map: statePlate.tex, toneMapped: false, fog: false }),
    );
    statePlateMesh.position.set(-0.06, 0.96, 0.05);
    statePlateMesh.visible = routeRef.current === 'register';
    storeRuntimes[1]!.group.add(statePlateMesh);
    let plateFlipTimer = 0;
    let lastWaveAt = 0;
    let authPendingGlow = 0;
    let loginFocusGlow = 0;
    let pendingTarget = 0;
    let loginFocusTarget = 0;

    // ── Single Scroll Clock State (cached offsets refreshed by ResizeObserver & fonts.ready) ──
    let scrollTargetY = typeof window !== 'undefined' ? window.scrollY : 0;
    let easedScrollY = scrollTargetY;
    let lastWrittenJourneyP = -1;
    let lastJourneyPForOverlay = 0;
    let lastWrittenChapterP: [number, number, number, number] = [-1, -1, -1, -1];
    let lastDeckP = -1;
    let lastFooterP = -1;
    const cached = {
      trackTop: 0,
      trackEnd: 2400,
      heroEnd: 700,
      chRanges: [
        { start: 700, end: 1500 },
        { start: 1500, end: 2300 },
        { start: 2300, end: 3100 },
        { start: 3100, end: 3900 },
      ] as [
        { start: number; end: number },
        { start: number; end: number },
        { start: number; end: number },
        { start: number; end: number },
      ],
      deckTop: 4000,
      deckH: 600,
      footerTop: 4800,
      footerH: 360,
    };

    const refreshCachedOffsets = () => {
      const sy = typeof window !== 'undefined' ? window.scrollY : 0;
      const trackEl = journeyTrackRef?.current;
      if (trackEl) {
        const r = trackEl.getBoundingClientRect();
        cached.trackTop = r.top + sy;
        cached.trackEnd = cached.trackTop + r.height;
      }
      const heroEl = heroBoundsRef?.current;
      if (heroEl) {
        const r = heroEl.getBoundingClientRect();
        cached.heroEnd = r.bottom + sy;
      }
      for (let i = 0; i < 4; i++) {
        const cel = chapterRefs?.current[i];
        if (cel) {
          const r = cel.getBoundingClientRect();
          const st = r.top + sy - vh * 0.55;
          const en = r.bottom + sy - vh * 0.55;
          cached.chRanges[i] = { start: st, end: Math.max(st + 120, en) };
        }
      }
      const dEl = deckRef?.current;
      if (dEl) {
        const r = dEl.getBoundingClientRect();
        cached.deckTop = r.top + sy;
        cached.deckH = r.height;
      }
      const fEl = footerRef?.current;
      if (fEl) {
        const r = fEl.getBoundingClientRect();
        cached.footerTop = r.top + sy;
        cached.footerH = r.height;
      }
    };

    const onScrollPassive = () => {
      scrollTargetY = window.scrollY || 0;
    };
    window.addEventListener('scroll', onScrollPassive, { passive: true });

    // Instanced streetlamps (inner pair + outer pair)
    const poleGeo = new THREE.CylinderGeometry(0.038, 0.056, 3.05, 8);
    const bulbGeo = new THREE.SphereGeometry(0.09, 8, 8);
    const poolGeo = new THREE.PlaneGeometry(2.8, 2.0);
    const makeLampPair = (xs: [number, number]) => {
      const g = new THREE.Group();
      const poles = new THREE.InstancedMesh(
        poleGeo,
        new THREE.MeshStandardMaterial({ color: 0x162038, metalness: 0.72, roughness: 0.36 }),
        2,
      );
      const bulbs = new THREE.InstancedMesh(
        bulbGeo,
        new THREE.MeshBasicMaterial({ color: 0xfde68a, toneMapped: false, fog: false }),
        2,
      );
      const pools = new THREE.InstancedMesh(
        poolGeo,
        new THREE.MeshBasicMaterial({
          map: doorPoolTex,
          color: 0xf5b81f,
          transparent: true,
          opacity: 0.24,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        2,
      );
      const hMat = new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xf5b81f,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      xs.forEach((lx, i) => {
        dummy.position.set(lx, 1.525, 2.68);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lx, 3.1, 2.68);
        dummy.updateMatrix();
        bulbs.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lx, 0.014, 2.33);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        pools.setMatrixAt(i, dummy.matrix);

        const halo = new THREE.Sprite(hMat);
        halo.position.set(lx, 3.1, 2.68);
        halo.scale.set(1.4, 1.4, 1);
        g.add(halo);
      });
      poles.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
      pools.instanceMatrix.needsUpdate = true;
      g.add(poles, bulbs, pools);
      scene.add(g);
      return g;
    };
    makeLampPair([LAMP_XS[1], LAMP_XS[2]]);
    const outerLampGroup = makeLampPair([LAMP_XS[0], LAMP_XS[3]]);

    // Shallow overhead cafe string lights between lamp heads (1 InstancedMesh, clear of signs & awnings!)
    const stringGeo = new THREE.SphereGeometry(0.044, 6, 6);
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
    const stringInst = new THREE.InstancedMesh(stringGeo, stringMat, STRING_BULB_COUNT);
    const bulbPhases: number[] = [];
    let sbi = 0;
    for (let seg = 0; seg < 3; seg++) {
      const x0 = LAMP_XS[seg]!;
      const x1 = LAMP_XS[seg + 1]!;
      for (let k = 1; k <= 9; k++) {
        const u = k / 10;
        const bx = x0 + (x1 - x0) * u;
        const sag = 4 * u * (1 - u) * 0.24; // shallow swag y = 3.10 -> 2.86 at z = 2.68
        dummy.position.set(bx, 3.1 - sag, 2.68);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stringInst.setMatrixAt(sbi, dummy.matrix);
        bulbPhases.push(sbi * 0.72);
        stringInst.setColorAt(sbi, tmpColor.setHex(0xfde68a));
        sbi++;
      }
    }
    stringInst.instanceMatrix.needsUpdate = true;
    if (stringInst.instanceColor) stringInst.instanceColor.needsUpdate = true;
    scene.add(stringInst);

    // 38 warm floating motes near the lamps (THREE.Points, in-place Float32Array updates!)
    const motePositions = new Float32Array(MOTE_COUNT * 3);
    const moteBaseX = new Float32Array(MOTE_COUNT);
    const moteBaseY = new Float32Array(MOTE_COUNT);
    const motePhase = new Float32Array(MOTE_COUNT);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const lampX = LAMP_XS[i % LAMP_XS.length]!;
      const seed = (i * 0.6180339887) % 1;
      const bx = lampX + (Math.sin(i * 4.3) * 0.85);
      const by = 0.9 + seed * 2.45;
      const bz = 2.2 + Math.cos(i * 2.7) * 0.55;
      moteBaseX[i] = bx;
      moteBaseY[i] = by;
      motePhase[i] = i * 1.13;
      motePositions[i * 3] = bx;
      motePositions[i * 3 + 1] = by;
      motePositions[i * 3 + 2] = bz;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motePoints = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        map: haloTex,
        color: 0xfbd38d,
        size: 0.22,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    scene.add(motePoints);

    // Event-driven queue simulation (6 shoppers on / & /login; 3 pooled on /register!)
    const sim = createQueueSimulation([-4.2, 0, 4.2]);
    const outfitCols = [0x0fa66b, 0x2563eb, 0xe05d47, 0xd98a0b, 0x0ea5c6, 0xcbd5e1];
    const pantCols = [0x1e293b, 0x334155, 0x0f172a, 0x3f4a63];

    const buildShopperMesh = (shopIndex: 0 | 1 | 2, colorIdx: number): ShopperMesh => {
      const sRoot = new THREE.Group();
      sRoot.scale.setScalar(0.94 + (colorIdx % 3) * 0.04);

      const shadow = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.015;
      const body = new THREE.Group();
      sRoot.add(shadow, body);

      const sMat = new THREE.MeshStandardMaterial({
        color: outfitCols[colorIdx % outfitCols.length]!,
        emissive: new THREE.Color(outfitCols[colorIdx % outfitCols.length]!),
        emissiveIntensity: 0.12,
        roughness: 0.54,
      });
      const pMat = new THREE.MeshStandardMaterial({ color: pantCols[colorIdx % pantCols.length]!, roughness: 0.72 });

      const leftLeg = new THREE.Group();
      leftLeg.position.set(-0.085, 0.56, 0);
      const ll = new THREE.Mesh(sharedLegGeo, pMat);
      ll.position.y = -0.26;
      leftLeg.add(ll);

      const rightLeg = new THREE.Group();
      rightLeg.position.set(0.085, 0.56, 0);
      const rl = new THREE.Mesh(sharedLegGeo, pMat);
      rl.position.y = -0.26;
      rightLeg.add(rl);

      const torso = new THREE.Mesh(sharedTorsoGeo, sMat);
      torso.position.y = 0.86;
      torso.castShadow = false;

      const head = new THREE.Mesh(sharedHeadGeo, sharedSkinMat);
      head.position.y = 1.29;
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        sharedHairMat,
      );
      hair.position.y = 1.31;

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.2, 1.03, 0);
      const la = new THREE.Mesh(sharedArmGeo, sMat);
      la.position.y = -0.17;
      leftArm.add(la);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.2, 1.03, 0);
      const ra = new THREE.Mesh(sharedArmGeo, sMat);
      ra.position.y = -0.17;

      const bag = new THREE.Group();
      bag.visible = false;
      bag.position.set(0.03, -0.34, 0.04);
      const bagMat = new THREE.MeshStandardMaterial({ color: STORES[shopIndex]!.bagColor, roughness: 0.45 });
      const bBody = new THREE.Mesh(sharedBagGeo, bagMat);
      bBody.position.y = -0.12;
      const bHandle = new THREE.Mesh(sharedBagHandleGeo, sharedBagHandleMat);
      bag.add(bBody, bHandle);
      rightArm.add(ra, bag);

      body.add(leftLeg, rightLeg, torso, head, hair, leftArm, rightArm);
      scene.add(sRoot);
      return { root: sRoot, body, leftLeg, rightLeg, leftArm, rightArm, bag };
    };

    const landingMeshes = sim.landingAgents.map((a, i) => buildShopperMesh(a.shopIndex, i));
    const registerMeshes = sim.registerAgents.map((a, i) => buildShopperMesh(a.shopIndex, i + 1));

    const animateShopperPool = (agents: ShopperAgent[], meshes: ShopperMesh[], visible: boolean, isDesktopLanding: boolean) => {
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i]!;
        const sm = meshes[i]!;
        if (!visible || (isDesktopLanding && a.x < -6.35)) {
          sm.root.visible = false;
          continue;
        }
        sm.root.visible = true;
        const footY = a.z < 1.02 ? 0.08 : a.z < 1.32 ? 0.08 * ((1.32 - a.z) / 0.3) : 0;
        sm.root.position.set(a.x, footY, a.z);
        sm.root.rotation.y = a.yaw;
        sm.bag.visible = a.hasBag;

        if (a.walking) {
          const swing = Math.sin(a.distance * 4.3) * 0.54;
          sm.leftLeg.rotation.x = swing;
          sm.rightLeg.rotation.x = -swing;
          sm.leftArm.rotation.x = -swing * 0.85;
          sm.rightArm.rotation.x = a.hasBag ? 0.18 : swing * 0.85;
          sm.bag.rotation.z = a.hasBag ? Math.sin(a.distance * 4.3) * 0.15 : 0;
          sm.body.position.y = Math.abs(Math.sin(a.distance * 4.3)) * 0.045;
        } else {
          sm.leftLeg.rotation.x *= 0.78;
          sm.rightLeg.rotation.x *= 0.78;
          sm.leftArm.rotation.x *= 0.78;
          sm.rightArm.rotation.x *= 0.78;
          sm.body.position.y *= 0.78;
        }
      }
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const latestPointer = { x: 0, y: 0, target: null as EventTarget | null, active: false };
    let parallaxTargetX = 0;
    let parallaxTargetY = 0;
    let parallaxX = 0;
    let parallaxY = 0;
    let downPt: { x: number; y: number; shop: HeroShopType } | null = null;
    let lastPreloaded = false;

    const projVec = new THREE.Vector3();
    let vw = Math.max(root.clientWidth || window.innerWidth, 1);
    let vh = Math.max(root.clientHeight || window.innerHeight, 1);
    let lastW = 0;
    let lastH = 0;
    let shellH = 64;
    let leftReservedPx = 0;
    let rightAlignPx = vw - 40;

    const hitTestPoint = (clientX: number, clientY: number, target: EventTarget | null): HeroShopType | null => {
      if (routeRef.current !== 'landing') return null;
      if (
        target instanceof Element &&
        target.closest('a, button, input, select, textarea, [role="button"], .public-stack, .pub-wake-banner, [data-below-fold="true"]')
      ) {
        return null;
      }
      const rect = root.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null;
      }
      pointerNdc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const visibleBoxes = hitBoxes.filter((b) => b.parent?.visible);
      const hits = raycaster.intersectObjects(visibleBoxes, false);
      return (hits[0]?.object.userData.shopType as HeroShopType | undefined) ?? null;
    };

    const getAnchor = (storeId: StoreId) => {
      if (routeRef.current !== 'landing') return null;
      const rt = storeRuntimes.find((r) => r.cfg.id === storeId);
      if (!rt || !rt.group.visible) return null;
      projVec.set(rt.cfg.x, 4.2, FRONT_Z).project(camera);
      if (projVec.z > 1) return null;
      return {
        x: (projVec.x * 0.5 + 0.5) * vw,
        y: (-projVec.y * 0.5 + 0.5) * vh,
      };
    };

    const getActiveHighlight = (): HeroShopType | null =>
      highlightRef.current ?? rayHoverRef.current ?? null;

    const popupItems = POPUP_DEFS.flatMap((def, i) => {
      const el = popupElsRef.current[i];
      return el ? [{ id: def.id, store: def.store, kind: def.kind, el }] : [];
    });

    const director = createPopupDirector(popupItems, {
      anchorFor: getAnchor,
      bounds: () => ({
        left: vw < 1024 ? 16 : leftReservedPx,
        top: vw < 1024 ? 6 : shellH + 8,
        right: vw < 1024 ? vw - 16 : rightAlignPx,
      }),
      isSuppressed: (storeId) => {
        if (loadingRef.current !== null) return false;
        const active = getActiveHighlight();
        if (!active) return false;
        const rt = storeRuntimes.find((r) => r.cfg.id === storeId);
        return rt?.cfg.type === active;
      },
    });

    const curCam = { x: 0, y: 2.05, d: 14, ox: 0, oy: 0 };
    const fromCam = { x: 0, y: 2.05, d: 14, ox: 0, oy: 0 };
    const dstCam = { x: 0, y: 2.05, d: 14, ox: 0, oy: 0 };
    let tweenStart = -1;

    const timer = new THREE.Timer();
    timer.connect(document);

    const emerald = new THREE.Color(0x34d399);
    const gold = new THREE.Color(0xf5b530);
    const whiteTint = new THREE.Color(0xffffff);
    const warmBase = new THREE.Color(0xfde68a);
    const warmDim = new THREE.Color(0xd99b26);

    const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let elapsed = 0;
    let rafId = 0;
    let lastRenderMs = -100;
    let contextLost = false;
    let firstFrameDone = false;
    let removeFallbackTimer: number | null = null;
    let swapTimer: number | null = null;
    let heroOnScreen = true;

    const measureLandingRect = () => {
      if (vw < 1024) {
        leftReservedPx = 8;
        rightAlignPx = vw - 8;
        return;
      }
      const copyEl = copyColumnRef?.current;
      const contEl = heroContainerRef?.current;
      const copyRight = copyEl ? Math.round(copyEl.getBoundingClientRect().right + 40) : Math.round(vw * 0.44);
      let contRight = vw - 40;
      if (contEl) {
        const r = contEl.getBoundingClientRect();
        const padR = parseFloat(getComputedStyle(contEl).paddingRight) || 40;
        contRight = Math.round(r.right - padR);
      }
      leftReservedPx = Math.max(Math.round(vw * 0.4), Math.min(contRight - 280, copyRight));
      rightAlignPx = contRight;
    };

    const clampLandingCam = () => {
      if (routeRef.current !== 'landing' || vw < 1024) return;
      measureLandingRect();
      const maxSpanPx = Math.max(200, rightAlignPx - leftReservedPx);

      camera.position.set(curCam.x, curCam.y, FRONT_Z + curCam.d);
      camera.lookAt(curCam.x, curCam.y, FRONT_Z);
      camera.setViewOffset(vw, vh, curCam.ox, curCam.oy, vw, vh);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      projVec.set(LEFT_STORE_WALL, 2.0, FRONT_Z).project(camera);
      let leftPx = (projVec.x * 0.5 + 0.5) * vw;
      projVec.set(RIGHT_STORE_WALL, 2.0, FRONT_Z).project(camera);
      let rightPx = (projVec.x * 0.5 + 0.5) * vw;
      const spanPx = rightPx - leftPx;

      if (spanPx > maxSpanPx && spanPx > 1) {
        curCam.d *= spanPx / maxSpanPx;
        camera.position.set(curCam.x, curCam.y, FRONT_Z + curCam.d);
        camera.lookAt(curCam.x, curCam.y, FRONT_Z);
        camera.setViewOffset(vw, vh, curCam.ox, curCam.oy, vw, vh);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        projVec.set(LEFT_STORE_WALL, 2.0, FRONT_Z).project(camera);
        leftPx = (projVec.x * 0.5 + 0.5) * vw;
        projVec.set(RIGHT_STORE_WALL, 2.0, FRONT_Z).project(camera);
        rightPx = (projVec.x * 0.5 + 0.5) * vw;
      }

      if (rightPx > rightAlignPx) curCam.ox += rightPx - rightAlignPx;
      else if (leftPx < leftReservedPx) curCam.ox -= leftReservedPx - leftPx;
    };

    const projectOverlays = () => {
      const isLanding = routeRef.current === 'landing';
      const activeHover = getActiveHighlight();
      const loading = loadingRef.current;

      for (let i = 0; i < STORES.length; i++) {
        const btn = hitBtnRefs.current[i];
        const rt = storeRuntimes[i]!;
        if (!btn) continue;
        if (!isLanding || !rt.group.visible) {
          btn.style.display = 'none';
          continue;
        }
        const sx = STORES[i]!.x;
        projVec.set(sx - 1.72, 4.15, FRONT_Z).project(camera);
        const lx = (projVec.x * 0.5 + 0.5) * vw;
        const ty = (-projVec.y * 0.5 + 0.5) * vh;
        projVec.set(sx + 1.72, 0, FRONT_Z).project(camera);
        const rx = (projVec.x * 0.5 + 0.5) * vw;
        const by = (-projVec.y * 0.5 + 0.5) * vh;
        btn.style.display = 'block';
        btn.style.transform = `translate3d(${lx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        btn.style.width = `${Math.max(44, rx - lx).toFixed(1)}px`;
        btn.style.height = `${Math.max(44, by - ty).toFixed(1)}px`;
      }

      const badge = hoverBadgeRef.current;
      if (badge) {
        const rt =
          isLanding && !loading && activeHover
            ? storeRuntimes.find((r) => r.cfg.type === activeHover)
            : undefined;
        if (rt && rt.group.visible) {
          const text = `Open ${rt.cfg.label} →`;
          if (badge.textContent !== text) badge.textContent = text;
          projVec.set(rt.cfg.x, 4.24, FRONT_Z).project(camera);
          const bx = (projVec.x * 0.5 + 0.5) * vw;
          const by = (-projVec.y * 0.5 + 0.5) * vh;
          const bw = badge.offsetWidth || 168;
          const bh = badge.offsetHeight || 30;
          const minX = vw < 1024 ? 12 : leftReservedPx;
          const maxX = vw < 1024 ? vw - 12 - bw : rightAlignPx - bw;
          const clampedX = Math.max(minX, Math.min(maxX, bx - bw / 2));
          const clampedY = Math.max(vw < 1024 ? 6 : shellH + 6, by - bh - 10);
          badge.style.opacity = '1';
          badge.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
        } else {
          badge.style.opacity = '0';
          badge.style.transform = 'translate3d(-9999px, -9999px, 0)';
        }
      }

      const hint = streetHintRef.current;
      if (hint) {
        if (isLanding && vw >= 1024 && lastJourneyPForOverlay < 0.03) {
          projVec.set(0, -0.18, 2.35).project(camera);
          const hx = (projVec.x * 0.5 + 0.5) * vw;
          const hy = Math.min(vh - 28, (-projVec.y * 0.5 + 0.5) * vh + 10);
          const hw = hint.offsetWidth || 190;
          const cx = Math.max(leftReservedPx, Math.min(rightAlignPx - hw, hx - hw / 2));
          hint.style.opacity = '1';
          hint.style.transform = `translate3d(${cx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`;
        } else {
          hint.style.opacity = '0';
        }
      }
    };

    const renderTick = (dt: number, nowMs: number) => {
      const isPaused = pausedRef.current;
      const ambientDt = isPaused ? 0 : dt * (reducedMotion ? 0.5 : 1.0);
      elapsed += ambientDt;
      const isReg = routeRef.current === 'register';
      const isLogin = routeRef.current === 'login';
      const isLanding = routeRef.current === 'landing';

      // Frame-rate independent eased scroll clock (tau = 90ms)
      if (isLanding) {
        easedScrollY = easeTowards(easedScrollY, scrollTargetY, dt > 0 ? dt * 1000 : 16, 90);
      } else {
        easedScrollY = 0;
        scrollTargetY = 0;
      }

      const heroSpan = Math.max(120, (cached.chRanges[0].start || vh) - cached.trackTop);
      const dollyP = isLanding ? clamp01((easedScrollY - cached.trackTop) / heroSpan) : 0;
      const jp = isLanding
        ? rangeProgress(easedScrollY, cached.trackTop, Math.max(cached.trackTop + 1, cached.chRanges[3].end))
        : 0;
      lastJourneyPForOverlay = jp;
      const p1 = isLanding ? rangeProgress(easedScrollY, cached.chRanges[0].start, cached.chRanges[0].end) : 0;
      const p2 = isLanding ? rangeProgress(easedScrollY, cached.chRanges[1].start, cached.chRanges[1].end) : 0;
      const p3 = isLanding ? rangeProgress(easedScrollY, cached.chRanges[2].start, cached.chRanges[2].end) : 0;
      const p4 = isLanding ? rangeProgress(easedScrollY, cached.chRanges[3].start, cached.chRanges[3].end) : 0;

      // Slide fixed stage host smoothly away right before DemoCommandDeck on /
      if (isLanding && stageHostRef?.current) {
        const overscroll = Math.max(0, easedScrollY + vh - cached.trackEnd);
        stageHostRef.current.style.transform = overscroll > 0.5 ? `translate3d(0, ${(-overscroll).toFixed(1)}px, 0)` : '';
        stageHostRef.current.style.visibility = overscroll >= vh ? 'hidden' : 'visible';
      } else if (stageHostRef?.current) {
        stageHostRef.current.style.transform = '';
        stageHostRef.current.style.visibility = 'visible';
      }

      // Sync DOM CSS vars & text readouts purely from eased scroll progress (ZERO setState!)
      if (isLanding) {
        const copyEl = copyColumnRef?.current;
        if (copyEl) {
          if (vw < 1024) {
            copyEl.style.opacity = '';
            copyEl.style.transform = '';
          } else if (Math.abs(dollyP - lastWrittenJourneyP) > 0.001) {
            copyEl.style.opacity = (1 - smoothstep01(dollyP * 1.65)).toFixed(3);
            copyEl.style.transform = `translate3d(0, ${(-dollyP * 42).toFixed(1)}px, 0)`;
          }
        }
        const dayFill = document.querySelector<HTMLElement>('[data-day-fill="true"]');
        if (dayFill) dayFill.style.transform = `scaleX(${Math.max(0.04, jp).toFixed(3)})`;
        const cPs: [number, number, number, number] = [p1, p2, p3, p4];
        for (let i = 0; i < 4; i++) {
          const cp = cPs[i]!;
          if (Math.abs(cp - lastWrittenChapterP[i]!) > 0.002) {
            lastWrittenChapterP[i] = cp;
            const cEl = chapterRefs?.current[i];
            if (cEl) cEl.style.setProperty('--p', cp.toFixed(3));
            const rail = document.querySelector<HTMLElement>(`[data-rail-step="${i}"]`);
            if (rail) {
              const active = cp > 0.05 && cp < 0.99;
              rail.style.color = active ? '#060913' : cp >= 0.99 ? '#fde68a' : '#cbd5e1';
              rail.style.background = active ? '#f59e0b' : 'transparent';
            }
          }
        }
        // Ch2 pure progress-driven stock counts (40 -> 64, 30 -> 28) & laser sweep
        const stk = computeStockValues(p2);
        const attaEl = document.querySelector('[data-atta-val="true"]');
        const dalEl = document.querySelector('[data-dal-val="true"]');
        if (attaEl) attaEl.textContent = String(stk.atta);
        if (dalEl) dalEl.textContent = String(stk.dal);
        const laserEl = document.querySelector<HTMLElement>('[data-scan-laser="true"]');
        if (laserEl) {
          const lw = playWindow(p2);
          laserEl.style.opacity = lw > 0.02 && lw < 0.92 ? '1' : '0';
          laserEl.style.transform = `translateY(${(Math.sin(lw * Math.PI * 2) * 0.5 + 0.5) * 50}px)`;
        }
        // Ch3 pure receipt line reveal
        const rw = playWindow(p3);
        for (let ri = 0; ri < 6; ri++) {
          const row = document.querySelector<HTMLElement>(`[data-receipt-line="${ri}"]`);
          if (row) {
            const k = clamp01((rw - ri * 0.1) / 0.25);
            row.style.opacity = (0.25 + 0.75 * k).toFixed(2);
          }
        }
        // Ch4 day-end counters, bars, and CSV stack
        const de = computeDayEndCounters(p4);
        const sEl = document.querySelector('[data-sales-val="true"]');
        const bEl = document.querySelector('[data-bills-val="true"]');
        const gEl = document.querySelector('[data-profit-val="true"]');
        if (sEl) sEl.textContent = `₹${de.sales.toLocaleString('en-IN')}`;
        if (bEl) bEl.textContent = String(de.bills);
        if (gEl) gEl.textContent = `₹${de.grossProfit.toLocaleString('en-IN')}`;
        const bw = smoothstep01(playWindow(p4));
        for (let bi = 0; bi < 7; bi++) {
          const bar = document.querySelector<SVGRectElement>(`[data-rev-bar="${bi}"]`);
          if (bar) bar.style.transform = `scaleY(${Math.max(0.08, bw).toFixed(3)})`;
        }
        for (let ci = 0; ci < 5; ci++) {
          const chip = document.querySelector<HTMLElement>(`[data-csv-chip="${ci}"]`);
          if (chip) {
            const ck = clamp01((p4 - 0.38 - ci * 0.06) / 0.22);
            chip.style.opacity = (0.35 + 0.65 * ck).toFixed(2);
          }
        }
        // DemoCommandDeck reversible awning unroll (--deck-p)
        const dP = scrollProgressForElement(cached.deckTop - easedScrollY, cached.deckH, vh);
        if (deckRef?.current && Math.abs(dP - lastDeckP) > 0.004) {
          lastDeckP = dP;
          deckRef.current.style.setProperty('--deck-p', dP.toFixed(3));
        }
        // Footer parallax skyline (--sky-y, --cols-y)
        const fP = scrollProgressForElement(cached.footerTop - easedScrollY, cached.footerH, vh);
        if (footerRef?.current && Math.abs(fP - lastFooterP) > 0.004) {
          lastFooterP = fP;
          footerRef.current.style.setProperty('--sky-y', `${((1 - fP) * 26).toFixed(1)}px`);
          footerRef.current.style.setProperty('--cols-y', `${((1 - fP) * 10).toFixed(1)}px`);
        }
        lastWrittenJourneyP = dollyP;
      }

      // Step shopper queue machine & react to 'arrive' and 'paid' events (only when not paused)
      const evs = isPaused ? [] : sim.step(ambientDt, isReg);
      for (const ev of evs) {
        const rt = storeRuntimes[ev.shopIndex]!;
        if (ev.type === 'arrive') {
          rt.nodTimer = 1.1;
          if (isLanding && jp < 0.03) director.emit(rt.cfg.id, 'arrive', nowMs);
        } else if (ev.type === 'paid') {
          rt.paidPulse = 1.0;
          if (isLanding && jp < 0.03) director.emit(rt.cfg.id, 'paid', nowMs);
        }
      }

      // Camera tween
      if (tweenStart >= 0) {
        const p = Math.min(1, (nowMs - tweenStart) / TWEEN_MS);
        const e = easeInOutCubic(p);
        curCam.x = fromCam.x + (dstCam.x - fromCam.x) * e;
        curCam.y = fromCam.y + (dstCam.y - fromCam.y) * e;
        curCam.d = fromCam.d + (dstCam.d - fromCam.d) * e;
        curCam.ox = fromCam.ox + (dstCam.ox - fromCam.ox) * e;
        curCam.oy = fromCam.oy + (dstCam.oy - fromCam.oy) * e;
        if (p >= 1) tweenStart = -1;
      }

      clampLandingCam();

      // Scroll-scrubbed camera dolly into Sharma Kirana (jp > 0 ONLY — exact baseline at jp === 0!)
      let camX = curCam.x;
      let camY = curCam.y;
      let camD = curCam.d;
      let camOx = curCam.ox;
      let camOy = curCam.oy;

      if (isLanding && dollyP > 0.002) {
        const travel = reducedMotion ? 0.65 : 1.0;
        const dE = smoothstep01(dollyP);
        // Dolly toward Sharma Kirana (x = -4.2) keeping the full signboard + awning framed below the navbar
        const shelfClose = smoothstep01(p2) * (1 - smoothstep01(p3)) * 1.15 * travel;
        const targetX = -4.2;
        const targetD = vw >= 1024 ? 10.6 - shelfClose : 11.4 - shelfClose * 0.7;
        const targetOx = vw >= 1024 ? -Math.round(vw * 0.22) : 0;
        const targetOy = vw >= 1024 ? -28 : Math.round(vh * 0.28);
        camX = curCam.x + (targetX - curCam.x) * dE;
        camY = curCam.y + (2.06 - curCam.y) * dE;
        camD = curCam.d + (targetD - curCam.d) * dE;
        camOx = curCam.ox + (targetOx - curCam.ox) * dE;
        camOy = curCam.oy + (targetOy - curCam.oy) * dE;
      }

      // Gentle 9s breathing + damped pointer parallax on /login & /register (disabled under reducedMotion or pause)
      let swayOx = 0;
      let swayOy = 0;
      if ((isLogin || isReg) && !reducedMotion && !isPaused) {
        const pDamp = Math.min(1, dt * 6 || 1);
        parallaxX += (parallaxTargetX - parallaxX) * pDamp;
        parallaxY += (parallaxTargetY - parallaxY) * pDamp;
        const breath = Math.sin(elapsed * ((Math.PI * 2) / 9.0));
        swayOx = Math.max(-8, Math.min(8, breath * 3.5 + (isCoarse ? 0 : parallaxX * 4.5)));
        swayOy = Math.max(-8, Math.min(8, Math.cos(elapsed * ((Math.PI * 2) / 9.0)) * 2.0 + (isCoarse ? 0 : parallaxY * 3.0)));
      }

      camera.position.set(camX, camY, FRONT_Z + camD);
      camera.lookAt(camX, camY, FRONT_Z);
      camera.setViewOffset(vw, vh, camOx + swayOx, camOy + swayOy, vw, vh);
      camera.updateProjectionMatrix();

      // Update pre-created Sharma Kirana journey props (pure functions of progress!)
      const closed = computeShutterClosed(jp, p1, p4);
      shutterPivot.visible = closed > 0.005;
      shutterPivot.scale.y = Math.max(0.001, closed);
      const awnOpen = computeAwningUnfurl(jp, p1);
      storeRuntimes[0]!.awnA.opacity = 0.65 + 0.35 * awnOpen;
      storeRuntimes[0]!.awnA.transparent = awnOpen < 0.999;

      // Atta bag lifts out during Ch2 (Stock & barcode)
      const ch2W = playWindow(p2);
      if (isLanding && p2 > 0.05 && p2 < 0.99) {
        attaBagMesh.visible = true;
        const lift = smoothstep01(clamp01(ch2W / 0.45));
        attaBagMesh.position.set(-0.28 + lift * 0.14, 1.06 + lift * 0.34, -0.68 + lift * 0.46);
        attaBagMesh.rotation.y = lift * 0.25;
        scanPhone.visible = true;
        scanBeam.visible = ch2W > 0.2 && ch2W < 0.85;
        scanBeam.position.y = -0.22 + Math.sin(ch2W * Math.PI * 4) * 0.09;
      } else {
        attaBagMesh.visible = false;
        scanPhone.visible = false;
        scanBeam.visible = false;
      }

      // 3 basket->counter hopping items during Ch3 (Busy counter)
      const ch3W = playWindow(p3);
      for (let hi = 0; hi < 3; hi++) {
        const hp = clamp01((ch3W - hi * 0.22) / 0.32);
        const hm = hopItems[hi]!;
        if (isLanding && hp > 0.01 && hp < 0.99) {
          hm.visible = true;
          hm.position.set(-0.36 + hp * 0.58, 0.94 + Math.sin(hp * Math.PI) * 0.42, 0.56 - hp * 0.68);
        } else {
          hm.visible = false;
        }
      }

      // Lighting mood progression (intensity/color ONLY — zero light toggles!)
      const duskAmt = isLanding ? smoothstep01(p4) : 0;
      const dawnAmt = isLanding && jp > 0.02 ? (1 - smoothstep01(p1 * 1.4)) * 0.35 : 0;
      const warmAfternoon = isLanding ? smoothstep01(p3) * (1 - duskAmt) * 0.28 : 0;
      hemiLight.intensity = 1.52 - dawnAmt * 0.3 - duskAmt * 0.25 + warmAfternoon * 0.15;

      // Update auth reactions smoothing
      authPendingGlow += (pendingTarget - authPendingGlow) * Math.min(1, dt * 8 || 1);
      loginFocusGlow += (loginFocusTarget - loginFocusGlow) * Math.min(1, dt * 8 || 1);
      if (plateFlipTimer > 0) {
        plateFlipTimer = Math.max(0, plateFlipTimer - dt / 0.36);
        statePlateMesh.rotation.y = Math.sin((1 - plateFlipTimer) * Math.PI) * Math.PI;
      } else {
        statePlateMesh.rotation.y = 0;
      }

      // Only allow hero store picking near progress 0!
      if (latestPointer.active && (!isLanding || jp < 0.03)) {
        const hit = hitTestPoint(latestPointer.x, latestPointer.y, latestPointer.target);
        if (hit !== rayHoverRef.current) {
          rayHoverRef.current = hit;
          document.body.style.cursor = hit ? 'pointer' : '';
          if (hit && !lastPreloaded) {
            lastPreloaded = true;
            onPreloadRef.current?.();
          }
        }
      } else if (isLanding && jp >= 0.03 && rayHoverRef.current !== null) {
        rayHoverRef.current = null;
        document.body.style.cursor = '';
      }

      // Gentle out-of-phase breathing on overhead cafe string lights (brighter at dusk/night)
      for (let i = 0; i < STRING_BULB_COUNT; i++) {
        const wave = reducedMotion || isPaused ? 0.78 : 0.5 + 0.5 * Math.sin(elapsed * 1.45 + bulbPhases[i]!);
        tmpColor.lerpColors(warmDim, warmBase, clamp01(wave + duskAmt * 0.25));
        stringInst.setColorAt(i, tmpColor);
      }
      if (stringInst.instanceColor) stringInst.instanceColor.needsUpdate = true;

      // In-place warm mote drift near lamps (paused cleanly when motionPaused)
      const attr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < MOTE_COUNT; i++) {
        const ph = motePhase[i]!;
        arr[i * 3] = moteBaseX[i]! + Math.sin(elapsed * 0.55 + ph) * (reducedMotion ? 0.04 : 0.14);
        arr[i * 3 + 1] = moteBaseY[i]! + Math.cos(elapsed * 0.42 + ph * 1.3) * (reducedMotion ? 0.04 : 0.16);
      }
      attr.needsUpdate = true;

      // Update stores, living shopkeepers, per-store laptop flash & expanding 900ms payment ring
      const activeH = getActiveHighlight() ?? loadingRef.current;
      const allowHighlight = (isLanding && jp < 0.03) || isLogin;
      const anyLoginSpot = isLogin && Boolean(activeH);
      for (const rt of storeRuntimes) {
        const isSpot = allowHighlight && activeH === rt.cfg.type;
        const dimFactor = anyLoginSpot && !isSpot ? 0.55 : 1.0;
        rt.hoverBlend = isSpot ? 1 : 0;
        rt.group.position.y = rt.hoverBlend * 0.06;

        const ph = rt.cfg.keeperPhase;
        rt.keeperRoot.position.y = 1.04 + Math.sin(elapsed * 2.1 + ph) * (reducedMotion ? 0.008 : 0.018);
        let nodX = 0;
        let waveZ = 0;
        if (rt.nodTimer > 0) {
          rt.nodTimer = Math.max(0, rt.nodTimer - dt);
          const np = 1 - rt.nodTimer / 1.1;
          nodX = Math.sin(np * Math.PI * 4) * 0.22 * (1 - np * 0.4);
          waveZ = -0.95 * Math.sin(np * Math.PI) + Math.sin(np * Math.PI * 6) * 0.18;
        }
        rt.keeperNeck.rotation.x = nodX;
        rt.keeperNeck.rotation.y = Math.sin(elapsed * 0.72 + ph) * (reducedMotion ? 0.05 : 0.14);
        rt.keeperShoulder.rotation.z = waveZ;

        // Paid pulse or Ch3 progress-driven halo pulse on Kirana
        let ch3Ring = 0;
        if (isLanding && rt.cfg.id === 'kirana' && ch3W > 0.05 && ch3W < 0.95) {
          ch3Ring = ((ch3W * 3) % 1);
        }
        if (rt.paidPulse > 0) {
          rt.paidPulse = Math.max(0, rt.paidPulse - dt / 0.9);
          const p = 1 - rt.paidPulse;
          const env = reducedMotion ? 0.4 : Math.sin(p * Math.PI);
          tmpColor.lerpColors(emerald, gold, Math.min(1, p * 1.4));
          rt.laptopScreenMat.color.lerpColors(whiteTint, tmpColor, env * 0.85);
          rt.ringMesh.visible = true;
          rt.ringMesh.position.y = 0.94 + p * 0.86;
          rt.ringMesh.scale.setScalar(1 + p * 2.4);
          rt.ringMat.color.copy(tmpColor);
          rt.ringMat.opacity = (1 - p) * 0.9;
        } else if (ch3Ring > 0) {
          tmpColor.lerpColors(emerald, gold, ch3Ring);
          rt.laptopScreenMat.color.lerpColors(whiteTint, tmpColor, 0.55);
          rt.ringMesh.visible = true;
          rt.ringMesh.position.y = 0.94 + ch3Ring * 0.72;
          rt.ringMesh.scale.setScalar(1 + ch3Ring * 2.0);
          rt.ringMat.color.copy(tmpColor);
          rt.ringMat.opacity = (1 - ch3Ring) * 0.8;
        } else {
          const boost = isLogin ? loginFocusGlow * 0.18 : 0;
          rt.laptopScreenMat.color.setScalar(dimFactor + boost);
          rt.ringMesh.visible = false;
        }

        if (rt.signPulse > 0) rt.signPulse = Math.max(0, rt.signPulse - dt / 0.6);
        const regPendingBoost = isReg && rt.cfg.id === 'apparel' ? authPendingGlow * 0.45 : 0;
        rt.signGlowMat.opacity = 0.16 + rt.hoverBlend * 0.26 + rt.signPulse * 0.52 + regPendingBoost;
        rt.signMat.color.setScalar((1 + rt.hoverBlend * 0.08) * dimFactor);
        rt.awnA.emissiveIntensity = (0.18 + rt.hoverBlend * 0.22 + regPendingBoost) * dimFactor;
        rt.doorPoolMat.opacity =
          ((rt.cfg.id === 'electronics' ? 0.36 : 0.38) + rt.hoverBlend * 0.2 + rt.paidPulse * 0.18 + regPendingBoost) * dimFactor;
      }

      animateShopperPool(sim.landingAgents, landingMeshes, !isReg, isLanding && vw >= 1024 && jp < 0.03);
      animateShopperPool(sim.registerAgents, registerMeshes, isReg, false);

      director.frame(nowMs, isLanding && jp < 0.03);
      projectOverlays();
      renderer.render(scene, camera);
    };

    const computeTargets = (snap: boolean, nowMs: number) => {
      vw = Math.max(root.clientWidth || window.innerWidth, 1);
      vh = Math.max(root.clientHeight || window.innerHeight, 1);
      const rawShell = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--shell-h'));
      shellH = Number.isFinite(rawShell) && rawShell > 0 ? rawShell : 64;

      const r = routeRef.current;
      const isDesktop = vw >= 1024;

      if (r === 'register') {
        leftReservedPx = isDesktop ? Math.round(vw * 0.4) : 0;
        const region = isDesktop
          ? streetRegion(vw, vh, shellH, leftReservedPx, 24, 32, 32)
          : streetRegion(vw, vh, 0, 0);
        const f = frameStreet({
          viewportW: vw,
          viewportH: vh,
          region,
          fovDeg: FOV_DEG,
          boxW: 4.9,
          boxH: 5.0,
          fill: 0.88,
        });
        dstCam.x = 0;
        dstCam.y = 2.05;
        dstCam.d = f.distance;
        dstCam.ox = f.offsetX;
        dstCam.oy = f.offsetY;
      } else if (r === 'login') {
        leftReservedPx = isDesktop ? Math.round(vw * 0.4) : 0;
        // Pulled back slightly so outer lamps stay comfortably inside pane edges even with ±8px sway!
        const region = isDesktop
          ? streetRegion(vw, vh, shellH, leftReservedPx + 36, 24, 32, 36)
          : streetRegion(vw, vh, 0, 0);
        const f = frameStreet({
          viewportW: vw,
          viewportH: vh,
          region,
          fovDeg: FOV_DEG,
          boxW: 13.6,
          boxH: 5.0,
          fill: 0.9,
        });
        dstCam.x = 0;
        dstCam.y = 2.05;
        dstCam.d = f.distance;
        dstCam.ox = f.offsetX;
        dstCam.oy = f.offsetY;
      } else {
        measureLandingRect();
        const region = isDesktop
          ? {
              left: leftReservedPx,
              top: shellH + 20,
              width: Math.max(rightAlignPx - leftReservedPx, 220),
              height: Math.max(vh - shellH - 52, 180),
            }
          : streetRegion(vw, vh, 0, 0);
        const f = frameStreet({
          viewportW: vw,
          viewportH: vh,
          region,
          fovDeg: FOV_DEG,
          boxW: isDesktop ? 11.8 : 12.4,
          boxH: 4.6,
          fill: isDesktop ? 1.0 : 0.96,
          groundScreenY: isDesktop ? Math.round(vh * 0.85) : undefined,
          centerY: 2.05,
          minTopPx: isDesktop ? shellH + 46 : undefined,
          alignRight: isDesktop,
        });
        dstCam.x = 0;
        dstCam.y = 2.05;
        dstCam.d = f.distance;
        dstCam.ox = f.offsetX;
        dstCam.oy = f.offsetY;
      }

      if (snap) {
        curCam.x = dstCam.x;
        curCam.y = dstCam.y;
        curCam.d = dstCam.d;
        curCam.ox = dstCam.ox;
        curCam.oy = dstCam.oy;
        tweenStart = -1;
      } else {
        fromCam.x = curCam.x;
        fromCam.y = curCam.y;
        fromCam.d = curCam.d;
        fromCam.ox = curCam.ox;
        fromCam.oy = curCam.oy;
        tweenStart = nowMs;
      }

      camera.aspect = vw / vh;
      const resized = vw !== lastW || vh !== lastH;
      if (resized) {
        lastW = vw;
        lastH = vh;
        renderer.setPixelRatio(computePixelRatio(vw));
        renderer.setSize(vw, vh, false);
        renderer.shadowMap.needsUpdate = true;
        renderTick(0, nowMs);
      }
    };

    // Atomic visibility sync (no mixed frame on /login <-> /register)
    const applyAtomicRouteVisibility = () => {
      const isReg = routeRef.current === 'register';
      storeRuntimes[0]!.group.visible = !isReg;
      storeRuntimes[2]!.group.visible = !isReg;
      outerLampGroup.visible = !isReg;
      syncCenterStoreMode();
    };

    applyAtomicRouteVisibility();
    computeTargets(true, performance.now());
    renderer.shadowMap.needsUpdate = true;

    if (signPulseHandlerRef) {
      signPulseHandlerRef.current = () => {
        if (routeRef.current === 'register' && storeRuntimes[1]) {
          storeRuntimes[1].signPulse = 1.0;
        }
      };
    }

    const resetAuthPresentation = () => {
      if (swapTimer !== null) {
        window.clearTimeout(swapTimer);
        swapTimer = null;
      }
      signTextRef.current = '';
      scrollTargetY = 0;
      easedScrollY = 0;
      lastWrittenJourneyP = -1;
      lastWrittenChapterP = [-1, -1, -1, -1];
      lastDeckP = -1;
      lastFooterP = -1;
      parallaxTargetX = 0;
      parallaxTargetY = 0;
      parallaxX = 0;
      parallaxY = 0;
      rayHoverRef.current = null;
      document.body.style.cursor = '';
      canvasBox.dataset.swapping = 'false';

      // Restore center store sign, awning, trim, decor, keeper pose, glow & door visibility immediately
      const center = storeRuntimes[1]!;
      center.signPulse = 0;
      center.paidPulse = 0;
      center.nodTimer = 0;
      center.hoverBlend = 0;
      center.keeperNeck.rotation.set(0, 0, 0);
      center.keeperShoulder.rotation.set(0, 0, 0);
      center.laptopScreenMat.color.copy(whiteTint);
      center.ringMesh.visible = false;

      storeRuntimes[0]!.group.visible = true;
      storeRuntimes[2]!.group.visible = true;
      outerLampGroup.visible = true;
      syncCenterStoreMode();
      director.reset();
      computeTargets(true, performance.now());
      renderer.shadowMap.needsUpdate = true;
      renderTick(0, performance.now());
    };

    if (stageHandleRef) {
      stageHandleRef.current = {
        resetAuthPresentation,
        waveKeeper: () => {
          const now = performance.now();
          if (now - lastWaveAt < 1400) return;
          lastWaveAt = now;
          if (storeRuntimes[1]) storeRuntimes[1].nodTimer = 1.1;
        },
        setStateCodeBadge: (code: string) => {
          drawStatePlate(statePlate.canvas, code);
          statePlate.tex.needsUpdate = true;
          plateFlipTimer = 1.0;
        },
        setAuthPending: (pending: boolean) => {
          pendingTarget = pending ? 1 : 0;
        },
        setLoginFocusGlow: (active: boolean) => {
          loginFocusTarget = active ? 1 : 0;
        },
      };
    }

    // Safely pre-compile shaders at idle so first scroll has no long task
    const idleCompile = window.setTimeout(() => {
      try {
        void renderer.compileAsync?.(scene, camera);
      } catch {
        // ignore if unsupported
      }
    }, 150);
    refreshCachedOffsets();

    window.__SHOPOS_STAGE_STATS__ = () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      lights: scene.children.filter((c) => c instanceof THREE.Light).length,
      pixelRatio: renderer.getPixelRatio(),
    });

    const onPointerMove = (e: PointerEvent) => {
      latestPointer.x = e.clientX;
      latestPointer.y = e.clientY;
      latestPointer.target = e.target;
      latestPointer.active = true;
      if (!isCoarse) {
        parallaxTargetX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
        parallaxTargetY = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const hit = hitTestPoint(e.clientX, e.clientY, e.target);
      if (hit) {
        onPreloadRef.current?.();
        downPt = { x: e.clientX, y: e.clientY, shop: hit };
      } else {
        downPt = null;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!downPt) return;
      const dist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
      const shop = downPt.shop;
      downPt = null;
      if (dist <= 10 && loadingRef.current === null) {
        onSelectRef.current?.(shop);
      }
    };
    const onPointerLeave = () => {
      latestPointer.active = false;
      parallaxTargetX = 0;
      parallaxTargetY = 0;
      if (rayHoverRef.current !== null) {
        rayHoverRef.current = null;
        document.body.style.cursor = '';
      }
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });

    onSignChangeRef.current = () => {
      if (routeRef.current === 'register') {
        syncCenterStoreMode();
        renderTick(0, performance.now());
      }
    };

    const screenObs = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const e = entries[0];
            if (e) {
              const wasOff = !heroOnScreen;
              heroOnScreen = e.isIntersecting;
              if (heroOnScreen && wasOff) {
                timer.reset();
                renderTick(0, performance.now());
              }
            }
          },
          { threshold: 0.01 },
        )
      : null;

    const observeHeroTarget = () => {
      screenObs?.disconnect();
      const target = routeRef.current === 'landing' ? (heroBoundsRef?.current ?? root) : root;
      screenObs?.observe(target);
    };
    observeHeroTarget();

    // Short CSS-class crossfade on /login <-> /register so store identity, neighbours, and camera swap atomically!
    onRouteChangeRef.current = (prev) => {
      director.reset();
      heroOnScreen = true;
      observeHeroTarget();
      if (swapTimer !== null) {
        window.clearTimeout(swapTimer);
        swapTimer = null;
      }

      const crossfadeSwap = prev === 'register' || routeRef.current === 'register';
      if (crossfadeSwap && routeRef.current !== 'landing') {
        canvasBox.dataset.swapping = 'true';
        swapTimer = window.setTimeout(() => {
          applyAtomicRouteVisibility();
          computeTargets(true, performance.now());
          renderer.shadowMap.needsUpdate = true;
          renderTick(0, performance.now());
          canvasBox.dataset.swapping = 'false';
          swapTimer = null;
        }, 95);
      } else {
        // Leaving to landing (or between non-register routes): snap synchronously BEFORE paint!
        canvasBox.dataset.swapping = 'false';
        applyAtomicRouteVisibility();
        computeTargets(routeRef.current === 'landing' && prev === 'register', performance.now());
        renderer.shadowMap.needsUpdate = true;
        renderTick(0, performance.now());
      }
    };

    const resizeObs = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          director.reset();
          refreshCachedOffsets();
          computeTargets(true, performance.now());
          renderTick(0, performance.now());
        })
      : null;
    resizeObs?.observe(root);
    if (journeyTrackRef?.current) resizeObs?.observe(journeyTrackRef.current);

    const onVisibility = () => {
      if (!document.hidden) {
        timer.reset();
        renderTick(0, performance.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let fontCancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (fontCancelled) return;
        for (const rt of storeRuntimes) {
          const isReg = routeRef.current === 'register' && rt.cfg.id === 'apparel';
          drawSignCanvas(
            rt.signCanvas,
            isReg ? (signTextRef.current.trim() || 'Your Shop') : rt.cfg.signTitle,
            isReg ? '#0b1120' : rt.cfg.signBg,
            isReg ? '#f59e0b' : rt.cfg.accentHex,
            isReg,
          );
          rt.signTex.needsUpdate = true;
        }
        refreshCachedOffsets();
        renderTick(0, performance.now());
      });
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
      setWebglOk(false);
    };
    const onContextRestored = () => {
      contextLost = false;
      setWebglOk(true);
      renderer.shadowMap.needsUpdate = true;
      renderTick(0, performance.now());
      rafId = requestAnimationFrame(loop);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    try {
      renderTick(0.016, performance.now());
      firstFrameDone = true;
      setCanvasShown(true);
      removeFallbackTimer = window.setTimeout(() => setFallbackRemoved(true), 320);
    } catch (err) {
      console.error('[HeroStage3D] First frame failed:', err);
      setWebglOk(false);
    }

    const loop = (timestamp: number) => {
      if (contextLost) return;
      rafId = requestAnimationFrame(loop);
      if (timestamp - lastRenderMs < FRAME_MIN_MS) return;
      timer.update(timestamp);
      const isScrollScrubbing = Math.abs(scrollTargetY - easedScrollY) > 0.5;
      const shouldRender =
        !document.hidden &&
        (routeRef.current !== 'landing' || heroOnScreen || easedScrollY < cached.trackEnd + 40) &&
        (!pausedRef.current || isScrollScrubbing);
      if (!shouldRender) return;
      lastRenderMs = timestamp;
      const dt = Math.min(timer.getDelta(), 0.05);
      renderTick(dt, timestamp);
      if (!firstFrameDone) {
        firstFrameDone = true;
        setCanvasShown(true);
      }
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      fontCancelled = true;
      window.clearTimeout(idleCompile);
      window.removeEventListener('scroll', onScrollPassive);
      if (signPulseHandlerRef) signPulseHandlerRef.current = null;
      if (stageHandleRef) stageHandleRef.current = null;
      delete window.__SHOPOS_STAGE_STATS__;
      document.body.style.cursor = '';
      onRouteChangeRef.current = null;
      onSignChangeRef.current = null;
      if (removeFallbackTimer !== null) window.clearTimeout(removeFallbackTimer);
      if (swapTimer !== null) window.clearTimeout(swapTimer);
      cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      screenObs?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      director.reset();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      timer.disconnect();
      timer.dispose();
      disposeSceneResources(scene, textures);
      renderer.dispose();
      if (renderer.domElement.parentNode === canvasBox) {
        canvasBox.removeChild(renderer.domElement);
      }
    };
  }, [
    copyColumnRef,
    heroContainerRef,
    heroBoundsRef,
    signPulseHandlerRef,
    stageHandleRef,
    stageHostRef,
    journeyTrackRef,
    chapterRefs,
    deckRef,
    footerRef,
    isCoarse,
  ]);

  return (
    <div
      ref={rootRef}
      data-webgl={webglOk ? 'active' : 'fallback'}
      className="relative h-full w-full select-none overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse 68% 50% at 72% 72%, rgba(245,184,31,0.18), rgba(6,9,19,0) 70%), linear-gradient(180deg, #060913 0%, #0b1120 68%, #10192e 100%)',
      }}
    >
      {(!webglOk || !fallbackRemoved) && (
        <div
          className={`pointer-events-none absolute inset-0 flex items-end justify-center gap-3 px-4 pb-8 transition-opacity duration-300 ${
            webglOk && canvasShown ? 'opacity-0' : 'opacity-100'
          }`}
          style={{
            background:
              'radial-gradient(ellipse 65% 42% at 62% 78%, rgba(245,184,31,0.16), transparent 70%), linear-gradient(180deg, #060913 0%, #0b1120 100%)',
          }}
        >
          {!webglOk && (
            <div className="pointer-events-auto flex w-full max-w-3xl justify-center gap-3">
              {(route === 'register' ? [STORES[1]!] : STORES).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  disabled={route === 'register'}
                  onClick={() => onStoreSelect?.(st.type)}
                  className="flex w-full max-w-[200px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b1120] text-left shadow-xl"
                >
                  <div className="truncate px-3 py-2 text-center text-xs font-bold text-[#f8fafc]" style={{ backgroundColor: st.signBg }}>
                    {route === 'register' ? (signText.trim() || 'Your Shop') : st.signTitle}
                  </div>
                  <div className="h-1.5 w-full" style={{ backgroundColor: route === 'register' ? '#f59e0b' : st.awningHex }} />
                  <div className="h-14 bg-[#0f172a]" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full-stage WebGL canvas wrapped in CSS crossfade container */}
      <div
        ref={canvasBoxRef}
        data-swapping="false"
        className="stage-canvas-box pointer-events-none absolute inset-0 z-0 h-full w-full"
        aria-hidden="true"
      />

      {route === 'landing' && (
        <div
          className="pointer-events-none absolute inset-y-0 left-0 z-[1] hidden w-[42%] lg:block"
          style={{
            background:
              'linear-gradient(90deg, rgba(6,9,19,0.96) 0%, rgba(6,9,19,0.88) 60%, rgba(6,9,19,0.4) 85%, rgba(6,9,19,0) 100%)',
          }}
          aria-hidden="true"
        />
      )}

      <div className="pointer-events-none absolute inset-0 z-[2]">
        {STORES.map((st, i) => (
          <button
            key={st.id}
            ref={(el) => {
              hitBtnRefs.current[i] = el;
            }}
            type="button"
            aria-label={`Open ${st.label} demo`}
            disabled={loadingShop !== null}
            onMouseEnter={() => {
              onHoverShop?.(st.type);
              onPreloadRef.current?.();
            }}
            onMouseLeave={() => onHoverShop?.(null)}
            onPointerDown={() => onPreloadRef.current?.()}
            onFocus={() => {
              onHoverShop?.(st.type);
              onPreloadRef.current?.();
            }}
            onBlur={() => onHoverShop?.(null)}
            onClick={() => onStoreSelect?.(st.type)}
            className="stage-hit-btn"
            style={{ display: 'none' }}
          />
        ))}
      </div>

      <div
        ref={hoverBadgeRef}
        aria-hidden="true"
        className="stage-hover-badge z-[3] rounded-full border border-[#f59e0b]/60 bg-[#0b1120] px-3 py-1 text-xs font-semibold text-[#fde68a] shadow-lg"
      />

      <div className="pointer-events-none absolute inset-0 z-[4] overflow-hidden" aria-hidden="true">
        {POPUP_DEFS.map((p, i) => (
          <div
            key={p.id}
            ref={(el) => {
              popupElsRef.current[i] = el;
            }}
            className="stage-popup inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0b1120] px-3 py-1.5 text-[13px] font-medium leading-none text-[#f8fafc] shadow-lg num"
          >
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: p.dot }} />
            <span className="truncate">{p.text}</span>
          </div>
        ))}
      </div>

      <div
        ref={streetHintRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-[3] select-none whitespace-nowrap text-xs font-semibold text-[#cbd5e1] opacity-0"
      >
        {isCoarse ? 'Tap a shop to open its demo' : 'Click a shop to open its demo'}
      </div>
    </div>
  );
}
