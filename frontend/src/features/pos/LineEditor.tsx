import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { QtyInput } from '@/components/QtyInput';
import type { CartLine } from '@/features/cart/cartStore';
import type { ProductResponse } from '@/types/api';
import { FRACTIONAL_UNITS } from '@/types/enums';
import { needsSerials } from './CartTable';

export interface LineEditorProps {
  line: CartLine | null;
  product: ProductResponse | undefined;
  allowFractionalQty: boolean;
  trackSerialNumbers: boolean;
  onClose: () => void;
  onApply: (productId: string, quantity: number, lineDiscountAmount: number) => void;
  onRemove: (productId: string) => void;
}

export function LineEditor({
  line,
  product,
  allowFractionalQty,
  trackSerialNumbers,
  onClose,
  onApply,
  onRemove,
}: LineEditorProps) {
  const [qty, setQty] = useState<number | null>(1);
  const [discount, setDiscount] = useState<number | null>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!line) return;
    setQty(line.quantity);
    setDiscount(line.lineDiscountAmount);
    setError(null);
  }, [line]);

  const serialRequired = needsSerials(product, trackSerialNumbers);
  const allowFraction = Boolean(
    !serialRequired && allowFractionalQty && product && FRACTIONAL_UNITS.has(product.unit),
  );

  const handleApply = () => {
    if (!line) return;
    if (qty === null || qty <= 0) {
      setError('Quantity must be greater than zero.');
      return;
    }
    if (serialRequired && !Number.isInteger(qty)) {
      setError('Serial-tracked items require a whole-number quantity.');
      return;
    }
    const disc = discount ?? 0;
    if (disc < 0) {
      setError('Discount cannot be negative.');
      return;
    }
    if (product && disc > product.sellingPrice * qty + 0.001) {
      setError('Line discount exceeds the line amount.');
      return;
    }
    onApply(line.productId, qty, disc);
    onClose();
  };

  return (
    <Dialog
      open={Boolean(line)}
      title={product?.name ?? line?.nameSnapshot ?? 'Edit item'}
      onClose={onClose}
      size="sm"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button
            variant="danger"
            onClick={() => {
              if (line) onRemove(line.productId);
              onClose();
            }}
          >
            Remove
          </Button>
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={handleApply}>Apply</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label={`Quantity${product ? ` (${product.unit})` : ''}`}>
          {(a) => (
            <QtyInput
              {...a}
              autoFocus
              value={qty}
              allowFraction={allowFraction}
              onCommit={setQty}
              onDraft={setQty}
            />
          )}
        </Field>
        <Field label="Line discount">
          {(a) => (
            <MoneyInput
              {...a}
              value={discount}
              onCommit={setDiscount}
              onDraft={setDiscount}
            />
          )}
        </Field>
        {error && (
          <p className="text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
