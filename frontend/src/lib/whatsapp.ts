export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const digits = phone?.trim() ?? '';
  const target = /^\d{10}$/.test(digits) ? `91${digits}` : '';
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}

export function openWhatsApp(phone: string | null | undefined, message: string): void {
  window.open(buildWhatsAppUrl(phone, message), '_blank', 'noopener');
}

export function buildBillWhatsAppText(
  shopName: string,
  invoiceNumber: string,
  grandTotal: number,
  publicUrl: string,
): string {
  return `${shopName}: bill ${invoiceNumber}, ₹${grandTotal.toFixed(2)}. ${publicUrl}`;
}

export function buildUdhaarReminderText(shopName: string, balance: number): string {
  return `${shopName}: reminder for your pending udhaar balance of ₹${balance.toFixed(2)}.`;
}
