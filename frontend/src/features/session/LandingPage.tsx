import {
  ArrowDown,
  ArrowRight,
  CircleCheck,
  Loader2,
  ReceiptText,
  ScanBarcode,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Store,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { messageFor } from '@/api/messages';
import { toast } from '@/components/Toast';
import type { ShopType } from '@/types/enums';
import { demoSignIn } from './sessionActions';

type DemoShopType = Exclude<ShopType, 'GENERAL'>;

// Lazy-load Three.js WebGL street diorama into its own chunk so /pos, /inventory, and /bill/* never load `three`.
const HeroStage3D = lazy(() =>
  import('./HeroStage3D').then((m) => ({ default: m.HeroStage3D })),
);

function useScrollReveal() {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(
    () => typeof window === 'undefined' || typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || visible || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return { ref, visible };
}

interface DemoStoreSpec {
  shopType: DemoShopType;
  storeName: string;
  statusTag: string;
  summary: string;
  badges: string[];
  tagClass: string;
  iconBg: string;
  buttonClass: string;
  icon: ReactNode;
}

const DEMO_STORES: DemoStoreSpec[] = [
  {
    shopType: 'GROCERY',
    storeName: 'Sharma Kirana',
    statusTag: 'Grocery · Live Demo',
    summary: 'Fast counter billing for staples, pulses, oils, and loose goods with automatic expiry alerts and khata tracking.',
    badges: ['Expiry alerts', 'Loose kg / ltr', 'Udhaar khata'],
    tagClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconBg: 'bg-emerald-50 border border-emerald-100',
    buttonClass: 'bg-[#059669] text-white hover:bg-[#047857]',
    icon: <Store className="size-6 shrink-0 text-[#059669]" aria-hidden="true" />,
  },
  {
    shopType: 'APPAREL',
    storeName: 'Rang Boutique',
    statusTag: 'Apparel · Live Demo',
    summary: 'Organise garments by style code, clone size and colour variants in seconds, and print crisp Code-128 hang-tags.',
    badges: ['Size & colour', 'Variant clone', 'Code-128 labels'],
    tagClass: 'bg-blue-50 text-[#1740b8] border-blue-200',
    iconBg: 'bg-blue-50 border border-blue-100',
    buttonClass: 'bg-[#1740b8] text-white hover:bg-[#12338f]',
    icon: <Shirt className="size-6 shrink-0 text-[#1740b8]" aria-hidden="true" />,
  },
  {
    shopType: 'ELECTRONICS',
    storeName: 'Volt Electronics',
    statusTag: 'Electronics · Live Demo',
    summary: 'Capture unique IMEI or serial numbers per invoice line, attach warranty months, and export GST-ready summaries.',
    badges: ['Serial / IMEI', 'Warranty months', 'GST summary'],
    tagClass: 'bg-sky-50 text-sky-800 border-sky-200',
    iconBg: 'bg-sky-50 border border-sky-100',
    buttonClass: 'bg-[#0f1b2d] text-white hover:bg-[#1e2f48]',
    icon: <Smartphone className="size-6 shrink-0 text-sky-700" aria-hidden="true" />,
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Configure your shop',
    body: 'Choose Kirana, Apparel, Electronics, or General. Forms, units, categories, and receipt headers adapt automatically.',
    icon: <SlidersHorizontal className="size-5 text-[#1740b8]" aria-hidden="true" />,
  },
  {
    step: '02',
    title: 'Rapid scan & stock-take',
    body: 'Use any USB barcode scanner or your phone camera. Add compressed WebP photos and print Code-128 labels in seconds.',
    icon: <ScanBarcode className="size-5 text-[#059669]" aria-hidden="true" />,
  },
  {
    step: '03',
    title: 'Fast billing & WhatsApp bills',
    body: 'Show exact-amount UPI QRs, track customer udhaar ledgers, and share mobile-ready GST receipts over WhatsApp.',
    icon: <ReceiptText className="size-5 text-[#1740b8]" aria-hidden="true" />,
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [loadingType, setLoadingType] = useState<DemoShopType | null>(null);
  const [hoveredDemo, setHoveredDemo] = useState<DemoShopType | null>(null);
  const demosReveal = useScrollReveal();
  const stepsReveal = useScrollReveal();

  const handleDemo = async (shopType: DemoShopType) => {
    setLoadingType(shopType);
    try {
      await demoSignIn(shopType);
      navigate('/pos', { replace: true });
    } catch (e) {
      toast.error(messageFor(e));
    } finally {
      setLoadingType(null);
    }
  };

  const revealClass = (shown: boolean) =>
    `transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${shown ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
    }`;

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-[#f8fafc] text-[#0f1b2d]">
      {/* ═══ SOFT DAYLIGHT HERO BAND ═══ */}
      <div className="bg-gradient-to-b from-[#eef5ff] via-[#f8fafc] to-[#f8fafc]">
        {/* Minimal Floating Translucent White Navbar */}
        <header className="sticky top-0 z-20 mx-auto w-full max-w-6xl px-3 pt-3 sm:px-6 sm:pt-4">
          <nav
            aria-label="Primary"
            className="flex min-w-0 items-center justify-between gap-2 rounded-full border border-slate-200/80 bg-white/80 px-3 py-2 shadow-sm backdrop-blur-md sm:px-5 sm:py-2.5"
          >
            <Link
              to="/"
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-1 text-base font-bold text-[#0f1b2d] sm:gap-2 sm:text-lg"
            >
              <img src="/favicon.svg" alt="" className="size-7 rounded-full sm:size-8" />
              <span>ShopOS</span>
            </Link>

            <div className="hidden items-center gap-1 md:flex">
              <a
                href="#live-demos"
                className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0f1b2d]"
              >
                Live Demos
              </a>
              <a
                href="#features"
                className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0f1b2d]"
              >
                Features
              </a>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3 text-xs font-semibold text-[#0f1b2d] transition-colors hover:bg-slate-100 sm:px-4 sm:text-sm"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-[#1740b8] px-3.5 text-xs font-semibold text-white shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#12338f] active:translate-y-0 sm:px-5 sm:text-sm"
              >
                Create shop
              </Link>
            </div>
          </nav>
        </header>

        {/* Centralized Editorial Hero */}
        <section className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 pb-8 pt-10 text-center sm:px-6 sm:pb-10 sm:pt-14">
          <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#dce4f0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0f1b2d] shadow-xs sm:text-sm">
            <span className="relative flex size-2.5 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[#059669]" />
            </span>
            <span className="truncate sm:whitespace-normal">
              Universal Retail OS · Built for Indian Shops
            </span>
          </span>

          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold leading-[1.08] tracking-tight text-[#0f1b2d] sm:text-5xl lg:text-6xl">
            One clean system to run every shop.
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Billing, barcodes, exact UPI QRs, and customer udhaar—automatically tailored for Kirana, Apparel, and Electronics counters with zero extra hardware.
          </p>

          <div className="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <Link
              to="/register"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1740b8] px-7 text-base font-semibold text-white shadow-md transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#12338f] active:translate-y-0 sm:w-auto"
            >
              <span>Create your shop</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
            <a
              href="#live-demos"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-[#dce4f0] bg-white px-7 text-base font-semibold text-[#0f1b2d] shadow-xs transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 active:translate-y-0 sm:w-auto"
            >
              <span>Try a live demo</span>
              <ArrowDown className="size-4 shrink-0" aria-hidden="true" />
            </a>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-4 text-[#059669]" aria-hidden="true" />
              Cart survives cold starts
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-4 text-[#059669]" aria-hidden="true" />
              Role-based PIN switch
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-4 text-[#059669]" aria-hidden="true" />
              GSTR-1 working CSVs
            </span>
          </div>
        </section>

        {/* Centralized Framed Evening 3D Street Viewport inside Bright Daylight SaaS Page */}
        <section
          aria-label="Live interactive 3D ShopOS street"
          className="mx-auto w-full max-w-6xl px-3 pb-12 sm:px-6 sm:pb-16"
        >
          <div className="relative h-[400px] w-full overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-b from-[#070b14] via-[#0d1526] to-[#111c33] shadow-2xl ring-1 ring-slate-900/5 sm:h-[480px] lg:h-[540px]">
            <Suspense
              fallback={
                <div
                  className="h-full w-full bg-gradient-to-b from-[#070b14] via-[#0d1526] to-[#111c33]"
                  aria-hidden="true"
                />
              }
            >
              <HeroStage3D
                highlightedShop={hoveredDemo}
                onHoverShop={setHoveredDemo}
                onSelectShop={(shopType) => {
                  if (loadingType === null) void handleDemo(shopType);
                }}
              />
            </Suspense>

            {/* Subtle caption pill in bottom corner */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#070b14]/75 px-3.5 py-1.5 text-[11px] font-medium text-slate-200 shadow-lg backdrop-blur-md sm:bottom-4 sm:left-4 sm:text-xs">
              <span className="size-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
              <span>
                {loadingType
                  ? `Opening ${DEMO_STORES.find((s) => s.shopType === loadingType)?.storeName ?? 'demo'}…`
                  : 'Click any storefront to launch its live POS demo'}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* ═══ CLEAN MINIMAL SECTIONS BELOW ═══ */}
      <main className="mx-auto w-full max-w-6xl space-y-16 px-4 py-10 sm:px-6 lg:space-y-20 lg:py-16">
        {/* Three Live Demo Storefronts */}
        <section
          id="live-demos"
          ref={demosReveal.ref}
          className={`scroll-mt-24 space-y-8 ${revealClass(demosReveal.visible)}`}
          aria-labelledby="demo-heading"
        >
          <div className="mx-auto max-w-2xl space-y-2 text-center">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#1740b8]">
              Interactive sandboxes
            </p>
            <h2 id="demo-heading" className="text-3xl font-bold tracking-tight text-[#0f1b2d] sm:text-4xl">
              Three live demo storefronts
            </h2>
            <p className="text-sm text-slate-600 sm:text-base">
              One click signs in as the shop owner. Shared demo data resets every 6 hours.
            </p>
            <div className="pt-1">
              <p className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-full border border-[#dce4f0] bg-white px-4 py-1.5 text-xs font-medium text-slate-600">
                <span>Demo PINs:</span>
                <span>Owner <strong className="text-[#0f1b2d]">1111</strong></span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>Manager <strong className="text-[#0f1b2d]">2222</strong></span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>Cashier <strong className="text-[#0f1b2d]">3333</strong></span>
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {DEMO_STORES.map((store) => {
              const isLoading = loadingType === store.shopType;
              const isDimmed = loadingType !== null && !isLoading;
              return (
                <article
                  key={store.shopType}
                  onMouseEnter={() => setHoveredDemo(store.shopType)}
                  onMouseLeave={() => setHoveredDemo((curr) => (curr === store.shopType ? null : curr))}
                  className="flex flex-col justify-between gap-6 rounded-2xl border border-[#dce4f0] bg-white p-6 shadow-xs transition-all duration-200 ease-out hover:-translate-y-1 hover:border-slate-300 hover:shadow-lg"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${store.iconBg}`}>
                        {store.icon}
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${store.tagClass}`}
                      >
                        {store.statusTag}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-xl font-bold text-[#0f1b2d]">{store.storeName}</h3>
                      <p className="text-sm leading-relaxed text-slate-600">{store.summary}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {store.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded-full border border-[#dce4f0] bg-[#f8fafc] px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isDimmed || isLoading}
                    onClick={() => void handleDemo(store.shopType)}
                    className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold shadow-xs transition-all duration-200 ease-out active:translate-y-0 disabled:opacity-60 ${store.buttonClass}`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Opening {store.storeName}…</span>
                      </>
                    ) : (
                      <>
                        <span>Open {store.storeName}</span>
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* How ShopOS Works (3 Minimal Steps) */}
        <section
          id="features"
          ref={stepsReveal.ref}
          className={`scroll-mt-24 space-y-8 ${revealClass(stepsReveal.visible)}`}
          aria-labelledby="how-heading"
        >
          <div className="mx-auto max-w-2xl space-y-2 text-center">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#059669]">
              Zero-hardware setup
            </p>
            <h2 id="how-heading" className="text-3xl font-bold tracking-tight text-[#0f1b2d] sm:text-4xl">
              How ShopOS works
            </h2>
            <p className="text-sm text-slate-600 sm:text-base">
              From signup to your first GST receipt in minutes—right from your phone or laptop.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <article
                key={item.step}
                className="flex flex-col gap-4 rounded-2xl border border-[#dce4f0] bg-white p-6 shadow-xs transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex size-11 items-center justify-center rounded-xl border border-[#dce4f0] bg-[#eef5ff]">
                    {item.icon}
                  </div>
                  <span className="num font-mono text-sm font-bold text-slate-400">{item.step}</span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-[#0f1b2d]">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-600">{item.body}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* Clean Centered Daylight Footer */}
      <footer className="border-t border-[#dce4f0] bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-center gap-4 px-4 py-8 text-center text-sm text-slate-600 sm:px-6">
          <div className="flex items-center gap-2 font-bold text-[#0f1b2d]">
            <img src="/favicon.svg" alt="" className="size-7 rounded-full" />
            <span>ShopOS</span>
          </div>
          <p className="max-w-md text-xs text-slate-500 sm:text-sm">
            Universal retail POS, barcode labels, exact UPI QRs, and udhaar ledgers for Indian shops.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
            <a href="#live-demos" className="inline-flex min-h-11 items-center font-medium text-slate-700 hover:text-[#1740b8]">
              Live Demos
            </a>
            <a href="#features" className="inline-flex min-h-11 items-center font-medium text-slate-700 hover:text-[#1740b8]">
              Features
            </a>
            <Link to="/login" className="inline-flex min-h-11 items-center font-medium text-slate-700 hover:text-[#1740b8]">
              Sign in
            </Link>
            <Link to="/register" className="inline-flex min-h-11 items-center font-semibold text-[#1740b8] hover:text-[#12338f]">
              Create shop
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
