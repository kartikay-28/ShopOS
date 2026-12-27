import { useState } from 'react';
import { useStore } from 'zustand';
import { authApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import { sessionStore, updateMe } from '@/features/session/sessionStore';

const DEMO_REASON = 'Not available in the demo shop';

export function MyPinDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const session = useStore(sessionStore, (s) => s.session);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isDemo = Boolean(session?.shop.isDemo);

  const handleSave = async () => {
    if (isDemo) return;
    if (!/^\d{4}$/.test(pin)) {
      setError('PIN must be exactly 4 digits.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.updateOwnPin({ pin });
      if (session) {
        updateMe({ user: { ...session.user, hasPin: true }, shop: session.shop });
      }
      toast.success('PIN updated');
      setPin('');
      onClose();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title="My PIN"
      onClose={onClose}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            disabledReason={isDemo ? DEMO_REASON : undefined}
            onClick={() => void handleSave()}
          >
            Save PIN
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted-ink">
          Used when switching users on a shared device.
        </p>
        <Field label="New 4-digit PIN" required error={error ?? undefined}>
          {(a) => (
            <input
              {...a}
              data-autofocus=""
              type="password"
              inputMode="numeric"
              maxLength={4}
              disabled={isDemo}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                setError(null);
              }}
              className="control num"
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
