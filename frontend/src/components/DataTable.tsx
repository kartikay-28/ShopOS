import {
  BookOpen,
  CalendarClock,
  CalendarX,
  CircleCheck,
  CircleX,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './Button';

export type StatusTone = 'paid' | 'udhaar' | 'low' | 'out' | 'expiring' | 'expired' | 'returned' | 'partReturned';

const STATUS_STYLE: Record<StatusTone, { className: string; icon: ReactNode; defaultLabel: string }> = {
  paid: {
    className: 'bg-paid-soft text-paid',
    icon: <CircleCheck className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Paid',
  },
  udhaar: {
    className: 'bg-udhaar-soft text-udhaar',
    icon: <BookOpen className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Udhaar',
  },
  low: {
    className: 'bg-low-soft text-low',
    icon: <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Low stock',
  },
  out: {
    className: 'bg-expired-soft text-expired',
    icon: <CircleX className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Out of stock',
  },
  expiring: {
    className: 'bg-low-soft text-low',
    icon: <CalendarClock className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Expiring',
  },
  expired: {
    className: 'bg-expired-soft text-expired',
    icon: <CalendarX className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Expired',
  },
  returned: {
    className: 'bg-return-soft text-return',
    icon: <Undo2 className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Returned',
  },
  partReturned: {
    className: 'bg-return-soft text-return',
    icon: <Undo2 className="size-4 shrink-0" aria-hidden="true" />,
    defaultLabel: 'Part returned',
  },
};

export function StatusBadge({ tone, label }: { tone: StatusTone; label?: string }) {
  const cfg = STATUS_STYLE[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${cfg.className}`}>
      {cfg.icon}
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  width?: string;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  renderCard: (row: T) => ReactNode;
  onRowActivate?: (row: T) => void;
  loading?: boolean;
  empty: ReactNode;
  page?: { page: number; totalPages: number; onPage: (p: number) => void };
  caption: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  renderCard,
  onRowActivate,
  loading = false,
  empty,
  page,
  caption,
}: DataTableProps<T>) {
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const handleRowKeyDown = (e: KeyboardEvent<HTMLTableRowElement>, index: number, row: T) => {
    if (!onRowActivate) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      onRowActivate(row);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      rowRefs.current[Math.min(index + 1, rows.length - 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rowRefs.current[Math.max(index - 1, 0)]?.focus();
    }
  };

  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-14 w-full animate-pulse rounded-panel bg-muted" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) return <>{empty}</>;

  return (
    <div className="space-y-3">
      <div className="panel hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-border bg-muted/60 text-sm font-semibold text-muted-ink">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={`px-3 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={rowKey(row)}
                ref={(el) => { rowRefs.current[index] = el; }}
                tabIndex={onRowActivate ? 0 : undefined}
                onClick={onRowActivate ? () => onRowActivate(row) : undefined}
                onKeyDown={(e) => handleRowKeyDown(e, index, row)}
                className={`border-b border-border last:border-b-0 ${onRowActivate ? 'cursor-pointer hover:bg-primary-soft/50' : ''}`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-3 py-3 align-middle ${col.align === 'right' ? 'num text-right' : 'text-left'}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 lg:hidden">
        {rows.map((row) => (
          <div key={rowKey(row)}>{renderCard(row)}</div>
        ))}
      </div>

      {page && page.totalPages > 1 && (
        <nav className="flex items-center justify-between gap-2" aria-label="Pagination">
          <Button
            disabled={page.page <= 0}
            onClick={() => page.onPage(page.page - 1)}
          >
            Previous
          </Button>
          <span className="num text-sm text-muted-ink">
            Page {page.page + 1} of {page.totalPages}
          </span>
          <Button
            disabled={page.page + 1 >= page.totalPages}
            onClick={() => page.onPage(page.page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
