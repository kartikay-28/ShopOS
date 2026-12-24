import { useQueryClient } from '@tanstack/react-query';
import { Barcode, History, Package, Plus, Printer, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useStore } from 'zustand';
import { productApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { toast } from '@/components/Toast';
import { refreshCatalog, useCatalog } from '@/features/catalog/catalog';
import { PrintLabelsDialog } from '@/features/labels/PrintLabelsDialog';
import { sessionStore } from '@/features/session/sessionStore';
import type { ProductResponse } from '@/types/api';
import { ProductForm } from './ProductForm';
import { ProductGrid } from './ProductGrid';
import { StockReasonDialog } from './StockReasonDialog';

export function InventoryPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const queryClient = useQueryClient();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [missingImageOnly, setMissingImageOnly] = useState(false);
  const [missingBarcodeOnly, setMissingBarcodeOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductResponse | null>(null);
  const [stockTarget, setStockTarget] = useState<ProductResponse | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [generatingBulk, setGeneratingBulk] = useState(false);

  const shopId = session?.shop.id ?? '';
  const userId = session?.user.id ?? '';
  const catalogQuery = useCatalog(shopId, userId);

  const allProducts = useMemo(
    () => catalogQuery.data?.entries.map((e) => e.product) ?? [],
    [catalogQuery.data],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (category && p.category !== category) return false;
      if (lowStockOnly && p.stockQty > p.lowStockThreshold) return false;
      if (missingImageOnly && Boolean(p.imageUrl)) return false;
      if (missingBarcodeOnly && Boolean(p.barcode)) return false;
      if (q) {
        const hay = `${p.name} ${p.sku ?? ''} ${p.barcode ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allProducts, query, category, lowStockOnly, missingImageOnly, missingBarcodeOnly]);

  if (!session) return null;
  const { user, shop } = session;
  const canEdit = user.role === 'OWNER' || user.role === 'MANAGER';
  const showCost = user.role !== 'CASHIER';

  const selectedProducts = allProducts.filter((p) => selectedIds.has(p.id));
  const selectedMissingBarcode = selectedProducts.filter((p) => !p.barcode);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkBarcodes = async () => {
    if (selectedMissingBarcode.length === 0) return;
    setGeneratingBulk(true);
    try {
      const updated = await productApi.assignBarcodes(selectedMissingBarcode.map((p) => p.id));
      await refreshCatalog(queryClient);
      toast.success(`Generated ${updated.length} barcode${updated.length === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setGeneratingBulk(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setCategory('');
    setLowStockOnly(false);
    setMissingImageOnly(false);
    setMissingBarcodeOnly(false);
  };

  const hasFilters = Boolean(query || category || lowStockOnly || missingImageOnly || missingBarcodeOnly);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="panel space-y-3 p-3 sm:p-4">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search name, barcode or SKU…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="control lg:max-w-sm"
          />
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="control lg:w-48"
          >
            <option value="">All categories</option>
            {shop.configJson.categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            {([
              [lowStockOnly, () => setLowStockOnly((v) => !v), 'Low stock'],
              [missingImageOnly, () => setMissingImageOnly((v) => !v), 'No photo'],
              [missingBarcodeOnly, () => setMissingBarcodeOnly((v) => !v), 'No code'],
            ] as const).map(([active, toggle, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={toggle}
                className={`min-h-11 rounded-control border px-3 text-sm font-semibold ${
                  active
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border-strong bg-surface text-ink hover:bg-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                icon={<Plus className="size-4" aria-hidden="true" />}
                onClick={() => {
                  setEditingProduct(null);
                  setFormOpen(true);
                }}
              >
                Add product
              </Button>
              <Link
                to="/inventory/import"
                className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border-strong bg-surface px-4 font-medium text-ink hover:bg-muted"
              >
                <Upload className="size-4" aria-hidden="true" />
                <span>Import</span>
              </Link>
              <Link
                to="/inventory/movements"
                className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border-strong bg-surface px-4 font-medium text-ink hover:bg-muted"
              >
                <History className="size-4" aria-hidden="true" />
                <span>History</span>
              </Link>
            </div>

            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="num text-sm font-semibold text-muted-ink">
                  {selectedIds.size} selected:
                </span>
                {selectedMissingBarcode.length > 0 && (
                  <Button
                    icon={<Barcode className="size-4" aria-hidden="true" />}
                    loading={generatingBulk}
                    onClick={() => void handleBulkBarcodes()}
                  >
                    Barcodes ({selectedMissingBarcode.length})
                  </Button>
                )}
                <Button
                  icon={<Printer className="size-4" aria-hidden="true" />}
                  onClick={() => setLabelsOpen(true)}
                >
                  Labels
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      {catalogQuery.isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-panel bg-muted" />
          ))}
        </div>
      ) : catalogQuery.isError ? (
        <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{messageFor(catalogQuery.error)}</p>
          <Button onClick={() => void catalogQuery.refetch()}>Retry</Button>
        </div>
      ) : allProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="size-8" aria-hidden="true" />}
          title="No products yet"
          action={
            canEdit ? (
              <>
                <Button
                  variant="primary"
                  onClick={() => {
                    setEditingProduct(null);
                    setFormOpen(true);
                  }}
                >
                  Add product
                </Button>
                <Link
                  to="/inventory/import"
                  className="inline-flex min-h-11 items-center rounded-control border border-border-strong bg-surface px-4 font-medium text-ink hover:bg-muted"
                >
                  Import file
                </Link>
              </>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="size-8" aria-hidden="true" />}
          title="Nothing matches these filters"
          action={hasFilters ? <Button onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <ProductGrid
          products={filtered}
          shopId={shop.id}
          userId={user.id}
          isDemo={shop.isDemo}
          canEdit={canEdit}
          showCost={showCost}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onEditProduct={(p) => {
            setEditingProduct(p);
            setFormOpen(true);
          }}
          onAdjustStock={(p) => setStockTarget(p)}
        />
      )}

      <ProductForm
        open={formOpen}
        product={editingProduct}
        shop={shop}
        catalog={catalogQuery.data}
        onClose={() => setFormOpen(false)}
        onOpenProduct={(p) => setEditingProduct(p)}
      />

      <StockReasonDialog
        product={stockTarget}
        allowFractionalQty={shop.configJson.features.allowFractionalQty}
        onClose={() => setStockTarget(null)}
      />

      <PrintLabelsDialog
        open={labelsOpen}
        products={selectedProducts}
        shopName={shop.name}
        onClose={() => setLabelsOpen(false)}
      />
    </div>
  );
}
