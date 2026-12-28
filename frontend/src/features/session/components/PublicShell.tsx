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
}

function getScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(window.scrollY || 0, document.documentElement?.scrollTop || 0, document.body?.scrollTop || 0);
}

/**
 * Owns the single sticky navbar, floating public banner, and persistent stage host.
 * On desktop /, the stage scrolls natively with the hero (position: absolute; height: 100dvh).
 * On mobile (<1024px), the stage aligns to the active route's dedicated [data-stage-slot] container.
 */
export function PublicShell({ banner, header, stage, routeKey = '', children, fit = false }: PublicShellProps) {
  useClaimPublicBanner();
  const shellRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const stageHostRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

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

  // Align persistent stage host to dedicated mobile slot on <1024px (no scroll-driven JS translate)
  useEffect(() => {
    const shell = shellRef.current;
    const host = stageHostRef.current;
    if (!shell || !host) return;

    let slotObs: ResizeObserver | undefined;

    const applyGeometry = () => {
      if (window.innerWidth >= 1024) {
        host.style.top = '';
        host.style.height = '';
        host.dataset.mobileSlot = 'false';
        return;
      }
      const slot = shell.querySelector<HTMLElement>('[data-stage-slot="true"]');
      if (!slot) {
        host.style.top = '64px';
        host.style.height = '200px';
        host.dataset.mobileSlot = 'true';
        return;
      }
      const shellRect = shell.getBoundingClientRect();
      const slotRect = slot.getBoundingClientRect();
      const top = Math.max(0, Math.round(slotRect.top - shellRect.top));
      const height = Math.max(160, Math.round(slotRect.height));
      host.style.top = `${top}px`;
      host.style.height = `${height}px`;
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
    <div ref={shellRef} className={fit ? 'public-dark public-fit' : 'public-dark'}>
      <div ref={stackRef} className="public-stack" data-scrolled={scrolled}>
        {header}
      </div>
      <div ref={stageHostRef} className="public-stage-host">
        {stage}
      </div>
      <div className="public-main flex flex-1 flex-col">{children}</div>
      {banner}
    </div>
  );
}
