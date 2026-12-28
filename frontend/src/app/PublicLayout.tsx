import { Loader2, Pause, Play } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { messageFor } from '@/api/messages';
import { WakingBanner } from '@/app/WakingBanner';
import { PublicShell } from '@/features/session/components/PublicShell';
import { PublicStageContext, type StageHandle } from '@/features/session/components/PublicStageContext';
import type { HeroShopType } from '@/features/session/HeroStage3D';
import { demoSignIn } from '@/features/session/sessionActions';
import { readPausedPref, writePausedPref } from '@/features/session/shopDayJourney';

const HeroStage3D = lazy(() =>
  import('@/features/session/HeroStage3D').then((m) => ({ default: m.HeroStage3D })),
);

const preloadPos = () => {
  void import('@/features/pos/PosPage');
};
const preloadLogin = () => {
  void import('@/features/session/LoginPage');
};
const preloadRegister = () => {
  void import('@/features/session/RegisterPage');
};

/**
 * Shared dark evening layout owning ONE persistent lazy 3D street canvas
 * and ONE shared container (max-w-[85rem] px-6 lg:px-10) across /, /login, and /register.
 */
export function PublicLayout({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isLanding = pathname === '/';
  const isLogin = pathname === '/login';
  const isRegister = pathname === '/register';
  const isAuth = isLogin || isRegister;
  const routeKind: 'landing' | 'login' | 'register' = isRegister
    ? 'register'
    : isLogin
      ? 'login'
      : 'landing';

  const [registerShopName, setRegisterShopName] = useState('');
  const [hoveredShop, setHoveredShop] = useState<HeroShopType | null>(null);
  const [loadingDemo, setLoadingDemo] = useState<HeroShopType | null>(null);
  const [slowWake, setSlowWake] = useState(false);
  const [demoError, setDemoError] = useState<Partial<Record<HeroShopType, string>>>({});
  const [pendingNav, setPendingNav] = useState<'login' | 'register' | null>(null);
  const [motionPaused, setMotionPausedState] = useState<boolean>(() => readPausedPref());

  const copyColumnRef = useRef<HTMLElement | null>(null);
  const heroContainerRef = useRef<HTMLElement | null>(null);
  const heroBoundsRef = useRef<HTMLElement | null>(null);
  const journeyTrackRef = useRef<HTMLElement | null>(null);
  const chapterRefs = useRef<(HTMLElement | null)[]>([]);
  const deckRef = useRef<HTMLElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const signPulseHandlerRef = useRef<(() => void) | null>(null);
  const stageHandleRef = useRef<StageHandle | null>(null);
  const prevRouteKindRef = useRef<'landing' | 'login' | 'register'>(routeKind);
  const slowTimerRef = useRef<number | null>(null);
  const activePathRef = useRef(pathname);
  const requestSeqRef = useRef(0);

  const setMotionPaused = useCallback((paused: boolean) => {
    setMotionPausedState(paused);
    writePausedPref(paused);
  }, []);

  const triggerSignPulse = useCallback(() => {
    signPulseHandlerRef.current?.();
  }, []);

  // Synchronously restore full auth presentation BEFORE browser paints the next route (logo, Back, links, signup).
  useLayoutEffect(() => {
    const prev = prevRouteKindRef.current;
    prevRouteKindRef.current = routeKind;
    if ((prev === 'register' || prev === 'login') && routeKind !== prev) {
      if (routeKind === 'landing' || (prev === 'register' && routeKind === 'login')) {
        stageHandleRef.current?.resetAuthPresentation();
      }
    }
  }, [routeKind]);

  useEffect(() => {
    activePathRef.current = pathname;
    if (!isRegister) setRegisterShopName('');
    setHoveredShop(null);
    setPendingNav(null);
  }, [pathname, isRegister]);

  useEffect(() => {
    return () => {
      if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
      requestSeqRef.current += 1;
    };
  }, []);

  const triggerDemo = useCallback(
    async (shopType: HeroShopType) => {
      if (loadingDemo !== null) return;
      preloadPos();
      const seq = ++requestSeqRef.current;
      const startedOn = activePathRef.current;

      setDemoError((prev) => ({ ...prev, [shopType]: undefined }));
      setLoadingDemo(shopType);
      setSlowWake(false);
      if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
      slowTimerRef.current = window.setTimeout(() => {
        if (requestSeqRef.current === seq) setSlowWake(true);
      }, 5000);

      try {
        await demoSignIn(shopType);
        if (requestSeqRef.current === seq && activePathRef.current === startedOn) {
          navigate('/pos', { replace: true });
        } else if (requestSeqRef.current === seq) {
          if (slowTimerRef.current !== null) {
            window.clearTimeout(slowTimerRef.current);
            slowTimerRef.current = null;
          }
          setSlowWake(false);
          setLoadingDemo(null);
        }
      } catch (e) {
        if (requestSeqRef.current === seq) {
          if (slowTimerRef.current !== null) {
            window.clearTimeout(slowTimerRef.current);
            slowTimerRef.current = null;
          }
          setSlowWake(false);
          setLoadingDemo(null);
          setDemoError((prev) => ({ ...prev, [shopType]: messageFor(e) }));
        }
      }
    },
    [loadingDemo, navigate],
  );

  const handleAnchor = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const headerNode = (
    <header className="w-full">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-[#f59e0b] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#060913]"
      >
        Skip to content
      </a>
      <nav
        aria-label="Primary"
        className="mx-auto flex h-16 w-full max-w-[85rem] min-w-0 items-center justify-between gap-2 px-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:px-10"
      >
        <Link
          to="/"
          className="inline-flex min-h-11 shrink-0 items-center justify-self-start gap-2 rounded-full pr-2 text-lg font-bold tracking-tight text-[#f8fafc]"
        >
          <img src="/favicon.svg" alt="" width={28} height={28} className="size-7 rounded-lg" />
          <span>ShopOS</span>
        </Link>

        <div className="hidden items-center justify-center gap-1 justify-self-center lg:flex">
          {isLanding && (
            <>
              <a
                href="#chapter-setup"
                onClick={(e) => handleAnchor(e, 'chapter-setup')}
                className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-[#f8fafc]"
              >
                How it works
              </a>
              <a
                href="#live-demos"
                onClick={(e) => handleAnchor(e, 'live-demos')}
                className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-[#f8fafc]"
              >
                Live demos
              </a>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 justify-self-end sm:gap-2">
          {!isLogin && (
            <Link
              to="/login"
              aria-busy={pendingNav === 'login' || undefined}
              onMouseEnter={preloadLogin}
              onFocus={preloadLogin}
              onClick={() => setPendingNav('login')}
              className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-[#f8fafc] transition-colors hover:bg-white/10 sm:px-4"
            >
              {pendingNav === 'login' && <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />}
              <span>Sign in</span>
            </Link>
          )}
          {!isRegister && (
            <Link
              to="/register"
              aria-busy={pendingNav === 'register' || undefined}
              onMouseEnter={preloadRegister}
              onFocus={preloadRegister}
              onClick={() => setPendingNav('register')}
              className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#f59e0b] px-4 text-sm font-semibold text-[#060913] transition-colors hover:bg-[#fbbf24] sm:px-5"
            >
              {pendingNav === 'register' && <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />}
              <span>Create shop</span>
            </Link>
          )}
        </div>
      </nav>
    </header>
  );

  const stageNode = (
    <Suspense
      fallback={
        <div
          className="h-full w-full"
          style={{
            background:
              'radial-gradient(ellipse 68% 50% at 72% 72%, rgba(245,184,31,0.18), rgba(6,9,19,0) 70%), linear-gradient(180deg, #060913 0%, #0b1120 100%)',
          }}
          aria-hidden="true"
        />
      }
    >
      <HeroStage3D
        route={routeKind}
        signText={registerShopName}
        highlightedShop={hoveredShop}
        loadingShop={loadingDemo}
        motionPaused={motionPaused}
        onHoverShop={setHoveredShop}
        onStoreHoverPreload={preloadPos}
        onStoreSelect={(shop) => void triggerDemo(shop)}
        signPulseHandlerRef={signPulseHandlerRef}
        stageHandleRef={stageHandleRef}
        stageHostRef={stageHostRef}
        copyColumnRef={copyColumnRef}
        heroContainerRef={heroContainerRef}
        heroBoundsRef={heroBoundsRef}
        journeyTrackRef={journeyTrackRef}
        chapterRefs={chapterRefs}
        deckRef={deckRef}
        footerRef={footerRef}
      />
    </Suspense>
  );

  return (
    <PublicStageContext.Provider
      value={{
        registerShopName,
        setRegisterShopName,
        triggerSignPulse,
        signPulseHandlerRef,
        stageHandleRef,
        hoveredShop,
        setHoveredShop,
        loadingDemo,
        setLoadingDemo,
        slowWake,
        setSlowWake,
        demoError,
        triggerDemo,
        preloadPos,
        preloadLogin,
        preloadRegister,
        copyColumnRef,
        heroContainerRef,
        heroBoundsRef,
        journeyTrackRef,
        chapterRefs,
        deckRef,
        footerRef,
        motionPaused,
        setMotionPaused,
      }}
    >
      <PublicShell
        banner={<WakingBanner variant="public" />}
        header={headerNode}
        stage={stageNode}
        routeKey={routeKind}
        fit={isAuth}
        stageHostRef={stageHostRef}
      >
        <Suspense fallback={<div className="min-h-[60dvh] w-full" aria-hidden="true" />}>
          {children ?? <Outlet />}
        </Suspense>
        {/* Quiet, keyboard-accessible corner pill to pause ambient 3D motion (icon-only circle on mobile) */}
        <button
          type="button"
          aria-pressed={motionPaused}
          aria-label={motionPaused ? 'Play motion' : 'Pause motion'}
          onClick={() => setMotionPaused(!motionPaused)}
          className="pub-pause-pill"
        >
          {motionPaused ? (
            <>
              <Play className="size-3.5 shrink-0 sm:size-3" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Play motion</span>
            </>
          ) : (
            <>
              <Pause className="size-3.5 shrink-0 sm:size-3" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Pause motion</span>
            </>
          )}
        </button>
      </PublicShell>
    </PublicStageContext.Provider>
  );
}
