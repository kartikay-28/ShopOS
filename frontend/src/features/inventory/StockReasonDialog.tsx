import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { inventoryApi } from '@/api/endpoints';
import { ApiError, isApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { QtyInput } from '@/components/QtyInput';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import { formatQty } from '@/lib/format';
import type { ProductResponse } from '@/types/api';
import { FRACTIONAL_UNITS } from '@/types/enums';

export interface StockReasonDialogProps {
  product: ProductResponse | null;
  allowFractionalQty: boolean;
  onClose: () => void;
}

export function StockReasonDialog({ product, allowFractionalQty, onClose }: StockReasonDialogProps) {
  const queryClient = useQueryClient();
  const [expectedQty, setExpectedQty] = useState(0);
  const [newQty, setNewQty] = useState<number | null>(0);
  const [movementType, setMovementType] = useState<'PURCHASE' | 'MANUAL_ADJUSTMENT'>('MANUAL_ADJUSTMENT');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverStock, setServerStock] = useState<number | null>(null);
  const [unknownOutcome, setUnknownOutcome] = useState(false);

  useEffect(() => {
    if (!product) return;
    setExpectedQty(product.stockQty);
    setNewQty(product.stockQty);
    setMovementType('MANUAL_ADJUSTMENT');
    setNote('');
    setError(null);
    setServerStock(null);
    setUnknownOutcome(false);
  }, [product]);

  const canPurchase = newQty !== null && newQty > expectedQty;
  const delta = newQty !== null ? Math.round((newQty - expectedQty) * 1000) / 1000 : 0;

  useEffect(() => {
    if (movementType === 'PURCHASE' && !canPurchase) {
      setMovementType('MANUAL_ADJUSTMENT');
    }
  }, [movementType, canPurchase]);

  const handleSave = async () => {
    if (!product || newQty === null) return;
    if (newQty < 0) {
      setError('Stock cannot be negative.');
      return;
    }
    if (delta === 0) {
      setError('Enter a different stock quantity.');
      return;
    }
    setBusy(true);
    setError(null);
    setUnknownOutcome(false);
    try {
      await inventoryApi.adjust({
        productId: product.id,
        newStockQty: newQty,
        expectedStockQty: expectedQty,
        movementType,
        note: note.trim() || null,
      });
      await refreshCatalog(queryClient);
      toast.success(`Stock updated for ${product.name}`);
      onClose();
    } catch (err) {
      if (isApiError(err, 'STOCK_CHANGED')) {
        const current = err.problem.currentStockQty ?? expectedQty;
        setServerStock(current);
        setError(`Stock changed on the server (now ${formatQty(current)} ${product.unit}).`);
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

  return (
    <Dialog
      open={Boolean(product)}
      title={`Change stock: ${product?.name ?? ''}`}
      onClose={onClose}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>Cancel</Button>
          {!unknownOutcome && (
            <Button
              variant="primary"
              loading={busy}
              disabled={newQty === null || delta === 0}
              onClick={() => void handleSave()}
            >
              Save
            </Button>
          )}
        </>
      }
    >
      {product && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-control bg-muted px-3 py-2 text-sm">
            <span className="text-muted-ink">Current stock</span>
            <strong className="num text-base text-ink">
              {formatQty(expectedQty)} {product.unit}
            </strong>
          </div>

          <Field
            label={`New stock (${product.unit})`}
            hint={delta !== 0 ? `Change: ${delta > 0 ? '+' : ''}${formatQty(delta)} ${product.unit}` : undefined}
          >
            {(a) => (
              <QtyInput
                {...a}
                autoFocus
                value={newQty}
                allowFraction={allowFractionalQty && FRACTIONAL_UNITS.has(product.unit)}
                onCommit={(v) => setNewQty(v)}
                onDraft={(v) => setNewQty(v)}
              />
            )}
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-ink">Reason</legend>
            <label className={`flex min-h-11 items-center gap-2 ${canPurchase ? '' : 'text-muted-ink'}`}>
              <input
                type="radio"
                name="stock-reason"
                disabled={!canPurchase}
                checked={movementType === 'PURCHASE'}
                onChange={() => setMovementType('PURCHASE')}
              />
              <span>Purchase received (increase only)</span>
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="stock-reason"
                checked={movementType === 'MANUAL_ADJUSTMENT'}
                onChange={() => setMovementType('MANUAL_ADJUSTMENT')}
              />
              <span>Correction</span>
            </label>
          </fieldset>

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

          {error && (
            <div className="space-y-2 rounded-control border border-danger bg-expired-soft p-3 text-sm text-expired" role="alert">
              <p className="font-semibold">{error}</p>
              {serverStock !== null && (
                <Button
                  onClick={() => {
                    setExpectedQty(serverStock);
                    setServerStock(null);
                    setError(null);
                  }}
                >
                  Use current stock ({formatQty(serverStock)})
                </Button>
              )}
            </div>
          )}

          {unknownOutcome && (
            <p className="rounded-control border border-low bg-low-soft p-3 text-sm font-semibold text-low" role="alert">
              We couldn't confirm this was saved. Close this dialog and check the updated stock before trying again.
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
