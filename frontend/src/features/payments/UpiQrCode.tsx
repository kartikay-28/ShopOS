import { QRCodeSVG } from 'qrcode.react';

export interface UpiLinkInput { upiId: string; payeeName: string; amount: number; note: string }

export function buildUpiUri({ upiId, payeeName, amount, note }: UpiLinkInput): string {
  // encodeURIComponent, not URLSearchParams: UPI apps show "+" literally.
  const enc = (s: string) => encodeURIComponent(s).replace(/%40/g, '@');
  return `upi://pay?pa=${enc(upiId)}&pn=${enc(payeeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${enc(note)}`;
}

export function UpiQrCode({ isDemo, ...link }: UpiLinkInput & { isDemo: boolean }) {
  if (link.amount <= 0) return null;
  return (
    <figure className="upi-qr">
      {isDemo && <p className="demo-banner" role="alert">DEMO - do not pay</p>}
      <QRCodeSVG value={buildUpiUri(link)} size={224} level="M" marginSize={4}
                 bgColor="#ffffff" fgColor="#000000" title={`UPI QR for ₹${link.amount.toFixed(2)}`} />
      <figcaption>
        <strong>₹{link.amount.toFixed(2)}</strong> to {link.payeeName}
        <br />ShopOS cannot confirm UPI payments. Check your payment app or soundbox first.
      </figcaption>
    </figure>
  );
}
