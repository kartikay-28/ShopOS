import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { productApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { QtyInput } from '@/components/QtyInput';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import type { ProductResponse, ShopDefaults } from '@/types/api';
import { FRACTIONAL_UNITS, type Unit } from '@/types/enums';

const UNITS: Unit[] = ['NOS', 'KGS', 'GMS', 'LTR', 'MLT', 'MTR', 'PAC', 'BOX', 'DOZ', 'PRS'];
const TAX_PRESETS = [0, 3, 5, 18, 40] as const;

export interface QuickCreateDialogProps {
  barcode: string | null;
  defaults: ShopDefaults;
  allowFractionalQty: boolean;
  onClose: () => void;
  onCreated: (product: ProductResponse) => void;
}

export function QuickCreateDialog({
  barcode,
  defaults,
  allowFractionalQty,
  onClose,
  onCreated,
}: QuickCreateDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [sellingPrice, setSellingPrice] = useState<number | null>(null);
  const [stockQty, setStockQty] = useState<number | null>(1);
  const [unit, setUnit] = useState<Unit>(defaults.unit);
  const [taxRate, setTaxRate] = useState<number>(defaults.taxRate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!barcode) return;
    setName('');
    setSellingPrice(null);
    setStockQty(1);
    setUnit(defaults.unit);
    setTaxRate(defaults.taxRate);
    setError(null);
  }, [barcode, defaults.unit, defaults.taxRate]);

  const handleSubmit = async () => {
    if (!barcode) return;
    if (!name.trim()) {
      setError('Enter a product name.');
      return;
    }
    if (sellingPrice === null || sellingPrice < 0) {
      setError('Enter a valid selling price.');
      return;
    }
    if (stockQty === null || stockQty < 1) {
      setError('Opening stock must be at least 1.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await productApi.quickCreate({
        name: name.trim(),
        barcode,
        unit,
        sellingPrice,
        taxRate,
        stockQty,
      });
      await refreshCatalog(queryClient);
      toast.success(`Added ${created.name}`);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(barcode)}
      title="New item"
      onClose={onClose}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void handleSubmit()}>
            Create and add
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-control bg-muted px-3 py-2 font-mono text-sm text-ink">
          Barcode: <strong>{barcode}</strong>
        </p>

        <Field label="Name" required>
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

        <Field label="Selling price" required>
          {(a) => <MoneyInput {...a} value={sellingPrice} onCommit={setSellingPrice} onDraft={setSellingPrice} />}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Opening stock" required>
            {(a) => (
              <QtyInput
                {...a}
                value={stockQty}
                allowFraction={allowFractionalQty && FRACTIONAL_UNITS.has(unit)}
                onCommit={setStockQty}
                onDraft={setStockQty}
              />
            )}
          </Field>
          <Field label="Unit" required>
            {(a) => (
              <select {...a} value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className="control">
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            )}
          </Field>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-semibold text-ink">Tax rate (%)</p>
          <div className="flex flex-wrap gap-2">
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
          </div>
        </div>

        {error && (
          <p className="text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
