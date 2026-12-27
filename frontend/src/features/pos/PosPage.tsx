import { useQueryClient } from '@tanstack/react-query';
import { Package, TriangleAlert, UserRound } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useStore } from 'zustand';
import { customerApi, productApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/DataTable';
import { toast } from '@/components/Toast';
import { cart, cartStore, submitCheckout, type CartLine } from '@/features/cart/cartStore';
import { findByCode, refreshCatalog, useCatalog } from '@/features/catalog/catalog';
import { thumbnailUrl } from '@/features/media/ProductPhotoButton';
import { beepError, beepSuccess } from '@/features/scan/audio';
import { useScanHandler } from '@/features/scan/scanRouter';
import { useShortcut } from '@/features/scan/useShortcut';
import { sessionStore } from '@/features/session/sessionStore';
import { formatINR } from '@/lib/format';
import { calculateInvoice, DiscountError, exceedsCashierDiscount, type LineInput, type LineResult } from '@/lib/invoiceCalculator';
import type { CustomerResponse, InvoiceResponse, ProductResponse } from '@/types/api';
import { CartTable, needsSerials } from './CartTable';
import { CheckoutDialog } from './CheckoutDialog';
import { CustomerPicker } from './CustomerPicker';
import { LineEditor } from './LineEditor';
import { QuickCreateDialog } from './QuickCreateDialog';
import { SearchBox } from './SearchBox';
import { SerialDialog } from './SerialDialog';
import { SuccessPanel } from './SuccessPanel';

export function PosPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const cartState = useStore(cartStore);
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState<string>('');
  const [searchHasText, setSearchHasText] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);

  const [customer, setCustomer] = useState<CustomerResponse | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<CartLine | null>(null);
  const [serialTarget, setSerialTarget] = useState<{ line: CartLine; product: ProductResponse } | null>(null);
  const [soldSerials, setSoldSerials] = useState<Set<string>>(() => new Set());
  const [quickCreateBarcode, setQuickCreateBarcode] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [completed, setCompleted] = useState<{ invoice: InvoiceResponse; replayed: boolean } | null>(null);
  const [retryingPending, setRetryingPending] = useState(false);

  const [discountDraft, setDiscountDraft] = useState(() =>
    cartState.billDiscount ? String(cartState.billDiscount.value) : '',
  );
  const [billDiscountType, setBillDiscountType] = useState<'AMOUNT' | 'PERCENT'>(() =>
    cartState.billDiscount?.type ?? 'AMOUNT',
  );

  const catalogQuery = useCatalog(session?.shop.id ?? '', session?.user.id ?? '');
  const catalog = catalogQuery.data;

  // Hydrate selected customer if cart persisted customerId across reload.
  useEffect(() => {
    const cid = cartState.customerId;
    if (!cid) {
      setCustomer(null);
      return;
    }
    if (customer?.id === cid) return;
    customerApi
      .get(cid)
      .then((c) => setCustomer(c))
      .catch(() => setCustomer(null));
  }, [cartState.customerId, customer?.id]);

  // Keep bill discount draft aligned when cart clears or loads from another tab.
  useEffect(() => {
    if (!cartState.billDiscount) {
      setDiscountDraft('');
    } else {
      setBillDiscountType(cartState.billDiscount.type);
    }
  }, [cartState.billDiscount]);

  const focusSearch = useCallback(() => {
    requestAnimationFrame(() => searchRef.current?.focus());
  }, []);

  useEffect(() => {
    focusSearch();
  }, [focusSearch]);

  const shop = session?.shop;
  const user = session?.user;
  const isCashier = user?.role === 'CASHIER';
  const isFrozen = cartState.pending !== null;
  const anyOverlayOpen = Boolean(
    customerPickerOpen || editingLine || serialTarget || quickCreateBarcode || checkoutOpen || clearConfirmOpen || completed,
  );

  const addProduct = useCallback((product: ProductResponse) => {
    if (isFrozen) return;
    cart.add(product, 1);
    setSelectedProductId(product.id);
    setHighlightedProductId(null);
    beepSuccess();
    toast.success(`Added ${product.name}`);
  }, [isFrozen]);

  const handleScanCode = useCallback(async (raw: string) => {
    if (isFrozen) {
      beepError();
      toast.error('Finish the pending sale first.');
      return;
    }
    if (!raw) {
      beepError();
      toast.error('Unreadable barcode');
      return;
    }
    const localHit = catalog ? findByCode(catalog, raw) : undefined;
    if (localHit) {
      addProduct(localHit);
      return;
    }
    try {
      const serverHit = await productApi.byBarcode(raw);
      void refreshCatalog(queryClient);
      addProduct(serverHit);
    } catch (err) {
      beepError();
      if (isApiError(err, 'NOT_FOUND')) {
        const canQuickCreate = Boolean(
          shop && (!isCashier || shop.configJson.billing.allowCashierQuickCreate),
        );
        if (canQuickCreate) {
          setQuickCreateBarcode(raw);
        } else {
          toast.error('Unknown barcode. Ask a manager to add it.');
        }
      } else {
        toast.error(messageFor(err));
      }
    }
  }, [isFrozen, catalog, addProduct, queryClient, shop, isCashier]);

  useScanHandler((code) => {
    void handleScanCode(code);
  }, !anyOverlayOpen);

  // Local invoice calculation for live cart display only.
  const calc = useMemo(() => {
    if (!shop || !catalog || cartState.lines.length === 0) {
      return { totals: null, lineResults: new Map<string, LineResult>(), error: null as string | null };
    }
    const lineInputs: (LineInput & { productId: string })[] = [];
    for (let i = 0; i < cartState.lines.length; i++) {
      const l = cartState.lines[i]!;
      const p = catalog.byId.get(l.productId);
      if (!p) continue;
      lineInputs.push({
        lineNo: i + 1,
        productId: l.productId,
        unitPrice: p.sellingPrice,
        quantity: l.quantity,
        lineDiscountAmount: l.lineDiscountAmount,
        taxRate: p.taxRate,
        taxInclusive: p.taxInclusive,
      });
    }
    if (lineInputs.length === 0) {
      return { totals: null, lineResults: new Map<string, LineResult>(), error: null as string | null };
    }
    try {
      const totals = calculateInvoice(
        lineInputs,
        cartState.billDiscount,
        shop.gstRegistrationType === 'REGULAR',
        shop.configJson.billing.roundOffToRupee,
      );
      const map = new Map<string, LineResult>();
      totals.lines.forEach((res, idx) => {
        const input = lineInputs[idx];
        if (input) map.set(input.productId, res);
      });
      return { totals, lineResults: map, error: null as string | null };
    } catch (err) {
      return {
        totals: null,
        lineResults: new Map<string, LineResult>(),
        error: err instanceof DiscountError ? err.message : 'Check discounts',
      };
    }
  }, [shop, catalog, cartState.lines, cartState.billDiscount]);

  const missingProductExists = Boolean(
    catalog && cartState.lines.some((l) => !catalog.byId.has(l.productId)),
  );
  const serialsIncomplete = Boolean(
    shop &&
      catalog &&
      cartState.lines.some(
        (l) =>
          needsSerials(catalog.byId.get(l.productId), shop.configJson.features.trackSerialNumbers) &&
          l.serialNumbers.length !== Math.round(l.quantity),
      ),
  );
  const discountWarning =
    shop && isCashier && calc.totals && exceedsCashierDiscount(calc.totals, shop.configJson.billing.maxCashierDiscountPercent)
      ? `Above your ${shop.configJson.billing.maxCashierDiscountPercent}% discount limit. Ask a manager.`
      : null;

  const canCheckout =
    !isFrozen &&
    cartState.lines.length > 0 &&
    !missingProductExists &&
    !serialsIncomplete &&
    !calc.error &&
    !discountWarning;

  // Step helper
  const stepQty = useCallback((productId: string, delta: number) => {
    const line = cartState.lines.find((l) => l.productId === productId);
    if (!line) return;
    const next = Math.round((line.quantity + delta) * 1000) / 1000;
    if (next <= 0) cart.remove(productId);
    else cart.setLine(productId, { quantity: next });
  }, [cartState.lines]);

  // Shortcuts
  const shortcutsEnabled = !anyOverlayOpen && !isFrozen;
  useShortcut('/', focusSearch, shortcutsEnabled);
  useShortcut('F2', focusSearch, shortcutsEnabled);
  useShortcut('F9', () => { if (canCheckout) setCheckoutOpen(true); }, shortcutsEnabled);
  useShortcut('ArrowDown', () => {
    if (cartState.lines.length === 0) return;
    const idx = cartState.lines.findIndex((l) => l.productId === selectedProductId);
    const next = cartState.lines[Math.min(idx + 1, cartState.lines.length - 1)];
    if (next) setSelectedProductId(next.productId);
  }, shortcutsEnabled && !searchHasText);
  useShortcut('ArrowUp', () => {
    if (cartState.lines.length === 0) return;
    const idx = cartState.lines.findIndex((l) => l.productId === selectedProductId);
    const next = cartState.lines[Math.max(idx <= 0 ? 0 : idx - 1, 0)];
    if (next) setSelectedProductId(next.productId);
  }, shortcutsEnabled && !searchHasText);
  useShortcut('+', () => { if (selectedProductId) stepQty(selectedProductId, 1); }, shortcutsEnabled && !searchHasText);
  useShortcut('-', () => { if (selectedProductId) stepQty(selectedProductId, -1); }, shortcutsEnabled && !searchHasText);
  useShortcut('Delete', () => { if (selectedProductId) cart.remove(selectedProductId); }, shortcutsEnabled && !searchHasText);

  const visibleTiles = useMemo(() => {
    const entries = catalog?.entries ?? [];
    const filtered = category ? entries.filter((e) => e.product.category === category) : entries;
    return filtered.slice(0, 48).map((e) => e.product);
  }, [catalog, category]);

  const handleRetryPending = async () => {
    setRetryingPending(true);
    const outcome = await submitCheckout();
    setRetryingPending(false);
    if (outcome.kind === 'completed') {
      beepSuccess();
      void refreshCatalog(queryClient);
      setCompleted({ invoice: outcome.invoice, replayed: outcome.replayed });
    } else if (outcome.kind === 'rejected') {
      if (isApiError(outcome.error, 'IDEMPOTENCY_KEY_REUSED')) {
        toast.error("Check today's bills before starting a new sale.");
      } else {
        toast.error(messageFor(outcome.error));
      }
    } else {
      toast.error('Still could not confirm the sale. Please try again.');
    }
  };

  if (!session || !shop) return null;

  const totalItems = cartState.lines.length;
  const grandTotal = calc.totals?.grandTotal ?? 0;

  return (
    <div className="grid w-full min-w-0 max-w-full gap-4 pb-20 lg:grid-cols-[minmax(0,55%)_minmax(420px,45%)] lg:pb-0">
      {/* Left pane: Search + categories + tiles */}
      <section className="w-full min-w-0 max-w-full space-y-3" aria-label="Product lookup">
        <SearchBox
          inputRef={searchRef}
          catalog={catalog}
          disabled={isFrozen}
          onAddProduct={addProduct}
          onScanCode={(code) => void handleScanCode(code)}
          onQueryChange={setSearchHasText}
        />

        <div className="flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
          {['', ...shop.configJson.categories].map((cat) => (
            <button
              key={cat || '__all'}
              type="button"
              disabled={isFrozen}
              onClick={() => setCategory(cat)}
              className={`min-h-11 shrink-0 rounded-control border px-3 text-sm font-semibold whitespace-nowrap ${
                category === cat
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-border-strong bg-surface text-ink hover:bg-muted'
              }`}
            >
              {cat || 'All'}
            </button>
          ))}
        </div>

        <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
          {visibleTiles.map((p) => {
            const img = thumbnailUrl(p.imageUrl);
            return (
              <button
                key={p.id}
                type="button"
                disabled={isFrozen}
                onClick={() => addProduct(p)}
                className="panel flex w-full min-w-0 flex-col overflow-hidden text-left transition-colors hover:border-primary disabled:opacity-60"
              >
                <div className="flex aspect-square w-full items-center justify-center overflow-hidden bg-muted">
                  {img ? (
                    <img src={img} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <Package className="size-8 text-muted-ink" aria-hidden="true" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 p-2">
                  <p className="line-clamp-2 min-w-0 break-words text-sm font-semibold text-ink">{p.name}</p>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                    <span className="num text-sm font-bold text-primary">{formatINR(p.sellingPrice)}</span>
                    {p.stockQty === 0 && <StatusBadge tone="out" label="Out" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Right pane: Cart OR Frozen cart recovery */}
      <section className="w-full min-w-0 max-w-full space-y-3" aria-label="Current bill">
        {isFrozen && cartState.pending ? (
          <div className="panel space-y-4 border-2 border-low bg-low-soft p-5" role="alert">
            <div className="flex items-start gap-3 text-low">
              <TriangleAlert className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-ink">We don&apos;t know if this sale was saved</h2>
                <p className="num text-base font-semibold text-ink">
                  {cartState.pending.items.length} item{cartState.pending.items.length === 1 ? '' : 's'} ·{' '}
                  {formatINR(cartState.pending.expectedGrandTotal)}
                </p>
                <p className="text-sm text-low">
                  The cart is locked so the customer is not billed twice.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={retryingPending}
              onClick={() => void handleRetryPending()}
            >
              Check and finish this sale
            </Button>
            <Link
              to="/invoices"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-control border border-border-strong bg-surface text-sm font-semibold text-ink hover:bg-muted"
            >
              Check today&apos;s bills
            </Link>
          </div>
        ) : (
          <>
            {/* Customer row */}
            <div className="panel flex items-center justify-between gap-2 p-3">
              <div className="flex min-w-0 items-center gap-2">
                <UserRound className="size-4 shrink-0 text-muted-ink" aria-hidden="true" />
                <span className="truncate font-semibold text-ink">
                  {customer ? customer.name : 'Walk-in'}
                </span>
                {customer && customer.udhaarBalance > 0 && (
                  <span className="num text-xs font-semibold text-udhaar">
                    ({formatINR(customer.udhaarBalance)})
                  </span>
                )}
              </div>
              <Button onClick={() => setCustomerPickerOpen(true)}>
                {customer ? 'Change' : 'Add'}
              </Button>
            </div>

            <CartTable
              lines={cartState.lines}
              catalog={catalog}
              lineResults={calc.lineResults}
              trackSerialNumbers={shop.configJson.features.trackSerialNumbers}
              selectedProductId={selectedProductId}
              highlightedProductId={highlightedProductId}
              discountWarning={discountWarning}
              onSelect={setSelectedProductId}
              onStepQty={stepQty}
              onEditLine={setEditingLine}
              onEditSerials={(line, product) => {
                setSoldSerials(new Set());
                setSerialTarget({ line, product });
              }}
              onRemoveLine={(id) => {
                cart.remove(id);
                if (selectedProductId === id) setSelectedProductId(null);
              }}
            />

            {cartState.lines.length > 0 && (
              <div className="panel space-y-2 p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-ink">Subtotal</span>
                  <span className="num font-medium">{formatINR(calc.totals?.subtotal ?? 0)}</span>
                </div>
                {(calc.totals?.lineDiscountTotal ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-ink">Line discounts</span>
                    <span className="num text-paid">−{formatINR(calc.totals?.lineDiscountTotal ?? 0)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-ink">Bill discount</span>
                  <div className="flex items-center gap-1">
                    <input
                      aria-label="Bill discount value"
                      type="text"
                      inputMode="decimal"
                      data-scan-capture=""
                      placeholder="0"
                      value={discountDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!/^\d*(\.\d{0,2})?$/.test(raw)) return;
                        setDiscountDraft(raw);
                        if (raw === '' || raw === '.') {
                          cart.setBillDiscount(null);
                          return;
                        }
                        const n = Number(raw);
                        if (Number.isFinite(n) && n >= 0) {
                          cart.setBillDiscount({
                            type: billDiscountType,
                            value: n,
                          });
                        }
                      }}
                      className="control num w-24 text-right"
                    />
                    <select
                      aria-label="Discount type"
                      value={billDiscountType}
                      onChange={(e) => {
                        const type = e.target.value as 'AMOUNT' | 'PERCENT';
                        setBillDiscountType(type);
                        if (cartState.billDiscount) {
                          cart.setBillDiscount({ type, value: cartState.billDiscount.value });
                        }
                      }}
                      className="control w-16 px-2"
                    >
                      <option value="AMOUNT">₹</option>
                      <option value="PERCENT">%</option>
                    </select>
                  </div>
                </div>
                {calc.error && (
                  <p className="font-semibold text-danger" role="alert">{calc.error}</p>
                )}
                {shop.gstRegistrationType === 'REGULAR' && calc.totals && (
                  <div className="flex justify-between">
                    <span className="text-muted-ink">Tax (CGST + SGST)</span>
                    <span className="num">{formatINR(calc.totals.taxAmount)}</span>
                  </div>
                )}
                {(calc.totals?.roundOff ?? 0) !== 0 && calc.totals && (
                  <div className="flex justify-between">
                    <span className="text-muted-ink">Round off</span>
                    <span className="num">
                      {calc.totals.roundOff > 0 ? '+' : ''}
                      {calc.totals.roundOff.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Desktop tally + actions */}
            <div className="hidden overflow-hidden rounded-panel lg:block">
              <div className="tally">
                <span className="text-base font-medium">Total</span>
                <span className="tally-amount">{formatINR(grandTotal)}</span>
              </div>
              <div className="flex gap-2 border border-t-0 border-border bg-surface p-3">
                <Button
                  disabled={cartState.lines.length === 0}
                  onClick={() => setClearConfirmOpen(true)}
                >
                  Clear
                </Button>
                <div className="flex-1">
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    shortcut="F9"
                    disabled={!canCheckout}
                    onClick={() => setCheckoutOpen(true)}
                  >
                    Checkout
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Mobile sticky tally bar */}
      {!isFrozen && (
        <div className="fixed inset-x-0 bottom-14 z-(--z-nav) lg:hidden">
          <div className="tally">
            <div>
              <p className="num text-xs text-on-tally/80">
                {totalItems} item{totalItems === 1 ? '' : 's'}
              </p>
              <p className="num text-xl font-bold">{formatINR(grandTotal)}</p>
            </div>
            <Button
              variant="primary"
              disabled={!canCheckout}
              onClick={() => setCheckoutOpen(true)}
            >
              Pay
            </Button>
          </div>
        </div>
      )}

      {/* Dialogs */}
      <CustomerPicker
        open={customerPickerOpen}
        canSetCreditLimit={!isCashier}
        onClose={() => setCustomerPickerOpen(false)}
        onPick={(c) => {
          setCustomer(c);
          cart.setCustomer(c?.id ?? null);
        }}
      />

      <LineEditor
        line={editingLine}
        product={editingLine ? catalog?.byId.get(editingLine.productId) : undefined}
        allowFractionalQty={shop.configJson.features.allowFractionalQty}
        trackSerialNumbers={shop.configJson.features.trackSerialNumbers}
        onClose={() => setEditingLine(null)}
        onApply={(id, qty, disc) => cart.setLine(id, { quantity: qty, lineDiscountAmount: disc })}
        onRemove={(id) => cart.remove(id)}
      />

      <SerialDialog
        line={serialTarget?.line ?? null}
        product={serialTarget?.product ?? null}
        soldSerials={soldSerials}
        onClose={() => setSerialTarget(null)}
        onSave={(id, serialNumbers) => cart.setLine(id, { serialNumbers })}
      />

      <QuickCreateDialog
        barcode={quickCreateBarcode}
        defaults={shop.configJson.defaults}
        allowFractionalQty={shop.configJson.features.allowFractionalQty}
        onClose={() => setQuickCreateBarcode(null)}
        onCreated={(p) => addProduct(p)}
      />

      <CheckoutDialog
        open={checkoutOpen}
        shop={shop}
        lines={cartState.lines}
        billDiscount={cartState.billDiscount}
        customer={customer}
        idempotencyKey={cartState.idempotencyKey}
        onClose={() => setCheckoutOpen(false)}
        onCompleted={(invoice, replayed) => {
          beepSuccess();
          setCheckoutOpen(false);
          setCustomer(null);
          setSelectedProductId(null);
          setHighlightedProductId(null);
          setCompleted({ invoice, replayed });
        }}
        onStockShort={(productId, msg) => {
          beepError();
          toast.error(msg);
          if (productId) setHighlightedProductId(productId);
        }}
        onSerialSold={(serials, msg) => {
          beepError();
          toast.error(msg);
          setSoldSerials(new Set(serials));
          const hit = cartState.lines.find((l) => l.serialNumbers.some((s) => serials.includes(s)));
          const prod = hit ? catalog?.byId.get(hit.productId) : undefined;
          if (hit && prod) setSerialTarget({ line: hit, product: prod });
        }}
        onCatalogMissing={() => {
          toast.error('Some items are no longer available. Check your cart.');
        }}
        onUnknownOutcome={() => {
          beepError();
          toast.error("Couldn't confirm the sale. Cart locked for safety.");
        }}
      />

      <SuccessPanel
        invoice={completed?.invoice ?? null}
        replayed={Boolean(completed?.replayed)}
        shopName={shop.name}
        onNewSale={() => {
          setCompleted(null);
          focusSearch();
        }}
        onScanCode={(code) => {
          void handleScanCode(code);
        }}
      />

      <ConfirmDialog
        open={clearConfirmOpen}
        title="Clear cart?"
        body={<p>Remove all <strong className="num">{cartState.lines.length}</strong> items from this bill?</p>}
        confirmLabel="Clear cart"
        tone="danger"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={() => {
          cart.clear();
          setCustomer(null);
          setSelectedProductId(null);
          setHighlightedProductId(null);
          setClearConfirmOpen(false);
          focusSearch();
        }}
      />
    </div>
  );
}
