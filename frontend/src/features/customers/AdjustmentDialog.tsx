import { useEffect, useState } from 'react';
import { customerApi } from '@/api/endpoints';
import { ApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import type { CustomerResponse, LedgerAdjustmentRequest } from '@/types/api';

type EntryType = LedgerAdjustmentRequest['entryType'];

export function AdjustmentDialog({
  open,
  customer,
  ledgerEmpty,
  onClose,
  onCompleted,
}: {
  open: boolean;
  customer: CustomerResponse;
  ledgerEmpty: boolean;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [entryType, setEntryType] = useState<EntryType>(ledgerEmpty ? 'OPENING_BALANCE' : 'ADJUSTMENT');
  const [amountDraft, setAmountDraft] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<LedgerAdjustmentRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    setEntryType(ledgerEmpty ? 'OPENING_BALANCE' : 'ADJUSTMENT');
    setAmountDraft('');
    setNote('');
    setError(null);
    setPending(null);
  }, [open, ledgerEmpty]);

  const frozen = pending !== null;

  const send = async (req: LedgerAdjustmentRequest) => {
    setBusy(true);
    setError(null);
    setPending(req);
    try {
      await customerApi.adjust(customer.id, req);
      toast.success('Adjustment saved');
      setPending(null);
      onCompleted();
    } catch (err) {
      if (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500)) {
        setError("We couldn't confirm this adjustment was saved. Click below to safely check and finish.");
      } else {
        setPending(null);
        setError(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () => {
    if (pending) {
      void send(pending);
      return;
    }
    const n = Number(amountDraft);
    if (!amountDraft.trim() || !Number.isFinite(n) || n === 0) {
      setError('Enter a non-zero amount.');
      return;
    }
    if (entryType === 'OPENING_BALANCE' && n < 0) {
      setError('Opening balance must be positive.');
      return;
    }
    if (!note.trim()) {
      setError('Enter a note explaining this adjustment.');
      return;
    }
    void send({
      idempotencyKey: crypto.randomUUID(),
      entryType,
      amount: n,
      note: note.trim(),
    });
  };

  return (
    <Dialog
      open={open}
      title="Adjust udhaar balance"
      onClose={onClose}
      size="sm"
      dismissible={!busy && !frozen}
      footer={
        <>
          {!frozen && <Button disabled={busy} onClick={onClose}>Cancel</Button>}
          <Button variant="primary" loading={busy} onClick={handleSave}>
            {frozen ? 'Check and finish' : 'Save adjustment'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-2" disabled={frozen || busy}>
          <legend className="text-sm font-semibold text-ink">Entry type</legend>
          <div className="flex flex-wrap gap-4">
            {ledgerEmpty && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="adj-type"
                  checked={entryType === 'OPENING_BALANCE'}
                  onChange={() => setEntryType('OPENING_BALANCE')}
                />
                <span>Opening balance</span>
              </label>
            )}
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="adj-type"
                checked={entryType === 'ADJUSTMENT'}
                onChange={() => setEntryType('ADJUSTMENT')}
              />
              <span>Adjustment</span>
            </label>
          </div>
        </fieldset>

        <Field
          label="Amount (₹)"
          required
          hint="Use a positive number to increase udhaar, negative to reduce."
        >
          {(a) => (
            <input
              {...a}
              data-autofocus=""
              type="text"
              inputMode="decimal"
              data-scan-capture=""
              disabled={frozen || busy}
              value={amountDraft}
              onChange={(e) => {
                if (/^-?\d*(\.\d{0,2})?$/.test(e.target.value)) setAmountDraft(e.target.value);
              }}
              className="control num text-right"
            />
          )}
        </Field>

        <Field label="Note" required>
          {(a) => (
            <input
              {...a}
              disabled={frozen || busy}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="From paper khata, rounding correction…"
              className="control"
            />
          )}
        </Field>

        {error && (
          <p className="text-sm font-semibold text-danger" role="alert">{error}</p>
        )}
      </div>
    </Dialog>
  );
}
