import { useQueryClient } from '@tanstack/react-query';
import { Printer, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { productApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { QtyInput } from '@/components/QtyInput';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import type { ProductResponse } from '@/types/api';
import type { LabelItem, LabelPreset } from './BarcodeLabelSheet';

const MAX_COPIES_PER_PRODUCT = 200;
const MAX_TOTAL_LABELS = 500;

export interface PrintLabelsDialogProps {
  open: boolean;
  products: ProductResponse[];
  shopName: string;
  onClose: () => void;
}

export function PrintLabelsDialog({ open, products, shopName, onClose }: PrintLabelsDialogProps) {
  const queryClient = useQueryClient();
  const [preset, setPreset] = useState<LabelPreset>('A4_3X8');
  const [copiesById, setCopiesById] = useState<Record<string, number>>({});
  const [localProducts, setLocalProducts] = useState<ProductResponse[]>(products);
  const [generating, setGenerating] = useState(false);
  const [sheetComp, setSheetComp] = useState<null | typeof import('./BarcodeLabelSheet').BarcodeLabelSheet>(null);
  const [printing, setPrinting] = useState(false);

  const wasOpenRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setPrinting(false);
      return;
    }
    setLocalProducts(products);
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setCopiesById(Object.fromEntries(products.map((p) => [p.id, 1])));
    }
  }, [open, products]);

  const missingBarcode = useMemo(
    () => localProducts.filter((p) => !p.barcode),
    [localProducts],
  );
  const longCodes = useMemo(
    () => localProducts.filter((p) => p.barcode && p.barcode.length > 20),
    [localProducts],
  );

  const labelItems: LabelItem[] = useMemo(
    () =>
      localProducts
        .filter((p) => Boolean(p.barcode))
        .map((product) => ({ product, copies: Math.max(0, Math.floor(copiesById[product.id] ?? 1)) }))
        .filter((i) => i.copies > 0),
    [localProducts, copiesById],
  );

  const totalLabels = labelItems.reduce((acc, i) => acc + i.copies, 0);
  const overProductLimit = labelItems.some((i) => i.copies > MAX_COPIES_PER_PRODUCT);
  const overTotalLimit = totalLabels > MAX_TOTAL_LABELS;
  const pageCount = preset === 'A4_3X8' ? Math.ceil(totalLabels / 24) : totalLabels;

  useEffect(() => {
    if (!printing || !sheetComp || !open) return undefined;
    const onAfterPrint = () => setPrinting(false);
    window.addEventListener('afterprint', onAfterPrint);
    const raf = requestAnimationFrame(() => {
      if (openRef.current) window.print();
    });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [printing, sheetComp, open]);

  const handleGenerate = async () => {
    if (missingBarcode.length === 0) return;
    setGenerating(true);
    try {
      const updated = await productApi.assignBarcodes(missingBarcode.map((p) => p.id));
      const map = new Map(updated.map((p) => [p.id, p]));
      setLocalProducts((prev) => prev.map((p) => map.get(p.id) ?? p));
      await refreshCatalog(queryClient);
      toast.success(`Generated ${updated.length} barcode${updated.length === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setGenerating(false);
    }
  };

  const handlePrint = async () => {
    if (totalLabels === 0 || overProductLimit || overTotalLimit) return;
    const mod = await import('./BarcodeLabelSheet');
    if (!openRef.current) return;
    setSheetComp(() => mod.BarcodeLabelSheet);
    setPrinting(true);
  };

  const Sheet = sheetComp;

  return (
    <>
      <Dialog
        open={open}
        title="Print labels"
        onClose={onClose}
        size="md"
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              icon={<Printer className="size-4" aria-hidden="true" />}
              disabled={totalLabels === 0 || overProductLimit || overTotalLimit}
              onClick={() => void handlePrint()}
            >
              Print
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-ink">Layout</legend>
            <div className="flex flex-wrap gap-4">
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="label-preset"
                  checked={preset === 'A4_3X8'}
                  onChange={() => setPreset('A4_3X8')}
                />
                <span>A4 sheet, 3×8 (24/page)</span>
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="label-preset"
                  checked={preset === 'SINGLE_50X25'}
                  onChange={() => setPreset('SINGLE_50X25')}
                />
                <span>Single 50×25 mm</span>
              </label>
            </div>
          </fieldset>

          {missingBarcode.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-low bg-low-soft p-3 text-sm text-low">
              <span className="flex items-center gap-2 font-semibold">
                <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
                {missingBarcode.length} product{missingBarcode.length === 1 ? '' : 's'} without barcode
              </span>
              <Button loading={generating} onClick={() => void handleGenerate()}>
                Generate barcodes
              </Button>
            </div>
          )}

          {longCodes.length > 0 && preset === 'SINGLE_50X25' && (
            <p className="flex items-start gap-2 rounded-control border border-low bg-low-soft p-3 text-sm text-low" role="alert">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                {longCodes.map((p) => p.name).join(', ')} ha{longCodes.length === 1 ? 's a' : 've'} barcode{longCodes.length === 1 ? '' : 's'} longer than 20 characters; it may not scan cleanly at 50 mm.
              </span>
            </p>
          )}

          {(overProductLimit || overTotalLimit) && (
            <p className="rounded-control border border-danger bg-expired-soft p-3 text-sm font-semibold text-expired" role="alert">
              {overProductLimit
                ? `At most ${MAX_COPIES_PER_PRODUCT} copies per product are allowed.`
                : `At most ${MAX_TOTAL_LABELS} total labels can be printed at once.`}
            </p>
          )}

          <div className="divide-y divide-border rounded-panel border border-border">
            {localProducts.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{p.name}</p>
                  <p className="font-mono text-xs text-muted-ink">
                    {p.barcode ?? 'No barcode'}
                  </p>
                </div>
                <div className="w-24 shrink-0">
                  <QtyInput
                    aria-label={`Copies for ${p.name}`}
                    value={copiesById[p.id] ?? 1}
                    allowFraction={false}
                    disabled={!p.barcode}
                    onCommit={(v) => setCopiesById((prev) => ({ ...prev, [p.id]: v ?? 0 }))}
                    onDraft={(v) => setCopiesById((prev) => ({ ...prev, [p.id]: v ?? 0 }))}
                  />
                </div>
              </div>
            ))}
          </div>

          <p className="text-sm text-muted-ink">
            <strong className="num">{totalLabels}</strong> label{totalLabels === 1 ? '' : 's'} ·{' '}
            <strong className="num">{pageCount}</strong> page{pageCount === 1 ? '' : 's'}. Print at 100% scale.
          </p>
        </div>
      </Dialog>

      {printing && Sheet && (
        <Sheet items={labelItems} preset={preset} shopName={shopName} />
      )}
    </>
  );
}
