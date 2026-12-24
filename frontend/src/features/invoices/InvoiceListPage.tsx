import { useQuery } from '@tanstack/react-query';
import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { invoiceApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { DataTable, StatusBadge, type Column } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { formatIstDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import type { InvoiceSummaryResponse } from '@/types/api';

function InvoiceBadges({ row }: { row: InvoiceSummaryResponse }) {
  return (
    <div className="flex flex-wrap gap-1">
      {row.creditAmount > 0 ? (
        <StatusBadge tone="udhaar" label={`Udhaar ${formatINR(row.creditAmount)}`} />
      ) : (
        <StatusBadge tone="paid" />
      )}
      {row.status === 'RETURNED' && <StatusBadge tone="returned" />}
      {row.status === 'PARTIALLY_RETURNED' && <StatusBadge tone="partReturned" />}
    </div>
  );
}

export function InvoiceListPage() {
  const navigate = useNavigate();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);

  const listQuery = useQuery({
    queryKey: ['invoices', 'list', from, to, q, page],
    queryFn: () =>
      invoiceApi.list({
        from: from || undefined,
        to: to || undefined,
        q: q.trim() || undefined,
        page,
        size: 25,
      }),
  });

  const columns: Column<InvoiceSummaryResponse>[] = [
    {
      key: 'number',
      header: 'Bill no.',
      render: (r) => <span className="font-mono font-semibold text-ink">{r.invoiceNumber}</span>,
    },
    { key: 'time', header: 'Date & time', render: (r) => formatIstDateTime(r.createdAt) },
    { key: 'customer', header: 'Customer', render: (r) => r.customerNameSnapshot ?? 'Walk-in' },
    { key: 'total', header: 'Total', align: 'right', render: (r) => <strong>{formatINR(r.grandTotal)}</strong> },
    { key: 'pay', header: 'Payment', render: (r) => r.paymentMode },
    { key: 'status', header: 'Status', render: (r) => <InvoiceBadges row={r} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-col gap-2 p-3 sm:p-4 lg:flex-row lg:items-center">
        <input
          type="search"
          aria-label="Search bills"
          placeholder="Bill no., customer name or phone…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          className="control lg:max-w-sm"
        />
        <div className="flex flex-wrap gap-2">
          <input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(0);
            }}
            className="control w-40"
          />
          <input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(0);
            }}
            className="control w-40"
          />
        </div>
      </div>

      {listQuery.isError ? (
        <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{messageFor(listQuery.error)}</p>
          <Button onClick={() => void listQuery.refetch()}>Retry</Button>
        </div>
      ) : (
        <DataTable
          caption="Invoices"
          columns={columns}
          rows={listQuery.data?.content ?? []}
          rowKey={(r) => r.id}
          loading={listQuery.isLoading}
          onRowActivate={(r) => navigate(`/invoices/${r.id}`)}
          page={
            listQuery.data
              ? { page: listQuery.data.page, totalPages: listQuery.data.totalPages, onPage: setPage }
              : undefined
          }
          empty={
            <EmptyState
              icon={<ReceiptText className="size-8" aria-hidden="true" />}
              title="No bills in this period"
              action={
                <Link
                  to="/pos"
                  className="inline-flex min-h-11 items-center rounded-control bg-primary px-4 font-semibold text-on-primary"
                >
                  Go to POS
                </Link>
              }
            />
          }
          renderCard={(r) => (
            <button
              type="button"
              onClick={() => navigate(`/invoices/${r.id}`)}
              className="panel flex w-full flex-col gap-2 p-3 text-left hover:border-primary"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-ink">{r.invoiceNumber}</span>
                <span className="num font-bold text-ink">{formatINR(r.grandTotal)}</span>
              </div>
              <p className="text-sm text-muted-ink">
                {r.customerNameSnapshot ?? 'Walk-in'} · {formatIstDateTime(r.createdAt)} · {r.paymentMode}
              </p>
              <InvoiceBadges row={r} />
            </button>
          )}
        />
      )}
    </div>
  );
}
