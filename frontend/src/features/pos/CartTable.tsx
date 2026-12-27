import { Minus, Pencil, Plus, ShoppingCart, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { EmptyState } from '@/components/EmptyState';
import type { CartLine } from '@/features/cart/cartStore';
import type { Catalog } from '@/features/catalog/catalog';
import { formatINR, formatQty } from '@/lib/format';
import type { LineResult } from '@/lib/invoiceCalculator';
import type { ProductResponse } from '@/types/api';

export function needsSerials(product: ProductResponse | undefined, trackSerialNumbers: boolean): boolean {
  return Boolean(trackSerialNumbers && product?.attributesJson.serialTracked === true);
}

export interface CartTableProps {
  lines: CartLine[];
  catalog: Catalog | undefined;
  lineResults: Map<string, LineResult>;
  trackSerialNumbers: boolean;
  selectedProductId: string | null;
  highlightedProductId: string | null;
  discountWarning: string | null;
  onSelect: (productId: string) => void;
  onStepQty: (productId: string, delta: number) => void;
  onEditLine: (line: CartLine) => void;
  onEditSerials: (line: CartLine, product: ProductResponse) => void;
  onRemoveLine: (productId: string) => void;
}

export function CartTable({
  lines,
  catalog,
  lineResults,
  trackSerialNumbers,
  selectedProductId,
  highlightedProductId,
  discountWarning,
  onSelect,
  onStepQty,
  onEditLine,
  onEditSerials,
  onRemoveLine,
}: CartTableProps) {
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (selectedProductId) {
      rowRefs.current.get(selectedProductId)?.focus();
    }
  }, [selectedProductId]);

  if (lines.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCart className="size-8" aria-hidden="true" />}
        title="Scan an item or search to start"
      />
    );
  }

  return (
    <div className="w-full min-w-0 space-y-2">
      {discountWarning && (
        <p className="flex items-center gap-2 rounded-control border border-low bg-low-soft px-3 py-2 text-sm font-semibold text-low" role="alert">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          <span>{discountWarning}</span>
        </p>
      )}

      <div className="w-full min-w-0 divide-y divide-border rounded-panel border border-border bg-surface">
        {lines.map((line) => {
          const product = catalog?.byId.get(line.productId);
          const result = lineResults.get(line.productId);
          const selected = selectedProductId === line.productId;
          const highlighted = highlightedProductId === line.productId;
          const serialRequired = needsSerials(product, trackSerialNumbers);
          const expectedSerials = Math.round(line.quantity);
          const serialsIncomplete = serialRequired && line.serialNumbers.length !== expectedSerials;
          const lowStock = Boolean(product && line.quantity > product.stockQty);

          return (
            <div
              key={line.productId}
              ref={(el) => {
                if (el) rowRefs.current.set(line.productId, el);
                else rowRefs.current.delete(line.productId);
              }}
              tabIndex={-1}
              onClick={() => onSelect(line.productId)}
              className={`space-y-2 p-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                highlighted
                  ? 'bg-expired-soft'
                  : selected
                    ? 'bg-primary-soft/60'
                    : 'bg-surface'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">
                    {product?.name ?? line.nameSnapshot}
                  </p>
                  <p className="num text-sm text-muted-ink">
                    {product ? `${formatINR(product.sellingPrice)} / ${product.unit}` : 'Missing price'}
                    {line.lineDiscountAmount > 0 && ` · disc ${formatINR(line.lineDiscountAmount)}`}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <span className="num text-base font-bold text-ink">
                    {result ? formatINR(result.lineTotal) : '—'}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${product?.name ?? line.nameSnapshot}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveLine(line.productId);
                    }}
                    className="flex size-11 items-center justify-center rounded-control text-muted-ink hover:bg-expired-soft hover:text-expired"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStepQty(line.productId, -1);
                    }}
                    className="flex size-11 items-center justify-center rounded-control border border-border-strong bg-surface text-ink hover:bg-muted"
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <span className="num min-w-12 text-center font-semibold text-ink">
                    {formatQty(line.quantity)}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStepQty(line.productId, 1);
                    }}
                    className="flex size-11 items-center justify-center rounded-control border border-border-strong bg-surface text-ink hover:bg-muted"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {serialRequired && product && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditSerials(line, product);
                      }}
                      className={`num inline-flex min-h-11 items-center gap-1 rounded-control border px-3 text-sm font-semibold ${
                        serialsIncomplete
                          ? 'border-low bg-low-soft text-low'
                          : 'border-paid bg-paid-soft text-paid'
                      }`}
                    >
                      Serials {line.serialNumbers.length}/{expectedSerials}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditLine(line);
                    }}
                    className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-muted"
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>
              </div>

              {!product && (
                <p className="flex items-center gap-1 text-sm font-semibold text-expired">
                  <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
                  <span>Removed from catalog. Remove this line before checkout.</span>
                </p>
              )}

              {lowStock && product && (
                <p className="flex items-center gap-1 text-sm font-semibold text-low">
                  <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
                  <span>Only {formatQty(product.stockQty)} in stock</span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
