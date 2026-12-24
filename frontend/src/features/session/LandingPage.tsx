import { Shirt, Smartphone, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { demoSignIn } from './sessionActions';
import type { ShopType } from '@/types/enums';

interface DemoCard {
  shopType: Exclude<ShopType, 'GENERAL'>;
  title: string;
  summary: string;
  icon: ReactNode;
}

const DEMO_CARDS: DemoCard[] = [
  {
    shopType: 'GROCERY',
    title: 'Kirana Store',
    summary: 'Loose weight, expiry dates, everyday staples',
    icon: <Store className="size-6 shrink-0 text-primary" aria-hidden="true" />,
  },
  {
    shopType: 'APPAREL',
    title: 'Fashion Boutique',
    summary: 'Size, colour, style variants and barcode labels',
    icon: <Shirt className="size-6 shrink-0 text-primary" aria-hidden="true" />,
  },
  {
    shopType: 'ELECTRONICS',
    title: 'Electronics Shop',
    summary: 'Serial / IMEI tracking and warranty months',
    icon: <Smartphone className="size-6 shrink-0 text-primary" aria-hidden="true" />,
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [loadingType, setLoadingType] = useState<ShopType | null>(null);

  const handleDemo = async (shopType: Exclude<ShopType, 'GENERAL'>) => {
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
    <div className="grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-12">
      <section className="space-y-5">
        <h1 className="text-3xl font-bold tracking-tight text-ink lg:text-4xl">
          Billing, stock and udhaar on the phone you already have.
        </h1>
        <p className="max-w-lg text-base text-muted-ink">
          Fast barcode billing, GST-ready receipts, WhatsApp bill sharing, and accurate stock counts built for independent Indian shops.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            to="/register"
            className="inline-flex min-h-14 items-center justify-center rounded-control bg-primary px-6 text-base font-semibold text-on-primary hover:bg-primary-hover"
          >
            Create your shop
          </Link>
          <Link
            to="/login"
            className="inline-flex min-h-14 items-center justify-center rounded-control border border-border-strong bg-surface px-6 text-base font-semibold text-ink hover:bg-muted"
          >
            Sign in
          </Link>
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="demo-heading">
        <h2 id="demo-heading" className="text-lg font-semibold text-ink">
          Try a demo shop
        </h2>
        <div className="grid gap-3">
          {DEMO_CARDS.map((card) => (
            <div key={card.shopType} className="panel flex items-center justify-between gap-4 p-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="mt-0.5 rounded-control bg-primary-soft p-2">{card.icon}</div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-ink">{card.title}</h3>
                  <p className="text-sm text-muted-ink">{card.summary}</p>
                </div>
              </div>
              <Button
                variant="primary"
                loading={loadingType === card.shopType}
                disabled={loadingType !== null && loadingType !== card.shopType}
                onClick={() => void handleDemo(card.shopType)}
              >
                Open
              </Button>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-ink">
          Demo data is shared between visitors and resets every 6 hours.
        </p>
      </section>
    </div>
  );
}
