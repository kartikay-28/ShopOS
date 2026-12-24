import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { shopApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import { commitImport, dryRunImport, toImportRows } from '@/features/import/csvImport';
import { updateShop } from '@/features/session/sessionStore';
import type { RowError, ShopResponse } from '@/types/api';

type Choice = 'template' | 'import' | 'empty';

export function CatalogStep({
  shop,
  onBack,
  onDone,
}: {
  shop: ShopResponse;
  onBack: () => void;
  onDone: (destination: string) => void;
}) {
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<Choice>('template');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [errors, setErrors] = useState<RowError[]>([]);
  const starterCommitted = useRef(false);

  const handleFinish = async () => {
    setBusy(true);
    setErrors([]);
    setStatus(null);
    try {
      if (choice === 'template' && !starterCommitted.current) {
        setStatus('Loading starter products…');
        const templateUrl = `/templates/${shop.shopType.toLowerCase()}.json`;
        const res = await fetch(templateUrl);
        if (!res.ok) throw new Error('Could not load starter template.');
        const raw = (await res.json()) as Record<string, unknown>[];
        const parsed = toImportRows(raw, shop.configJson.productAttributes);
        if (parsed.errors.length > 0) {
          setErrors(parsed.errors);
          setStatus(null);
          return;
        }
        setStatus('Checking starter products…');
        const dryRun = await dryRunImport(parsed.rows);
        if (dryRun.errors.length > 0) {
          setErrors(dryRun.errors);
          setStatus(null);
          return;
        }
        setStatus(`Adding ${parsed.rows.length} starter products…`);
        await commitImport(parsed.rows);
        starterCommitted.current = true;
        await refreshCatalog(queryClient);
      }

      const updated = await shopApi.completeOnboarding();
      updateShop(updated);

      if (choice === 'import') {
        onDone('/inventory/import');
      } else {
        toast.success('Shop setup complete');
        onDone('/pos');
      }
    } catch (err) {
      toast.error(messageFor(err));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Catalog start option" className="space-y-3">
        {([
          ['template', 'Starter list', '25+ common items for your shop type, stock 0'],
          ['import', 'Import a file', 'CSV or JSON, up to 500 rows'],
          ['empty', 'Start empty', 'Add products as you sell'],
        ] as const).map(([val, title, desc]) => {
          const checked = choice === val;
          return (
            <button
              key={val}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={busy}
              onClick={() => setChoice(val)}
              className={`flex min-h-16 w-full flex-col items-start rounded-panel border-2 p-4 text-left ${
                checked ? 'border-primary bg-primary-soft' : 'border-border-strong bg-surface hover:bg-muted'
              }`}
            >
              <span className="text-base font-bold text-ink">{title}</span>
              <span className="text-sm text-muted-ink">{desc}</span>
            </button>
          );
        })}
      </div>

      {status && (
        <p className="text-sm font-medium text-primary" role="status">
          {status}
        </p>
      )}

      {errors.length > 0 && (
        <div className="rounded-control border border-danger bg-expired-soft p-3 text-sm text-expired" role="alert">
          <p className="font-semibold">Some starter rows could not be added:</p>
          <ul className="mt-1 list-disc pl-5">
            {errors.slice(0, 10).map((err, i) => (
              <li key={i}>
                Row {err.rowNumber} ({err.field}): {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button disabled={busy} onClick={onBack}>Back</Button>
        <Button variant="primary" size="lg" loading={busy} onClick={() => void handleFinish()}>
          Finish setup
        </Button>
      </div>
    </div>
  );
}
