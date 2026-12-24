import { CircleCheck, MessageCircle, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { formatINR } from '@/lib/format';
import { buildBillWhatsAppText, openWhatsApp } from '@/lib/whatsapp';
import type { InvoiceResponse } from '@/types/api';

export interface SuccessPanelProps {
  invoice: InvoiceResponse | null;
  replayed: boolean;
  shopName: string;
  onNewSale: () => void;
  onScanCode: (code: string) => void;
}

export function SuccessPanel({ invoice, replayed, shopName, onNewSale, onScanCode }: SuccessPanelProps) {
  const changeDue = invoice?.paymentDetails.changeReturned ?? 0;

  return (
    <Dialog
      open={Boolean(invoice)}
      title="Sale completed"
      onClose={onNewSale}
      size="sm"
      onScan={(code) => {
        onNewSale();
        onScanCode(code);
      }}
      footer={
        <Button
          variant="primary"
          size="lg"
          fullWidth
          data-autofocus=""
          shortcut="⏎"
          onClick={onNewSale}
        >
          New sale
        </Button>
      }
    >
      {invoice && (
        <div className="space-y-4 text-center">
          <div className="flex flex-col items-center gap-1 text-paid">
            <CircleCheck className="size-10" aria-hidden="true" />
            <p className="font-mono text-lg font-bold text-ink">{invoice.invoiceNumber}</p>
            <p className="num text-base font-semibold text-ink">{formatINR(invoice.grandTotal)}</p>
            {replayed && (
              <p className="text-sm font-medium text-muted-ink">This sale was already saved.</p>
            )}
          </div>

          {changeDue > 0 && (
            <div className="tally rounded-panel">
              <span className="text-sm font-medium">Change due</span>
              <span className="tally-amount">{formatINR(changeDue)}</span>
            </div>
          )}

          <figure className="flex flex-col items-center gap-2">
            <QRCodeSVG
              value={invoice.publicUrl}
              size={176}
              level="M"
              marginSize={3}
              bgColor="#ffffff"
              fgColor="#000000"
              title={`Bill link QR for ${invoice.invoiceNumber}`}
            />
            <figcaption className="text-sm text-muted-ink">Scan for digital receipt</figcaption>
          </figure>

          <div className="grid grid-cols-2 gap-2">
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
              WhatsApp
            </Button>
            <Button
              fullWidth
              icon={<Printer className="size-4" aria-hidden="true" />}
              onClick={() => window.open(`/bill/${invoice.publicToken}?print=1`, '_blank', 'noopener')}
            >
              Print / PDF
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
