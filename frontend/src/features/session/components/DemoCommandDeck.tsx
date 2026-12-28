import { Check, Copy, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { HeroShopType } from '../HeroStage3D';
import { AuthActionButton } from './AuthActionButton';
import { runWaapi, useChapterPlayback } from './useChapterPlayback';

interface DeckCardProps {
  index: number;
  shopType: HeroShopType;
  name: string;
  desc: string;
  accentHex: string;
  spotColor: string;
  borderHover: string;
  btnStyle: string;
  btnLabel: string;
  loading: boolean;
  blocked: boolean;
  error?: string;
  onLaunch: () => void;
  onHover: (active: boolean) => void;
  onPreload: () => void;
}

const PINS: readonly { role: string; code: string }[] = [
  { role: 'Owner', code: '1111' },
  { role: 'Manager', code: '2222' },
  { role: 'Cashier', code: '3333' },
];

function KiranaPreview({ trigger }: { trigger: number }) {
  const [weight, setWeight] = useState('5.00');

  useEffect(() => {
    if (trigger === 0) return;
    const steps = ['0.50', '1.25', '2.50', '3.75', '5.00'];
    setWeight('0.50');
    const timers = steps.map((w, i) => window.setTimeout(() => setWeight(w), (i + 1) * 200));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [trigger]);

  return (
    <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#060913] p-3.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[#f8fafc]">Atta 5kg</span>
        <span className="num rounded-md bg-[#22C98A]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#6ee7b7]">
          {weight} kg
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
        <span className="rounded-full border border-[#22C98A]/35 bg-[#22C98A]/10 px-2.5 py-0.5 text-[#6ee7b7]">
          Exp
        </span>
        <span className="rounded-full border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-2.5 py-0.5 text-[#fde68a]">
          Loose kg
        </span>
        <span className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[#cbd5e1]">
          Udhaar
        </span>
      </div>
    </div>
  );
}

function BoutiquePreview({ trigger }: { trigger: number }) {
  const tagRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (trigger === 0) return;
    const anims: Animation[] = [];
    runWaapi(
      tagRef.current,
      [
        { transform: 'rotate(-8deg) translateY(-4px)' },
        { transform: 'rotate(5deg) translateY(0px)', offset: 0.4 },
        { transform: 'rotate(-2deg) translateY(0px)', offset: 0.72 },
        { transform: 'rotate(0deg) translateY(0px)' },
      ],
      { duration: 920, easing: 'ease-out' },
      anims,
    );
    return () => anims.forEach((a) => a.cancel());
  }, [trigger]);

  return (
    <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-[#060913] p-3">
      <div
        ref={tagRef}
        style={{ transformOrigin: 'center top' }}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#F0705A]/45 bg-[#1a100e] px-3 py-2.5 text-sm"
      >
        <div className="min-w-0">
          <p className="truncate font-bold text-[#f8fafc]">Kurta Indigo M</p>
          <p className="num font-mono text-xs text-[#fca597]">SHP-000001</p>
        </div>
        <svg viewBox="0 0 60 28" className="h-7 w-14 shrink-0 rounded bg-white p-1 text-[#060913]" aria-hidden="true">
          {[3, 6, 9, 13, 16, 20, 24, 27, 32, 36, 40, 44, 48, 52, 55].map((x, idx) => (
            <rect key={x} x={x} y={2} width={idx % 3 === 0 ? 2 : 1.2} height={24} fill="currentColor" />
          ))}
        </svg>
      </div>
    </div>
  );
}

function VoltPreview({ trigger }: { trigger: number }) {
  const [imei, setImei] = useState('3564 •••• •••• 8841');
  const [stamped, setStamped] = useState(true);
  const badgeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (trigger === 0) return;
    setImei('3564 •••• •••• ••••');
    setStamped(false);
    const anims: Animation[] = [];
    const t1 = window.setTimeout(() => setImei('3564 8910 •••• ••••'), 260);
    const t2 = window.setTimeout(() => setImei('3564 8910 2204 8841'), 560);
    const t3 = window.setTimeout(() => {
      setStamped(true);
      runWaapi(
        badgeRef.current,
        [
          { opacity: 0, transform: 'scale(1.22)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        anims,
      );
    }, 820);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      anims.forEach((a) => a.cancel());
    };
  }, [trigger]);

  return (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-[#060913] p-3.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[#f8fafc]">Smartphone 5G</span>
        <span className="num font-mono text-xs text-[#67e8f9]">{imei}</span>
      </div>
      <div className="min-h-6">
        <div
          ref={badgeRef}
          className={`inline-flex items-center gap-1.5 rounded-full border border-[#22D3EE]/45 bg-[#22D3EE]/12 px-2.5 py-0.5 text-xs font-semibold text-[#67e8f9] ${
            stamped ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
          <span>IMEI saved · 12m warranty</span>
        </div>
      </div>
    </div>
  );
}

function DeckCard(props: DeckCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const { ref: viewRef, playId } = useChapterPlayback(0.3);
  const [hoverReplay, setHoverReplay] = useState(0);
  const trigger = playId + hoverReplay;

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${(e.clientX - rect.left).toFixed(0)}px`);
    el.style.setProperty('--my', `${(e.clientY - rect.top).toFixed(0)}px`);
  };

  return (
    <div ref={viewRef} className="flex flex-col">
      <div
        ref={cardRef}
        onPointerMove={onPointerMove}
        onMouseEnter={() => {
          props.onHover(true);
          props.onPreload();
          setHoverReplay((n) => n + 1);
        }}
        onMouseLeave={() => props.onHover(false)}
        onFocus={() => {
          props.onHover(true);
          props.onPreload();
          setHoverReplay((n) => n + 1);
        }}
        onBlur={() => props.onHover(false)}
        style={
          {
            '--awn-color': props.accentHex,
            '--spot-color': props.spotColor,
            '--accent-border': props.borderHover,
          } as CSSProperties
        }
        className="deck-card deck-reveal flex h-full flex-col overflow-hidden rounded-3xl"
      >
        {/* CSS striped awning matching its 3D storefront, reversibly unrolled by --deck-p */}
        <div
          className="deck-awning shrink-0"
          style={{
            transformOrigin: 'top center',
            transform: `scaleY(clamp(0.18, calc(var(--deck-p, 1) * 1.4 - ${(props.index * 0.16).toFixed(2)}), 1))`,
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-1 flex-col justify-between gap-5 p-5 sm:p-6">
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-xl font-bold text-[#f8fafc]">{props.name}</h3>
              <p className="text-sm leading-relaxed text-[#94a3b8]">{props.desc}</p>
            </div>

            {props.shopType === 'GROCERY' && <KiranaPreview trigger={trigger} />}
            {props.shopType === 'APPAREL' && <BoutiquePreview trigger={trigger} />}
            {props.shopType === 'ELECTRONICS' && <VoltPreview trigger={trigger} />}
          </div>

          <AuthActionButton
            state={props.loading ? 'pending' : props.error ? 'error' : 'idle'}
            disabled={props.blocked}
            idleLabel={props.btnLabel}
            pendingLabel={`Opening ${props.name}…`}
            errorLabel={props.btnLabel}
            onPointerDown={props.onPreload}
            onClick={props.onLaunch}
            className={`w-full text-sm font-bold ${
              props.blocked
                ? 'border border-white/15 bg-[#1e293b] text-[#cbd5e1]'
                : props.btnStyle
            }`}
          />
        </div>
      </div>

      {props.error && (
        <div
          role="alert"
          className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-red-400/40 bg-red-950/70 px-3 py-2 text-xs font-semibold text-red-200"
        >
          <span>{props.error}</span>
          <button
            type="button"
            onClick={props.onLaunch}
            className="min-h-8 shrink-0 rounded-full border border-red-300/45 px-3 text-xs font-semibold hover:bg-red-900/50"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

export interface DemoCommandDeckProps {
  loadingDemo: HeroShopType | null;
  demoError: Partial<Record<HeroShopType, string>>;
  onLaunch: (shopType: HeroShopType) => void;
  onHover: (shopType: HeroShopType | null) => void;
  onPreload: () => void;
}

export function DemoCommandDeck({
  loadingDemo,
  demoError,
  onLaunch,
  onHover,
  onPreload,
}: DemoCommandDeckProps) {
  const [copiedPin, setCopiedPin] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyPin = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedPin(code);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedPin(null), 1600);
  };

  const cards: Array<Omit<DeckCardProps, 'index' | 'loading' | 'blocked' | 'error' | 'onLaunch' | 'onHover' | 'onPreload'>> = [
    {
      shopType: 'GROCERY',
      name: 'Sharma Kirana',
      desc: 'Staples, expiry alerts, loose weights and daily udhaar.',
      accentHex: '#22C98A',
      spotColor: 'rgba(34, 201, 138, 0.16)',
      borderHover: 'rgba(34, 201, 138, 0.55)',
      btnStyle: 'bg-[#22C98A] text-[#060913] hover:bg-[#3adba0] shadow-[0_0_24px_rgba(34,201,138,0.22)]',
      btnLabel: 'Open Sharma Kirana →',
    },
    {
      shopType: 'APPAREL',
      name: 'Rang Boutique',
      desc: 'Size, colour and style variants with barcode hang-tags.',
      accentHex: '#F0705A',
      spotColor: 'rgba(240, 112, 90, 0.16)',
      borderHover: 'rgba(240, 112, 90, 0.55)',
      btnStyle: 'bg-[#F0705A] text-[#1A0B08] hover:bg-[#f58672] shadow-[0_0_24px_rgba(240,112,90,0.22)]',
      btnLabel: 'Open Rang Boutique →',
    },
    {
      shopType: 'ELECTRONICS',
      name: 'Volt Electronics',
      desc: 'Serial / IMEI tracking with warranty months on every bill.',
      accentHex: '#22D3EE',
      spotColor: 'rgba(34, 211, 238, 0.16)',
      borderHover: 'rgba(34, 211, 238, 0.55)',
      btnStyle: 'bg-[#22D3EE] text-[#062028] hover:bg-[#4ae0f5] shadow-[0_0_24px_rgba(34,211,238,0.22)]',
      btnLabel: 'Open Volt Electronics →',
    },
  ];

  return (
    <section
      id="live-demos"
      aria-labelledby="demos-heading"
      className="relative overflow-hidden py-14 sm:py-16"
    >
      {/* Soft three-colour atmospheric backdrop + faint CSS perspective street floor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 36% 45% at 18% 35%, rgba(34,201,138,0.12), transparent 70%), radial-gradient(ellipse 36% 45% at 50% 30%, rgba(240,112,90,0.12), transparent 70%), radial-gradient(ellipse 36% 45% at 82% 35%, rgba(34,211,238,0.12), transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="deck-perspective-floor pointer-events-none absolute inset-x-0 bottom-0 h-56"
      />

      <div className="relative z-10 mx-auto w-full max-w-[85rem] px-6 lg:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="demos-heading"
              className="text-2xl font-bold tracking-[-0.02em] text-[#f8fafc] sm:text-3xl"
            >
              Experience ShopOS Live
            </h2>
            <p className="mt-1.5 text-sm text-[#94a3b8] sm:text-base">
              Pick a storefront below to sign in straight as the owner.
            </p>
          </div>

          {/* Interactive PIN keycaps: click copies PIN & shows "Copied" */}
          <div className="flex flex-wrap items-center gap-2">
            {PINS.map((pin) => {
              const isCopied = copiedPin === pin.code;
              return (
                <button
                  key={pin.code}
                  type="button"
                  onClick={() => copyPin(pin.code)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#0b1120] px-3 py-1.5 text-sm font-semibold text-[#f8fafc] transition-transform active:scale-95 hover:border-[#f59e0b]/55"
                >
                  <span className="text-[#94a3b8]">{pin.role}</span>
                  <kbd className="num rounded-md border border-white/20 bg-[#060913] px-1.5 py-0.5 font-mono text-xs text-[#fde68a]">
                    {pin.code}
                  </kbd>
                  {isCopied ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#22C98A]">
                      <Check className="size-3.5" aria-hidden="true" />
                      Copied
                    </span>
                  ) : (
                    <Copy className="size-3.5 text-[#94a3b8]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-3">
          {cards.map((c, idx) => (
            <DeckCard
              key={c.shopType}
              index={idx}
              {...c}
              loading={loadingDemo === c.shopType}
              blocked={loadingDemo !== null && loadingDemo !== c.shopType}
              error={demoError[c.shopType]}
              onLaunch={() => onLaunch(c.shopType)}
              onHover={(active) => onHover(active ? c.shopType : null)}
              onPreload={onPreload}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
