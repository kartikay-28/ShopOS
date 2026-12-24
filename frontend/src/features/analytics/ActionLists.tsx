import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { analyticsApi } from '@/api/endpoints';
import { StatusBadge } from '@/components/DataTable';
import { formatIstDate } from '@/lib/dates';
import { formatINR, formatQty } from '@/lib/format';

export function ActionLists({ trackExpiry }: { trackExpiry: boolean }) {
  const lowStock = useQuery({
    queryKey: ['analytics', 'low-stock'],
    queryFn: () => analyticsApi.lowStock(),
  });

  const udhaar = useQuery({
    queryKey: ['analytics', 'udhaar'],
    queryFn: () => analyticsApi.udhaar(),
  });

  const expiring = useQuery({
    queryKey: ['analytics', 'expiring'],
    queryFn: () => analyticsApi.expiring(),
    enabled: trackExpiry,
  });

  return (
    <div className={`grid gap-4 ${trackExpiry ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
      <section className="panel space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">
            Low stock ({lowStock.data?.length ?? 0})
          </h3>
          <Link to="/inventory" className="text-sm font-semibold text-primary hover:underline">
            View stock
          </Link>
        </div>
        {lowStock.isLoading ? (
          <div className="h-24 animate-pulse rounded bg-muted" />
        ) : (lowStock.data?.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-ink">Nothing is running low.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {lowStock.data!.slice(0, 8).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <span className="truncate font-medium text-ink">{p.name}</span>
                {p.stockQty === 0 ? (
                  <StatusBadge tone="out" label="Out" />
                ) : (
                  <StatusBadge tone="low" label={`${formatQty(p.stockQty)} left`} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">
            Udhaar ({formatINR(udhaar.data?.totalOutstanding ?? 0)})
          </h3>
          <Link to="/customers" className="text-sm font-semibold text-primary hover:underline">
            View all
          </Link>
        </div>
        {udhaar.isLoading ? (
          <div className="h-24 animate-pulse rounded bg-muted" />
        ) : (udhaar.data?.customers.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-ink">No pending udhaar balances.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {udhaar.data!.customers.slice(0, 8).map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <Link to={`/customers/${c.id}`} className="truncate font-medium text-primary hover:underline">
                  {c.name}
                </Link>
                <span className="num font-semibold text-udhaar">{formatINR(c.udhaarBalance)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {trackExpiry && (
        <section className="panel space-y-3 p-4">
          <h3 className="text-base font-bold text-ink">
            Expiring soon ({expiring.data?.length ?? 0})
          </h3>
          {expiring.isLoading ? (
            <div className="h-24 animate-pulse rounded bg-muted" />
          ) : (expiring.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-ink">No items expiring within 30 days.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {expiring.data!.slice(0, 8).map((p) => {
                const exp = typeof p.attributesJson.expiryDate === 'string' ? p.attributesJson.expiryDate : null;
                return (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="truncate font-medium text-ink">{p.name}</span>
                    {exp && <StatusBadge tone="expiring" label={formatIstDate(exp)} />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
