import { useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { productApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { StatusBadge } from '@/components/DataTable';
import { toast } from '@/components/Toast';
import { catalogKey, mergeCatalog, refreshCatalog, type Catalog } from '@/features/catalog/catalog';
import { ProductPhotoButton } from '@/features/media/ProductPhotoButton';
import { formatINR, formatQty } from '@/lib/format';
import type { ProductResponse, ProductUpdateRequest } from '@/types/api';

const DEMO_REASON = 'Not available in the demo shop';

interface RowDraft {
  name: string;
  sellingPrice: string;
  mrp: string;
  costPrice: string;
  taxRate: string;
}

function toDraft(p: ProductResponse): RowDraft {
  return {
    name: p.name,
    sellingPrice: String(p.sellingPrice),
    mrp: p.mrp === null ? '' : String(p.mrp),
    costPrice: p.costPrice === undefined ? '' : String(p.costPrice),
    taxRate: String(p.taxRate),
  };
}

export interface ProductGridProps {
  products: ProductResponse[];
  shopId: string;
  userId: string;
  isDemo: boolean;
  canEdit: boolean;
  showCost: boolean;
  selectedIds: ReadonlySet<string>;
  onToggleSelect: (id: string) => void;
  onEditProduct: (p: ProductResponse) => void;
  onAdjustStock: (p: ProductResponse) => void;
}

export function ProductGrid({
  products,
  shopId,
  userId,
  isDemo,
  canEdit,
  showCost,
  selectedIds,
  onToggleSelect,
  onEditProduct,
  onAdjustStock,
}: ProductGridProps) {
  const queryClient = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RowDraft | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const virtualizer = useVirtualizer({
    count: products.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (isDesktop ? 60 : 88),
    overscan: 8,
  });

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };

  const startEdit = (p: ProductResponse) => {
    if (!canEdit) return;
    setEditingId(p.id);
    setDraft(toDraft(p));
  };

  const commitRow = async (p: ProductResponse) => {
    if (!draft || editingId !== p.id) return;
    const price = Number(draft.sellingPrice);
    const mrp = draft.mrp.trim() === '' ? null : Number(draft.mrp);
    const cost = draft.costPrice.trim() === '' ? (p.costPrice ?? 0) : Number(draft.costPrice);
    const tax = Number(draft.taxRate);
    if (!draft.name.trim() || draft.sellingPrice.trim() === '' || !Number.isFinite(price) || price < 0) {
      toast.error('Enter a valid product name and non-negative price.');
      return;
    }
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) {
      toast.error('Tax rate must be between 0 and 100%.');
      return;
    }
    if (p.costPrice !== undefined && (!Number.isFinite(cost) || cost < 0)) {
      toast.error('Cost price cannot be negative.');
      return;
    }
    if (mrp !== null) {
      if (!Number.isFinite(mrp) || mrp < 0) {
        toast.error('MRP must be a non-negative number.');
        return;
      }
      const effectiveWithTax = p.taxInclusive ? price : price * (1 + tax / 100);
      if (effectiveWithTax > mrp + 0.01) {
        toast.error('Selling price (with tax) cannot exceed MRP.');
        return;
      }
    }

    const body: ProductUpdateRequest = {
      name: draft.name.trim(),
      sku: p.sku,
      barcode: p.barcode,
      category: p.category,
      unit: p.unit,
      hsnCode: p.hsnCode,
      sellingPrice: price,
      mrp,
      costPrice: cost,
      taxRate: tax,
      taxInclusive: p.taxInclusive,
      lowStockThreshold: p.lowStockThreshold,
      attributesJson: p.attributesJson,
    };

    const key = catalogKey(shopId, userId);
    const previous = queryClient.getQueryData<Catalog>(key);
    const optimistic: ProductResponse = {
      ...p,
      name: body.name,
      sellingPrice: body.sellingPrice,
      mrp: body.mrp,
      ...(p.costPrice !== undefined ? { costPrice: body.costPrice } : {}),
      taxRate: body.taxRate,
    };

    if (previous) {
      queryClient.setQueryData<Catalog>(key, mergeCatalog(previous, { serverTime: previous.serverTime, products: [optimistic] }));
    }
    cancelEdit();

    try {
      await productApi.update(p.id, body);
      void refreshCatalog(queryClient);
      toast.success('Row saved');
    } catch (err) {
      if (previous) queryClient.setQueryData(key, previous);
      toast.error(messageFor(err));
    }
  };

  const handleRowKey = (e: KeyboardEvent, p: ProductResponse) => {
    if (e.key === 'Enter' && editingId === p.id) {
      e.preventDefault();
      void commitRow(p);
    } else if (e.key === 'Escape' && editingId === p.id) {
      e.preventDefault();
      cancelEdit();
    }
  };

  const gridCols = showCost
    ? canEdit
      ? '44px 56px minmax(180px,2fr) 135px 120px 100px 95px 95px 75px 95px 52px'
      : '56px minmax(180px,2fr) 135px 120px 100px 95px 95px 75px 95px'
    : canEdit
      ? '44px 56px minmax(180px,2fr) 135px 120px 100px 95px 75px 95px 52px'
      : '56px minmax(180px,2fr) 135px 120px 100px 95px 75px 95px';

  return (
    <div ref={scrollRef} className="panel max-h-[68dvh] overflow-auto">
      {isDesktop ? (
        <div role="grid" aria-label="Product inventory" className="min-w-[880px]">
          <div
            role="row"
            className="sticky top-0 z-10 grid items-center gap-2 border-b border-border bg-muted px-3 py-2 text-sm font-semibold text-muted-ink"
            style={{ gridTemplateColumns: gridCols }}
          >
            {canEdit && <span role="columnheader" aria-label="Select" />}
            <span role="columnheader">Img</span>
            <span role="columnheader">Name</span>
            <span role="columnheader">Barcode</span>
            <span role="columnheader">Category</span>
            <span role="columnheader" className="text-right">Price</span>
            <span role="columnheader" className="text-right">MRP</span>
            {showCost && <span role="columnheader" className="text-right">Cost</span>}
            <span role="columnheader" className="text-right">Tax %</span>
            <span role="columnheader" className="text-right">Stock</span>
            {canEdit && <span role="columnheader" aria-label="Actions" />}
          </div>

          <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((row) => {
              const p = products[row.index]!;
              const isEditing = editingId === p.id && draft !== null;
              const isLow = p.stockQty > 0 && p.stockQty <= p.lowStockThreshold;
              const isOut = p.stockQty === 0;

              return (
                <div
                  key={p.id}
                  role="row"
                  data-index={row.index}
                  onKeyDown={(e) => handleRowKey(e, p)}
                  className={`absolute inset-x-0 top-0 grid items-center gap-2 border-b border-border px-3 ${
                    isEditing ? 'bg-primary-soft/50' : 'bg-surface hover:bg-muted/30'
                  }`}
                  style={{
                    height: row.size,
                    transform: `translateY(${row.start}px)`,
                    gridTemplateColumns: gridCols,
                  }}
                >
                  {canEdit && (
                    <div role="gridcell" className="flex justify-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${p.name}`}
                        checked={selectedIds.has(p.id)}
                        onChange={() => onToggleSelect(p.id)}
                      />
                    </div>
                  )}

                  <div role="gridcell">
                    <ProductPhotoButton
                      productId={p.id}
                      productName={p.name}
                      imageUrl={p.imageUrl}
                      size={44}
                      disabled={!canEdit}
                      disabledReason={isDemo && canEdit ? DEMO_REASON : undefined}
                    />
                  </div>

                  <div role="gridcell" className="min-w-0">
                    {isEditing ? (
                      <input
                        aria-label="Product name"
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className="control h-11"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        className="w-full truncate text-left font-medium text-ink hover:text-primary"
                      >
                        {p.name}
                      </button>
                    )}
                  </div>

                  <div role="gridcell" className="truncate font-mono text-xs text-muted-ink">
                    {p.barcode ?? '—'}
                  </div>

                  <div role="gridcell" className="truncate text-sm text-muted-ink">
                    {p.category ?? '—'}
                  </div>

                  <div role="gridcell" className="num text-right">
                    {isEditing ? (
                      <input
                        aria-label="Selling price"
                        type="text"
                        inputMode="decimal"
                        data-scan-capture=""
                        value={draft.sellingPrice}
                        onChange={(e) => setDraft({ ...draft, sellingPrice: e.target.value })}
                        className="control num text-right"
                      />
                    ) : (
                      <button type="button" onClick={() => startEdit(p)} className="w-full text-right">
                        {formatINR(p.sellingPrice)}
                      </button>
                    )}
                  </div>

                  <div role="gridcell" className="num text-right">
                    {isEditing ? (
                      <input
                        aria-label="MRP"
                        type="text"
                        inputMode="decimal"
                        data-scan-capture=""
                        value={draft.mrp}
                        onChange={(e) => setDraft({ ...draft, mrp: e.target.value })}
                        className="control num text-right"
                      />
                    ) : (
                      <span className="text-sm text-muted-ink">{p.mrp === null ? '—' : formatINR(p.mrp)}</span>
                    )}
                  </div>

                  {showCost && (
                    <div role="gridcell" className="num text-right">
                      {isEditing ? (
                        <input
                          aria-label="Cost price"
                          type="text"
                          inputMode="decimal"
                          data-scan-capture=""
                          value={draft.costPrice}
                          onChange={(e) => setDraft({ ...draft, costPrice: e.target.value })}
                          className="control num text-right"
                        />
                      ) : (
                        <span className="text-sm text-muted-ink">
                          {p.costPrice === undefined ? '—' : formatINR(p.costPrice)}
                        </span>
                      )}
                    </div>
                  )}

                  <div role="gridcell" className="num text-right">
                    {isEditing ? (
                      <input
                        aria-label="Tax rate"
                        type="text"
                        inputMode="decimal"
                        data-scan-capture=""
                        value={draft.taxRate}
                        onChange={(e) => setDraft({ ...draft, taxRate: e.target.value })}
                        className="control num text-right"
                      />
                    ) : (
                      <span className="text-sm">{p.taxRate}%</span>
                    )}
                  </div>

                  <div role="gridcell" className="num text-right">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => onAdjustStock(p)}
                        className={`inline-flex min-h-11 items-center justify-end gap-1 font-semibold ${
                          isOut ? 'text-expired' : isLow ? 'text-low' : 'text-ink'
                        }`}
                      >
                        {formatQty(p.stockQty)}
                      </button>
                    ) : (
                      <span>{formatQty(p.stockQty)}</span>
                    )}
                  </div>

                  {canEdit && (
                    <div role="gridcell" className="flex justify-center">
                      <button
                        type="button"
                        aria-label={`Edit ${p.name}`}
                        onClick={() => onEditProduct(p)}
                        className="flex size-11 items-center justify-center rounded-control text-muted-ink hover:bg-muted hover:text-ink"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {editingId && (
            <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-border bg-primary-soft px-3 py-2 text-sm">
              <span className="mr-auto font-medium text-ink">Row changed</span>
              <button
                type="button"
                onClick={cancelEdit}
                className="min-h-11 rounded-control border border-border-strong bg-surface px-3 font-semibold text-ink"
              >
                Revert (Esc)
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = products.find((x) => x.id === editingId);
                  if (p) void commitRow(p);
                }}
                className="min-h-11 rounded-control bg-primary px-4 font-semibold text-on-primary"
              >
                Save (Enter)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => {
            const p = products[row.index]!;
            const isOut = p.stockQty === 0;
            const isLow = p.stockQty > 0 && p.stockQty <= p.lowStockThreshold;
            return (
              <div
                key={p.id}
                className="absolute inset-x-0 top-0 flex items-center gap-3 border-b border-border bg-surface px-3 py-2"
                style={{ height: row.size, transform: `translateY(${row.start}px)` }}
              >
                <ProductPhotoButton
                  productId={p.id}
                  productName={p.name}
                  imageUrl={p.imageUrl}
                  size={44}
                  disabled={!canEdit}
                  disabledReason={isDemo && canEdit ? DEMO_REASON : undefined}
                />
                <button
                  type="button"
                  onClick={() => (canEdit ? onEditProduct(p) : undefined)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate font-semibold text-ink">{p.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-ink">
                    <span className="num font-medium text-ink">{formatINR(p.sellingPrice)}</span>
                    {isOut ? (
                      <StatusBadge tone="out" />
                    ) : isLow ? (
                      <StatusBadge tone="low" label={`Low: ${formatQty(p.stockQty)}`} />
                    ) : (
                      <span className="num">{formatQty(p.stockQty)} {p.unit}</span>
                    )}
                  </div>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={`Change stock for ${p.name}`}
                    onClick={() => onAdjustStock(p)}
                    className="min-h-11 rounded-control border border-border-strong px-3 text-xs font-semibold text-ink"
                  >
                    Stock
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
