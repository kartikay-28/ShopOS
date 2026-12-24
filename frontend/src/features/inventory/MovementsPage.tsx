import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, History } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { inventoryApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { DataTable, type Column } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { formatIstDateTime } from '@/lib/dates';
import { formatQty } from '@/lib/format';
import type { MovementResponse } from '@/types/api';
import type { MovementType } from '@/types/enums';

const TYPES: MovementType[] = [
  'OPENING',
  'SALE',
  'RETURN',
  'PURCHASE',
  'AUDIT_ADJUSTMENT',
  'MANUAL_ADJUSTMENT',
];

export function MovementsPage() {
  const [movementType, setMovementType] = useState<MovementType | ''>('');
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ['inventory', 'movements', movementType, page],
    queryFn: () =>
      inventoryApi.movements({
        movementType: movementType || undefined,
        page,
        size: 25,
      }),
  });

  const columns: Column<MovementResponse>[] = [
    { key: 'time', header: 'Time', render: (m) => formatIstDateTime(m.createdAt) },
    { key: 'product', header: 'Product', render: (m) => <span className="font-medium">{m.productName}</span> },
    { key: 'type', header: 'Type', render: (m) => m.movementType.replace(/_/g, ' ') },
    {
      key: 'delta',
      header: 'Change',
      align: 'right',
      render: (m) => (
        <span className={`font-semibold ${m.quantityDelta > 0 ? 'text-paid' : m.quantityDelta < 0 ? 'text-expired' : 'text-muted-ink'}`}>
          {m.quantityDelta > 0 ? '+' : ''}
          {formatQty(m.quantityDelta)}
        </span>
      ),
    },
    { key: 'after', header: 'After', align: 'right', render: (m) => formatQty(m.stockAfter) },
    { key: 'by', header: 'By', render: (m) => m.createdByName },
    { key: 'note', header: 'Note', render: (m) => m.note ?? '—' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/inventory"
            className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Stock</span>
          </Link>
          <h2 className="text-xl font-bold text-ink">Stock history</h2>
        </div>

        <select
          aria-label="Filter by movement type"
          value={movementType}
          onChange={(e) => {
            setMovementType(e.target.value as MovementType | '');
            setPage(0);
          }}
          className="control sm:w-56"
        >
          <option value="">All types</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {query.isError ? (
        <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{messageFor(query.error)}</p>
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </div>
      ) : (
        <DataTable
          caption="Stock movement ledger"
          columns={columns}
          rows={query.data?.content ?? []}
          rowKey={(m) => m.id}
          loading={query.isLoading}
          empty={<EmptyState icon={<History className="size-8" aria-hidden="true" />} title="No stock movements yet" />}
          page={
            query.data
              ? { page: query.data.page, totalPages: query.data.totalPages, onPage: setPage }
              : undefined
          }
          renderCard={(m) => (
            <div className="panel space-y-1 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <strong className="truncate text-base text-ink">{m.productName}</strong>
                <span className={`num font-bold ${m.quantityDelta > 0 ? 'text-paid' : m.quantityDelta < 0 ? 'text-expired' : 'text-muted-ink'}`}>
                  {m.quantityDelta > 0 ? '+' : ''}
                  {formatQty(m.quantityDelta)}
                </span>
              </div>
              <p className="text-muted-ink">
                {m.movementType.replace(/_/g, ' ')} · After: <span className="num">{formatQty(m.stockAfter)}</span>
              </p>
              <p className="text-muted-ink">
                {formatIstDateTime(m.createdAt)} · {m.createdByName}
              </p>
              {m.note && <p className="text-ink">{m.note}</p>}
            </div>
          )}
        />
      )}
    </div>
  );
}
