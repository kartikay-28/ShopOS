import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { customerApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { DataTable, StatusBadge, type Column } from '@/components/DataTable';
import { Dialog } from '@/components/Dialog';
import { EmptyState } from '@/components/EmptyState';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { toast } from '@/components/Toast';
import { sessionStore } from '@/features/session/sessionStore';
import { formatINR } from '@/lib/format';
import type { CustomerResponse } from '@/types/api';

export function CustomerListPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [addOpen, setAddOpen] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [creditLimit, setCreditLimit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSetCreditLimit = Boolean(session && session.user.role !== 'CASHIER');

  const listQuery = useQuery({
    queryKey: ['customers', 'list', q, page],
    queryFn: () => customerApi.list({ q: q.trim() || undefined, page, size: 25 }),
  });

  const handleCreate = async () => {
    if (!name.trim()) return setError('Enter customer name.');
    if (phone.trim() && !/^[6-9]\d{9}$/.test(phone.trim())) {
      return setError('Enter a valid 10-digit mobile number.');
    }
    setBusy(true);
    setError(null);
    try {
      const created = await customerApi.create({
        name: name.trim(),
        phone: phone.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        addressLine: addressLine.trim() || null,
        creditLimit: canSetCreditLimit ? creditLimit : null,
      });
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      toast.success(`Added ${created.name}`);
      setAddOpen(false);
      navigate(`/customers/${created.id}`);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<CustomerResponse>[] = [
    { key: 'name', header: 'Name', render: (c) => <span className="font-semibold text-ink">{c.name}</span> },
    { key: 'phone', header: 'Phone', render: (c) => <span className="num">{c.phone ?? '—'}</span> },
    {
      key: 'limit',
      header: 'Credit limit',
      align: 'right',
      render: (c) => (c.creditLimit === null ? 'No limit' : formatINR(c.creditLimit)),
    },
    {
      key: 'balance',
      header: 'Udhaar balance',
      align: 'right',
      render: (c) =>
        c.udhaarBalance > 0 ? (
          <StatusBadge tone="udhaar" label={`Udhaar ${formatINR(c.udhaarBalance)}`} />
        ) : (
          <StatusBadge tone="paid" label="Clear ₹0.00" />
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <input
          type="search"
          aria-label="Search customers"
          placeholder="Search name or phone…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          className="control sm:max-w-sm"
        />
        <Button
          variant="primary"
          icon={<UserPlus className="size-4" aria-hidden="true" />}
          onClick={() => {
            setName('');
            setPhone('');
            setGstin('');
            setAddressLine('');
            setCreditLimit(null);
            setError(null);
            setAddOpen(true);
          }}
        >
          Add customer
        </Button>
      </div>

      {listQuery.isError ? (
        <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{messageFor(listQuery.error)}</p>
          <Button onClick={() => void listQuery.refetch()}>Retry</Button>
        </div>
      ) : (
        <DataTable
          caption="Customers"
          columns={columns}
          rows={listQuery.data?.content ?? []}
          rowKey={(c) => c.id}
          loading={listQuery.isLoading}
          onRowActivate={(c) => navigate(`/customers/${c.id}`)}
          page={
            listQuery.data
              ? { page: listQuery.data.page, totalPages: listQuery.data.totalPages, onPage: setPage }
              : undefined
          }
          empty={
            <EmptyState
              icon={<Users className="size-8" aria-hidden="true" />}
              title="No customers yet"
              action={<Button variant="primary" onClick={() => setAddOpen(true)}>Add customer</Button>}
            />
          }
          renderCard={(c) => (
            <button
              type="button"
              onClick={() => navigate(`/customers/${c.id}`)}
              className="panel flex w-full items-center justify-between gap-3 p-3 text-left hover:border-primary"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{c.name}</p>
                <p className="num text-sm text-muted-ink">{c.phone ?? 'No phone'}</p>
              </div>
              {c.udhaarBalance > 0 ? (
                <StatusBadge tone="udhaar" label={formatINR(c.udhaarBalance)} />
              ) : (
                <StatusBadge tone="paid" label="₹0" />
              )}
            </button>
          )}
        />
      )}

      <Dialog
        open={addOpen}
        title="Add customer"
        onClose={() => setAddOpen(false)}
        size="sm"
        dismissible={!busy}
        footer={
          <>
            <Button disabled={busy} onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => void handleCreate()}>
              Add customer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>
            {(a) => <input {...a} data-autofocus="" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="control" />}
          </Field>
          <Field label="Phone">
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
          <Field label="GSTIN (optional)">
            {(a) => <input {...a} maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="control font-mono uppercase" />}
          </Field>
          <Field label="Address (optional)">
            {(a) => <input {...a} value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="control" />}
          </Field>
          {canSetCreditLimit && (
            <Field label="Credit limit (optional)" hint="Leave blank for no limit.">
              {(a) => <MoneyInput {...a} value={creditLimit} onCommit={setCreditLimit} onDraft={setCreditLimit} />}
            </Field>
          )}
          {error && (
            <p className="text-sm font-semibold text-danger" role="alert">{error}</p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
