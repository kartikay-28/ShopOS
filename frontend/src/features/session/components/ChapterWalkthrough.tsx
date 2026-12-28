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
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { runWaapi, useChapterPlayback } from './useChapterPlayback';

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

/** Deliberately unscannable QR-style graphic (broken finders, zero upi:// URI or payee). */
function UnscannableQr() {
  return (
    <svg
      viewBox="0 0 21 21"
      className="size-24 shrink-0 rounded-xl bg-white p-2 text-[#060913]"
      role="img"
      aria-label="Sample unscannable QR placeholder for 695 rupees"
    >
      <rect x="0" y="0" width="5" height="2" fill="currentColor" />
      <rect x="0" y="0" width="2" height="5" fill="currentColor" />
      <rect x="16" y="0" width="5" height="2" fill="currentColor" />
      <rect x="19" y="2" width="2" height="3" fill="currentColor" />
      <rect x="0" y="16" width="2" height="5" fill="currentColor" />
      <rect x="2" y="19" width="3" height="2" fill="currentColor" />
      <rect x="7" y="1" width="2" height="2" fill="currentColor" />
      <rect x="11" y="2" width="3" height="2" fill="currentColor" />
      <rect x="8" y="5" width="4" height="2" fill="currentColor" />
      <rect x="3" y="8" width="3" height="3" fill="currentColor" />
      <rect x="8" y="9" width="4" height="2" fill="currentColor" />
      <rect x="14" y="8" width="3" height="4" fill="currentColor" />
      <rect x="19" y="9" width="2" height="3" fill="currentColor" />
      <rect x="7" y="13" width="3" height="3" fill="currentColor" />
      <rect x="12" y="14" width="4" height="2" fill="currentColor" />
      <rect x="17" y="15" width="3" height="3" fill="currentColor" />
      <rect x="10" y="18" width="4" height="2" fill="currentColor" />
      <text x="10.5" y="12.2" textAnchor="middle" fontSize="3.4" fontWeight="700" fill="#060913">
        ×
      </text>
    </svg>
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

function TradePreview({ playId }: { playId: number }) {
  const [selected, setSelected] = useState<TradeKey>('GROCERY');
  const [stopped, setStopped] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const chipRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const unitRef = useRef<HTMLParagraphElement | null>(null);
  const prevFieldsRef = useRef<Set<string>>(new Set(TRADE_OPTIONS[0]!.fields));
  const hasTouredRef = useRef(false);

  // Tour once on first reveal (~1.1s each -> back to Grocery); stop permanently on hover/focus/tap
  useEffect(() => {
    if (playId === 0 || stopped || hasTouredRef.current) return;
    hasTouredRef.current = true;
    const seq: TradeKey[] = ['APPAREL', 'ELECTRONICS', 'GENERAL', 'GROCERY'];
    const timers = seq.map((k, idx) =>
      window.setTimeout(() => setSelected(k), (idx + 1) * 1100),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [playId, stopped]);

  // Animate ONLY newly added chips — chips shared between presets stay put!
  useEffect(() => {
    const currentFields = TRADE_OPTIONS.find((t) => t.key === selected)?.fields ?? [];
    const prev = prevFieldsRef.current;
    const anims: Animation[] = [];
    let staggerIdx = 0;
    chipRefs.current.forEach((el, idx) => {
      const label = currentFields[idx];
      if (!el || !label || prev.has(label)) return;
      runWaapi(
        el,
        [
          { opacity: 0.2, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 260, delay: staggerIdx * 45, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        anims,
      );
      staggerIdx++;
    });
    prevFieldsRef.current = new Set(currentFields);
    runWaapi(
      unitRef.current,
      [{ opacity: 0.35 }, { opacity: 1 }],
      { duration: 220, easing: 'ease-out' },
      anims,
    );
    return () => anims.forEach((a) => a.cancel());
  }, [selected]);

  const stopTour = () => setStopped(true);

  const selectedIdx = TRADE_OPTIONS.findIndex((t) => t.key === selected);
  const current = TRADE_OPTIONS[selectedIdx] ?? TRADE_OPTIONS[0]!;

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    stopTour();
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TRADE_OPTIONS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TRADE_OPTIONS.length) % TRADE_OPTIONS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TRADE_OPTIONS.length - 1;
    else return;
    e.preventDefault();
    setSelected(TRADE_OPTIONS[next]!.key);
    tabRefs.current[next]?.focus();
  };

  return (
    <div
      className="space-y-4 rounded-3xl border border-white/10 bg-[#0b1120] p-5 sm:p-6"
      onMouseEnter={stopTour}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[#f8fafc]">Shop type preset</span>
        <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-medium text-[#94a3b8]">
          Sample
        </span>
      </div>

      {/* Tablist with sliding highlight pill (4-column desktop / 2×2 mobile) */}
      <div
        role="tablist"
        aria-label="Sample shop types"
        className="relative grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-[#060913] p-1.5 sm:grid-cols-4"
      >
        {/* Sliding pill on >=640px (fast 75ms switch so old pill styling clears within 100ms) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1.5 left-1.5 hidden rounded-xl bg-[#16213a] transition-transform duration-75 ease-out sm:block"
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
              onFocus={stopTour}
              onClick={() => {
                stopTour();
                setSelected(t.key);
              }}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
              className={`relative z-10 min-h-11 rounded-xl border px-3 text-sm font-semibold transition-colors duration-75 sm:border-transparent ${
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
          {current.fields.map((field, idx) => (
            <span
              key={field}
              ref={(el) => {
                chipRefs.current[idx] = el;
              }}
              className="rounded-full border border-white/14 bg-[#0b1120] px-3 py-1.5 text-sm font-medium text-[#f8fafc]"
            >
              {field}
            </span>
          ))}
        </div>
        <p ref={unitRef} className="text-sm text-[#94a3b8]">
          {current.units}
        </p>
      </div>

      {/* GST registration stays a separate row that never changes with the tabs */}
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

function ShelfPreview({ playId }: { playId: number }) {
  const laserRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  // Default rendered DOM shows final settled counts (40 -> 64 and 30 -> 28), never stuck at start values
  const attaQty = 64;
  const dalQty = 28;

  useEffect(() => {
    if (playId === 0) return;
    const anims: Animation[] = [];

    runWaapi(
      laserRef.current,
      [
        { transform: 'translateY(-4px)', opacity: 0 },
        { transform: 'translateY(4px)', opacity: 1, offset: 0.08 },
        { transform: 'translateY(52px)', opacity: 1, offset: 0.45 },
        { transform: 'translateY(4px)', opacity: 1, offset: 0.55 },
        { transform: 'translateY(52px)', opacity: 1, offset: 0.92 },
        { transform: 'translateY(54px)', opacity: 0 },
      ],
      { duration: 1150, easing: 'ease-in-out' },
      anims,
    );

    runWaapi(
      flashRef.current,
      [{ opacity: 0 }, { opacity: 0.35, offset: 0.4 }, { opacity: 0 }],
      { duration: 380, delay: 1120, easing: 'ease-out' },
      anims,
    );

    runWaapi(
      cardRef.current,
      [
        { opacity: 0.3, transform: 'translate3d(-16px, 0, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 480, delay: 1220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      anims,
    );

    return () => {
      anims.forEach((a) => a.cancel());
    };
  }, [playId]);

  return (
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
          ref={laserRef}
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#22C98A] opacity-0 shadow-[0_0_12px_#22C98A]"
          aria-hidden="true"
        />
        <div
          ref={flashRef}
          className="pointer-events-none absolute inset-0 bg-[#22C98A] opacity-0"
          aria-hidden="true"
        />
      </div>

      <div
        ref={cardRef}
        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#060913] p-3.5"
      >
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
            +24 Purchase received ({40} → {attaQty})
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-4 py-2.5">
          <span className="font-semibold text-[#f8fafc]">Toor Dal 1kg</span>
          <span className="num font-mono font-semibold text-[#fde68a]">
            −2 Count correction ({30} → {dalQty})
          </span>
        </div>
      </div>
    </div>
  );
}

function BillingPreview({ playId }: { playId: number }) {
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const shimmerRef = useRef<HTMLDivElement | null>(null);
  const waRef = useRef<HTMLDivElement | null>(null);
  const udhaarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (playId === 0) return;
    const anims: Animation[] = [];

    rowRefs.current.forEach((el, idx) => {
      runWaapi(
        el,
        [
          { opacity: 0.25, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 280, delay: idx * 140, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        anims,
      );
    });

    runWaapi(
      shimmerRef.current,
      [
        { transform: 'translateX(-110%)', opacity: 0 },
        { transform: 'translateX(0%)', opacity: 0.55, offset: 0.5 },
        { transform: 'translateX(110%)', opacity: 0 },
      ],
      { duration: 750, delay: 900, easing: 'ease-in-out' },
      anims,
    );

    runWaapi(
      waRef.current,
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.05)' },
        { transform: 'scale(1)' },
      ],
      { duration: 500, delay: 1680, easing: 'ease-out' },
      anims,
    );

    runWaapi(
      udhaarRef.current,
      [
        { opacity: 0.35, transform: 'translate3d(0, 6px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 420, delay: 1850, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      anims,
    );

    return () => anims.forEach((a) => a.cancel());
  }, [playId]);

  const rows: [string, string, boolean?][] = [
    ['Atta 5kg, ₹265 × 2', '₹530.00'],
    ['Toor Dal 1kg, ₹165 × 1', '₹165.00'],
    ['Taxable value', '₹661.90'],
    ['CGST', '₹16.55'],
    ['SGST', '₹16.55'],
    ['Total (GST included, 5%)', '₹695.00', true],
  ];

  return (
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
            {rows.map(([label, amount, isTotal], idx) => (
              <tr
                key={label}
                ref={(el) => {
                  rowRefs.current[idx] = el;
                }}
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

      {/* Non-overlapping wrapping layout with >= 12px gap between confirm text and WhatsApp pill */}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/10 bg-[#060913] p-4">
        <div className="relative shrink-0 overflow-hidden rounded-xl">
          <UnscannableQr />
          <div
            ref={shimmerRef}
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-0"
            aria-hidden="true"
          />
        </div>
        <div className="min-w-[180px] flex-1 space-y-2.5">
          <p className="num text-base font-bold text-[#f8fafc]">₹695.00</p>
          <div className="flex flex-wrap items-center gap-3">
            <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6ee7b7]">
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
              <span>Cashier confirms payment</span>
            </p>
            <div
              ref={waRef}
              className="inline-flex items-center gap-2 rounded-full border border-[#22C98A]/45 bg-[#22C98A]/12 px-3.5 py-1.5 text-sm font-semibold text-[#6ee7b7]"
            >
              <Send className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Share on WhatsApp</span>
            </div>
          </div>
        </div>
      </div>

      <div ref={udhaarRef} className="rounded-2xl border border-white/10 bg-[#060913] px-4 py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[#f8fafc]">
            Ravi Kumar · <span className="num font-mono text-[#cbd5e1]">SKS/2627/000043</span>
          </span>
          <span className="num font-semibold text-[#fde68a]">₹165.00 on udhaar</span>
        </div>
        <p className="num mt-1 text-[#94a3b8]">Balance ₹0.00 → ₹165.00</p>
      </div>
    </div>
  );
}

function DayEndPreview({ playId }: { playId: number }) {
  const barRefs = useRef<(SVGRectElement | null)[]>([]);
  const alertLowRef = useRef<HTMLParagraphElement | null>(null);
  const alertExpRef = useRef<HTMLParagraphElement | null>(null);
  const csvRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (playId === 0) return;
    const anims: Animation[] = [];

    barRefs.current.forEach((el, idx) => {
      runWaapi(
        el,
        [
          { transform: 'scaleY(0.1)', opacity: 0.45 },
          { transform: 'scaleY(1)', opacity: 1 },
        ],
        { duration: 520, delay: idx * 75, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        anims,
      );
    });

    [alertLowRef.current, alertExpRef.current].forEach((el, i) => {
      runWaapi(
        el,
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.02)' },
          { transform: 'scale(1)' },
        ],
        { duration: 480, delay: 720 + i * 160, iterations: 2, easing: 'ease-in-out' },
        anims,
      );
    });

    csvRefs.current.forEach((el, idx) => {
      runWaapi(
        el,
        [
          { opacity: 0.35, backgroundColor: 'rgba(34,211,238,0.06)' },
          { opacity: 1, backgroundColor: 'rgba(34,211,238,0.2)' },
        ],
        { duration: 300, delay: 1350 + idx * 140, easing: 'ease-out' },
        anims,
      );
    });

    return () => anims.forEach((a) => a.cancel());
  }, [playId]);

  return (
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
          <p className="num mt-1 text-base font-bold text-[#f8fafc] sm:text-lg">₹12,480</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#060913] p-3">
          <p className="text-sm text-[#94a3b8]">Bills</p>
          <p className="num mt-1 text-base font-bold text-[#f8fafc] sm:text-lg">38</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#060913] p-3">
          <p className="text-sm text-[#94a3b8]">Gross profit</p>
          <p className="num mt-1 text-base font-bold text-[#22C98A] sm:text-lg">₹1,940</p>
        </div>
      </div>

      {/* 7 SVG revenue bars */}
      <div className="rounded-2xl border border-white/10 bg-[#060913] px-3 py-3">
        <svg viewBox="0 0 280 96" className="h-24 w-full" role="img" aria-label="Seven day sample revenue bars">
          {REV_BARS.map((bar, idx) => {
            const h = Math.round((bar.value / MAX_BAR) * 62);
            const x = 10 + idx * 38;
            const y = 70 - h;
            return (
              <g key={bar.day}>
                <rect
                  ref={(el) => {
                    barRefs.current[idx] = el;
                  }}
                  x={x}
                  y={y}
                  width={26}
                  height={h}
                  rx={5}
                  fill={bar.today ? '#f59e0b' : '#22D3EE'}
                  fillOpacity={bar.today ? 1 : 0.6}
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
        <p
          ref={alertLowRef}
          className="flex items-center gap-2 rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3.5 py-2.5 text-[#fde68a]"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span>Low stock: Sunflower Oil 1L, 6 left</span>
        </p>
        <p
          ref={alertExpRef}
          className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#060913] px-3.5 py-2.5 text-[#cbd5e1]"
        >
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
              ref={(el) => {
                csvRefs.current[idx] = el;
              }}
              className="rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-3 py-1 font-mono text-sm font-semibold text-[#67e8f9]"
            >
              {code}
            </span>
          ))}
        </div>
        <p className="pt-1 text-sm text-[#94a3b8]">
          Working files for your accountant. ShopOS does not file returns.
        </p>
      </div>
    </div>
  );
}

interface ChapterRowProps {
  id: string;
  num: number;
  title: string;
  body: string;
  extra?: ReactNode;
  preview: (playId: number) => ReactNode;
  flip?: boolean;
  onActive: (num: number) => void;
  active: boolean;
}

function ChapterRow({ id, num, title, body, extra, preview, flip = false, onActive, active }: ChapterRowProps) {
  const { ref, inView, playId } = useChapterPlayback(0.35);

  useEffect(() => {
    if (inView) onActive(num);
  }, [inView, num, onActive]);

  return (
    <div
      id={id}
      ref={ref}
      className="relative grid grid-cols-1 items-center gap-8 py-10 lg:min-h-[72vh] lg:grid-cols-[1fr_48px_1fr] lg:gap-8 lg:py-12"
    >
      <div className={`space-y-4 ${flip ? 'lg:order-3' : 'lg:order-1'}`}>
        <div className="flex items-center gap-3 lg:hidden">
          <span className="num inline-flex size-8 items-center justify-center rounded-full border border-[#f59e0b]/55 bg-[#f59e0b]/15 font-mono text-sm font-bold text-[#fde68a]">
            {num}
          </span>
          <span className="text-sm font-semibold text-[#94a3b8]">Chapter {num} of 4</span>
        </div>
        <h3
          className="font-bold tracking-[-0.02em] text-[#f8fafc]"
          style={{ fontSize: 'clamp(1.65rem, 1.15rem + 1.5vw, 2.35rem)', lineHeight: 1.12 }}
        >
          {title}
        </h3>
        <p className="max-w-[46ch] text-base leading-[1.65] text-[#cbd5e1]">{body}</p>
        {extra}
      </div>

      {/* Center marker node that lights up in turn */}
      <div className="relative hidden h-full items-center justify-center lg:order-2 lg:flex" aria-hidden="true">
        <span
          className={`num relative z-10 inline-flex size-9 items-center justify-center rounded-full border font-mono text-sm font-bold transition-colors duration-300 ${
            active
              ? 'border-[#f59e0b] bg-[#f59e0b] text-[#060913] shadow-[0_0_16px_rgba(245,158,11,0.45)]'
              : 'border-white/20 bg-[#060913] text-[#94a3b8]'
          }`}
        >
          {num}
        </span>
      </div>

      <div className={flip ? 'lg:order-1' : 'lg:order-3'}>{preview(playId)}</div>
    </div>
  );
}

export function ChapterWalkthrough() {
  const [maxReached, setMaxReached] = useState(0);

  const handleActive = (num: number) => {
    setMaxReached((prev) => Math.max(prev, num));
  };

  const fillPct = maxReached <= 0 ? 0 : maxReached === 1 ? 12 : maxReached === 2 ? 38 : maxReached === 3 ? 64 : 100;

  return (
    <section
      id="how-it-works"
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
        {/* Continuous vertical timeline spine + progressive amber fill */}
        <div
          className="pointer-events-none absolute inset-y-16 left-1/2 hidden w-px -translate-x-1/2 bg-white/12 lg:block"
          aria-hidden="true"
        >
          <div
            className="w-full bg-[#f59e0b] transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ height: `${fillPct}%` }}
          />
        </div>

        <ChapterRow
          id="chapter-setup"
          num={1}
          active={maxReached >= 1}
          onActive={handleActive}
          title="Set up once. Fits your trade."
          body="Sign up first, then choose a shop type in onboarding. Product fields and allowed units adapt for Grocery, Apparel, Electronics or General, while GST registration stays a separate setting."
          extra={
            <p className="inline-flex items-center gap-2 text-sm text-[#94a3b8]">
              <Check className="size-4 shrink-0 text-[#22C98A]" aria-hidden="true" />
              <span>Change shop type before adding products</span>
            </p>
          }
          preview={(playId) => <TradePreview playId={playId} />}
        />

        <ChapterRow
          id="chapter-stock"
          num={2}
          flip
          active={maxReached >= 2}
          onActive={handleActive}
          title="Know what is on the shelf."
          body="Scan with a phone camera or USB scanner, add a compressed WebP photo under 80 KB, and keep every stock count and purchase recorded."
          extra={
            <p className="inline-flex items-center gap-2 text-sm text-[#94a3b8]">
              <ArrowRight className="size-4 shrink-0 text-[#22D3EE]" aria-hidden="true" />
              <span>Every movement logs before and after stock</span>
            </p>
          }
          preview={(playId) => <ShelfPreview playId={playId} />}
        />

        <ChapterRow
          id="chapter-billing"
          num={3}
          active={maxReached >= 3}
          onActive={handleActive}
          title="Bill fast and get paid your way."
          body="Scan or search items, show the exact-amount UPI QR for your cashier to confirm once paid, or put credit straight onto a customer’s udhaar balance."
          preview={(playId) => <BillingPreview playId={playId} />}
        />

        <ChapterRow
          id="chapter-dayend"
          num={4}
          flip
          active={maxReached >= 4}
          onActive={handleActive}
          title="Close the day knowing your numbers."
          body="Check sales, bill counts, gross profit, low-stock items and upcoming expiry dates at a glance, then download GSTR-1 working files for your accountant."
          preview={(playId) => <DayEndPreview playId={playId} />}
        />
      </div>
    </section>
  );
}
