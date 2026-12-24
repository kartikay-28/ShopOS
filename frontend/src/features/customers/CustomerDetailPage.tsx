import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, MessageCircle, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useStore } from 'zustand';
import { customerApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DataTable, type Column } from '@/components/DataTable';
import { Dialog } from '@/components/Dialog';
import { EmptyState } from '@/components/EmptyState';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { toast } from '@/components/Toast';
import { sessionStore } from '@/features/session/sessionStore';
import { formatIstDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import { buildUdhaarReminderText, openWhatsApp } from '@/lib/whatsapp';
import type { LedgerEntryResponse } from '@/types/api';
import { AdjustmentDialog } from './AdjustmentDialog';
import { PaymentDialog } from './PaymentDialog';

export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const session = useStore(sessionStore, (s) => s.session);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [page, setPage] = useState(0);
  const [payOpen, setPayOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [creditLimit, setCreditLimit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const canManage = Boolean(session && session.user.role !== 'CASHIER');

  const customerQuery = useQuery({
    queryKey: ['customers', 'detail', id],
    queryFn: () => customerApi.get(id),
    enabled: Boolean(id),
  });

  const ledgerQuery = useQuery({
    queryKey: ['customers', 'ledger', id, page],
    queryFn: () => customerApi.ledger(id, { page, size: 50 }),
    enabled: Boolean(id),
  });

  if (customerQuery.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="h-24 animate-pulse rounded-panel bg-muted" />
        <div className="h-48 animate-pulse rounded-panel bg-muted" />
      </div>
    );
  }

  if (customerQuery.isError || !customerQuery.data) {
    return (
      <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
        <p className="font-semibold text-expired">{messageFor(customerQuery.error)}</p>
        <Button onClick={() => void customerQuery.refetch()}>Retry</Button>
      </div>
    );
  }

  const customer = customerQuery.data;
  const shopName = session?.shop.name ?? 'ShopOS';
  const ledgerEmpty = (ledgerQuery.data?.totalElements ?? 0) === 0;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['customers', 'detail', id] });
    void queryClient.invalidateQueries({ queryKey: ['customers', 'ledger', id] });
    void queryClient.invalidateQueries({ queryKey: ['customers', 'list'] });
  };

  const openEdit = () => {
    setName(customer.name);
    setPhone(customer.phone ?? '');
    setGstin(customer.gstin ?? '');
    setAddressLine(customer.addressLine ?? '');
    setCreditLimit(customer.creditLimit);
    setEditError(null);
    setEditOpen(true);
  };

  const handleEdit = async () => {
    if (!name.trim()) return setEditError('Enter customer name.');
    setBusy(true);
    setEditError(null);
    try {
      await customerApi.update(customer.id, {
        name: name.trim(),
        phone: phone.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        addressLine: addressLine.trim() || null,
        creditLimit,
      });
      refresh();
      toast.success('Customer updated');
      setEditOpen(false);
    } catch (err) {
      setEditError(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await customerApi.remove(customer.id);
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      toast.success('Customer removed');
      navigate('/customers', { replace: true });
    } catch (err) {
      toast.error(messageFor(err));
      setDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<LedgerEntryResponse>[] = [
    { key: 'date', header: 'Date', render: (e) => formatIstDateTime(e.createdAt) },
    { key: 'type', header: 'Type', render: (e) => e.entryType.replace(/_/g, ' ') },
    { key: 'ref', header: 'Reference', render: (e) => <span className="font-mono text-sm">{e.referenceNumber ?? '—'}</span> },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (e) => (
        <span className={`font-semibold ${e.amount > 0 ? 'text-udhaar' : 'text-paid'}`}>
          {e.amount > 0 ? '+' : '−'}
          {formatINR(Math.abs(e.amount))}
        </span>
      ),
    },
    { key: 'balance', header: 'Balance', align: 'right', render: (e) => formatINR(e.balanceAfter) },
    { key: 'note', header: 'Note', render: (e) => e.note ?? '—' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/customers"
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Customers</span>
        </Link>
        <h2 className="text-xl font-bold text-ink">{customer.name}</h2>
        {customer.phone && <span className="num text-sm text-muted-ink">{customer.phone}</span>}
      </div>

      <div className="overflow-hidden rounded-panel border border-border bg-surface">
        <div className="tally">
          <div>
            <p className="text-sm text-on-tally/80">Owes</p>
            {customer.creditLimit !== null && (
              <p className="num text-xs text-tally-accent">Limit {formatINR(customer.creditLimit)}</p>
            )}
          </div>
          <span className="tally-amount">{formatINR(customer.udhaarBalance)}</span>
        </div>

        <div className="flex flex-wrap gap-2 p-3 sm:p-4">
          <Button
            variant="primary"
            disabled={customer.udhaarBalance <= 0}
            onClick={() => setPayOpen(true)}
          >
            Collect payment
          </Button>
          <Button
            icon={<MessageCircle className="size-4" aria-hidden="true" />}
            disabled={customer.udhaarBalance <= 0}
            onClick={() =>
              openWhatsApp(customer.phone, buildUdhaarReminderText(shopName, customer.udhaarBalance))
            }
          >
            Remind
          </Button>
          {canManage && (
            <>
              <Button onClick={() => setAdjustOpen(true)}>Adjust</Button>
              <Button icon={<Pencil className="size-4" aria-hidden="true" />} onClick={openEdit}>
                Edit
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 className="size-4" aria-hidden="true" />}
                onClick={() => setDeleteOpen(true)}
              >
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      <DataTable
        caption="Udhaar ledger"
        columns={columns}
        rows={ledgerQuery.data?.content ?? []}
        rowKey={(e) => e.id}
        loading={ledgerQuery.isLoading}
        empty={<EmptyState icon={<BookOpen className="size-8" aria-hidden="true" />} title="No ledger entries yet" />}
        page={
          ledgerQuery.data
            ? { page: ledgerQuery.data.page, totalPages: ledgerQuery.data.totalPages, onPage: setPage }
            : undefined
        }
        renderCard={(e) => (
          <div className="panel space-y-1 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-ink">{e.entryType.replace(/_/g, ' ')}</strong>
              <span className={`num font-bold ${e.amount > 0 ? 'text-udhaar' : 'text-paid'}`}>
                {e.amount > 0 ? '+' : '−'}
                {formatINR(Math.abs(e.amount))}
              </span>
            </div>
            <p className="num text-muted-ink">
              Balance {formatINR(e.balanceAfter)} · {formatIstDateTime(e.createdAt)}
            </p>
            {(e.referenceNumber || e.note) && (
              <p className="text-muted-ink">
                {e.referenceNumber ? `${e.referenceNumber} ` : ''}
                {e.note ?? ''}
              </p>
            )}
          </div>
        )}
      />

      <PaymentDialog
        open={payOpen}
        customer={customer}
        onClose={() => setPayOpen(false)}
        onCompleted={() => {
          setPayOpen(false);
          refresh();
        }}
      />

      {canManage && (
        <>
          <AdjustmentDialog
            open={adjustOpen}
            customer={customer}
            ledgerEmpty={ledgerEmpty}
            onClose={() => setAdjustOpen(false)}
            onCompleted={() => {
              setAdjustOpen(false);
              refresh();
            }}
          />

          <Dialog
            open={editOpen}
            title="Edit customer"
            onClose={() => setEditOpen(false)}
            size="sm"
            dismissible={!busy}
            footer={
              <>
                <Button disabled={busy} onClick={() => setEditOpen(false)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => void handleEdit()}>Save</Button>
              </>
            }
          >
            <div className="space-y-4">
              <Field label="Name" required>
                {(a) => <input {...a} data-autofocus="" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="control" />}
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
                {(a) => <input {...a} maxLength={250} value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="control" />}
              </Field>
              <Field label="Credit limit (optional)">
                {(a) => <MoneyInput {...a} value={creditLimit} onCommit={setCreditLimit} onDraft={setCreditLimit} />}
              </Field>
              {editError && <p className="text-sm font-semibold text-danger" role="alert">{editError}</p>}
            </div>
          </Dialog>

          <ConfirmDialog
            open={deleteOpen}
            title="Delete customer?"
            body={<p>Remove <strong>{customer.name}</strong>? Customers with an outstanding udhaar balance cannot be deleted.</p>}
            confirmLabel="Delete"
            tone="danger"
            busy={busy}
            onCancel={() => setDeleteOpen(false)}
            onConfirm={() => void handleDelete()}
          />
        </>
      )}
    </div>
  );
}
