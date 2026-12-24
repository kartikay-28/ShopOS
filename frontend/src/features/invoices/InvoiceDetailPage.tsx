import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, Printer, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useStore } from 'zustand';
import { invoiceApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { StatusBadge } from '@/components/DataTable';
import { sessionStore } from '@/features/session/sessionStore';
import { formatIstDateTime } from '@/lib/dates';
import { formatINR, formatQty } from '@/lib/format';
import { buildBillWhatsAppText, openWhatsApp } from '@/lib/whatsapp';
import { ReturnDialog } from './ReturnDialog';

export function InvoiceDetailPage() {
  const { id = '' } = useParams();
  const session = useStore(sessionStore, (s) => s.session);
  const queryClient = useQueryClient();
  const [returnOpen, setReturnOpen] = useState(false);

  const canReturn = Boolean(session && (session.user.role === 'OWNER' || session.user.role === 'MANAGER'));

  const invoiceQuery = useQuery({
    queryKey: ['invoices', 'detail', id],
    queryFn: () => invoiceApi.get(id),
    enabled: Boolean(id),
  });

  // Never call /returns for CASHIER (server rejects with 403).
  const returnsQuery = useQuery({
    queryKey: ['invoices', 'returns', id],
    queryFn: () => invoiceApi.returns(id),
    enabled: Boolean(id) && canReturn,
  });

  if (invoiceQuery.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="h-12 animate-pulse rounded-panel bg-muted" />
        <div className="h-48 animate-pulse rounded-panel bg-muted" />
      </div>
    );
  }

  if (invoiceQuery.isError || !invoiceQuery.data) {
    return (
      <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
        <p className="font-semibold text-expired">{messageFor(invoiceQuery.error)}</p>
        <Button onClick={() => void invoiceQuery.refetch()}>Retry</Button>
      </div>
    );
  }

  const invoice = invoiceQuery.data;
  const hasReturnable = invoice.items.some((item) => item.quantity - item.returnedQuantity > 0);
  const shopName = session?.shop.name ?? 'ShopOS';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/invoices"
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Bills</span>
        </Link>
        <h2 className="font-mono text-xl font-bold text-ink">{invoice.invoiceNumber}</h2>
        {invoice.creditAmount > 0 ? (
          <StatusBadge tone="udhaar" label={`Udhaar ${formatINR(invoice.creditAmount)}`} />
        ) : (
          <StatusBadge tone="paid" />
        )}
        {invoice.status === 'RETURNED' && <StatusBadge tone="returned" />}
        {invoice.status === 'PARTIALLY_RETURNED' && <StatusBadge tone="partReturned" />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <section className="panel divide-y divide-border">
            {invoice.items.map((item) => (
              <div key={item.id} className="space-y-1 p-4 text-sm">
                <div className="flex justify-between gap-2">
                  <strong className="text-base text-ink">{item.productNameSnapshot}</strong>
                  <span className="num font-bold text-ink">{formatINR(item.lineTotal)}</span>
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
                    Returned: {formatQty(item.returnedQuantity)} {item.unitSnapshot}
                  </p>
                )}
              </div>
            ))}
          </section>

          {canReturn && (returnsQuery.data?.length ?? 0) > 0 && (
            <section className="panel space-y-3 p-4">
              <h3 className="text-lg font-semibold text-ink">Credit notes</h3>
              <div className="divide-y divide-border text-sm">
                {returnsQuery.data!.map((ret) => (
                  <div key={ret.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-return">{ret.returnNumber}</span>
                      <span className="num font-bold text-ink">{formatINR(ret.refundTotal)}</span>
                    </div>
                    <p className="text-muted-ink">
                      {ret.refundMode} · {ret.reason} · {formatIstDateTime(ret.createdAt)} · {ret.createdByName}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-3 lg:self-start">
          <div className="overflow-hidden rounded-panel border border-border bg-surface">
            <div className="tally">
              <span className="text-sm font-medium">Grand total</span>
              <span className="tally-amount">{formatINR(invoice.grandTotal)}</span>
            </div>
            <div className="space-y-2 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-ink">Customer</span>
                <span className="font-medium text-ink">
                  {invoice.customerId ? (
                    <Link to={`/customers/${invoice.customerId}`} className="text-primary hover:underline">
                      {invoice.customerNameSnapshot ?? 'Customer'}
                    </Link>
                  ) : (
                    'Walk-in'
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-ink">Date</span>
                <span>{formatIstDateTime(invoice.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-ink">Billed by</span>
                <span>{invoice.createdByName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-ink">Payment</span>
                <span>{invoice.paymentMode}</span>
              </div>
              <div className="border-t border-border pt-2">
                {invoice.paymentDetails.splits.map((s, i) => (
                  <div key={i} className="flex justify-between text-muted-ink">
                    <span>{s.mode === 'CREDIT' ? 'Udhaar' : s.mode}{s.reference ? ` (${s.reference})` : ''}</span>
                    <span className="num">{formatINR(s.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-2">
            <Button
              fullWidth
              icon={<MessageCircle className="size-4" aria-hidden="true" />}
              onClick={() =>
                openWhatsApp(
                  invoice.customerPhoneSnapshot,
                  buildBillWhatsAppText(shopName, invoice.invoiceNumber, invoice.grandTotal, invoice.publicUrl),
                )
              }
            >
              WhatsApp receipt
            </Button>
            <Button
              fullWidth
              icon={<Printer className="size-4" aria-hidden="true" />}
              onClick={() => window.open(`/bill/${invoice.publicToken}?print=1`, '_blank', 'noopener')}
            >
              Print / Save PDF
            </Button>
            {canReturn && hasReturnable && (
              <Button
                variant="primary"
                fullWidth
                icon={<Undo2 className="size-4" aria-hidden="true" />}
                onClick={() => setReturnOpen(true)}
              >
                Return items
              </Button>
            )}
          </div>
        </aside>
      </div>

      {canReturn && (
        <ReturnDialog
          open={returnOpen}
          invoice={invoice}
          onClose={() => setReturnOpen(false)}
          onCompleted={() => {
            setReturnOpen(false);
            void queryClient.invalidateQueries({ queryKey: ['invoices', 'detail', id] });
            void queryClient.invalidateQueries({ queryKey: ['invoices', 'returns', id] });
            void queryClient.invalidateQueries({ queryKey: ['invoices', 'list'] });
          }}
        />
      )}
    </div>
  );
}
