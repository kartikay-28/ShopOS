import { useQueryClient } from '@tanstack/react-query';
import { Camera, Copy, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { productApi } from '@/api/endpoints';
import { ApiError, isApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { AttributeField } from '@/components/AttributeField';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Dialog, ScannerPortal } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { QtyInput } from '@/components/QtyInput';
import { toast } from '@/components/Toast';
import { refreshCatalog, type Catalog } from '@/features/catalog/catalog';
import { ProductPhotoButton } from '@/features/media/ProductPhotoButton';
import { beepError, beepSuccess, unlockAudio } from '@/features/scan/audio';
import { CameraBarcodeScannerModal } from '@/features/scan/CameraBarcodeScannerModal';
import { normalizeBarcode } from '@/lib/barcode';
import type {
  AttributesJson,
  AttributeValue,
  ProductCreateRequest,
  ProductResponse,
  ProductUpdateRequest,
  ShopResponse,
} from '@/types/api';
import { FRACTIONAL_UNITS, type Unit } from '@/types/enums';

const UNITS: Unit[] = ['NOS', 'KGS', 'GMS', 'LTR', 'MLT', 'MTR', 'PAC', 'BOX', 'DOZ', 'PRS'];
const TAX_PRESETS = [0, 3, 5, 18, 40] as const;
const DEMO_REASON = 'Not available in the demo shop';

export interface ProductFormProps {
  open: boolean;
  /** null means create mode. */
  product: ProductResponse | null;
  shop: ShopResponse;
  catalog: Catalog | undefined;
  onClose: () => void;
  onOpenProduct: (product: ProductResponse) => void;
}

export function ProductForm({ open, product, shop, catalog, onClose, onOpenProduct }: ProductFormProps) {
  const queryClient = useQueryClient();
  const config = shop.configJson;
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState<ProductResponse | null>(product);
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState<Unit>(config.defaults.unit);
  const [hsnCode, setHsnCode] = useState('');
  const [sellingPrice, setSellingPrice] = useState<number | null>(null);
  const [mrp, setMrp] = useState<number | null>(null);
  const [costPrice, setCostPrice] = useState<number | null>(0);
  const [taxRate, setTaxRate] = useState<number>(config.defaults.taxRate);
  const [taxInclusive, setTaxInclusive] = useState<boolean>(config.defaults.taxInclusive);
  const [stockQty, setStockQty] = useState<number | null>(0);
  const [lowStockThreshold, setLowStockThreshold] = useState<number | null>(config.defaults.lowStockThreshold);
  const [attributesJson, setAttributesJson] = useState<AttributesJson>({});
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [collision, setCollision] = useState<ProductResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [unknownCreate, setUnknownCreate] = useState(false);

  const loadIntoForm = (p: ProductResponse | null) => {
    setEditing(p);
    setName(p?.name ?? '');
    setBarcode(p?.barcode ?? '');
    setSku(p?.sku ?? '');
    setCategory(p?.category ?? config.categories[0] ?? '');
    setUnit(p?.unit ?? config.defaults.unit);
    setHsnCode(p?.hsnCode ?? '');
    setSellingPrice(p?.sellingPrice ?? null);
    setMrp(p?.mrp ?? null);
    setCostPrice(p?.costPrice ?? 0);
    setTaxRate(p?.taxRate ?? config.defaults.taxRate);
    setTaxInclusive(p?.taxInclusive ?? config.defaults.taxInclusive);
    setStockQty(p?.stockQty ?? 0);
    setLowStockThreshold(p?.lowStockThreshold ?? config.defaults.lowStockThreshold);
    setAttributesJson(p ? { ...p.attributesJson } : {});
    setImageUrl(p?.imageUrl ?? null);
    setErrors({});
    setCollision(null);
    setUnknownCreate(false);
  };

  useEffect(() => {
    if (open) loadIntoForm(product);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product]);

  const applyScannedBarcode = (raw: string) => {
    const code = normalizeBarcode(raw);
    if (!code) {
      beepError();
      toast.error('Unreadable barcode');
      return;
    }
    setBarcode(code);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.barcode;
      return next;
    });
    const existing = catalog?.byBarcode.get(code);
    if (existing && existing.id !== editing?.id) {
      setCollision(existing);
      beepError();
    } else {
      setCollision(null);
      beepSuccess();
    }
  };

  const handleDuplicateAsVariant = () => {
    const nextAttrs: AttributesJson = { ...attributesJson };
    delete nextAttrs.size;
    delete nextAttrs.color;
    setEditing(null);
    setBarcode('');
    setSku('');
    setStockQty(0);
    setAttributesJson(nextAttrs);
    setImageUrl(null);
    setCollision(null);
    setErrors({});
    toast.info('Ready to save as a new variant');
  };

  const handleGenerateBarcode = async () => {
    if (!editing) return;
    setGenerating(true);
    try {
      const updated = await productApi.assignBarcode(editing.id);
      setEditing(updated);
      setBarcode(updated.barcode ?? '');
      setCollision(null);
      await refreshCatalog(queryClient);
      toast.success(`Assigned ${updated.barcode ?? 'barcode'}`);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'Enter a product name.';
    if (sellingPrice === null || sellingPrice < 0) nextErrors.sellingPrice = 'Enter a valid selling price.';
    if (mrp !== null && sellingPrice !== null) {
      const effectiveWithTax = taxInclusive ? sellingPrice : sellingPrice * (1 + taxRate / 100);
      if (effectiveWithTax > mrp + 0.01) nextErrors.mrp = 'MRP cannot be lower than selling price (with tax).';
    }
    const cleanHsn = hsnCode.trim();
    if (cleanHsn && !/^\d{4,8}$/.test(cleanHsn)) nextErrors.hsnCode = 'HSN must be 4–8 digits.';
    const cleanBarcode = barcode.trim() ? normalizeBarcode(barcode) : null;
    if (barcode.trim() && !cleanBarcode) nextErrors.barcode = 'Barcode must be 4–48 valid characters.';
    if (editing && !Number.isInteger(editing.stockQty) && !FRACTIONAL_UNITS.has(unit)) {
      nextErrors.unit = 'Adjust fractional stock to a whole number before switching to this unit';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const base: ProductUpdateRequest = {
      name: name.trim(),
      sku: sku.trim() || null,
      barcode: cleanBarcode,
      category: category.trim() || null,
      unit,
      hsnCode: cleanHsn || null,
      sellingPrice: sellingPrice!,
      mrp,
      costPrice: costPrice ?? 0,
      taxRate,
      taxInclusive,
      lowStockThreshold: lowStockThreshold ?? 0,
      attributesJson,
    };

    setBusy(true);
    setUnknownCreate(false);
    try {
      if (editing) {
        await productApi.update(editing.id, base);
        toast.success('Product saved');
      } else {
        const createBody: ProductCreateRequest = { ...base, stockQty: stockQty ?? 0 };
        await productApi.create(createBody);
        toast.success('Product added');
      }
      await refreshCatalog(queryClient);
      onClose();
    } catch (err) {
      if (isApiError(err, 'DUPLICATE_BARCODE')) {
        const hit = err.problem.productId ? catalog?.byId.get(err.problem.productId) ?? null : null;
        setCollision(hit);
        setErrors({ barcode: messageFor(err) });
      } else if (isApiError(err, 'DUPLICATE_SKU')) {
        setErrors({ sku: messageFor(err) });
      } else if (isApiError(err, 'VALIDATION_FAILED') && err.problem.errors?.length) {
        const mapped: Record<string, string> = {};
        for (const fe of err.problem.errors) mapped[fe.field] = fe.message;
        setErrors(mapped);
      } else if (!editing && (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500))) {
        setUnknownCreate(true);
        void refreshCatalog(queryClient);
      } else {
        toast.error(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    if (!editing) return;
    setDeleting(true);
    try {
      await productApi.remove(editing.id);
      await refreshCatalog(queryClient);
      toast.success('Product removed');
      setDeleteConfirm(false);
      onClose();
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setDeleting(false);
    }
  };

  const allowFraction = config.features.allowFractionalQty && FRACTIONAL_UNITS.has(unit);
  const categoryOptions = [...new Set([...config.categories, ...(category ? [category] : [])])];

  return (
    <>
      <Dialog
        open={open}
        title={editing ? 'Edit product' : 'Add product'}
        onClose={onClose}
        size="lg"
        dismissible={!busy && !deleting}
        onScan={(code) => applyScannedBarcode(code)}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {editing && (
                <Button
                  variant="danger"
                  icon={<Trash2 className="size-4" aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => setDeleteConfirm(true)}
                >
                  Remove
                </Button>
              )}
              {editing && config.features.trackSizeColor && (
                <Button
                  icon={<Copy className="size-4" aria-hidden="true" />}
                  disabled={busy}
                  onClick={handleDuplicateAsVariant}
                >
                  Duplicate as variant
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={onClose}>Cancel</Button>
              {!unknownCreate && (
                <Button variant="primary" loading={busy} onClick={() => void handleSave()}>
                  Save
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {unknownCreate && (
            <p className="rounded-control border border-low bg-low-soft p-3 text-sm font-semibold text-low" role="alert">
              We couldn't confirm this product was saved. Close this dialog and check the stock list before trying again.
            </p>
          )}

          <div className="flex flex-col gap-4 sm:flex-row">
            {editing && (
              <ProductPhotoButton
                productId={editing.id}
                productName={editing.name}
                imageUrl={imageUrl}
                size={96}
                disabledReason={shop.isDemo ? DEMO_REASON : undefined}
                onUploaded={(url) => setImageUrl(url)}
              />
            )}
            <div className="flex-1 space-y-4">
              <Field label="Name" required error={errors.name}>
                {(a) => (
                  <input
                    {...a}
                    data-autofocus=""
                    maxLength={150}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="control"
                  />
                )}
              </Field>

              <Field label="Barcode" error={errors.barcode}>
                {(a) => (
                  <div className="flex gap-2">
                    <input
                      {...a}
                      ref={barcodeInputRef}
                      data-scan-capture=""
                      value={barcode}
                      onChange={(e) => {
                        setBarcode(e.target.value);
                        setCollision(null);
                      }}
                      className="control flex-1 font-mono"
                    />
                    <button
                      type="button"
                      aria-label="Scan barcode with camera"
                      onClick={() => {
                        unlockAudio();
                        setScannerOpen(true);
                      }}
                      className="flex size-11 shrink-0 items-center justify-center rounded-control border border-border-strong bg-surface text-ink hover:bg-muted"
                    >
                      <Camera className="size-5" aria-hidden="true" />
                    </button>
                    {editing && !editing.barcode && (
                      <Button loading={generating} onClick={() => void handleGenerateBarcode()}>
                        Generate
                      </Button>
                    )}
                  </div>
                )}
              </Field>

              {collision && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-low bg-low-soft p-2.5 text-sm text-low" role="alert">
                  <span>Already used by <strong>{collision.name}</strong>.</span>
                  <Button
                    onClick={() => {
                      onOpenProduct(collision);
                      setCollision(null);
                    }}
                  >
                    Open it
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="SKU" error={errors.sku}>
              {(a) => <input {...a} maxLength={40} value={sku} onChange={(e) => setSku(e.target.value)} className="control font-mono" />}
            </Field>
            <Field label="Category">
              {(a) => (
                <select {...a} value={category} onChange={(e) => setCategory(e.target.value)} className="control">
                  <option value="">Uncategorised</option>
                  {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </Field>
            <Field label="Unit" required error={errors.unit}>
              {(a) => (
                <select {...a} value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className="control">
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              )}
            </Field>
            <Field label="Selling price" required error={errors.sellingPrice}>
              {(a) => <MoneyInput {...a} value={sellingPrice} onCommit={setSellingPrice} onDraft={setSellingPrice} />}
            </Field>
            <Field label="MRP" error={errors.mrp}>
              {(a) => <MoneyInput {...a} value={mrp} onCommit={setMrp} onDraft={setMrp} />}
            </Field>
            {(!editing || editing.costPrice !== undefined) && (
              <Field label="Cost price">
                {(a) => <MoneyInput {...a} value={costPrice} onCommit={(v) => setCostPrice(v ?? 0)} onDraft={(v) => setCostPrice(v ?? 0)} />}
              </Field>
            )}
            <Field label="HSN code" error={errors.hsnCode}>
              {(a) => (
                <input
                  {...a}
                  inputMode="numeric"
                  maxLength={8}
                  value={hsnCode}
                  onChange={(e) => setHsnCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="control num font-mono"
                />
              )}
            </Field>
            {editing ? (
              <Field label="Current stock" hint="Change from the grid or stock count.">
                {(a) => (
                  <input
                    {...a}
                    readOnly
                    disabled
                    value={`${editing.stockQty} ${editing.unit}`}
                    className="control num"
                  />
                )}
              </Field>
            ) : (
              <Field label="Opening stock">
                {(a) => <QtyInput {...a} value={stockQty} allowFraction={allowFraction} onCommit={setStockQty} onDraft={setStockQty} />}
              </Field>
            )}
            <Field label="Low-stock alert at">
              {(a) => (
                <QtyInput
                  {...a}
                  value={lowStockThreshold}
                  allowFraction={allowFraction}
                  onCommit={setLowStockThreshold}
                  onDraft={setLowStockThreshold}
                />
              )}
            </Field>
          </div>

          <div className="space-y-2 rounded-control bg-canvas p-3">
            <p className="text-sm font-semibold text-ink">GST rate (%)</p>
            <div className="flex flex-wrap items-center gap-2">
              {TAX_PRESETS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setTaxRate(rate)}
                  className={`num min-h-11 rounded-control border px-3 text-sm font-semibold ${
                    taxRate === rate
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border-strong bg-surface text-ink hover:bg-muted'
                  }`}
                >
                  {rate}%
                </button>
              ))}
              <label className="ml-auto flex min-h-11 items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} />
                <span>Price includes tax</span>
              </label>
            </div>
          </div>

          {config.productAttributes.length > 0 && (
            <section className="space-y-3 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-muted-ink">From shop settings</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {config.productAttributes.map((def) => (
                  <AttributeField
                    key={def.key}
                    definition={def}
                    value={attributesJson[def.key]}
                    error={errors[`attributesJson.${def.key}`]}
                    onChange={(nextVal: AttributeValue | undefined) => {
                      setAttributesJson((prev) => {
                        const next = { ...prev };
                        if (nextVal === undefined) delete next[def.key];
                        else next[def.key] = nextVal;
                        return next;
                      });
                    }}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </Dialog>

      {/* ScannerPortal sits BESIDE Dialog so Esc closes only the scanner */}
      <ScannerPortal open={scannerOpen}>
        <CameraBarcodeScannerModal
          open={scannerOpen}
          onClose={() => {
            setScannerOpen(false);
            requestAnimationFrame(() => barcodeInputRef.current?.focus());
          }}
          onScan={(code) => {
            applyScannedBarcode(code);
            setScannerOpen(false);
            requestAnimationFrame(() => barcodeInputRef.current?.focus());
          }}
        />
      </ScannerPortal>

      <ConfirmDialog
        open={deleteConfirm}
        title="Remove product?"
        body={<p>Remove <strong>{editing?.name}</strong> from your active catalog? Past bills and stock history are kept.</p>}
        confirmLabel="Remove"
        tone="danger"
        busy={deleting}
        onCancel={() => setDeleteConfirm(false)}
        onConfirm={() => void handleDeactivate()}
      />
    </>
  );
}
