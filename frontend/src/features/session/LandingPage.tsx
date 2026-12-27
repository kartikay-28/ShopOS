import {
  ArrowDown,
  CircleCheck,
  QrCode,
  ReceiptText,
  ScanBarcode,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Store,
  TriangleAlert,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { demoSignIn } from './sessionActions';
import type { ShopType } from '@/types/enums';

type DemoShopType = Exclude<ShopType, 'GENERAL'>;

interface ShowcasePreset {
  shopType: DemoShopType;
  tabLabel: string;
  shopName: string;
  invoiceNo: string;
  items: { name: string; meta: string; amount: string }[];
  total: string;
  gstSummary: string;
  alertText: string;
  upiAmount: string;
  modeTag: string;
}

const SHOWCASE_PRESETS: ShowcasePreset[] = [
  {
    shopType: 'GROCERY',
    tabLabel: 'Kirana',
    shopName: 'Sharma Kirana Store',
    invoiceNo: 'SKS/2627/000042',
    items: [
      { name: 'Whole Wheat Atta 5kg', meta: '2 PAC × ₹265.00 · Exp Jun 27', amount: '₹513.44' },
      { name: 'Detergent Powder 1kg', meta: '1 PAC × ₹120.00 · Disc ₹10', amount: '₹106.56' },
    ],
    total: '₹620.00',
    gstSummary: 'CGST ₹20.36 · SGST ₹20.34',
    alertText: 'Low: 6 left · Sunflower Oil',
    upiAmount: '₹620.00',
    modeTag: 'Expiry & Loose Wt.',
  },
  {
    shopType: 'APPAREL',
    tabLabel: 'Fashion',
    shopName: 'Rang Fashion Boutique',
    invoiceNo: 'RNG/2627/000018',
    items: [
      { name: 'Cotton Kurta Indigo M', meta: '1 NOS · Size M · Women', amount: '₹899.00' },
      { name: 'Printed Dupatta', meta: '1 NOS · Free · Multi', amount: '₹449.00' },
    ],
    total: '₹1,348.00',
    gstSummary: 'CGST ₹32.10 · SGST ₹32.10',
    alertText: 'Low: 6 left · Kurta Maroon M',
    upiAmount: '₹1,348.00',
    modeTag: 'Size, Colour & Labels',
  },
  {
    shopType: 'ELECTRONICS',
    tabLabel: 'Electronics',
    shopName: 'Volt Electronics Hub',
    invoiceNo: 'VLT/2627/000009',
    items: [
      { name: 'Smartphone 5G 128GB', meta: '1 NOS · IMEI captured · 12m', amount: '₹12,999.00' },
      { name: 'Fast Charger 33W', meta: '1 NOS · 6m warranty', amount: '₹799.00' },
    ],
    total: '₹13,798.00',
    gstSummary: 'CGST ₹1,052.39 · SGST ₹1,052.39',
    alertText: 'Serial tracked · 1/1 verified',
    upiAmount: '₹13,798.00',
    modeTag: 'IMEI & Warranty',
  },
];

interface DemoCard {
  shopType: DemoShopType;
  title: string;
  summary: string;
  badges: string[];
  icon: ReactNode;
}

const DEMO_CARDS: DemoCard[] = [
  {
    shopType: 'GROCERY',
    title: 'Kirana Store',
    summary: 'Fast counter billing for staples, pulses, oils, and loose goods.',
    badges: ['Expiry alerts', 'Loose kg / ltr', 'Udhaar khata'],
    icon: <Store className="size-6 shrink-0 text-primary" aria-hidden="true" />,
  },
  {
    shopType: 'APPAREL',
    title: 'Fashion Boutique',
    summary: 'Organise garments by style code with printable barcode hang-tags.',
    badges: ['Size & colour', 'Variant clone', 'Code-128 labels'],
    icon: <Shirt className="size-6 shrink-0 text-primary" aria-hidden="true" />,
  },
  {
    shopType: 'ELECTRONICS',
    title: 'Electronics Shop',
    summary: 'Capture unique IMEI or serial numbers and warranty periods per bill.',
    badges: ['Serial / IMEI', 'Warranty months', 'GST summary'],
    icon: <Smartphone className="size-6 shrink-0 text-primary" aria-hidden="true" />,
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Configure your shop',
    body: 'Choose Kirana, Fashion, Electronics, or General. Forms, units, categories, and receipt headers adapt automatically.',
    icon: <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />,
  },
  {
    step: '02',
    title: 'Rapid scan & stock-take',
    body: 'Use any USB barcode scanner or your phone camera. Add compressed WebP photos and print Code-128 labels in seconds.',
    icon: <ScanBarcode className="size-5 text-primary" aria-hidden="true" />,
  },
  {
    step: '03',
    title: 'Fast billing & WhatsApp bills',
    body: 'Show exact-amount UPI QRs, track customer udhaar ledgers, and share mobile-ready GST receipts over WhatsApp.',
    icon: <ReceiptText className="size-5 text-primary" aria-hidden="true" />,
  },
];

/** Crisp stylized QR matrix SVG (pure inline SVG, no external image/script). */
function MiniQrSvg() {
  return (
    <svg viewBox="0 0 29 29" className="size-16 shrink-0 rounded bg-surface p-1 text-ink" aria-hidden="true">
      <rect x="0" y="0" width="9" height="9" fill="currentColor" />
      <rect x="2" y="2" width="5" height="5" fill="#ffffff" />
      <rect x="3" y="3" width="3" height="3" fill="currentColor" />
      <rect x="20" y="0" width="9" height="9" fill="currentColor" />
      <rect x="22" y="2" width="5" height="5" fill="#ffffff" />
      <rect x="23" y="3" width="3" height="3" fill="currentColor" />
      <rect x="0" y="20" width="9" height="9" fill="currentColor" />
      <rect x="2" y="22" width="5" height="5" fill="#ffffff" />
      <rect x="3" y="23" width="3" height="3" fill="currentColor" />
      <rect x="11" y="2" width="2" height="2" fill="currentColor" />
      <rect x="15" y="2" width="3" height="2" fill="currentColor" />
      <rect x="11" y="6" width="4" height="2" fill="currentColor" />
      <rect x="17" y="6" width="2" height="4" fill="currentColor" />
      <rect x="2" y="11" width="3" height="2" fill="currentColor" />
      <rect x="7" y="11" width="5" height="2" fill="currentColor" />
      <rect x="14" y="11" width="2" height="5" fill="currentColor" />
      <rect x="18" y="11" width="4" height="2" fill="currentColor" />
      <rect x="24" y="11" width="5" height="2" fill="currentColor" />
      <rect x="0" y="15" width="2" height="3" fill="currentColor" />
      <rect x="4" y="15" width="6" height="2" fill="currentColor" />
      <rect x="11" y="17" width="3" height="3" fill="currentColor" />
      <rect x="18" y="15" width="3" height="3" fill="currentColor" />
      <rect x="23" y="15" width="3" height="2" fill="currentColor" />
      <rect x="27" y="15" width="2" height="4" fill="currentColor" />
      <rect x="11" y="22" width="2" height="5" fill="currentColor" />
      <rect x="15" y="20" width="4" height="2" fill="currentColor" />
      <rect x="15" y="24" width="3" height="5" fill="currentColor" />
      <rect x="21" y="21" width="3" height="3" fill="currentColor" />
      <rect x="25" y="22" width="4" height="2" fill="currentColor" />
      <rect x="20" y="26" width="4" height="3" fill="currentColor" />
      <rect x="26" y="26" width="3" height="3" fill="currentColor" />
    </svg>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const [loadingType, setLoadingType] = useState<DemoShopType | null>(null);
  const [activePreset, setActivePreset] = useState<DemoShopType>('GROCERY');

  const preset = SHOWCASE_PRESETS.find((p) => p.shopType === activePreset) ?? SHOWCASE_PRESETS[0]!;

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

  return (
    <div className="space-y-12 pb-6 lg:space-y-16">
      {/* Hero + Interactive 3D Showcase */}
      <section className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:items-center lg:gap-12">
        <div className="min-w-0 space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary-soft px-3 py-1 text-sm font-semibold text-primary">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            <span>Zero-hardware retail POS for India</span>
          </span>

          <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
            One universal retail POS &amp; udhaar platform that adapts to Kirana, Fashion &amp; Electronics shops.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-muted-ink">
            Bill in seconds with any phone camera or USB scanner, display exact-amount UPI QRs, prevent overselling atomically, and share clean GST-aware digital receipts on WhatsApp.
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              to="/register"
              className="inline-flex min-h-14 items-center justify-center rounded-control bg-primary px-6 text-base font-semibold text-on-primary transition-colors hover:bg-primary-hover"
            >
              Create your shop
            </Link>
            <a
              href="#demo-shops"
              className="inline-flex min-h-14 items-center justify-center gap-2 rounded-control border border-border-strong bg-surface px-6 text-base font-semibold text-ink transition-colors hover:bg-muted"
            >
              <span>Try demo shops</span>
              <ArrowDown className="size-4" aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-sm text-muted-ink">
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-4 text-paid" aria-hidden="true" />
              Cart survives cold starts
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-4 text-paid" aria-hidden="true" />
              Role-based PIN switch
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-4 text-paid" aria-hidden="true" />
              GSTR-1 working CSVs
            </span>
          </div>
        </div>

        {/* 3D CSS Interactive Product Showcase */}
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="Preview shop mode" className="inline-flex rounded-control border border-border-strong bg-surface p-1">
              {SHOWCASE_PRESETS.map((tab) => {
                const selected = tab.shopType === activePreset;
                return (
                  <button
                    key={tab.shopType}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActivePreset(tab.shopType)}
                    className={`min-h-11 rounded-control px-3 text-sm font-semibold transition-colors ${
                      selected
                        ? 'bg-tally text-on-tally'
                        : 'text-ink hover:bg-muted'
                    }`}
                  >
                    {tab.tabLabel}
                  </button>
                );
              })}
            </div>
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-ink">
              {preset.modeTag}
            </span>
          </div>

          <div className="showcase-stage relative py-3 lg:px-3">
            <div className="showcase-card relative rounded-panel border border-border-strong bg-surface p-4 shadow-dialog sm:p-5">
              {/* Mock POS Top Bar */}
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{preset.shopName}</p>
                  <p className="font-mono text-xs text-muted-ink">{preset.invoiceNo}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-paid-soft px-2.5 py-0.5 text-xs font-semibold text-paid">
                  <CircleCheck className="size-3.5" aria-hidden="true" />
                  <span>Live POS</span>
                </span>
              </div>

              {/* Mock Bill Lines */}
              <div className="divide-y divide-border py-2">
                {preset.items.map((item) => (
                  <div key={item.name} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                      <p className="truncate text-xs text-muted-ink">{item.meta}</p>
                    </div>
                    <span className="num shrink-0 text-sm font-bold text-ink">{item.amount}</span>
                  </div>
                ))}
              </div>

              {/* Signature Tally Bar */}
              <div className="tally rounded-control">
                <div>
                  <p className="text-xs text-on-tally/80">To collect</p>
                  <p className="num text-xs font-medium text-tally-accent">{preset.gstSummary}</p>
                </div>
                <span className="num text-2xl font-bold sm:text-3xl">{preset.total}</span>
              </div>

              {/* Layered Floating Cards */}
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                <div className="showcase-float-top flex items-center gap-2 rounded-control border border-low bg-low-soft px-3 py-2 text-xs font-semibold text-low">
                  <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{preset.alertText}</span>
                </div>
                <div className="showcase-float-chip flex items-center justify-center rounded-control border border-return bg-return-soft px-3 py-2 text-xs font-semibold text-return">
                  <span>GST Auto-Split</span>
                </div>
              </div>

              <div className="showcase-float-bottom mt-3 flex items-center justify-between gap-3 rounded-control border border-border bg-canvas p-3">
                <div className="flex items-center gap-3">
                  <MiniQrSvg />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-primary">
                      <QrCode className="size-3.5" aria-hidden="true" />
                      <span>Exact UPI QR</span>
                    </p>
                    <p className="num text-lg font-bold text-ink">{preset.upiAmount}</p>
                    <p className="text-xs text-muted-ink">Instant pay &amp; manual verify</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step How It Works */}
      <section className="space-y-4" aria-labelledby="how-heading">
        <div className="space-y-1">
          <h2 id="how-heading" className="text-2xl font-bold text-ink">
            How ShopOS works
          </h2>
          <p className="text-sm text-muted-ink">From signup to your first GST receipt in minutes.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {HOW_IT_WORKS.map((item) => (
            <div key={item.step} className="panel flex flex-col gap-3 p-5">
              <div className="flex items-center justify-between">
                <div className="flex size-11 items-center justify-center rounded-control bg-primary-soft">
                  {item.icon}
                </div>
                <span className="num font-mono text-sm font-bold text-muted-ink">{item.step}</span>
              </div>
              <h3 className="text-lg font-semibold text-ink">{item.title}</h3>
              <p className="text-sm leading-relaxed text-muted-ink">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3 Demo Shop Cards */}
      <section id="demo-shops" className="space-y-4" aria-labelledby="demo-heading">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="demo-heading" className="text-2xl font-bold text-ink">
              Try a live demo shop
            </h2>
            <p className="text-sm text-muted-ink">
              One click signs in as the shop owner. Shared demo data resets every 6 hours.
            </p>
          </div>
          <p className="rounded-control bg-muted px-3 py-1.5 text-xs font-medium text-muted-ink">
            Demo PINs: Owner <strong>1111</strong> · Manager <strong>2222</strong> · Cashier <strong>3333</strong>
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {DEMO_CARDS.map((card) => (
            <div key={card.shopType} className="panel flex flex-col justify-between gap-4 p-5">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-control bg-primary-soft">
                    {card.icon}
                  </div>
                  <h3 className="text-lg font-bold text-ink">{card.title}</h3>
                </div>
                <p className="text-sm leading-relaxed text-muted-ink">{card.summary}</p>
                <div className="flex flex-wrap gap-1.5">
                  {card.badges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border border-border bg-canvas px-2.5 py-0.5 text-xs font-semibold text-ink"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={loadingType === card.shopType}
                disabled={loadingType !== null && loadingType !== card.shopType}
                onClick={() => void handleDemo(card.shopType)}
              >
                Open {card.title}
              </Button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
