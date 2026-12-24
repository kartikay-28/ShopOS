import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoiceApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { toast } from '@/components/Toast';
import { submitCheckout, toItems, type CartLine } from '@/features/cart/cartStore';
import { refreshCatalog, reloadCatalog } from '@/features/catalog/catalog';
import { UpiQrCode } from '@/features/payments/UpiQrCode';
import { useShortcut } from '@/features/scan/useShortcut';
import { formatINR } from '@/lib/format';
import type {
  BillDiscountRequest,
  CustomerResponse,
  InvoicePreviewResponse,
  InvoiceResponse,
  PaymentSplit,
  ShopResponse,
} from '@/types/api';
import { buildPaymentDetails, PaymentValidationError, toPaise, type SingleMode } from './payment';

type PayTab = 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT';

export interface CheckoutDialogProps {
  open: boolean;
  shop: ShopResponse;
  lines: CartLine[];
  billDiscount: BillDiscountRequest | null;
  customer: CustomerResponse | null;
  idempotencyKey: string;
  onClose: () => void;
  onCompleted: (invoice: InvoiceResponse, replayed: boolean) => void;
  onStockShort: (productId: string | undefined, message: string) => void;
  onSerialSold: (serialNumbers: string[], message: string) => void;
  onCatalogMissing: () => void;
  onUnknownOutcome: () => void;
}

export function CheckoutDialog({
  open,
  shop,
  lines,
  billDiscount,
  customer,
  idempotencyKey,
  onClose,
  onCompleted,
  onStockShort,
  onSerialSold,
  onCatalogMissing,
  onUnknownOutcome,
}: CheckoutDialogProps) {
  const queryClient = useQueryClient();
  const hasUpi = Boolean(shop.upiId);

  const [preview, setPreview] = useState<InvoicePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [tab, setTab] = useState<PayTab>('CASH');
  const [cashTendered, setCashTendered] = useState<number | null>(null);
  const [upiRef, setUpiRef] = useState('');
  const [cardRef, setCardRef] = useState('');
  const [upiReceived, setUpiReceived] = useState(false);
  const [splitAmounts, setSplitAmounts] = useState<Record<SingleMode, number | null>>({
    CASH: null,
    UPI: null,
    CARD: null,
    CREDIT: null,
  });
  const [showSplitQr, setShowSplitQr] = useState(false);
  const [priceNotice, setPriceNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onCloseRef = useRef(onClose);
  const onCatalogMissingRef = useRef(onCatalogMissing);
  const wasOpenRef = useRef(false);
  const previewSeqRef = useRef(0);
  onCloseRef.current = onClose;
  onCatalogMissingRef.current = onCatalogMissing;

  const fetchPreview = useCallback(async () => {
    const seq = ++previewSeqRef.current;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await invoiceApi.preview({
        items: toItems(lines),
        billDiscount,
        customerId: customer?.id ?? null,
      });
      if (seq !== previewSeqRef.current) return null;
      setPreview(res);
      return res;
    } catch (err) {
      if (seq !== previewSeqRef.current) return null;
      if (isApiError(err, 'NOT_FOUND')) {
        await reloadCatalog(queryClient);
        onCatalogMissingRef.current();
        onCloseRef.current();
        return null;
      }
      setPreviewError(messageFor(err));
      return null;
    } finally {
      if (seq === previewSeqRef.current) setPreviewLoading(false);
    }
  }, [lines, billDiscount, customer?.id, queryClient]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      previewSeqRef.current += 1;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setTab('CASH');
    setCashTendered(null);
    setUpiRef('');
    setCardRef('');
    setUpiReceived(false);
    setSplitAmounts({ CASH: null, UPI: null, CARD: null, CREDIT: null });
    setShowSplitQr(false);
    setPriceNotice(null);
    setSubmitError(null);
    setPreview(null);
    void fetchPreview();
  }, [open, fetchPreview]);

  const grandTotal = preview?.grandTotal ?? 0;
  const totalPaise = toPaise(grandTotal);
  const splitUpiAmount = splitAmounts.UPI ?? 0;
  const activeUpiAmount = tab === 'UPI' ? grandTotal : tab === 'SPLIT' ? splitUpiAmount : 0;

  // Reset manual UPI confirmation whenever the UPI amount changes.
  useEffect(() => {
    setUpiReceived(false);
  }, [activeUpiAmount, tab]);

  const splitPaiseSum = useMemo(() => {
    const modes: SingleMode[] = ['CASH', 'UPI', 'CARD', 'CREDIT'];
    return modes.reduce((acc, m) => acc + toPaise(splitAmounts[m] ?? 0), 0);
  }, [splitAmounts]);

  const remainingPaise = totalPaise - splitPaiseSum;

  const cashTarget = tab === 'CASH' ? grandTotal : tab === 'SPLIT' ? (splitAmounts.CASH ?? 0) : 0;
  const changeDue = cashTendered !== null && cashTarget > 0 && toPaise(cashTendered) >= toPaise(cashTarget)
    ? (toPaise(cashTendered) - toPaise(cashTarget)) / 100
    : null;

  const quickCashOptions = useMemo(() => {
    if (cashTarget <= 0) return [];
    const exact = Math.ceil(cashTarget);
    const next100 = Math.ceil(cashTarget / 100) * 100;
    const next500 = Math.ceil(cashTarget / 500) * 500;
    const next1000 = Math.ceil(cashTarget / 1000) * 1000;
    return [...new Set([exact, next100, next500, next1000])].slice(0, 4);
  }, [cashTarget]);

  const canSubmit = useMemo(() => {
    if (!preview || previewLoading || submitting) return false;
    if (totalPaise === 0) return true;
    if (tab === 'CASH') {
      return cashTendered === null || toPaise(cashTendered) >= totalPaise;
    }
    if (tab === 'UPI') return hasUpi && upiReceived;
    if (tab === 'CARD') return true;
    if (tab === 'CREDIT') return Boolean(customer);
    // SPLIT
    if (remainingPaise !== 0) return false;
    if ((splitAmounts.CREDIT ?? 0) > 0 && !customer) return false;
    if ((splitAmounts.UPI ?? 0) > 0 && !upiReceived) return false;
    if ((splitAmounts.CASH ?? 0) > 0 && cashTendered !== null) {
      if (toPaise(cashTendered) < toPaise(splitAmounts.CASH ?? 0)) return false;
    }
    return true;
  }, [preview, previewLoading, submitting, totalPaise, tab, cashTendered, hasUpi, upiReceived, customer, remainingPaise, splitAmounts]);

  const handleComplete = useCallback(async () => {
    if (!preview || !canSubmit || submitting) return;
    setSubmitError(null);

    let paymentDetails;
    try {
      if (totalPaise === 0) {
        paymentDetails = buildPaymentDetails(0, { kind: 'CASH', cashTendered: null }, customer?.id ?? null);
      } else if (tab === 'CASH') {
        paymentDetails = buildPaymentDetails(grandTotal, { kind: 'CASH', cashTendered }, customer?.id ?? null);
      } else if (tab === 'UPI') {
        paymentDetails = buildPaymentDetails(grandTotal, { kind: 'UPI', reference: upiRef }, customer?.id ?? null);
      } else if (tab === 'CARD') {
        paymentDetails = buildPaymentDetails(grandTotal, { kind: 'CARD', reference: cardRef }, customer?.id ?? null);
      } else if (tab === 'CREDIT') {
        paymentDetails = buildPaymentDetails(grandTotal, { kind: 'CREDIT' }, customer?.id ?? null);
      } else {
        const modes: SingleMode[] = ['CASH', 'UPI', 'CARD', 'CREDIT'];
        const splits: PaymentSplit[] = modes
          .filter((m) => (splitAmounts[m] ?? 0) > 0)
          .map((m) => ({
            mode: m,
            amount: splitAmounts[m]!,
            reference: m === 'UPI' ? (upiRef.trim() || null) : m === 'CARD' ? (cardRef.trim() || null) : null,
          }));
        paymentDetails = buildPaymentDetails(
          grandTotal,
          { kind: 'SPLIT', splits, cashTendered: (splitAmounts.CASH ?? 0) > 0 ? cashTendered : null },
          customer?.id ?? null,
        );
      }
    } catch (err) {
      setSubmitError(err instanceof PaymentValidationError ? err.message : messageFor(err));
      return;
    }

    setSubmitting(true);
    const outcome = await submitCheckout({
      idempotencyKey,
      expectedGrandTotal: preview.grandTotal,
      customerId: customer?.id ?? null,
      items: toItems(lines),
      billDiscount,
      paymentDetails,
    });
    setSubmitting(false);

    if (outcome.kind === 'completed') {
      void refreshCatalog(queryClient);
      onCompleted(outcome.invoice, outcome.replayed);
      return;
    }

    if (outcome.kind === 'unknown') {
      onUnknownOutcome();
      onClose();
      return;
    }

    const err = outcome.error;
    if (err.code === 'PRICE_CHANGED') {
      const oldTotal = preview.grandTotal;
      void refreshCatalog(queryClient);
      const nextPreview = await fetchPreview();
      const newTotal = nextPreview?.grandTotal ?? err.problem.serverGrandTotal ?? oldTotal;
      setUpiReceived(false);
      setPriceNotice(`Total changed from ${formatINR(oldTotal)} to ${formatINR(newTotal)}. Review and confirm again.`);
    } else if (err.code === 'INSUFFICIENT_STOCK') {
      void refreshCatalog(queryClient);
      onStockShort(err.problem.productId, messageFor(err));
      onClose();
    } else if (err.code === 'SERIAL_ALREADY_SOLD') {
      onSerialSold(err.problem.serialNumbers ?? [], messageFor(err));
      onClose();
    } else if (err.code === 'CREDIT_LIMIT_EXCEEDED') {
      setSubmitError(messageFor(err));
    } else if (err.code === 'NOT_FOUND') {
      await reloadCatalog(queryClient);
      onCatalogMissing();
      onClose();
    } else if (err.code === 'IDEMPOTENCY_KEY_REUSED') {
      toast.error("Check today's bills before clearing the cart.");
      setSubmitError(messageFor(err));
    } else {
      setSubmitError(messageFor(err));
    }
  }, [
    preview, canSubmit, submitting, totalPaise, tab, grandTotal, cashTendered, upiRef, cardRef,
    splitAmounts, idempotencyKey, customer?.id, lines, billDiscount, queryClient,
    onCompleted, onUnknownOutcome, onClose, fetchPreview, onStockShort, onSerialSold, onCatalogMissing,
  ]);

  useShortcut('Ctrl+Enter', () => {
    void handleComplete();
  }, open && canSubmit);

  const tabs: { key: PayTab; label: string }[] = [
    { key: 'CASH', label: 'Cash' },
    ...(hasUpi ? [{ key: 'UPI' as const, label: 'UPI' }] : []),
    { key: 'CARD', label: 'Card' },
    { key: 'CREDIT', label: 'Udhaar' },
    { key: 'SPLIT', label: 'Split' },
  ];

  return (
    <Dialog
      open={open}
      title="Checkout"
      onClose={onClose}
      size="lg"
      dismissible={!submitting}
      footer={
        <>
          <Button disabled={submitting} onClick={onClose}>Back</Button>
          <Button
            variant="primary"
            size="lg"
            shortcut="^⏎"
            loading={submitting}
            disabled={!canSubmit}
            onClick={() => void handleComplete()}
          >
            Complete sale
          </Button>
        </>
      }
    >
      {previewLoading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-16 animate-pulse rounded-panel bg-muted" />
          <div className="h-12 animate-pulse rounded-control bg-muted" />
          <div className="h-32 animate-pulse rounded-panel bg-muted" />
        </div>
      ) : previewError ? (
        <div className="space-y-3 rounded-control border border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{previewError}</p>
          <Button onClick={() => void fetchPreview()}>Retry preview</Button>
        </div>
      ) : preview ? (
        <div className="space-y-4">
          <div className="tally rounded-panel">
            <div>
              <p className="text-sm text-on-tally/80">To collect</p>
              <p className="num text-xs text-tally-accent">
                Tax {formatINR(preview.taxAmount)}
                {preview.roundOff !== 0 && ` · Round off ${preview.roundOff > 0 ? '+' : ''}${preview.roundOff.toFixed(2)}`}
              </p>
            </div>
            <span className="tally-amount">{formatINR(preview.grandTotal)}</span>
          </div>

          {priceNotice && (
            <p className="flex items-center gap-2 rounded-control border border-low bg-low-soft p-3 text-sm font-semibold text-low" role="alert">
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>{priceNotice}</span>
            </p>
          )}

          {totalPaise === 0 ? (
            <p className="rounded-control bg-paid-soft p-3 text-sm font-semibold text-paid">
              Zero-value bill. Confirm to complete as cash ₹0.00.
            </p>
          ) : (
            <>
              <div role="radiogroup" aria-label="Payment mode" className="flex flex-wrap gap-2">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="radio"
                    aria-checked={tab === t.key}
                    onClick={() => {
                      setTab(t.key);
                      setSubmitError(null);
                      if (t.key !== 'CASH' && t.key !== 'SPLIT') setCashTendered(null);
                      if (t.key === 'SPLIT' && (splitAmounts.CASH ?? 0) <= 0) setCashTendered(null);
                    }}
                    className={`min-h-11 flex-1 rounded-control border px-3 text-sm font-semibold whitespace-nowrap ${
                      tab === t.key
                        ? 'border-primary bg-primary text-on-primary'
                        : 'border-border-strong bg-surface text-ink hover:bg-muted'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {tab === 'CASH' && (
                <div className="space-y-3">
                  <Field label="Cash received (optional)">
                    {(a) => (
                      <MoneyInput
                        {...a}
                        autoFocus
                        value={cashTendered}
                        onCommit={setCashTendered}
                        onDraft={setCashTendered}
                      />
                    )}
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    {quickCashOptions.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashTendered(amt)}
                        className="num min-h-11 rounded-control border border-border-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-muted"
                      >
                        {formatINR(amt)}
                      </button>
                    ))}
                  </div>
                  {changeDue !== null && (
                    <div className="flex items-center justify-between rounded-control bg-paid-soft px-4 py-3 text-paid">
                      <span className="font-semibold">Change due</span>
                      <strong className="num text-xl">{formatINR(changeDue)}</strong>
                    </div>
                  )}
                </div>
              )}

              {tab === 'UPI' && shop.upiId && (
                <div className="space-y-3">
                  <UpiQrCode
                    upiId={shop.upiId}
                    payeeName={shop.upiPayeeName ?? shop.name}
                    amount={grandTotal}
                    note={shop.name}
                    isDemo={shop.isDemo}
                  />
                  <label className="flex min-h-11 items-center gap-3 rounded-control border border-border-strong bg-surface px-3 font-semibold">
                    <input
                      type="checkbox"
                      checked={upiReceived}
                      onChange={(e) => setUpiReceived(e.target.checked)}
                    />
                    <span>Payment received</span>
                  </label>
                  <Field label="UPI reference (optional)">
                    {(a) => <input {...a} value={upiRef} onChange={(e) => setUpiRef(e.target.value)} className="control font-mono" />}
                  </Field>
                </div>
              )}

              {tab === 'CARD' && (
                <Field label="Card reference / last 4 digits (optional)">
                  {(a) => <input {...a} autoFocus value={cardRef} onChange={(e) => setCardRef(e.target.value)} className="control font-mono" />}
                </Field>
              )}

              {tab === 'CREDIT' && (
                customer ? (
                  <div className="rounded-control border border-udhaar bg-udhaar-soft p-4 text-udhaar">
                    <p className="font-semibold">Add {formatINR(grandTotal)} to {customer.name}&apos;s udhaar</p>
                    <p className="num mt-1 text-sm">
                      Current balance: {formatINR(customer.udhaarBalance)}
                      {customer.creditLimit !== null && ` · Limit: ${formatINR(customer.creditLimit)}`}
                    </p>
                  </div>
                ) : (
                  <p className="rounded-control border border-low bg-low-soft p-3 text-sm font-semibold text-low" role="alert">
                    Select a customer on the POS screen before choosing Udhaar.
                  </p>
                )
              )}

              {tab === 'SPLIT' && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Cash">
                      {(a) => (
                        <MoneyInput
                          {...a}
                          value={splitAmounts.CASH}
                          onCommit={(v) => {
                            setSplitAmounts((p) => ({ ...p, CASH: v }));
                            if (!v || v <= 0) setCashTendered(null);
                          }}
                          onDraft={(v) => {
                            setSplitAmounts((p) => ({ ...p, CASH: v }));
                            if (!v || v <= 0) setCashTendered(null);
                          }}
                        />
                      )}
                    </Field>
                    {hasUpi && (
                      <Field label="UPI">
                        {(a) => (
                          <div className="flex gap-2">
                            <div className="flex-1">
                              <MoneyInput
                                {...a}
                                value={splitAmounts.UPI}
                                onCommit={(v) => setSplitAmounts((p) => ({ ...p, UPI: v }))}
                                onDraft={(v) => setSplitAmounts((p) => ({ ...p, UPI: v }))}
                              />
                            </div>
                            <Button
                              disabled={splitUpiAmount <= 0}
                              onClick={() => setShowSplitQr((v) => !v)}
                            >
                              {showSplitQr ? 'Hide QR' : 'Show QR'}
                            </Button>
                          </div>
                        )}
                      </Field>
                    )}
                    <Field label="Card">
                      {(a) => (
                        <MoneyInput
                          {...a}
                          value={splitAmounts.CARD}
                          onCommit={(v) => setSplitAmounts((p) => ({ ...p, CARD: v }))}
                          onDraft={(v) => setSplitAmounts((p) => ({ ...p, CARD: v }))}
                        />
                      )}
                    </Field>
                    <Field
                      label="Udhaar"
                      hint={!customer ? 'Attach a customer to use udhaar.' : undefined}
                    >
                      {(a) => (
                        <MoneyInput
                          {...a}
                          disabled={!customer}
                          value={splitAmounts.CREDIT}
                          onCommit={(v) => setSplitAmounts((p) => ({ ...p, CREDIT: v }))}
                          onDraft={(v) => setSplitAmounts((p) => ({ ...p, CREDIT: v }))}
                        />
                      )}
                    </Field>
                  </div>

                  <div
                    className={`flex items-center justify-between rounded-control px-3 py-2 text-sm font-semibold ${
                      remainingPaise === 0 ? 'bg-paid-soft text-paid' : 'bg-low-soft text-low'
                    }`}
                  >
                    <span>{remainingPaise === 0 ? 'Split matches total' : 'Remaining'}</span>
                    <span className="num text-base">{formatINR(remainingPaise / 100)}</span>
                  </div>

                  {(splitAmounts.CASH ?? 0) > 0 && (
                    <Field label="Cash received (optional)">
                      {(a) => (
                        <MoneyInput
                          {...a}
                          value={cashTendered}
                          onCommit={setCashTendered}
                          onDraft={setCashTendered}
                        />
                      )}
                    </Field>
                  )}

                  {changeDue !== null && (splitAmounts.CASH ?? 0) > 0 && (
                    <p className="num text-sm font-semibold text-paid">
                      Change due: {formatINR(changeDue)}
                    </p>
                  )}

                  {hasUpi && shop.upiId && splitUpiAmount > 0 && (
                    <div className="space-y-3 rounded-panel border border-border p-3">
                      {showSplitQr && (
                        <UpiQrCode
                          upiId={shop.upiId}
                          payeeName={shop.upiPayeeName ?? shop.name}
                          amount={splitUpiAmount}
                          note={shop.name}
                          isDemo={shop.isDemo}
                        />
                      )}
                      <label className="flex min-h-11 items-center gap-3 font-semibold">
                        <input
                          type="checkbox"
                          checked={upiReceived}
                          onChange={(e) => setUpiReceived(e.target.checked)}
                        />
                        <span>UPI payment received ({formatINR(splitUpiAmount)})</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {submitError && (
            <p className="flex items-center gap-2 rounded-control border border-danger bg-expired-soft p-3 text-sm font-semibold text-expired" role="alert">
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </p>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
