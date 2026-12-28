import { Check, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { ChapterWalkthrough } from './components/ChapterWalkthrough';
import { DemoCommandDeck } from './components/DemoCommandDeck';
import { usePublicStage } from './components/PublicStageContext';
import type { HeroShopType } from './HeroStage3D';
import { easeTowards, scrollProgressForElement } from './shopDayJourney';

const STORE_LABELS: Record<HeroShopType, string> = {
  GROCERY: 'Sharma Kirana',
  APPAREL: 'Rang Boutique',
  ELECTRONICS: 'Volt Electronics',
};

function useIsCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const sync = () => setCoarse(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  return coarse;
}

function useInViewport<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => setActive(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return { ref, active };
}

export function LandingPage() {
  const stage = usePublicStage();
  const isCoarse = useIsCoarsePointer();
  const ctaAurora = useInViewport<HTMLElement>();
  const deckWrapRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const [localLoading, setLocalLoading] = useState<HeroShopType | null>(null);
  const loadingDemo = stage ? stage.loadingDemo : localLoading;
  const slowWake = stage?.slowWake ?? false;
  const demoError = stage?.demoError ?? {};

  // Lightweight scroll progress strictly for DemoCommandDeck awning unroll & footer skyline parallax
  // (decoupled completely from the Hero 3D street canvas!)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    let rafId = 0;
    let lastTs = performance.now();
    let targetY = window.scrollY || 0;
    let easedY = targetY;
    let lastDeck = -1;
    let lastFooter = -1;

    const apply = (ts: number) => {
      rafId = 0;
      const dt = Math.min(50, Math.max(0, ts - lastTs));
      lastTs = ts;
      easedY = easeTowards(easedY, targetY, dt, 90);
      const vh = window.innerHeight || 720;

      const dEl = deckWrapRef.current;
      if (dEl) {
        const r = dEl.getBoundingClientRect();
        const dTop = r.top + (window.scrollY || 0) - easedY;
        const dp = scrollProgressForElement(dTop, r.height, vh);
        if (Math.abs(dp - lastDeck) > 0.004) {
          lastDeck = dp;
          dEl.style.setProperty('--deck-p', dp.toFixed(3));
        }
      }
      const fEl = footerRef.current;
      if (fEl) {
        const r = fEl.getBoundingClientRect();
        const fTop = r.top + (window.scrollY || 0) - easedY;
        const fp = scrollProgressForElement(fTop, r.height, vh);
        if (Math.abs(fp - lastFooter) > 0.004) {
          lastFooter = fp;
          fEl.style.setProperty('--sky-y', `${((1 - fp) * 26).toFixed(1)}px`);
          fEl.style.setProperty('--cols-y', `${((1 - fp) * 10).toFixed(1)}px`);
        }
      }

      if (Math.abs(targetY - easedY) > 0.4) {
        rafId = requestAnimationFrame(apply);
      }
    };

    const schedule = () => {
      targetY = window.scrollY || 0;
      if (rafId === 0) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(apply);
      }
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleDemo = (shopType: HeroShopType) => {
    if (stage) {
      void stage.triggerDemo(shopType);
    } else {
      setLocalLoading(shopType);
    }
  };

  const scrollTo = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const loadingStoreName = loadingDemo ? STORE_LABELS[loadingDemo] : null;
  const hintText = isCoarse ? 'Tap a shop to open its demo' : 'Click a shop to open its demo';
  const currentYear = new Date().getFullYear();

  return (
    <main id="main-content" className="flex flex-1 flex-col">
      {/* ═══ HERO: exact untouched full-bleed evening street, scrolls away naturally ═══ */}
      <section
        ref={(el) => {
          if (stage) stage.heroBoundsRef.current = el;
        }}
        className="relative flex w-full flex-col lg:-mt-16 lg:min-h-[100dvh] lg:justify-center lg:pt-16"
      >
        <div
          ref={(el) => {
            if (stage) stage.heroContainerRef.current = el;
          }}
          className="pointer-events-none relative z-20 mx-auto w-full max-w-[85rem] bg-[#060913] px-6 pb-3 pt-3 lg:bg-transparent lg:px-10 lg:py-0"
        >
          <div
            ref={(el) => {
              if (stage) stage.copyColumnRef.current = el;
            }}
            className="space-y-3 lg:w-[min(32rem,42%)] lg:max-w-[32rem] lg:space-y-4"
          >
            <h1
              className="text-[1.9rem] font-bold leading-[1.06] tracking-[-0.025em] text-[#f8fafc] sm:text-4xl lg:text-[3.2rem]"
              style={{ textWrap: 'balance' }}
            >
              One clean system to run every shop.
            </h1>
            <p className="max-w-[44ch] text-[0.9375rem] leading-[1.55] text-[#cbd5e1] sm:text-base">
              Billing, stock, barcodes, UPI and udhaar for kirana, fashion and electronics shops. No special hardware needed.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5 sm:gap-3">
              <Link
                to="/register"
                onMouseEnter={() => stage?.preloadRegister()}
                onFocus={() => stage?.preloadRegister()}
                className="pointer-events-auto inline-flex h-11 min-h-11 items-center justify-center rounded-full bg-[#f59e0b] px-5 text-[0.9375rem] font-semibold text-[#060913] transition-colors hover:bg-[#fbbf24] sm:h-12 sm:min-h-12 sm:px-6"
              >
                Create your shop
              </Link>
              <a
                href="#live-demos"
                onClick={(e) => scrollTo(e, 'live-demos')}
                className="pointer-events-auto inline-flex h-11 min-h-11 items-center justify-center rounded-full border border-white/25 bg-[#060913]/50 px-5 text-[0.9375rem] font-semibold text-[#f8fafc] transition-colors hover:border-white/45 hover:bg-white/10 sm:h-12 sm:min-h-12 sm:px-6"
              >
                Try a live demo
              </a>
            </div>

            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#cbd5e1] sm:text-sm lg:flex-col lg:gap-y-1.5">
              <li className="flex items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-[#22C98A] sm:size-4" aria-hidden="true" />
                <span>Phone or laptop</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-[#22C98A] sm:size-4" aria-hidden="true" />
                <span>A PIN for every cashier</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-[#22C98A] sm:size-4" aria-hidden="true" />
                <span>GSTR-1 working files</span>
              </li>
            </ul>

            <div className="min-h-7 pt-0.5" role="status" aria-live="polite">
              {loadingStoreName && (
                <span className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#f59e0b]/45 bg-[#0b1120] px-3 py-1 text-xs font-semibold text-[#fde68a]">
                  <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  <span>
                    Opening {loadingStoreName}…
                    {slowWake ? ' The server is waking up. This can take a few minutes.' : ''}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          data-stage-slot="true"
          className="pointer-events-none h-[240px] w-full shrink-0 sm:h-[290px] lg:hidden"
          aria-hidden="true"
        />
        <p className="relative z-20 select-none bg-[#060913] px-6 py-2 text-center text-xs font-semibold text-[#cbd5e1] lg:hidden">
          {hintText}
        </p>
      </section>

      {/* ═══ OPAQUE DARK SECTIONS BELOW HERO (scroll-scrubbed How It Works lives cleanly here!) ═══ */}
      <div
        data-below-fold="true"
        className="relative z-20 flex flex-col gap-[clamp(48px,6vw,84px)] bg-[#060913] pt-[clamp(36px,5vw,68px)]"
      >
        <ChapterWalkthrough />

        <div ref={deckWrapRef}>
          <DemoCommandDeck
            loadingDemo={loadingDemo}
            demoError={demoError}
            onLaunch={handleDemo}
            onHover={(shop) => stage?.setHoveredShop(shop)}
            onPreload={() => stage?.preloadPos()}
          />
        </div>

        {/* Conversion stage with drifting aurora */}
        <section ref={ctaAurora.ref} className="mx-auto w-full max-w-[85rem] px-6 lg:px-10">
          <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-[#0b1120] px-6 py-10 sm:px-10 sm:py-12">
            <div
              aria-hidden="true"
              data-active={ctaAurora.active ? 'true' : 'false'}
              className="pub-aurora pointer-events-none absolute -inset-12 opacity-90"
              style={{
                background:
                  'radial-gradient(ellipse 40% 60% at 15% 40%, rgba(34,201,138,0.16), transparent 70%), radial-gradient(ellipse 38% 58% at 85% 55%, rgba(245,184,31,0.2), transparent 70%), radial-gradient(ellipse 35% 50% at 55% 20%, rgba(34,211,238,0.12), transparent 70%)',
              }}
            />
            <div className="relative z-10 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
              <div className="max-w-xl space-y-1.5">
                <h2 className="text-2xl font-bold tracking-[-0.02em] text-[#f8fafc] sm:text-3xl">
                  Your counter can be ready today.
                </h2>
                <p className="text-sm leading-relaxed text-[#cbd5e1] sm:text-base">
                  Add your products, give each cashier a PIN and bill from a phone or laptop.
                </p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                <Link
                  to="/register"
                  onMouseEnter={() => stage?.preloadRegister()}
                  onFocus={() => stage?.preloadRegister()}
                  className="inline-flex h-12 min-h-12 shrink-0 items-center justify-center rounded-full bg-[#f59e0b] px-7 text-[0.9375rem] font-semibold text-[#060913] transition-colors hover:bg-[#fbbf24]"
                >
                  Create your shop
                </Link>
                <a
                  href="#live-demos"
                  onClick={(e) => scrollTo(e, 'live-demos')}
                  className="inline-flex h-12 min-h-12 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#060913]/40 px-6 text-[0.9375rem] font-semibold text-[#f8fafc] transition-colors hover:border-white/45 hover:bg-white/10"
                >
                  Try a live demo
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 4-column Footer with quiet parallax skyline silhouette */}
        <footer
          ref={footerRef}
          className="relative overflow-hidden border-t border-white/10 bg-[#060913]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 120"
            preserveAspectRatio="none"
            className="footer-skyline absolute inset-x-0 bottom-0 h-28 w-full text-[#0f172a]"
            style={{ transform: 'translate3d(0, var(--sky-y, 0px), 0)' }}
          >
            <path
              fill="currentColor"
              fillOpacity="0.65"
              d="M0,120 L0,64 L54,64 L54,40 L122,40 L122,74 L178,74 L178,28 L254,28 L254,60 L328,60 L328,44 L412,44 L412,70 L490,70 L490,22 L572,22 L572,56 L644,56 L644,36 L732,36 L732,68 L814,68 L814,18 L896,18 L896,52 L978,52 L978,42 L1068,42 L1068,66 L1140,66 L1140,34 L1200,34 L1200,120 Z"
            />
          </svg>

          <div
            className="footer-cols relative z-10 mx-auto w-full max-w-[85rem] px-6 py-12 lg:px-10"
            style={{ transform: 'translate3d(0, var(--cols-y, 0px), 0)' }}
          >
            <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-lg font-bold text-[#f8fafc]">
                  <img src="/favicon.svg" alt="" width={28} height={28} className="size-7 rounded-lg" />
                  <span>ShopOS</span>
                </div>
                <p className="text-sm leading-relaxed text-[#cbd5e1]">
                  Billing, stock and udhaar for Indian shops.
                </p>
                <p className="text-xs font-medium text-[#94a3b8]">
                  Runs on Any Browser · Built for Indian Retail
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-[#f8fafc]">Product</h3>
                <ul className="flex flex-col text-sm text-[#cbd5e1]">
                  {[
                    ['How it works', 'how-it-works'],
                    ['Set up', 'chapter-setup'],
                    ['Stock', 'chapter-stock'],
                    ['Billing', 'chapter-billing'],
                    ['Day-end', 'chapter-dayend'],
                  ].map(([label, id]) => (
                    <li key={label}>
                      <a
                        href={`#${id}`}
                        onClick={(e) => scrollTo(e, id!)}
                        className="inline-flex min-h-11 items-center hover:text-[#f8fafc]"
                      >
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-[#f8fafc]">Live Sandboxes</h3>
                <ul className="flex flex-col text-sm text-[#cbd5e1]">
                  {(['GROCERY', 'APPAREL', 'ELECTRONICS'] as const).map((shopType) => (
                    <li key={shopType}>
                      <button
                        type="button"
                        disabled={loadingDemo !== null}
                        onMouseEnter={() => stage?.preloadPos()}
                        onClick={() => handleDemo(shopType)}
                        className="inline-flex min-h-11 items-center text-left hover:text-[#f8fafc]"
                      >
                        {STORE_LABELS[shopType]}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-[#f8fafc]">Account</h3>
                <ul className="flex flex-col text-sm text-[#cbd5e1]">
                  <li>
                    <Link
                      to="/login"
                      onMouseEnter={() => stage?.preloadLogin()}
                      onFocus={() => stage?.preloadLogin()}
                      className="inline-flex min-h-11 items-center hover:text-[#f8fafc]"
                    >
                      Sign in
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/register"
                      onMouseEnter={() => stage?.preloadRegister()}
                      onFocus={() => stage?.preloadRegister()}
                      className="inline-flex min-h-11 items-center text-[#f59e0b] hover:text-[#fbbf24]"
                    >
                      Create your shop
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-6 text-xs text-[#94a3b8]">
              <span>© {currentYear} ShopOS</span>
              <span>Demo data resets every 6 hours</span>
            </div>
          </div>
        </footer>
      </div>
    </main>
  );
}
