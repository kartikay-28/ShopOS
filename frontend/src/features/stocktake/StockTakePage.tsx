import { ArrowDown, ArrowUp, Camera, Check, ClipboardCheck } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { productApi } from '@/api/endpoints';
import { Button } from '@/components/Button';
import { ScannerPortal } from '@/components/Dialog';
import { EmptyState } from '@/components/EmptyState';
import { toast } from '@/components/Toast';
import { findByCode, searchCatalog, useCatalog } from '@/features/catalog/catalog';
import { beepError, beepSuccess, unlockAudio } from '@/features/scan/audio';
import { CameraBarcodeScannerModal } from '@/features/scan/CameraBarcodeScannerModal';
import { useScanHandler } from '@/features/scan/scanRouter';
import { sessionStore } from '@/features/session/sessionStore';
import { formatQty } from '@/lib/format';
import type { ProductResponse } from '@/types/api';
import { CountPanel, type CountSessionEntry } from './CountPanel';

export function StockTakePage() {
  const session = useStore(sessionStore, (s) => s.session);
  const searchRef = useRef<HTMLInputElement>(null);
  const dirtyRef = useRef(false);
  const scanSeqRef = useRef(0);

  const [query, setQuery] = useState('');
  const [activeProduct, setActiveProduct] = useState<ProductResponse | null>(null);
  const [sessionList, setSessionList] = useState<CountSessionEntry[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const catalogQuery = useCatalog(session?.shop.id ?? '', session?.user.id ?? '');
  const catalog = catalogQuery.data;

  const matches = useMemo(
    () => (catalog && query.trim() ? searchCatalog(catalog, query, 8) : []),
    [catalog, query],
  );

  const openProduct = useCallback((next: ProductResponse) => {
    scanSeqRef.current += 1;
    setActiveProduct((prev) => {
      if (prev && prev.id !== next.id && dirtyRef.current) {
        toast.info(`Not saved: ${prev.name}`);
      }
      return next;
    });
    setQuery('');
    dirtyRef.current = false;
  }, []);

  const handleScanCode = useCallback(async (raw: string) => {
    const seq = ++scanSeqRef.current;
    if (!raw) {
      beepError();
      toast.error('Unreadable barcode');
      return;
    }
    const localHit = catalog ? findByCode(catalog, raw) : undefined;
    if (localHit) {
      beepSuccess();
      openProduct(localHit);
      return;
    }
    try {
      const serverHit = await productApi.byBarcode(raw);
      if (seq !== scanSeqRef.current) return;
      beepSuccess();
      openProduct(serverHit);
    } catch {
      if (seq !== scanSeqRef.current) return;
      beepError();
      toast.error(`No product found for ${raw}`);
    }
  }, [catalog, openProduct]);

  useScanHandler((code) => {
    void handleScanCode(code);
  }, !scannerOpen);

  if (!session) return null;

  const focusSearch = () => {
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        {/* Ready-to-scan bar */}
        <div className="panel space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-paid">
              <span className="size-2.5 rounded-full bg-paid" aria-hidden="true" />
              Ready to scan
            </span>
            <Button
              icon={<Camera className="size-4" aria-hidden="true" />}
              onClick={() => {
                unlockAudio();
                setScannerOpen(true);
              }}
            >
              Camera
            </Button>
          </div>

          <input
            ref={searchRef}
            type="search"
            data-scan-capture=""
            aria-label="Search or scan product"
            placeholder="Scan barcode or search by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches[0]) {
                e.preventDefault();
                openProduct(matches[0]);
              }
            }}
            className="control"
          />

          {matches.length > 0 && (
            <ul className="divide-y divide-border rounded-control border border-border bg-surface">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => openProduct(p)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-primary-soft/50"
                  >
                    <span className="truncate font-medium text-ink">{p.name}</span>
                    <span className="num text-sm text-muted-ink">
                      {formatQty(p.stockQty)} {p.unit}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Inline count panel */}
        {activeProduct ? (
          <CountPanel
            product={activeProduct}
            allowFractionalQty={session.shop.configJson.features.allowFractionalQty}
            onDirtyChange={(dirty) => { dirtyRef.current = dirty; }}
            onClose={() => {
              setActiveProduct(null);
              dirtyRef.current = false;
              focusSearch();
            }}
            onSaved={(entry) => {
              setSessionList((prev) => [entry, ...prev]);
              setActiveProduct(null);
              dirtyRef.current = false;
              focusSearch();
            }}
          />
        ) : (
          <EmptyState
            icon={<ClipboardCheck className="size-8" aria-hidden="true" />}
            title="Scan an item to count"
            body="Use a USB barcode scanner, the camera button, or search by product name."
          />
        )}
      </div>

      {/* Session list */}
      <aside className="panel flex flex-col p-4 lg:self-start">
        <h2 className="text-base font-bold text-ink">
          Counted this session ({sessionList.length})
        </h2>
        {sessionList.length === 0 ? (
          <p className="mt-2 text-sm text-muted-ink">Items you count will appear here.</p>
        ) : (
          <div className="mt-3 divide-y divide-border text-sm">
            {sessionList.map((entry) => (
              <div key={entry.movementId} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{entry.productName}</p>
                  <p className="num text-muted-ink">
                    {formatQty(entry.stockBefore)} → {formatQty(entry.stockAfter)} {entry.unit}
                  </p>
                </div>
                {entry.delta === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-paid-soft px-2 py-0.5 font-semibold text-paid">
                    <Check className="size-3.5" aria-hidden="true" />
                    <span>Match</span>
                  </span>
                ) : entry.delta > 0 ? (
                  <span className="num inline-flex items-center gap-1 rounded-full bg-return-soft px-2 py-0.5 font-semibold text-return">
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                    <span>+{formatQty(entry.delta)}</span>
                  </span>
                ) : (
                  <span className="num inline-flex items-center gap-1 rounded-full bg-low-soft px-2 py-0.5 font-semibold text-low">
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                    <span>{formatQty(entry.delta)}</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </aside>

      <ScannerPortal open={scannerOpen}>
        <CameraBarcodeScannerModal
          open={scannerOpen}
          onClose={() => {
            setScannerOpen(false);
            focusSearch();
          }}
          onScan={(code) => {
            void handleScanCode(code);
            setScannerOpen(false);
            focusSearch();
          }}
        />
      </ScannerPortal>
    </div>
  );
}
