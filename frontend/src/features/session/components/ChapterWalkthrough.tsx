import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  FileSpreadsheet,
  ScanBarcode,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  clamp01,
  computeDayEndCounters,
  computeStockValues,
  easeTowards,
  playWindow,
  rangeProgress,
  smoothstep01,
} from '../shopDayJourney';

type TradeKey = 'GROCERY' | 'APPAREL' | 'ELECTRONICS' | 'GENERAL';

const TRADE_OPTIONS: readonly {
  key: TradeKey;
  label: string;
  accent: string;
  fields: readonly string[];
  units: string;
}[] = [
  {
    key: 'GROCERY',
    label: 'Grocery',
    accent: '#22C98A',
    fields: ['Brand', 'Pack size', 'Expiry date'],
    units: 'Fractional units allowed (KGS, GMS, LTR, MLT, MTR) · Default: NOS',
  },
  {
    key: 'APPAREL',
    label: 'Apparel',
    accent: '#F0705A',
    fields: ['Brand', 'Size', 'Colour', 'Style code', 'Material', 'Gender'],
    units: 'Whole units only · Default: NOS',
  },
  {
    key: 'ELECTRONICS',
    label: 'Electronics',
    accent: '#22D3EE',
    fields: ['Brand', 'Model number', 'Warranty (months)', 'Needs serial / IMEI'],
    units: 'Whole units only · Default: NOS',
  },
  {
    key: 'GENERAL',
    label: 'General',
    accent: '#f59e0b',
    fields: ['Brand'],
    units: 'Fractional units allowed (KGS, GMS, LTR, MLT, MTR) · Default: NOS',
  },
];

const REV_BARS: readonly { day: string; value: number; today?: boolean }[] = [
  { day: 'D-6', value: 9240 },
  { day: 'D-5', value: 10610 },
  { day: 'D-4', value: 8980 },
  { day: 'D-3', value: 11350 },
  { day: 'D-2', value: 10120 },
  { day: 'Yest', value: 13860 },
  { day: 'Today', value: 12480, today: true },
];

const MAX_BAR = 13860;

/** Sample QR with 3 recognizable finder squares — deliberately UNSCANNABLE (no upi://, no payee). */
function SampleQrGraphic() {
  return (
    <div className="relative shrink-0 overflow-hidden rounded-xl bg-white p-2">
      <svg
        viewBox="0 0 21 21"
        className="size-24 text-[#060913]"
        role="img"
        aria-label="Sample unscannable QR graphic for 695 rupees"
      >
        <rect x="0" y="0" width="6" height="6" fill="currentColor" />
        <rect x="1" y="1" width="4" height="4" fill="#fff" />
        <rect x="2" y="2" width="2" height="2" fill="currentColor" />
        <rect x="15" y="0" width="6" height="6" fill="currentColor" />
        <rect x="16" y="1" width="4" height="4" fill="#fff" />
        <rect x="17" y="2" width="2" height="2" fill="currentColor" />
        <rect x="0" y="15" width="6" height="6" fill="currentColor" />
        <rect x="1" y="16" width="4" height="4" fill="#fff" />
        <rect x="2" y="17" width="2" height="2" fill="currentColor" />
        <rect x="8" y="2" width="2" height="2" fill="currentColor" />
        <rect x="11" y="4" width="2" height="2" fill="currentColor" />
        <rect x="2" y="8" width="2" height="3" fill="currentColor" />
        <rect x="6" y="9" width="2" height="2" fill="currentColor" />
        <rect x="13" y="8" width="3" height="2" fill="currentColor" />
        <rect x="17" y="9" width="3" height="3" fill="currentColor" />
        <rect x="8" y="15" width="2" height="4" fill="currentColor" />
        <rect x="12" y="14" width="4" height="2" fill="currentColor" />
        <rect x="17" y="15" width="3" height="3" fill="currentColor" />
        <rect x="12" y="18" width="3" height="2" fill="currentColor" />
        <rect x="8" y="8" width="5" height="5" rx="1" fill="#fff" />
        <text x="10.5" y="12" textAnchor="middle" fontSize="4.2" fontWeight="800" fill="#060913">
          ×
        </text>
      </svg>
      <div
        data-qr-shimmer="true"
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-transparent via-[#22C98A]/45 to-transparent"
        style={{ transform: 'translate3d(-120%, 0, 0)', opacity: 0 }}
      />
    </div>
  );
}

function AttaThumb() {
  return (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0 rounded-xl bg-[#112620]" aria-hidden="true">
      <rect x="11" y="10" width="26" height="30" rx="5" fill="#d9a773" />
      <rect x="11" y="10" width="26" height="9" rx="3" fill="#22C98A" />
      <rect x="16" y="24" width="16" height="3" rx="1.5" fill="#7c4a1d" />
      <rect x="19" y="30" width="10" height="3" rx="1.5" fill="#7c4a1d" />
    </svg>
  );
}

function TradePanel({ autoTour }: { autoTour: boolean }) {
  const [selected, setSelected] = useState<TradeKey>('GROCERY');
  const stoppedRef = useRef(false);
  const touredRef = useRef(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIdx = TRADE_OPTIONS.findIndex((t) => t.key === selected);
  const current = TRADE_OPTIONS[selectedIdx] ?? TRADE_OPTIONS[0]!;

  // One polite preset tour on first scroll entry; stops permanently on hover, focus, or tap.
  useEffect(() => {
    if (!autoTour || touredRef.current || stoppedRef.current) return;
    touredRef.current = true;
    const seq: TradeKey[] = ['APPAREL', 'ELECTRONICS', 'GENERAL', 'GROCERY'];
    const timers = seq.map((key, idx) =>
      window.setTimeout(() => {
        if (!stoppedRef.current) setSelected(key);
      }, (idx + 1) * 1100),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [autoTour]);

  const stopTour = () => {
    stoppedRef.current = true;
  };

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TRADE_OPTIONS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TRADE_OPTIONS.length) % TRADE_OPTIONS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TRADE_OPTIONS.length - 1;
    else return;
    e.preventDefault();
    stopTour();
    setSelected(TRADE_OPTIONS[next]!.key);
    tabRefs.current[next]?.focus();
  };

  return (
    <div
      onMouseEnter={stopTour}
      onFocus={stopTour}
      className="space-y-4 rounded-3xl border border-white/10 bg-[#0b1120] p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[#f8fafc]">Shop type preset</span>
        <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-medium text-[#94a3b8]">
          Sample
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Sample shop types"
        className="relative grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-[#060913] p-1.5 sm:grid-cols-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1.5 left-1.5 hidden rounded-xl bg-[#16213a] transition-transform duration-150 ease-out sm:block"
          style={{
            width: 'calc((100% - 12px - 18px) / 4)',
            transform: `translateX(calc(${selectedIdx} * (100% + 6px)))`,
            boxShadow: `inset 0 0 0 1px ${current.accent}`,
          }}
        />
        {TRADE_OPTIONS.map((t, idx) => {
          const active = t.key === selected;
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`trade-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`trade-panel-${t.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => {
                stopTour();
                setSelected(t.key);
              }}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
              className={`relative z-10 min-h-11 rounded-xl border px-3 text-sm font-semibold transition-colors duration-100 sm:border-transparent ${
                active
                  ? 'bg-[#16213a] text-[#f8fafc] sm:bg-transparent'
                  : 'border-transparent text-[#94a3b8] hover:text-[#f8fafc]'
              }`}
              style={active ? { borderColor: t.accent } : undefined}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        id={`trade-panel-${current.key}`}
        role="tabpanel"
        aria-labelledby={`trade-tab-${current.key}`}
        className="space-y-3 rounded-2xl border border-white/10 bg-[#060913] p-4"
      >
        <p className="text-sm font-semibold text-[#cbd5e1]">
          Product fields for <span style={{ color: current.accent }}>{current.label}</span>
        </p>
        <div className="flex min-h-[2.25rem] flex-wrap gap-2">
          {current.fields.map((field) => (
            <span
              key={field}
              className="rounded-full border border-white/14 bg-[#0b1120] px-3 py-1.5 text-sm font-medium text-[#f8fafc] transition-colors duration-150"
            >
              {field}
            </span>
          ))}
        </div>
        <p className="text-sm text-[#94a3b8]">{current.units}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#060913] px-4 py-3">
        <span className="text-sm font-semibold text-[#cbd5e1]">GST registration (separate setting)</span>
        <div className="flex flex-wrap gap-1.5 text-sm">
          <span className="rounded-full border border-white/15 px-3 py-1 text-[#94a3b8]">Unregistered</span>
          <span className="rounded-full border border-[#22D3EE]/50 bg-[#22D3EE]/12 px-3 py-1 font-semibold text-[#67e8f9]">
            Regular
          </span>
          <span className="rounded-full border border-white/15 px-3 py-1 text-[#94a3b8]">Composition</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Classic alternating 2-column centered-timeline "How it works" section
 * driven smoothly by its own single passive, tau=90ms eased scroll clock:
 * - Hero 3D street canvas stays completely untouched above!
 * - Zero React setState inside scroll/rAF (direct CSS var --cp & ref DOM writes).
 * - 100% reversible whether scrolling up or down.
 * - Defaults to final settled values (64, 28, ₹695.00, ₹12,480, 38, ₹1,940) in static/jsdom HTML.
 */
export function ChapterWalkthrough() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const spineRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const nodeRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [ch1Entered, setCh1Entered] = useState(false);

  // Trigger single preset auto-tour when Chapter 1 first enters view
  useEffect(() => {
    const ch1 = rowRefs.current[0];
    if (!ch1 || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setCh1Entered(true);
          obs.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    obs.observe(ch1);
    return () => obs.disconnect();
  }, []);

  // Single passive scroll clock (tau = 90ms) driving timeline spine, chapter reveals,
  // barcode laser, stock counters, receipt lines, QR shimmer, revenue bars, and CSV chips.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;

    let rafId = 0;
    let lastTs = performance.now();
    let targetY = window.scrollY || 0;
    let easedY = targetY;

    const tick = (ts: number) => {
      rafId = 0;
      const dt = Math.min(50, Math.max(0, ts - lastTs));
      lastTs = ts;
      easedY = easeTowards(easedY, targetY, dt, 90);
      const vh = window.innerHeight || 720;

      // 1. Spine continuous progress fill across all 4 chapters
      const sRect = section.getBoundingClientRect();
      const sTop = sRect.top + (window.scrollY || 0) - easedY;
      const sHeight = Math.max(1, sRect.height);
      const spineP = rangeProgress(vh * 0.62 - sTop, 120, Math.max(240, sHeight - 180));
      if (spineRef.current) {
        spineRef.current.style.transform = `scaleY(${Math.max(0.02, spineP).toFixed(3)})`;
      }

      // 2. Per-chapter reversible progress (0 = approaching, 1 = settled)
      const cPs: [number, number, number, number] = [1, 1, 1, 1];
      for (let i = 0; i < 4; i++) {
        const row = rowRefs.current[i];
        if (!row) continue;
        const r = row.getBoundingClientRect();
        const rTop = r.top + (window.scrollY || 0) - easedY;
        const rCenter = rTop + r.height * 0.5;
        // Glide in smoothly as chapter rises from bottom of screen to center
        const enterP = smoothstep01(rangeProgress(vh * 0.96 - rTop, 0, Math.max(180, vh * 0.42)));
        row.style.setProperty('--cp', enterP.toFixed(3));
        // Scrub progress (0..1) inside each chapter while passing through the viewport
        const scrubP = rangeProgress(vh * 0.85 - rTop, 0, Math.max(220, r.height * 0.78 + vh * 0.16));
        cPs[i] = scrubP;

        const node = nodeRefs.current[i];
        if (node) {
          node.dataset.lit = rCenter <= vh * 0.68 ? 'true' : 'false';
        }
      }

      // Ch 2: Barcode laser (2 clean passes) + green confirm flash + reversible stock counters (40->64, 30->28)
      const p2 = cPs[1];
      const lw = playWindow(p2);
      const laserEl = section.querySelector<HTMLElement>('[data-scan-laser="true"]');
      if (laserEl) {
        laserEl.style.opacity = lw > 0.02 && lw < 0.94 ? '1' : '0';
        const pass = Math.sin(lw * Math.PI * 2) * 0.5 + 0.5;
        laserEl.style.transform = `translate3d(0, ${(pass * 52).toFixed(1)}px, 0)`;
      }
      const flashEl = section.querySelector<HTMLElement>('[data-scan-flash="true"]');
      if (flashEl) {
        const f = lw > 0.82 && lw < 0.99 ? Math.sin(((lw - 0.82) / 0.17) * Math.PI) : 0;
        flashEl.style.opacity = (f * 0.28).toFixed(3);
      }
      const stk = computeStockValues(p2);
      const attaEl = section.querySelector('[data-atta-val="true"]');
      const dalEl = section.querySelector('[data-dal-val="true"]');
      if (attaEl) attaEl.textContent = String(stk.atta);
      if (dalEl) dalEl.textContent = String(stk.dal);

      // Ch 3: Sequential receipt line reveal + QR diagonal shimmer sweep
      const p3 = cPs[2];
      const rw = playWindow(p3);
      for (let ri = 0; ri < 6; ri++) {
        const row = section.querySelector<HTMLElement>(`[data-receipt-line="${ri}"]`);
        if (row) {
          const k = clamp01((rw - ri * 0.1) / 0.26);
          row.style.opacity = (0.3 + 0.7 * k).toFixed(2);
        }
      }
      const qrShimmer = section.querySelector<HTMLElement>('[data-qr-shimmer="true"]');
      if (qrShimmer) {
        const sp = clamp01((rw - 0.45) / 0.45);
        qrShimmer.style.opacity = sp > 0.02 && sp < 0.98 ? '1' : '0';
        qrShimmer.style.transform = `translate3d(${(-100 + sp * 360).toFixed(1)}%, 0, 0) skewX(-18deg)`;
      }

      // Ch 4: Reversible day-end counters (₹0->₹12,480 / 0->38 / ₹0->₹1,940) + staggered bars + CSV chips
      const p4 = cPs[3];
      const de = computeDayEndCounters(p4);
      const sEl = section.querySelector('[data-sales-val="true"]');
      const bEl = section.querySelector('[data-bills-val="true"]');
      const gEl = section.querySelector('[data-profit-val="true"]');
      if (sEl) sEl.textContent = `₹${de.sales.toLocaleString('en-IN')}`;
      if (bEl) bEl.textContent = String(de.bills);
      if (gEl) gEl.textContent = `₹${de.grossProfit.toLocaleString('en-IN')}`;
      const barBase = playWindow(p4);
      for (let bi = 0; bi < 7; bi++) {
        const bar = section.querySelector<SVGRectElement>(`[data-rev-bar="${bi}"]`);
        if (bar) {
          const bk = smoothstep01(clamp01((barBase - bi * 0.06) / 0.55));
          bar.style.transform = `scaleY(${Math.max(0.08, bk).toFixed(3)})`;
        }
      }
      for (let ci = 0; ci < 5; ci++) {
        const chip = section.querySelector<HTMLElement>(`[data-csv-chip="${ci}"]`);
        if (chip) {
          const ck = clamp01((p4 - 0.36 - ci * 0.06) / 0.22);
          chip.style.opacity = (0.35 + 0.65 * ck).toFixed(2);
        }
      }

      if (Math.abs(targetY - easedY) > 0.4) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const schedule = () => {
      targetY = window.scrollY || 0;
      if (rafId === 0) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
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

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      aria-labelledby="walkthrough-heading"
      className="mx-auto w-full max-w-[85rem] px-6 lg:px-10"
    >
      <div className="mb-4 max-w-xl">
        <h2
          id="walkthrough-heading"
          className="text-2xl font-bold tracking-[-0.02em] text-[#f8fafc] sm:text-3xl"
        >
          How it works
        </h2>
      </div>

      <div className="relative">
        {/* Continuous vertical timeline spine + scroll-scrubbed amber fill */}
        <div
          className="pointer-events-none absolute inset-y-16 left-1/2 hidden w-px -translate-x-1/2 overflow-hidden bg-white/12 lg:block"
          aria-hidden="true"
        >
          <div
            ref={spineRef}
            data-spine-fill="true"
            className="h-full w-full origin-top bg-[#f59e0b]"
            style={{ transform: 'scaleY(1)' }}
          />
        </div>

        {/* Chapter 1: Morning setup */}
        <div
          id="chapter-setup"
          ref={(el) => {
            rowRefs.current[0] = el;
          }}
          className="cw-row relative grid grid-cols-1 items-center gap-8 py-10 lg:min-h-[72vh] lg:grid-cols-[1fr_48px_1fr] lg:py-12"
        >
          <div className="cw-copy cw-from-left space-y-4 lg:order-1">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="num inline-flex size-8 items-center justify-center rounded-full border border-[#f59e0b]/55 bg-[#f59e0b]/15 font-mono text-sm font-bold text-[#fde68a]">
                1
              </span>
              <span className="text-sm font-semibold text-[#94a3b8]">Chapter 1 of 4</span>
            </div>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.65rem, 1.15rem + 1.5vw, 2.35rem)', lineHeight: 1.12 }}
            >
              Set up once. Fits your trade.
            </h3>
            <p className="max-w-[46ch] text-base leading-[1.65] text-[#cbd5e1]">
              Sign up first, then choose a shop type in onboarding. Product fields and allowed units adapt for Grocery, Apparel, Electronics or General, while GST registration stays a separate setting.
            </p>
            <p className="inline-flex items-center gap-2 text-sm text-[#94a3b8]">
              <Check className="size-4 shrink-0 text-[#22C98A]" aria-hidden="true" />
              <span>Change shop type before adding products</span>
            </p>
          </div>

          <div className="relative hidden h-full items-center justify-center lg:order-2 lg:flex" aria-hidden="true">
            <span
              ref={(el) => {
                nodeRefs.current[0] = el;
              }}
              data-lit="true"
              className="cw-node num relative z-10 inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-[#060913] font-mono text-sm font-bold text-[#94a3b8]"
            >
              1
            </span>
          </div>

          <div className="cw-preview cw-from-right lg:order-3">
            <TradePanel autoTour={ch1Entered} />
          </div>
        </div>

        {/* Chapter 2: Stock and barcode */}
        <div
          id="chapter-stock"
          ref={(el) => {
            rowRefs.current[1] = el;
          }}
          className="cw-row relative grid grid-cols-1 items-center gap-8 py-10 lg:min-h-[72vh] lg:grid-cols-[1fr_48px_1fr] lg:py-12"
        >
          <div className="cw-copy cw-from-right space-y-4 lg:order-3">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="num inline-flex size-8 items-center justify-center rounded-full border border-[#f59e0b]/55 bg-[#f59e0b]/15 font-mono text-sm font-bold text-[#fde68a]">
                2
              </span>
              <span className="text-sm font-semibold text-[#94a3b8]">Chapter 2 of 4</span>
            </div>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.65rem, 1.15rem + 1.5vw, 2.35rem)', lineHeight: 1.12 }}
            >
              Know what is on the shelf.
            </h3>
            <p className="max-w-[46ch] text-base leading-[1.65] text-[#cbd5e1]">
              Scan with a phone camera or USB scanner, add a compressed WebP photo under 80 KB, and keep every stock count and purchase recorded.
            </p>
            <p className="inline-flex items-center gap-2 text-sm text-[#94a3b8]">
              <ArrowRight className="size-4 shrink-0 text-[#22D3EE]" aria-hidden="true" />
              <span>Every movement logs before and after stock</span>
            </p>
          </div>

          <div className="relative hidden h-full items-center justify-center lg:order-2 lg:flex" aria-hidden="true">
            <span
              ref={(el) => {
                nodeRefs.current[1] = el;
              }}
              data-lit="true"
              className="cw-node num relative z-10 inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-[#060913] font-mono text-sm font-bold text-[#94a3b8]"
            >
              2
            </span>
          </div>

          <div className="cw-preview cw-from-left lg:order-1">
            <div className="space-y-4 rounded-3xl border border-white/10 bg-[#0b1120] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#f8fafc]">
                  <ScanBarcode className="size-4 text-[#22D3EE]" aria-hidden="true" />
                  Barcode &amp; stock count
                </span>
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-medium text-[#94a3b8]">
                  Sample
                </span>
              </div>

              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white px-4 py-3">
                <svg viewBox="0 0 260 56" className="h-14 w-full text-[#060913]" aria-hidden="true">
                  {[4, 9, 13, 19, 23, 30, 34, 41, 45, 50, 58, 63, 68, 76, 80, 88, 92, 99, 104, 111, 117, 122, 130, 135, 141, 148, 154, 162, 167, 173, 180, 186, 194, 199, 205, 212, 219, 224, 232, 239, 245, 251].map(
                    (x, idx) => (
                      <rect
                        key={x}
                        x={x}
                        y={4}
                        width={idx % 3 === 0 ? 3.5 : idx % 2 === 0 ? 2 : 1.5}
                        height={42}
                        fill="currentColor"
                      />
                    ),
                  )}
                  <text x="130" y="54" textAnchor="middle" fontSize="10" fontFamily="ui-monospace, monospace" fill="#060913">
                    2001000000012
                  </text>
                </svg>
                <div
                  data-scan-laser="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#22C98A] shadow-[0_0_12px_#22C98A]"
                  style={{ opacity: 0 }}
                  aria-hidden="true"
                />
                <div
                  data-scan-flash="true"
                  className="pointer-events-none absolute inset-0 bg-[#22C98A]"
                  style={{ opacity: 0 }}
                  aria-hidden="true"
                />
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#060913] p-3.5">
                <AttaThumb />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#f8fafc] sm:text-base">
                    Whole Wheat Atta 5kg · <span className="num font-mono text-sm text-[#cbd5e1]">2001000000012</span>
                  </p>
                  <p className="mt-0.5 text-sm text-[#94a3b8]">WebP, under 80 KB</p>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#22C98A]/35 bg-[#22C98A]/10 px-4 py-2.5">
                  <span className="font-semibold text-[#f8fafc]">Atta 5kg</span>
                  <span className="num font-mono font-semibold text-[#6ee7b7]">
                    +24 Purchase received (40 → <span data-atta-val="true">64</span>)
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-4 py-2.5">
                  <span className="font-semibold text-[#f8fafc]">Toor Dal 1kg</span>
                  <span className="num font-mono font-semibold text-[#fde68a]">
                    −2 Count correction (30 → <span data-dal-val="true">28</span>)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Chapter 3: Busy counter */}
        <div
          id="chapter-billing"
          ref={(el) => {
            rowRefs.current[2] = el;
          }}
          className="cw-row relative grid grid-cols-1 items-center gap-8 py-10 lg:min-h-[72vh] lg:grid-cols-[1fr_48px_1fr] lg:py-12"
        >
          <div className="cw-copy cw-from-left space-y-4 lg:order-1">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="num inline-flex size-8 items-center justify-center rounded-full border border-[#f59e0b]/55 bg-[#f59e0b]/15 font-mono text-sm font-bold text-[#fde68a]">
                3
              </span>
              <span className="text-sm font-semibold text-[#94a3b8]">Chapter 3 of 4</span>
            </div>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.65rem, 1.15rem + 1.5vw, 2.35rem)', lineHeight: 1.12 }}
            >
              Bill fast and get paid your way.
            </h3>
            <p className="max-w-[46ch] text-base leading-[1.65] text-[#cbd5e1]">
              Show an exact-amount UPI QR for the cashier to confirm once paid, or put credit straight onto a customer’s udhaar ledger.
            </p>
            <p className="inline-flex items-center gap-2 text-sm text-[#94a3b8]">
              <ShieldCheck className="size-4 shrink-0 text-[#22C98A]" aria-hidden="true" />
              <span>Cashier confirms payment; nothing is auto-confirmed</span>
            </p>
          </div>

          <div className="relative hidden h-full items-center justify-center lg:order-2 lg:flex" aria-hidden="true">
            <span
              ref={(el) => {
                nodeRefs.current[2] = el;
              }}
              data-lit="true"
              className="cw-node num relative z-10 inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-[#060913] font-mono text-sm font-bold text-[#94a3b8]"
            >
              3
            </span>
          </div>

          <div className="cw-preview cw-from-right lg:order-3">
            <div className="space-y-4 rounded-3xl border border-white/10 bg-[#0b1120] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="num font-mono text-sm font-bold text-[#f8fafc]">SKS/2627/000042</span>
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-medium text-[#94a3b8]">
                  Sample
                </span>
              </div>

              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#060913]">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-white/10">
                    {[
                      ['Atta 5kg, ₹265 × 2', '₹530.00', false],
                      ['Toor Dal 1kg, ₹165 × 1', '₹165.00', false],
                      ['Taxable value', '₹661.90', false],
                      ['CGST', '₹16.55', false],
                      ['SGST', '₹16.55', false],
                      ['Total (GST included, 5%)', '₹695.00', true],
                    ].map(([label, amount, isTotal], idx) => (
                      <tr
                        key={String(label)}
                        data-receipt-line={idx}
                        className={isTotal ? 'bg-[#0f172a]' : undefined}
                      >
                        <td className={isTotal ? 'px-4 py-3 font-bold text-[#f8fafc]' : 'px-4 py-2 text-[#cbd5e1]'}>
                          {label}
                        </td>
                        <td
                          className={
                            isTotal
                              ? 'num px-4 py-3 text-right font-mono text-base font-bold text-[#f59e0b]'
                              : 'num px-4 py-2 text-right font-mono text-[#f8fafc]'
                          }
                        >
                          {amount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/10 bg-[#060913] p-4">
                <SampleQrGraphic />
                <div className="min-w-[180px] flex-1 space-y-2.5">
                  <p className="num text-base font-bold text-[#f8fafc]">₹695.00</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6ee7b7]">
                      <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                      <span>Cashier confirms payment</span>
                    </p>
                    <div className="inline-flex items-center gap-2 rounded-full border border-[#22C98A]/45 bg-[#22C98A]/12 px-3.5 py-1.5 text-sm font-semibold text-[#6ee7b7]">
                      <Send className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>Share on WhatsApp</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#060913] px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#f8fafc]">
                    Ravi Kumar · <span className="num font-mono text-[#cbd5e1]">SKS/2627/000043</span>
                  </span>
                  <span className="num font-semibold text-[#fde68a]">₹165.00 on udhaar</span>
                </div>
                <p className="num mt-1 text-[#94a3b8]">Balance ₹0.00 → ₹165.00</p>
              </div>
            </div>
          </div>
        </div>

        {/* Chapter 4: Evening close */}
        <div
          id="chapter-dayend"
          ref={(el) => {
            rowRefs.current[3] = el;
          }}
          className="cw-row relative grid grid-cols-1 items-center gap-8 py-10 lg:min-h-[72vh] lg:grid-cols-[1fr_48px_1fr] lg:py-12"
        >
          <div className="cw-copy cw-from-right space-y-4 lg:order-3">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="num inline-flex size-8 items-center justify-center rounded-full border border-[#f59e0b]/55 bg-[#f59e0b]/15 font-mono text-sm font-bold text-[#fde68a]">
                4
              </span>
              <span className="text-sm font-semibold text-[#94a3b8]">Chapter 4 of 4</span>
            </div>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.65rem, 1.15rem + 1.5vw, 2.35rem)', lineHeight: 1.12 }}
            >
              Close the day knowing your numbers.
            </h3>
            <p className="max-w-[46ch] text-base leading-[1.65] text-[#cbd5e1]">
              Review sales, bills, gross profit, low-stock items and upcoming expiry dates, then download GSTR-1 working files for your accountant.
            </p>
            <p className="inline-flex items-center gap-2 text-sm text-[#94a3b8]">
              <FileSpreadsheet className="size-4 shrink-0 text-[#22D3EE]" aria-hidden="true" />
              <span>Working files ready in CSV format</span>
            </p>
          </div>

          <div className="relative hidden h-full items-center justify-center lg:order-2 lg:flex" aria-hidden="true">
            <span
              ref={(el) => {
                nodeRefs.current[3] = el;
              }}
              data-lit="true"
              className="cw-node num relative z-10 inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-[#060913] font-mono text-sm font-bold text-[#94a3b8]"
            >
              4
            </span>
          </div>

          <div className="cw-preview cw-from-left lg:order-1">
            <div className="space-y-4 rounded-3xl border border-white/10 bg-[#0b1120] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#f8fafc]">End-of-day summary</span>
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-medium text-[#94a3b8]">
                  Sample day
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-white/10 bg-[#060913] p-3">
                  <p className="text-sm text-[#94a3b8]">Sales</p>
                  <p data-sales-val="true" className="num mt-1 text-base font-bold text-[#f8fafc] sm:text-lg">
                    ₹12,480
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#060913] p-3">
                  <p className="text-sm text-[#94a3b8]">Bills</p>
                  <p data-bills-val="true" className="num mt-1 text-base font-bold text-[#f8fafc] sm:text-lg">
                    38
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#060913] p-3">
                  <p className="text-sm text-[#94a3b8]">Gross profit</p>
                  <p data-profit-val="true" className="num mt-1 text-base font-bold text-[#22C98A] sm:text-lg">
                    ₹1,940
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#060913] px-3 py-3">
                <svg viewBox="0 0 280 96" className="h-24 w-full" role="img" aria-label="Seven day sample revenue bars">
                  {REV_BARS.map((bar, idx) => {
                    const h = Math.round((bar.value / MAX_BAR) * 62);
                    const x = 10 + idx * 38;
                    const y = 70 - h;
                    return (
                      <g key={bar.day}>
                        <rect
                          data-rev-bar={idx}
                          x={x}
                          y={y}
                          width={26}
                          height={h}
                          rx={5}
                          fill={bar.today ? '#f59e0b' : '#22D3EE'}
                          fillOpacity={bar.today ? 1 : 0.65}
                          style={{ transformOrigin: `${x + 13}px 70px` }}
                        />
                        <text
                          x={x + 13}
                          y={88}
                          textAnchor="middle"
                          fontSize="9"
                          fill={bar.today ? '#fde68a' : '#94a3b8'}
                          fontWeight={bar.today ? 700 : 500}
                        >
                          {bar.day}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2 rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3.5 py-2.5 text-[#fde68a]">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Low stock: Sunflower Oil 1L, 6 left</span>
                </p>
                <p className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#060913] px-3.5 py-2.5 text-[#cbd5e1]">
                  <CalendarClock className="size-4 shrink-0 text-[#F0705A]" aria-hidden="true" />
                  <span>Expiring in 20 days: Bath Soap 100g</span>
                </p>
              </div>

              <div className="space-y-2 rounded-2xl border border-white/10 bg-[#060913] p-4">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#f8fafc]">
                  <FileSpreadsheet className="size-4 text-[#22D3EE]" aria-hidden="true" />
                  GSTR-1 working CSVs
                </p>
                <div className="flex flex-wrap gap-2">
                  {['B2B', 'B2CS', 'HSN', 'CDNR', 'DOCS'].map((code, idx) => (
                    <span
                      key={code}
                      data-csv-chip={idx}
                      className="rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-3 py-1 font-mono text-sm font-semibold text-[#67e8f9]"
                    >
                      {code}
                    </span>
                  ))}
                </div>
                <p className="inline-flex items-center gap-1.5 pt-1 text-sm text-[#94a3b8]">
                  <Check className="size-4 shrink-0 text-[#22C98A]" aria-hidden="true" />
                  <span>Working files for your accountant. ShopOS does not file returns.</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
