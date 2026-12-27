import { Camera, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type KeyboardEvent, type RefObject } from 'react';
import { ScannerPortal } from '@/components/Dialog';
import { StatusBadge } from '@/components/DataTable';
import { findByCode, searchCatalog, type Catalog } from '@/features/catalog/catalog';
import { unlockAudio } from '@/features/scan/audio';
import { CameraBarcodeScannerModal } from '@/features/scan/CameraBarcodeScannerModal';
import { formatINR, formatQty } from '@/lib/format';
import type { ProductResponse } from '@/types/api';

export interface SearchBoxProps {
  inputRef: RefObject<HTMLInputElement | null>;
  catalog: Catalog | undefined;
  disabled?: boolean;
  onAddProduct: (product: ProductResponse) => void;
  onScanCode: (code: string) => void;
  onQueryChange?: (hasText: boolean) => void;
}

export function SearchBox({
  inputRef,
  catalog,
  disabled = false,
  onAddProduct,
  onScanCode,
  onQueryChange,
}: SearchBoxProps) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [scannerOpen, setScannerOpen] = useState(false);

  const results = useMemo(
    () => (catalog && query.trim() ? searchCatalog(catalog, query, 12) : []),
    [catalog, query],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    onQueryChange?.(query.trim().length > 0);
  }, [query, onQueryChange]);

  const handleSelect = (product: ProductResponse) => {
    onAddProduct(product);
    setQuery('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (query) {
        e.preventDefault();
        setQuery('');
      }
      return;
    }
    if (!query.trim()) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const exact = catalog ? findByCode(catalog, query) : undefined;
      const pick = exact ?? results[activeIndex];
      if (pick) {
        handleSelect(pick);
      } else {
        onScanCode(query.trim());
        setQuery('');
      }
    }
  };

  const open = query.trim().length > 0;

  return (
    <>
      <div className="relative w-full min-w-0">
        <div className="flex w-full min-w-0 gap-2">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-3 size-4 text-muted-ink" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              role="combobox"
              aria-label="Scan or search products"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              data-scan-capture=""
              data-shortcuts="when-empty"
              disabled={disabled}
              placeholder="Scan barcode or search name / SKU…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              className="control w-full min-w-0 pl-9 pr-10"
            />
            <span className="keycap pointer-events-none absolute right-2.5 text-muted-ink">/</span>
          </div>
          <button
            type="button"
            aria-label="Scan with camera"
            disabled={disabled}
            onClick={() => {
              unlockAudio();
              setScannerOpen(true);
            }}
            className="flex size-11 shrink-0 items-center justify-center rounded-control border border-border-strong bg-surface text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
          >
            <Camera className="size-5" aria-hidden="true" />
          </button>
        </div>

        {open && (
          <ul
            id={listId}
            role="listbox"
            className="panel absolute inset-x-0 top-12 z-(--z-banner) max-h-80 divide-y divide-border overflow-y-auto shadow-dialog"
          >
            {results.length === 0 ? (
              <li className="px-3 py-3 text-sm text-muted-ink">
                No match in catalog. Press Enter to check server.
              </li>
            ) : (
              results.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === activeIndex}>
                  <button
                    type="button"
                    onClick={() => handleSelect(p)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left ${
                      i === activeIndex ? 'bg-primary-soft text-ink' : 'bg-surface hover:bg-muted/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{p.name}</p>
                      <p className="font-mono text-xs text-muted-ink">
                        {p.barcode ?? p.sku ?? p.unit}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {p.stockQty === 0 ? (
                        <StatusBadge tone="out" />
                      ) : p.stockQty <= p.lowStockThreshold ? (
                        <StatusBadge tone="low" label={`Low: ${formatQty(p.stockQty)}`} />
                      ) : (
                        <span className="num text-xs text-muted-ink">
                          {formatQty(p.stockQty)} {p.unit}
                        </span>
                      )}
                      <span className="num font-bold text-ink">{formatINR(p.sellingPrice)}</span>
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <ScannerPortal open={scannerOpen}>
        <CameraBarcodeScannerModal
          open={scannerOpen}
          onClose={() => {
            setScannerOpen(false);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          onScan={(code) => {
            onScanCode(code);
          }}
        />
      </ScannerPortal>
    </>
  );
}
