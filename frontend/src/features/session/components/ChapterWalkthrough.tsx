import {
  AlertTriangle,
  CalendarClock,
  Check,
  FileSpreadsheet,
  ScanBarcode,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { usePublicStage } from './PublicStageContext';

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

const DAY_STEPS = [
  { id: 'chapter-setup', label: 'Morning' },
  { id: 'chapter-stock', label: 'Stock' },
  { id: 'chapter-billing', label: 'Counter' },
  { id: 'chapter-dayend', label: 'Close' },
] as const;

/** Sample QR with 3 recognizable finder squares — deliberately UNSCANNABLE (no upi://, no payee). */
function SampleQrGraphic() {
  return (
    <svg
      viewBox="0 0 21 21"
      className="size-24 shrink-0 rounded-xl bg-white p-2 text-[#060913]"
      role="img"
      aria-label="Sample unscannable QR graphic for 695 rupees"
    >
      {/* 3 finder squares so it reads as a QR at a glance */}
      <rect x="0" y="0" width="6" height="6" fill="currentColor" />
      <rect x="1" y="1" width="4" height="4" fill="#fff" />
      <rect x="2" y="2" width="2" height="2" fill="currentColor" />
      <rect x="15" y="0" width="6" height="6" fill="currentColor" />
      <rect x="16" y="1" width="4" height="4" fill="#fff" />
      <rect x="17" y="2" width="2" height="2" fill="currentColor" />
      <rect x="0" y="15" width="6" height="6" fill="currentColor" />
      <rect x="1" y="16" width="4" height="4" fill="#fff" />
      <rect x="2" y="17" width="2" height="2" fill="currentColor" />
      {/* Broken data modules (no valid timing or format info => unscannable) */}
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
      {/* Clear crossed center so cameras never treat it as real payment code */}
      <rect x="8" y="8" width="5" height="5" rx="1" fill="#fff" />
      <text x="10.5" y="12" textAnchor="middle" fontSize="4.2" fontWeight="800" fill="#060913">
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

function TradePanel() {
  const [selected, setSelected] = useState<TradeKey>('GROCERY');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIdx = TRADE_OPTIONS.findIndex((t) => t.key === selected);
  const current = TRADE_OPTIONS[selectedIdx] ?? TRADE_OPTIONS[0]!;

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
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
    <div className="space-y-4 rounded-3xl border border-white/12 bg-[#0b1120]/96 p-5 sm:p-6">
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
              onClick={() => setSelected(t.key)}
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
          {current.fields.map((field) => (
            <span
              key={field}
              className="rounded-full border border-white/14 bg-[#0b1120] px-3 py-1.5 text-sm font-medium text-[#f8fafc]"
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
 * Scroll-scrubbed 4-chapter storyboard inside JourneyTrack.
 * - Consistent left column (~40% width) on desktop, zero backdrop-filter over live canvas.
 * - Solid/near-solid panels keep real DOM text readable and accessible for screen readers.
 * - Default DOM renders the final settled state (64, 28, ₹695.00, ₹12,480, 38, ₹1,940).
 * - HeroStage3D drives --p and live scrubbed counters via refs with zero React setState.
 */
export function ChapterWalkthrough() {
  const stage = usePublicStage();

  const jumpToChapter = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <section
      id="how-it-works"
      aria-labelledby="walkthrough-heading"
      className="relative mx-auto w-full max-w-[85rem] px-6 lg:px-10"
    >
      <h2 id="walkthrough-heading" className="sr-only">
        How ShopOS works
      </h2>

      {/* Desktop 4-step Day Rail along left edge (opaque so scrolled cards never bleed behind it) */}
      <nav
        aria-label="Shop day chapters"
        className="sticky top-[calc(var(--shell-h,64px)+12px)] z-30 mb-6 flex w-full max-w-[30rem] items-center justify-between gap-2 rounded-full border border-white/12 bg-[#0b1120] px-3 py-2 shadow-lg lg:mb-0 lg:max-w-[33rem]"
      >
        {DAY_STEPS.map((st, idx) => (
          <a
            key={st.id}
            href={`#${st.id}`}
            data-rail-step={idx}
            onClick={(e) => jumpToChapter(e, st.id)}
            className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full px-2 text-xs font-semibold text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-[#f8fafc] sm:text-sm"
          >
            {st.label}
          </a>
        ))}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full bg-white/10"
        >
          <div data-day-fill="true" className="h-full w-full origin-left bg-[#f59e0b]" style={{ transform: 'scaleX(0)' }} />
        </div>
      </nav>

      {/* Four chapters in ONE consistent left column (~40–44% width on desktop); 3D shop frames on the right */}
      <div className="flex flex-col">
        {/* 1. Morning setup */}
        <article
          id="chapter-setup"
          ref={(el) => {
            if (stage) stage.chapterRefs.current[0] = el;
          }}
          data-chapter-idx="0"
          className="journey-panel flex flex-col justify-center py-10 lg:min-h-[125svh] lg:w-[min(33rem,44%)] lg:py-16"
        >
          <div className="space-y-4 rounded-3xl border border-white/12 bg-[#060913]/92 p-5 sm:p-6">
            <p className="text-xs font-semibold text-[#fde68a]">1 · Morning setup</p>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.6rem, 1.15rem + 1.2vw, 2.2rem)', lineHeight: 1.12 }}
            >
              Set up once. Fits your trade.
            </h3>
            <p className="text-sm leading-[1.6] text-[#cbd5e1] sm:text-base">
              Sign up first, then choose a shop type in onboarding. Product fields and allowed units adapt while GST registration stays a separate setting.
            </p>
            <TradePanel />
          </div>
        </article>

        {/* 2. Stock & barcode */}
        <article
          id="chapter-stock"
          ref={(el) => {
            if (stage) stage.chapterRefs.current[1] = el;
          }}
          data-chapter-idx="1"
          className="journey-panel flex flex-col justify-center py-10 lg:min-h-[125svh] lg:w-[min(33rem,44%)] lg:py-16"
        >
          <div className="space-y-4 rounded-3xl border border-white/12 bg-[#060913]/92 p-5 sm:p-6">
            <p className="text-xs font-semibold text-[#67e8f9]">2 · Stock and barcode</p>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.6rem, 1.15rem + 1.2vw, 2.2rem)', lineHeight: 1.12 }}
            >
              Know what is on the shelf.
            </h3>
            <p className="text-sm leading-[1.6] text-[#cbd5e1] sm:text-base">
              Scan with a phone camera or USB scanner, add a compressed WebP photo under 80 KB, and log every count and purchase.
            </p>

            <div className="space-y-4 rounded-3xl border border-white/12 bg-[#0b1120]/96 p-5 sm:p-6">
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
        </article>

        {/* 3. Busy counter */}
        <article
          id="chapter-billing"
          ref={(el) => {
            if (stage) stage.chapterRefs.current[2] = el;
          }}
          data-chapter-idx="2"
          className="journey-panel flex flex-col justify-center py-10 lg:min-h-[125svh] lg:w-[min(33rem,44%)] lg:py-16"
        >
          <div className="space-y-4 rounded-3xl border border-white/12 bg-[#060913]/92 p-5 sm:p-6">
            <p className="text-xs font-semibold text-[#6ee7b7]">3 · Busy counter</p>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.6rem, 1.15rem + 1.2vw, 2.2rem)', lineHeight: 1.12 }}
            >
              Bill fast and get paid your way.
            </h3>
            <p className="text-sm leading-[1.6] text-[#cbd5e1] sm:text-base">
              Show an exact-amount UPI QR for the cashier to confirm once paid, or put credit straight onto a customer’s udhaar ledger.
            </p>

            <div className="space-y-4 rounded-3xl border border-white/12 bg-[#0b1120]/96 p-5 sm:p-6">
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
        </article>

        {/* 4. Evening close */}
        <article
          id="chapter-dayend"
          ref={(el) => {
            if (stage) stage.chapterRefs.current[3] = el;
          }}
          data-chapter-idx="3"
          className="journey-panel flex flex-col justify-center py-10 lg:min-h-[125svh] lg:w-[min(33rem,44%)] lg:py-16"
        >
          <div className="space-y-4 rounded-3xl border border-white/12 bg-[#060913]/92 p-5 sm:p-6">
            <p className="text-xs font-semibold text-[#fde68a]">4 · Evening close</p>
            <h3
              className="font-bold tracking-[-0.02em] text-[#f8fafc]"
              style={{ fontSize: 'clamp(1.6rem, 1.15rem + 1.2vw, 2.2rem)', lineHeight: 1.12 }}
            >
              Close the day knowing your numbers.
            </h3>
            <p className="text-sm leading-[1.6] text-[#cbd5e1] sm:text-base">
              Review sales, bills, gross profit, low-stock items and upcoming expiry dates, then download GSTR-1 working files for your accountant.
            </p>

            <div className="space-y-4 rounded-3xl border border-white/12 bg-[#0b1120]/96 p-5 sm:p-6">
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
        </article>
      </div>
    </section>
  );
}
