import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, UserRound } from 'lucide-react';
import { useState } from 'react';
import { customerApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { toast } from '@/components/Toast';
import { formatINR } from '@/lib/format';
import type { CustomerResponse } from '@/types/api';

export interface CustomerPickerProps {
  open: boolean;
  canSetCreditLimit: boolean;
  onClose: () => void;
  onPick: (customer: CustomerResponse | null) => void;
}

export function CustomerPicker({ open, canSetCreditLimit, onClose, onPick }: CustomerPickerProps) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'pick' | 'create'>('pick');
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['customers', 'picker', query],
    queryFn: () => customerApi.list({ q: query.trim() || undefined, page: 0, size: 20 }),
    enabled: open && mode === 'pick',
  });

  const resetAndClose = () => {
    setMode('pick');
    setQuery('');
    setName('');
    setPhone('');
    setCreditLimit(null);
    setError(null);
    onClose();
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      setError('Enter customer name.');
      return;
    }
    if (phone.trim() && !/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await customerApi.create({
        name: name.trim(),
        phone: phone.trim() || null,
        gstin: null,
        addressLine: null,
        creditLimit: canSetCreditLimit ? creditLimit : null,
      });
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      toast.success(`Selected ${created.name}`);
      onPick(created);
      resetAndClose();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title={mode === 'pick' ? 'Select customer' : 'New customer'}
      onClose={resetAndClose}
      size="sm"
      dismissible={!busy}
      footer={
        mode === 'create' ? (
          <>
            <Button disabled={busy} onClick={() => setMode('pick')}>Back</Button>
            <Button variant="primary" loading={busy} onClick={() => void handleCreate()}>
              Create & select
            </Button>
          </>
        ) : (
          <Button onClick={resetAndClose}>Close</Button>
        )
      }
    >
      {mode === 'pick' ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              data-autofocus=""
              type="search"
              placeholder="Search name or mobile…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="control flex-1"
            />
            <Button icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={() => setMode('create')}>
              New
            </Button>
          </div>

          <button
            type="button"
            onClick={() => {
              onPick(null);
              resetAndClose();
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-control border border-border-strong bg-surface px-3 font-medium text-ink hover:bg-muted"
          >
            <UserRound className="size-4" aria-hidden="true" />
            <span>Walk-in customer</span>
          </button>

          {listQuery.isLoading ? (
            <div className="space-y-2">
              <div className="h-12 animate-pulse rounded-control bg-muted" />
              <div className="h-12 animate-pulse rounded-control bg-muted" />
            </div>
          ) : (
            <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-panel border border-border">
              {(listQuery.data?.content ?? []).length === 0 ? (
                <p className="p-3 text-sm text-muted-ink">No matching customers.</p>
              ) : (
                (listQuery.data?.content ?? []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onPick(c);
                      resetAndClose();
                    }}
                    className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-primary-soft/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{c.name}</p>
                      <p className="num text-xs text-muted-ink">{c.phone ?? 'No phone'}</p>
                    </div>
                    {c.udhaarBalance > 0 && (
                      <span className="num shrink-0 text-sm font-semibold text-udhaar">
                        {formatINR(c.udhaarBalance)}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Name" required>
            {(a) => <input {...a} data-autofocus="" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="control" />}
          </Field>
          <Field label="Mobile number (optional)">
            {(a) => (
              <input
                {...a}
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="control num"
              />
            )}
          </Field>
          {canSetCreditLimit && (
            <Field label="Credit limit (optional)" hint="Leave blank for no limit.">
              {(a) => <MoneyInput {...a} value={creditLimit} onCommit={setCreditLimit} onDraft={setCreditLimit} />}
            </Field>
          )}
          {error && (
            <p className="text-sm font-semibold text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
