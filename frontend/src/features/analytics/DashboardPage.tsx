import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from 'zustand';
import { analyticsApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { sessionStore } from '@/features/session/sessionStore';
import { formatIstDate, istToday } from '@/lib/dates';
import { formatINR, formatQty } from '@/lib/format';
import { ActionLists } from './ActionLists';

type RangePreset = 'today' | '7d' | '30d' | 'custom';

function shiftDays(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T00:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + delta);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

export function DashboardPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const today = istToday();

  const [preset, setPreset] = useState<RangePreset>('7d');
  const [from, setFrom] = useState(() => shiftDays(today, -6));
  const [to, setTo] = useState(today);

  const selectPreset = (p: RangePreset) => {
    setPreset(p);
    if (p === 'today') {
      setFrom(today);
      setTo(today);
    } else if (p === '7d') {
      setFrom(shiftDays(today, -6));
      setTo(today);
    } else if (p === '30d') {
      setFrom(shiftDays(today, -29));
      setTo(today);
    }
  };

  const dashQuery = useQuery({
    queryKey: ['analytics', 'dashboard', from, to],
    queryFn: () => analyticsApi.dashboard(from, to),
  });

  if (!session) return null;
  const trackExpiry = session.shop.configJson.features.trackExpiry;
  const d = dashQuery.data;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-2 p-3">
        {([
          ['today', 'Today'],
          ['7d', '7 days'],
          ['30d', '30 days'],
          ['custom', 'Custom'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => selectPreset(key)}
            className={`min-h-11 rounded-control border px-3 text-sm font-semibold ${
              preset === key
                ? 'border-primary bg-primary text-on-primary'
                : 'border-border-strong bg-surface text-ink hover:bg-muted'
            }`}
          >
            {label}
          </button>
        ))}

        {preset === 'custom' && (
          <div className="flex flex-wrap gap-2">
            <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className="control w-40" />
            <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className="control w-40" />
          </div>
        )}
      </div>

      {dashQuery.isError ? (
        <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{messageFor(dashQuery.error)}</p>
          <Button onClick={() => void dashQuery.refetch()}>Retry</Button>
        </div>
      ) : dashQuery.isLoading || !d ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-panel bg-muted" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="panel p-4">
              <p className="text-sm text-muted-ink">Net sales</p>
              <p className="num mt-1 text-2xl font-bold text-ink">{formatINR(d.netSales)}</p>
            </div>
            <div className="panel p-4">
              <p className="text-sm text-muted-ink">Bills</p>
              <p className="num mt-1 text-2xl font-bold text-ink">{d.billCount}</p>
            </div>
            <div className="panel p-4">
              <p className="text-sm text-muted-ink">Average bill</p>
              <p className="num mt-1 text-2xl font-bold text-ink">{formatINR(d.averageBill)}</p>
            </div>
            <div className="panel p-4">
              <p className="text-sm text-muted-ink">Gross profit</p>
              <p className="num mt-1 text-2xl font-bold text-paid">{formatINR(d.grossProfit)}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <section className="panel space-y-3 p-4">
              <h2 className="text-base font-bold text-ink">Sales trend</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.salesTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#c3ccd9" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => formatIstDate(v).slice(0, 6)}
                      tick={{ fontSize: 12, fill: '#46556b' }}
                    />
                    <YAxis tick={{ fontSize: 12, fill: '#46556b' }} />
                    <Tooltip
                      formatter={(value) => formatINR(Number(value ?? 0))}
                      labelFormatter={(label) => formatIstDate(String(label))}
                    />
                    <Bar dataKey="netSales" fill="#1740b8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-primary">View as table</summary>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border text-muted-ink">
                        <th className="py-1">Date</th>
                        <th className="py-1 text-right">Bills</th>
                        <th className="py-1 text-right">Net sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.salesTrend.map((row) => (
                        <tr key={row.date} className="border-b border-border last:border-b-0">
                          <td className="py-1">{formatIstDate(row.date)}</td>
                          <td className="num py-1 text-right">{row.billCount}</td>
                          <td className="num py-1 text-right">{formatINR(row.netSales)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>

            <section className="panel space-y-3 p-4">
              <h2 className="text-base font-bold text-ink">Payments collected</h2>
              {d.paymentSplit.length === 0 ? (
                <p className="text-sm text-muted-ink">No payments in this period.</p>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {d.paymentSplit.map((p) => (
                    <li key={p.mode} className="flex items-center justify-between py-2">
                      <span className="font-medium text-ink">
                        {p.mode === 'CREDIT' ? 'Udhaar' : p.mode}
                      </span>
                      <span className="num font-semibold text-ink">{formatINR(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="panel space-y-3 p-4">
            <h2 className="text-base font-bold text-ink">Top products</h2>
            {d.topProducts.length === 0 ? (
              <p className="text-sm text-muted-ink">No sales in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-ink">
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Qty</th>
                      <th className="py-2 text-right">Net sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.topProducts.map((p) => (
                      <tr key={p.productId} className="border-b border-border last:border-b-0">
                        <td className="py-2 font-medium text-ink">{p.productName}</td>
                        <td className="num py-2 text-right">{formatQty(p.quantity)}</td>
                        <td className="num py-2 text-right font-semibold">{formatINR(p.netSales)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <ActionLists trackExpiry={trackExpiry} />
    </div>
  );
}
