import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import type { CartLine } from '@/features/cart/cartStore';
import { beepError, beepSuccess } from '@/features/scan/audio';
import type { ProductResponse } from '@/types/api';

export interface SerialDialogProps {
  line: CartLine | null;
  product: ProductResponse | null;
  soldSerials: ReadonlySet<string>;
  onClose: () => void;
  onSave: (productId: string, serialNumbers: string[]) => void;
}

export function SerialDialog({ line, product, soldSerials, onClose, onSave }: SerialDialogProps) {
  const [values, setValues] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!line) return;
    const needed = Math.max(1, Math.round(line.quantity));
    const initial = Array.from({ length: needed }, (_, i) => line.serialNumbers[i] ?? '');
    setValues(initial);
    setError(null);
  }, [line]);

  const handleScan = (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) {
      beepError();
      return;
    }
    if (trimmed.length > 40) {
      beepError();
      setError('Serial number must be at most 40 characters.');
      return;
    }
    setValues((prev) => {
      if (prev.some((v) => v.trim().toLowerCase() === trimmed.toLowerCase())) {
        beepError();
        toast.error(`Duplicate serial: ${trimmed}`);
        return prev;
      }
      const emptyIdx = prev.findIndex((v) => v.trim() === '');
      if (emptyIdx === -1) {
        beepError();
        toast.info('All serial slots are filled.');
        return prev;
      }
      const next = [...prev];
      next[emptyIdx] = trimmed;
      beepSuccess();
      setError(null);
      return next;
    });
  };

  const handleDone = () => {
    if (!line) return;
    const cleaned = values.map((v) => v.trim());
    if (cleaned.some((v) => v === '')) {
      setError('Enter all required serial / IMEI numbers.');
      return;
    }
    if (cleaned.some((v) => v.length > 40)) {
      setError('Each serial number must be at most 40 characters.');
      return;
    }
    const lowerSet = new Set(cleaned.map((v) => v.toLowerCase()));
    if (lowerSet.size !== cleaned.length) {
      setError('Duplicate serial numbers are not allowed.');
      return;
    }
    if (cleaned.some((v) => soldSerials.has(v))) {
      setError('Replace any serial number already sold before continuing.');
      return;
    }
    onSave(line.productId, cleaned);
    onClose();
  };

  return (
    <Dialog
      open={Boolean(line && product)}
      title={`Serial / IMEI: ${product?.name ?? ''}`}
      onClose={onClose}
      size="sm"
      onScan={handleScan}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={handleDone}>Done</Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted-ink">Scan or type each serial / IMEI number (max 40 characters).</p>
        {values.map((val, i) => {
          const alreadySold = val.trim() !== '' && soldSerials.has(val.trim());
          return (
            <Field
              key={i}
              label={`Serial ${i + 1}`}
              error={alreadySold ? 'Already sold on another invoice.' : undefined}
            >
              {(a) => (
                <input
                  {...a}
                  data-autofocus={i === 0 ? '' : undefined}
                  data-scan-capture=""
                  maxLength={40}
                  value={val}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setValues((prev) => prev.map((x, idx) => (idx === i ? nextVal : x)));
                    setError(null);
                  }}
                  className="control font-mono"
                />
              )}
            </Field>
          );
        })}
        {error && (
          <p className="text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
