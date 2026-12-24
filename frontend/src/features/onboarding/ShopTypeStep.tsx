import { useQuery } from '@tanstack/react-query';
import { Package, Shirt, Smartphone, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { productApi, shopApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { updateShop } from '@/features/session/sessionStore';
import type { ShopResponse } from '@/types/api';
import type { ShopType } from '@/types/enums';

interface TypeOption {
  value: ShopType;
  title: string;
  desc: string;
  icon: ReactNode;
}

const OPTIONS: TypeOption[] = [
  {
    value: 'GROCERY',
    title: 'Grocery',
    desc: 'Expiry dates and loose weight',
    icon: <Store className="size-6 text-primary" aria-hidden="true" />,
  },
  {
    value: 'APPAREL',
    title: 'Apparel',
    desc: 'Size, colour and style variants',
    icon: <Shirt className="size-6 text-primary" aria-hidden="true" />,
  },
  {
    value: 'ELECTRONICS',
    title: 'Electronics',
    desc: 'Serial / IMEI and warranty',
    icon: <Smartphone className="size-6 text-primary" aria-hidden="true" />,
  },
  {
    value: 'GENERAL',
    title: 'General',
    desc: 'Simple retail for anything else',
    icon: <Package className="size-6 text-primary" aria-hidden="true" />,
  },
];

export function ShopTypeStep({ shop, onDone }: { shop: ShopResponse; onDone: () => void }) {
  const [selected, setSelected] = useState<ShopType>(shop.shopType);
  const [busy, setBusy] = useState(false);

  const productsCheck = useQuery({
    queryKey: ['products', 'count-check', shop.id],
    queryFn: () => productApi.list({ page: 0, size: 1 }),
  });

  const hasProducts = (productsCheck.data?.totalElements ?? 0) > 0;

  const handleContinue = async () => {
    if (hasProducts || selected === shop.shopType) {
      onDone();
      return;
    }
    setBusy(true);
    try {
      const updated = await shopApi.changeType(selected);
      updateShop(updated);
      onDone();
    } catch (err) {
      if (isApiError(err, 'SHOP_TYPE_LOCKED')) {
        toast.info('Shop type is fixed once you have products.');
        onDone();
      } else {
        toast.error(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {hasProducts && (
        <p className="rounded-control border border-low bg-low-soft px-3 py-2 text-sm font-medium text-low">
          Shop type is fixed once you have products.
        </p>
      )}

      <div
        role="radiogroup"
        aria-label="Shop type"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {OPTIONS.map((opt) => {
          const checked = selected === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={hasProducts}
              onClick={() => setSelected(opt.value)}
              className={`flex min-h-32 flex-col items-start justify-between gap-2 rounded-panel border-2 p-4 text-left transition-colors disabled:opacity-60 ${
                checked
                  ? 'border-primary bg-primary-soft text-ink'
                  : 'border-border-strong bg-surface text-ink hover:bg-muted'
              }`}
            >
              {opt.icon}
              <div>
                <p className="text-base font-bold">{opt.title}</p>
                <p className="text-sm text-muted-ink">{opt.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex justify-end">
        <Button variant="primary" size="lg" loading={busy} onClick={() => void handleContinue()}>
          Continue
        </Button>
      </div>
    </div>
  );
}
