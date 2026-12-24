import { useEffect, useState } from 'react';
import { customerApi } from '@/api/endpoints';
import { ApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { toast } from '@/components/Toast';
import { formatINR } from '@/lib/format';
import type { CustomerResponse, UdhaarPaymentRequest } from '@/types/api';

type PayMode = UdhaarPaymentRequest['paymentMode'];

export function PaymentDialog({
  open,
  customer,
  onClose,
  onCompleted,
}: {
  open: boolean;
  customer: CustomerResponse;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [amount, setAmount] = useState<number | null>(null);
  const [mode, setMode] = useState<PayMode>('CASH');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<UdhaarPaymentRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount(customer.udhaarBalance);
    setMode('CASH');
    setNote('');
    setError(null);
    setPending(null);
  }, [open, customer.udhaarBalance]);

  const frozen = pending !== null;

  const send = async (req: UdhaarPaymentRequest) => {
    setBusy(true);
    setError(null);
    setPending(req);
    try {
      await customerApi.pay(customer.id, req);
      toast.success('Payment saved');
      setPending(null);
      onCompleted();
    } catch (err) {
      if (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500)) {
        setError("We couldn't confirm this payment was saved. Click below to safely check and finish.");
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
    if (amount === null || amount <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (Math.round(amount * 100) > Math.round(customer.udhaarBalance * 100)) {
      setError('Payment cannot exceed the udhaar balance.');
      return;
    }
    void send({
      idempotencyKey: crypto.randomUUID(),
      amount,
      paymentMode: mode,
      note: note.trim() || null,
    });
  };

  return (
    <Dialog
      open={open}
      title="Collect payment"
      onClose={onClose}
      size="sm"
      dismissible={!busy && !frozen}
      footer={
        <>
          {!frozen && <Button disabled={busy} onClick={onClose}>Cancel</Button>}
          <Button variant="primary" loading={busy} onClick={handleSave}>
            {frozen ? 'Check and finish this payment' : 'Save payment'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-control bg-udhaar-soft px-3 py-2 text-sm font-semibold text-udhaar">
          Owes <span className="num">{formatINR(customer.udhaarBalance)}</span>
        </p>

        <Field label="Amount">
          {(a) => (
            <div className="flex gap-2">
              <div className="flex-1">
                <MoneyInput
                  {...a}
                  autoFocus
                  disabled={frozen || busy}
                  value={amount}
                  onCommit={setAmount}
                  onDraft={setAmount}
                />
              </div>
              <Button disabled={frozen || busy} onClick={() => setAmount(customer.udhaarBalance)}>
                Full
              </Button>
            </div>
          )}
        </Field>

        <fieldset className="space-y-2" disabled={frozen || busy}>
          <legend className="text-sm font-semibold text-ink">Mode</legend>
          <div className="flex flex-wrap gap-4">
            {(['CASH', 'UPI', 'CARD'] as const).map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="udhaar-pay-mode" checked={mode === m} onChange={() => setMode(m)} />
                <span>{m}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Note (optional)">
          {(a) => (
            <input
              {...a}
              disabled={frozen || busy}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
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
