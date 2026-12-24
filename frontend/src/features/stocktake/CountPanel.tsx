import { useQueryClient } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { inventoryApi } from '@/api/endpoints';
import { ApiError, isApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { QtyInput } from '@/components/QtyInput';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import { thumbnailUrl } from '@/features/media/ProductPhotoButton';
import { beepError, beepSuccess } from '@/features/scan/audio';
import { formatQty } from '@/lib/format';
import type { ProductResponse } from '@/types/api';
import { FRACTIONAL_UNITS } from '@/types/enums';

export interface CountSessionEntry {
  movementId: string;
  productId: string;
  productName: string;
  unit: string;
  stockBefore: number;
  stockAfter: number;
  delta: number;
}

export interface CountPanelProps {
  product: ProductResponse;
  allowFractionalQty: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (entry: CountSessionEntry) => void;
  onClose: () => void;
}

export function CountPanel({
  product,
  allowFractionalQty,
  onDirtyChange,
  onSaved,
  onClose,
}: CountPanelProps) {
  const queryClient = useQueryClient();
  // Capture system stock once when the product opens; ignore background refreshes.
  const [expectedStockQty, setExpectedStockQty] = useState(product.stockQty);
  const [countedQty, setCountedQty] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflictStock, setConflictStock] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unknownOutcome, setUnknownOutcome] = useState(false);
  const countRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setExpectedStockQty(product.stockQty);
    setCountedQty(null);
    setNote('');
    setConflictStock(null);
    setError(null);
    setUnknownOutcome(false);
    onDirtyChange(false);
    requestAnimationFrame(() => {
      countRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    });
    // Only reset when switching to a different product id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const submitCount = async (expectedOverride?: number, countedOverride?: number) => {
    const qtyToSave = countedOverride ?? countedQty;
    if (qtyToSave === null || qtyToSave < 0 || busy) return;
    const expected = expectedOverride ?? expectedStockQty;

    setBusy(true);
    setError(null);
    setConflictStock(null);
    setUnknownOutcome(false);

    try {
      const res = await inventoryApi.stockCount({
        productId: product.id,
        countedQty: qtyToSave,
        expectedStockQty: expected,
        note: note.trim() || null,
      });
      beepSuccess();
      onDirtyChange(false);
      await refreshCatalog(queryClient);
      toast.success(`Counted ${product.name}: ${formatQty(res.stockAfter)} ${product.unit}`);
      onSaved({
        movementId: res.movementId,
        productId: res.productId,
        productName: res.productName,
        unit: product.unit,
        stockBefore: res.stockBefore,
        stockAfter: res.stockAfter,
        delta: res.quantityDelta,
      });
    } catch (err) {
      beepError();
      if (isApiError(err, 'STOCK_CHANGED')) {
        const current = err.problem.currentStockQty ?? expected;
        setConflictStock(current);
        void refreshCatalog(queryClient);
      } else if (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500)) {
        setUnknownOutcome(true);
        void refreshCatalog(queryClient);
      } else {
        setError(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && countedQty !== null && !busy && !unknownOutcome) {
      e.preventDefault();
      void submitCount(undefined, countedQty);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const src = thumbnailUrl(product.imageUrl);
  const allowFraction = allowFractionalQty && FRACTIONAL_UNITS.has(product.unit);

  return (
    <section
      className="panel space-y-4 border-2 border-primary p-4 sm:p-5"
      onKeyDown={handleKeyDown}
      aria-label={`Count ${product.name}`}
    >
      <div className="flex items-start gap-4">
        <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border bg-muted sm:size-32">
          {src ? (
            <img src={src} alt={product.name} className="size-full object-cover" />
          ) : (
            <Package className="size-10 text-muted-ink" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-xl font-bold text-ink">{product.name}</h2>
          <p className="font-mono text-sm text-muted-ink">{product.barcode ?? 'No barcode'}</p>
          <p className="text-base text-ink">
            System stock:{' '}
            <strong className="num text-lg">
              {formatQty(expectedStockQty)} {product.unit}
            </strong>
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2" ref={countRef}>
        <Field label={`Counted (${product.unit})`} hint="Press Enter to save">
          {(a) => (
            <QtyInput
              {...a}
              autoFocus
              value={countedQty}
              allowFraction={allowFraction}
              disabled={busy}
              onDraft={(v) => {
                setCountedQty(v);
                onDirtyChange(v !== null);
              }}
              onCommit={(v) => {
                setCountedQty(v);
                onDirtyChange(v !== null);
              }}
            />
          )}
        </Field>
        <Field label="Note (optional)">
          {(a) => (
            <input
              {...a}
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="control"
            />
          )}
        </Field>
      </div>

      {conflictStock !== null && (
        <div className="space-y-3 rounded-control border border-low bg-low-soft p-3 text-sm text-low" role="alert">
          <p className="font-semibold">
            Stock is now <span className="num">{formatQty(conflictStock)}</span> (was{' '}
            <span className="num">{formatQty(expectedStockQty)}</span>). A sale or update happened.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setExpectedStockQty(conflictStock);
                setConflictStock(null);
                setCountedQty(null);
                onDirtyChange(false);
                requestAnimationFrame(() => countRef.current?.querySelector<HTMLInputElement>('input')?.focus());
              }}
            >
              Recount
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={countedQty === null}
              onClick={() => void submitCount(conflictStock, countedQty ?? undefined)}
            >
              Save my count ({countedQty !== null ? formatQty(countedQty) : ''})
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-control border border-danger bg-expired-soft p-3 text-sm font-semibold text-expired" role="alert">
          {error}
        </p>
      )}

      {unknownOutcome && (
        <p className="rounded-control border border-low bg-low-soft p-3 text-sm font-semibold text-low" role="alert">
          We couldn't confirm this count was saved. Check stock history before counting this item again.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={busy} onClick={onClose}>Close</Button>
        {!unknownOutcome && (
          <Button
            variant="primary"
            size="lg"
            loading={busy}
            disabled={countedQty === null}
            onClick={() => void submitCount()}
          >
            Save count
          </Button>
        )}
      </div>
    </section>
  );
}
