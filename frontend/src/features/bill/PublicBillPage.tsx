import './bill.css';
import { Printer } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { invoiceApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { Button } from '@/components/Button';
import { StatusBadge } from '@/components/DataTable';
import { formatIstDateTime } from '@/lib/dates';
import { formatINR, formatQty } from '@/lib/format';
import type { PublicBillResponse } from '@/types/api';

const BILL_TITLE = {
  REGULAR: 'Tax Invoice',
  COMPOSITION: 'Bill of Supply',
  UNREGISTERED: 'Bill / Cash Memo',
} as const;

const toPaise = (n: number) => Math.round(n * 100);

export function PublicBillPage() {
  const { publicToken = '' } = useParams();
  const [searchParams] = useSearchParams();
  const shouldAutoPrint = searchParams.get('print') === '1';
  const printedRef = useRef(false);

  const [bill, setBill] = useState<PublicBillResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!publicToken) {
      setErrorMsg('This bill link is not valid.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await invoiceApi.publicBill(publicToken);
      setBill(data);
    } catch (err) {
      if (isApiError(err, 'NOT_FOUND')) {
        setErrorMsg('This bill link is not valid.');
      } else if (isApiError(err, 'RATE_LIMITED')) {
        setErrorMsg('Too many requests. Try again in a minute.');
      } else {
        setErrorMsg('Could not load this bill right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [publicToken]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!bill || !shouldAutoPrint || printedRef.current) return;
    printedRef.current = true;
    const raf = requestAnimationFrame(() => window.print());
    return () => cancelAnimationFrame(raf);
  }, [bill, shouldAutoPrint]);

  const taxSummary = useMemo(() => {
    if (!bill || bill.gstRegistrationTypeSnapshot !== 'REGULAR') return [];
    const byRate = new Map<number, { taxable: number; cgst: number; sgst: number }>();
    for (const item of bill.items) {
      const existing = byRate.get(item.taxRate) ?? { taxable: 0, cgst: 0, sgst: 0 };
      byRate.set(item.taxRate, {
        taxable: existing.taxable + toPaise(item.taxableAmount),
        cgst: existing.cgst + toPaise(item.cgstAmount),
        sgst: existing.sgst + toPaise(item.sgstAmount),
      });
    }
    return [...byRate.entries()]
      .sort(([a], [b]) => a - b)
      .map(([rate, sum]) => ({
        rate,
        taxable: sum.taxable / 100,
        cgst: sum.cgst / 100,
        sgst: sum.sgst / 100,
      }));
  }, [bill]);

  if (loading) {
    return (
      <main className="min-h-dvh bg-canvas px-4 py-8">
        <div className="bill panel space-y-4 p-6" aria-busy="true">
          <p className="text-center text-sm font-medium text-muted-ink">
            Fetching your bill. The server may be waking up; this can take up to 3 minutes.
          </p>
          <div className="h-8 animate-pulse rounded bg-muted" />
          <div className="h-24 animate-pulse rounded bg-muted" />
          <div className="h-16 animate-pulse rounded bg-muted" />
        </div>
      </main>
    );
  }

  if (errorMsg || !bill) {
    return (
      <main className="min-h-dvh bg-canvas px-4 py-8">
        <div className="bill panel space-y-4 p-6 text-center" role="alert">
          <p className="text-base font-semibold text-expired">{errorMsg ?? 'This bill link is not valid.'}</p>
          {errorMsg !== 'This bill link is not valid.' && (
            <Button variant="primary" onClick={() => void load()}>Try again</Button>
          )}
        </div>
      </main>
    );
  }

  const totalDiscount = (toPaise(bill.lineDiscountTotal) + toPaise(bill.billDiscountAmount)) / 100;
  const addressParts = [bill.shop.addressLine, bill.shop.city, bill.shop.pincode].filter(Boolean).join(', ');

  return (
    <main className="min-h-dvh bg-canvas px-2 py-4 sm:px-4 sm:py-8">
      <article className="bill space-y-4 rounded-panel border border-border p-4 sm:p-6">
        {bill.isDemo && (
          <p className="demo-banner" role="alert">DEMO - do not pay</p>
        )}

        <header className="space-y-1 text-center">
          <h1 className="text-xl font-bold">{bill.shop.name}</h1>
          {addressParts && <p className="text-sm text-muted-ink">{addressParts}</p>}
          {bill.shop.phone && <p className="num text-sm text-muted-ink">Ph {bill.shop.phone}</p>}
          {bill.shop.gstin && <p className="font-mono text-sm">GSTIN {bill.shop.gstin}</p>}
        </header>

        <section className="space-y-1 border-y border-border py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-base">{BILL_TITLE[bill.gstRegistrationTypeSnapshot]}</strong>
            {bill.status === 'RETURNED' && <StatusBadge tone="returned" />}
            {bill.status === 'PARTIALLY_RETURNED' && <StatusBadge tone="partReturned" />}
          </div>
          <p className="font-mono font-semibold">{bill.invoiceNumber}</p>
          <p className="text-muted-ink">{formatIstDateTime(bill.createdAt)}</p>
          {(bill.customerNameSnapshot || bill.customerPhoneMasked) && (
            <p className="pt-1">
              {bill.customerNameSnapshot}
              {bill.customerPhoneMasked ? `  ${bill.customerPhoneMasked}` : ''}
            </p>
          )}
        </section>

        <section className="divide-y divide-border text-sm">
          {bill.items.map((item) => (
            <div key={item.lineNo} className="bill-item space-y-0.5 py-2">
              <div className="flex justify-between gap-2 font-semibold">
                <span>{item.productNameSnapshot}</span>
                <span className="num shrink-0">{formatINR(item.lineTotal)}</span>
              </div>
              <p className="num text-muted-ink">
                {formatQty(item.quantity)} {item.unitSnapshot} × {formatINR(item.unitPrice)}
                {item.hsnCodeSnapshot ? ` · HSN ${item.hsnCodeSnapshot}` : ''}
                {item.lineDiscountAmount > 0 ? ` · disc ${formatINR(item.lineDiscountAmount)}` : ''}
              </p>
              {item.serialNumbers.length > 0 && (
                <p className="font-mono text-xs text-muted-ink">
                  Serials: {item.serialNumbers.join(', ')}
                </p>
              )}
              {item.returnedQuantity > 0 && (
                <p className="text-xs font-semibold text-return">
                  {formatQty(item.returnedQuantity)} returned
                </p>
              )}
            </div>
          ))}
        </section>

        <section className="space-y-2 border-t border-border pt-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-ink">Subtotal</span>
            <span className="num">{formatINR(bill.subtotal)}</span>
          </div>
          {totalDiscount > 0 && (
            <div className="flex justify-between">
              <span className="text-muted-ink">Discounts</span>
              <span className="num">−{formatINR(totalDiscount)}</span>
            </div>
          )}

          {taxSummary.length > 0 && (
            <table className="my-2 border-y border-border text-xs">
              <thead>
                <tr className="text-muted-ink">
                  <th>GST%</th>
                  <th>Taxable</th>
                  <th>CGST</th>
                  <th>SGST</th>
                </tr>
              </thead>
              <tbody>
                {taxSummary.map((row) => (
                  <tr key={row.rate}>
                    <td>{row.rate}%</td>
                    <td>{row.taxable.toFixed(2)}</td>
                    <td>{row.cgst.toFixed(2)}</td>
                    <td>{row.sgst.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {bill.roundOff !== 0 && (
            <div className="flex justify-between">
              <span className="text-muted-ink">Round off</span>
              <span className="num">
                {bill.roundOff > 0 ? '+' : ''}
                {bill.roundOff.toFixed(2)}
              </span>
            </div>
          )}
        </section>

        <div className="tally rounded-control">
          <span className="text-base font-medium">Total</span>
          <span className="tally-amount">{formatINR(bill.grandTotal)}</span>
        </div>

        <section className="space-y-1 text-sm">
          <p className="text-muted-ink">
            {bill.payments
              .map((p) => `${p.mode === 'CREDIT' ? 'Udhaar' : p.mode} ${formatINR(p.amount)}`)
              .join(' · ')}
          </p>
        </section>

        {bill.returns.length > 0 && (
          <section className="space-y-1 border-t border-border pt-3 text-sm">
            <h2 className="font-semibold text-return">Credit notes</h2>
            {bill.returns.map((ret) => (
              <div key={ret.returnNumber} className="flex justify-between gap-2 text-muted-ink">
                <span className="font-mono">{ret.returnNumber}</span>
                <span className="num">Refunded {formatINR(ret.refundTotal)}</span>
              </div>
            ))}
          </section>
        )}

        {bill.shop.receiptFooter && (
          <footer className="border-t border-border pt-3 text-center text-sm text-muted-ink">
            {bill.shop.receiptFooter}
          </footer>
        )}

        <div className="no-print pt-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            icon={<Printer className="size-4" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print / Save PDF
          </Button>
        </div>
      </article>
    </main>
  );
}
