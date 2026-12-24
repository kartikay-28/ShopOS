import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { invoiceApi } from '@/api/endpoints';
import { ApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { QtyInput } from '@/components/QtyInput';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import { formatINR, formatQty } from '@/lib/format';
import type { InvoiceResponse, ReturnCreateRequest, ReturnLineRequest, ReturnPreviewResponse } from '@/types/api';
import { FRACTIONAL_UNITS, type RefundMode } from '@/types/enums';

export interface ReturnDialogProps {
  open: boolean;
  invoice: InvoiceResponse;
  onClose: () => void;
  onCompleted: () => void;
}

export function ReturnDialog({ open, invoice, onClose, onCompleted }: ReturnDialogProps) {
  const queryClient = useQueryClient();
  const [qtyByItem, setQtyByItem] = useState<Record<string, number>>({});
  const [restockByItem, setRestockByItem] = useState<Record<string, boolean>>({});
  const [serialsByItem, setSerialsByItem] = useState<Record<string, string[]>>({});
  const [refundMode, setRefundMode] = useState<RefundMode>('CASH');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<ReturnPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRequest, setPendingRequest] = useState<ReturnCreateRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    setQtyByItem({});
    setRestockByItem(Object.fromEntries(invoice.items.map((i) => [i.id, true])));
    setSerialsByItem({});
    setRefundMode('CASH');
    setReason('');
    setPreview(null);
    setError(null);
    setPendingRequest(null);
  }, [open, invoice.items]);

  const returnLines: ReturnLineRequest[] = useMemo(
    () =>
      invoice.items
        .map((item) => ({
          invoiceItemId: item.id,
          quantity: qtyByItem[item.id] ?? 0,
          restocked: restockByItem[item.id] ?? true,
          serialNumbers: serialsByItem[item.id] ?? [],
        }))
        .filter((l) => l.quantity > 0),
    [invoice.items, qtyByItem, restockByItem, serialsByItem],
  );

  // Fetch authoritative server refund preview whenever selected lines change.
  useEffect(() => {
    if (!open || pendingRequest || returnLines.length === 0) {
      setPreview(null);
      return undefined;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setError(null);
    invoiceApi
      .previewReturn(invoice.id, { items: returnLines })
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreview(null);
          setError(messageFor(err));
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, pendingRequest, invoice.id, returnLines]);

  const serialMismatch = invoice.items.some((item) => {
    const qty = qtyByItem[item.id] ?? 0;
    if (qty <= 0 || item.serialNumbers.length === 0) return false;
    return (serialsByItem[item.id]?.length ?? 0) !== Math.round(qty);
  });

  const frozen = pendingRequest !== null;

  const submitReturn = async (req: ReturnCreateRequest) => {
    setBusy(true);
    setError(null);
    setPendingRequest(req);
    try {
      await invoiceApi.createReturn(invoice.id, req);
      await refreshCatalog(queryClient);
      toast.success('Return recorded');
      setPendingRequest(null);
      onCompleted();
    } catch (err) {
      if (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500)) {
        setError("We couldn't confirm this return was saved. Click below to safely check and finish.");
      } else {
        setPendingRequest(null);
        setError(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecord = () => {
    if (pendingRequest) {
      void submitReturn(pendingRequest);
      return;
    }
    if (returnLines.length === 0) {
      setError('Select at least one item to return.');
      return;
    }
    if (!reason.trim()) {
      setError('Enter a reason for the return.');
      return;
    }
    if (serialMismatch) {
      setError('Select the exact serial numbers being returned.');
      return;
    }
    const req: ReturnCreateRequest = {
      idempotencyKey: crypto.randomUUID(),
      refundMode,
      reason: reason.trim(),
      items: returnLines,
    };
    void submitReturn(req);
  };

  const refundModes: RefundMode[] = invoice.customerId
    ? ['CASH', 'UPI', 'CARD', 'UDHAAR']
    : ['CASH', 'UPI', 'CARD'];

  return (
    <Dialog
      open={open}
      title="Return items"
      onClose={onClose}
      size="lg"
      dismissible={!busy && !frozen}
      footer={
        <>
          {!frozen && <Button disabled={busy} onClick={onClose}>Cancel</Button>}
          <Button
            variant="primary"
            size="lg"
            loading={busy}
            disabled={!frozen && (returnLines.length === 0 || !reason.trim() || serialMismatch || previewLoading)}
            onClick={handleRecord}
          >
            {frozen ? 'Check and finish this return' : 'Record return'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="divide-y divide-border rounded-panel border border-border">
          {invoice.items.map((item) => {
            const unreturned = Math.round((item.quantity - item.returnedQuantity) * 1000) / 1000;
            if (unreturned <= 0) return null;
            const qty = qtyByItem[item.id] ?? 0;
            const pickedSerials = serialsByItem[item.id] ?? [];

            return (
              <div key={item.id} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{item.productNameSnapshot}</p>
                    <p className="num text-muted-ink">
                      Sold {formatQty(item.quantity)}, returned {formatQty(item.returnedQuantity)} ({formatQty(unreturned)} left)
                    </p>
                  </div>
                  <div className="w-28">
                    <QtyInput
                      aria-label={`Return quantity for ${item.productNameSnapshot}`}
                      value={qty}
                      allowFraction={FRACTIONAL_UNITS.has(item.unitSnapshot)}
                      disabled={frozen || busy}
                      onDraft={(v) => setQtyByItem((p) => ({ ...p, [item.id]: Math.min(unreturned, Math.max(0, v ?? 0)) }))}
                      onCommit={(v) => setQtyByItem((p) => ({ ...p, [item.id]: Math.min(unreturned, Math.max(0, v ?? 0)) }))}
                    />
                  </div>
                </div>

                {qty > 0 && (
                  <div className="space-y-2 pt-1">
                    <label className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={frozen || busy}
                        checked={restockByItem[item.id] ?? true}
                        onChange={(e) => setRestockByItem((p) => ({ ...p, [item.id]: e.target.checked }))}
                      />
                      <span>Put back in stock</span>
                    </label>
                    {item.serialNumbers.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {item.serialNumbers.map((sn) => {
                          const checked = pickedSerials.includes(sn);
                          return (
                            <label key={sn} className="flex min-h-11 items-center gap-2 rounded-control border border-border-strong px-2 font-mono text-xs">
                              <input
                                type="checkbox"
                                disabled={frozen || busy}
                                checked={checked}
                                onChange={(e) => {
                                  setSerialsByItem((prev) => {
                                    const list = prev[item.id] ?? [];
                                    return {
                                      ...prev,
                                      [item.id]: e.target.checked ? [...list, sn] : list.filter((x) => x !== sn),
                                    };
                                  });
                                }}
                              />
                              <span>{sn}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <fieldset className="space-y-2" disabled={frozen || busy}>
          <legend className="text-sm font-semibold text-ink">Refund mode</legend>
          <div className="flex flex-wrap gap-4">
            {refundModes.map((mode) => (
              <label key={mode} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="refund-mode"
                  checked={refundMode === mode}
                  onChange={() => setRefundMode(mode)}
                />
                <span>{mode === 'UDHAAR' ? 'Udhaar credit' : mode}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Reason" required>
          {(a) => (
            <input
              {...a}
              disabled={frozen || busy}
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Damaged packet, wrong size…"
              className="control"
            />
          )}
        </Field>

        <div className="tally rounded-panel">
          <span className="text-sm font-medium">
            {previewLoading ? 'Calculating…' : 'Refund total'}
          </span>
          <span className="tally-amount">{formatINR(preview?.refundTotal ?? 0)}</span>
        </div>

        {error && (
          <p className="flex items-center gap-2 rounded-control border border-danger bg-expired-soft p-3 text-sm font-semibold text-expired" role="alert">
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>
    </Dialog>
  );
}
