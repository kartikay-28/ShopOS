import { useQuery } from '@tanstack/react-query';
import { Delete, UserRoundCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { staffApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { toast } from '@/components/Toast';
import { switchUser } from './sessionActions';
import { sessionStore } from './sessionStore';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function PinSwitchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const session = useStore(sessionStore, (s) => s.session);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockedUntilByUser, setLockedUntilByUser] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  const switchable = useQuery({
    queryKey: ['staff', 'switchable', session?.shop.id],
    queryFn: () => staffApi.switchable(),
    enabled: open && Boolean(session),
  });

  useEffect(() => {
    if (!open) return;
    setPin('');
    setError(null);
    setNow(Date.now());
    setSelectedUserId('');
  }, [open]);

  useEffect(() => {
    if (!selectedUserId && switchable.data?.length) {
      const other = switchable.data.find((u) => u.id !== session?.user.id) ?? switchable.data[0];
      if (other) setSelectedUserId(other.id);
    }
  }, [switchable.data, selectedUserId, session?.user.id]);

  const activeLockedUntil = selectedUserId ? lockedUntilByUser[selectedUserId] : undefined;
  const remainingSeconds = activeLockedUntil ? Math.max(0, Math.ceil((activeLockedUntil - now) / 1000)) : 0;
  const isLocked = remainingSeconds > 0;

  useEffect(() => {
    if (!isLocked) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isLocked]);

  const submitPin = useCallback(async (candidatePin: string) => {
    if (!selectedUserId || candidatePin.length !== 4 || busy || isLocked) return;
    const targetUserId = selectedUserId;
    setBusy(true);
    setError(null);
    try {
      const auth = await switchUser({ userId: targetUserId, pin: candidatePin });
      toast.success(`Switched to ${auth.user.fullName}`);
      onClose();
    } catch (err) {
      setPin('');
      if (isApiError(err, 'INVALID_PIN')) {
        setError('Incorrect PIN.');
      } else if (isApiError(err, 'PIN_LOCKED')) {
        const until = err.problem.lockedUntil ? Date.parse(err.problem.lockedUntil) : Date.now() + 5 * 60_000;
        setLockedUntilByUser((prev) => ({ ...prev, [targetUserId]: until }));
        setNow(Date.now());
        setError('Too many wrong PINs. Try again after the countdown.');
      } else {
        setError(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  }, [selectedUserId, busy, isLocked, onClose]);

  const appendDigit = useCallback((d: string) => {
    if (busy || isLocked || pin.length >= 4) return;
    setError(null);
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      void submitPin(next);
    }
  }, [busy, isLocked, pin, submitPin]);

  const backspace = useCallback(() => {
    if (busy || isLocked) return;
    setPin((prev) => prev.slice(0, -1));
  }, [busy, isLocked]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        void submitPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, appendDigit, backspace, pin, submitPin]);

  return (
    <Dialog open={open} title="Switch user" onClose={onClose} size="sm" dismissible={!busy}>
      <div className="space-y-4">
        {switchable.isLoading ? (
          <div className="space-y-2">
            <div className="h-11 animate-pulse rounded-control bg-muted" />
            <div className="h-11 animate-pulse rounded-control bg-muted" />
          </div>
        ) : (
          <div className="space-y-2" role="radiogroup" aria-label="Choose staff member">
            {(switchable.data ?? []).map((u) => {
              const selected = u.id === selectedUserId;
              return (
                <button
                  key={u.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setSelectedUserId(u.id);
                    setPin('');
                    setError(null);
                  }}
                  className={`flex min-h-11 w-full items-center justify-between rounded-control border px-3 text-left ${
                    selected
                      ? 'border-primary bg-primary-soft font-semibold text-primary'
                      : 'border-border-strong bg-surface text-ink hover:bg-muted'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <UserRoundCheck className="size-4 shrink-0" aria-hidden="true" />
                    <span>{u.fullName}</span>
                  </span>
                  <span className="text-sm text-muted-ink">{u.role}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-center gap-4 py-1" aria-label={`PIN entered: ${pin.length} of 4 digits`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`size-4 rounded-full border-2 ${
                i < pin.length ? 'border-primary bg-primary' : 'border-border-strong bg-surface'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="text-center text-sm font-semibold text-danger" role="alert">
            {error}
            {isLocked && ` (${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')})`}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {DIGITS.map((d) => (
            <button
              key={d}
              type="button"
              disabled={busy || isLocked}
              onClick={() => appendDigit(d)}
              className="num min-h-14 rounded-control border border-border-strong bg-surface text-xl font-bold text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            aria-label="Backspace"
            disabled={busy || isLocked || pin.length === 0}
            onClick={backspace}
            className="flex min-h-14 items-center justify-center rounded-control border border-border-strong bg-surface text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
          >
            <Delete className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={busy || isLocked}
            onClick={() => appendDigit('0')}
            className="num min-h-14 rounded-control border border-border-strong bg-surface text-xl font-bold text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
          >
            0
          </button>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={busy}
            disabled={isLocked || pin.length !== 4 || !selectedUserId}
            onClick={() => void submitPin(pin)}
          >
            Switch
          </Button>
        </div>

        {session?.shop.isDemo && (
          <p className="rounded-control bg-muted p-2 text-center text-sm text-muted-ink">
            Demo PINs: Owner <strong>1111</strong> · Manager <strong>2222</strong> · Cashier <strong>3333</strong>
          </p>
        )}
      </div>
    </Dialog>
  );
}
