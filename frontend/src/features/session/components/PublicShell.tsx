import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useClaimPublicBanner } from '@/app/WakingBanner';
import '../public-dark.css';

interface PublicShellProps {
  banner: ReactNode;
  header: ReactNode;
  stage?: ReactNode;
  routeKey?: string;
  children: ReactNode;
  fit?: boolean;
  stageHostRef?: React.MutableRefObject<HTMLDivElement | null>;
}

function getScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(window.scrollY || 0, document.documentElement?.scrollTop || 0, document.body?.scrollTop || 0);
}

/**
 * Owns the single sticky navbar, floating public banner, and persistent stage host.
 * On desktop /, the stage host stays fixed during JourneyTrack and slides away seamlessly
 * right before DemoCommandDeck (driven by HeroStage3D's single eased scroll clock).
 * On mobile (<1024px) /, the host pins cleanly at 38svh below the hero slot while scrolling chapters.
 */
export function PublicShell({
  banner,
  header,
  stage,
  routeKey = '',
  children,
  fit = false,
  stageHostRef: externalHostRef,
}: PublicShellProps) {
  useClaimPublicBanner();
  const shellRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const innerHostRef = useRef<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = useState(false);

  const assignHost = (el: HTMLDivElement | null) => {
    innerHostRef.current = el;
    if (externalHostRef) externalHostRef.current = el;
  };

  useEffect(() => {
    const syncScroll = () => setScrolled(getScrollTop() > 2);
    syncScroll();
    window.addEventListener('scroll', syncScroll, { passive: true });

    const el = stackRef.current;
    let headerObs: ResizeObserver | undefined;
    const syncShellH = () => {
      if (el) {
        document.documentElement.style.setProperty('--shell-h', `${el.offsetHeight}px`);
      }
    };
    syncShellH();
    if (el && typeof ResizeObserver !== 'undefined') {
      headerObs = new ResizeObserver(syncShellH);
      headerObs.observe(el);
    }
    return () => {
      window.removeEventListener('scroll', syncScroll);
      headerObs?.disconnect();
      document.documentElement.style.removeProperty('--shell-h');
    };
  }, [routeKey]);

  // Keep auth mobile slot aligned cleanly on <1024px; landing resets host transform on route change
  useEffect(() => {
    const shell = shellRef.current;
    const host = innerHostRef.current;
    if (!shell || !host) return;

    let slotObs: ResizeObserver | undefined;

    const applyGeometry = () => {
      if (window.innerWidth >= 1024 || routeKey === 'landing') {
        host.style.top = '';
        host.style.height = '';
        if (routeKey !== 'landing') host.style.transform = '';
        host.dataset.mobileSlot = routeKey === 'landing' && window.innerWidth < 1024 ? 'landing' : 'false';
        return;
      }
      const slot = shell.querySelector<HTMLElement>('[data-stage-slot="true"]');
      if (!slot) {
        host.style.top = '64px';
        host.style.height = '200px';
        host.style.transform = '';
        host.dataset.mobileSlot = 'true';
        return;
      }
      const shellRect = shell.getBoundingClientRect();
      const slotRect = slot.getBoundingClientRect();
      host.style.top = `${Math.max(0, Math.round(slotRect.top - shellRect.top))}px`;
      host.style.height = `${Math.max(160, Math.round(slotRect.height))}px`;
      host.style.transform = '';
      host.dataset.mobileSlot = 'true';
    };

    const rafId = window.requestAnimationFrame(applyGeometry);
    applyGeometry();

    const onResize = () => applyGeometry();
    window.addEventListener('resize', onResize, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      slotObs = new ResizeObserver(applyGeometry);
      slotObs.observe(shell);
      const slot = shell.querySelector<HTMLElement>('[data-stage-slot="true"]');
      if (slot) slotObs.observe(slot);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      slotObs?.disconnect();
    };
  }, [routeKey, fit]);

  return (
    <div
      ref={shellRef}
      className={fit ? 'public-dark public-fit' : 'public-dark public-landing'}
    >
      <div ref={stackRef} className="public-stack" data-scrolled={scrolled}>
        {header}
      </div>
      <div ref={assignHost} className="public-stage-host">
        {stage}
      </div>
      <div className="public-main flex flex-1 flex-col">{children}</div>
      {banner}
    </div>
  );
}
