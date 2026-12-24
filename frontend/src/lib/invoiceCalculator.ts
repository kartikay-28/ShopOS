/**
 * Port of com.shopos.billing.InvoiceCalculator (PRD §4.3).
 * Integer arithmetic only: money in paise, quantity in thousandths, rates in hundredths of a percent.
 */
import type { BillDiscountRequest, BillTotals } from '@/types/api';

export interface LineInput {
  lineNo: number; unitPrice: number; quantity: number; lineDiscountAmount: number;
  taxRate: number; taxInclusive: boolean;
}
export interface LineResult {
  lineNo: number; grossAmount: number; lineDiscountAmount: number; billDiscountShare: number;
  taxRate: number; taxableAmount: number; cgstAmount: number; sgstAmount: number; lineTotal: number;
}
export interface Totals extends BillTotals { lines: LineResult[] }
export class DiscountError extends Error {
  constructor(message: string, readonly lineNo: number | null) { super(message); }
}

/** Input values carry at most `places` decimals (enforced by the inputs). */
const scaled = (v: number, places: number): bigint => BigInt(Math.round(v * 10 ** places));
/** HALF_UP division for non-negative operands. */
const divHalfUp = (a: bigint, b: bigint): bigint => (2n * a + b) / (2n * b);
const rupees = (paise: bigint): number => Number(paise) / 100;
const sum = (xs: bigint[]): bigint => xs.reduce((a, b) => a + b, 0n);

function apportion(discount: bigint, net: bigint[], netSum: bigint): bigint[] {
  if (netSum === 0n) return net.map(() => 0n);
  const parts = net.map((n, i) => ({ i, share: (discount * n) / netSum, rem: (discount * n) % netSum }));
  let left = discount - sum(parts.map((p) => p.share));
  for (const p of [...parts].sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1))) {
    if (left === 0n) break;
    p.share += 1n;
    left -= 1n;
  }
  return parts.map((p) => p.share);
}

export function calculateInvoice(
  lines: readonly LineInput[],
  billDiscount: BillDiscountRequest | null,
  taxApplies: boolean,
  roundOffToRupee: boolean,
): Totals {
  const gross = lines.map((l) => divHalfUp(scaled(l.unitPrice, 2) * scaled(l.quantity, 3), 1000n));
  const lineDisc = lines.map((l) => scaled(l.lineDiscountAmount, 2));
  const net = gross.map((g, i) => {
    const n = g - lineDisc[i]!;
    if (n < 0n) throw new DiscountError('Line discount exceeds line amount', lines[i]!.lineNo);
    return n;
  });
  const netSum = sum(net);

  let discount = 0n;
  if (billDiscount) {
    if (billDiscount.value < 0) throw new DiscountError('Discount cannot be negative', null);
    discount = billDiscount.type === 'AMOUNT'
      ? scaled(billDiscount.value, 2)
      : divHalfUp(netSum * scaled(billDiscount.value, 2), 10_000n);
  }
  if (discount > netSum) throw new DiscountError('Bill discount exceeds the bill amount', null);
  const share = apportion(discount, net, netSum);

  const computed = lines.map((l, i) => {
    const rate = taxApplies ? scaled(l.taxRate, 2) : 0n;
    const d = net[i]! - share[i]!;
    const taxable = l.taxInclusive ? divHalfUp(d * 10_000n, 10_000n + rate) : d;
    const tax = l.taxInclusive ? d - taxable : divHalfUp(d * rate, 10_000n);
    const cgst = divHalfUp(tax, 2n);
    return { rate, taxable, cgst, sgst: tax - cgst, total: l.taxInclusive ? d : d + tax };
  });

  const total = sum(computed.map((c) => c.total));
  const grand = roundOffToRupee ? divHalfUp(total, 100n) * 100n : total;
  const cgst = sum(computed.map((c) => c.cgst));
  const sgst = sum(computed.map((c) => c.sgst));

  return {
    lines: lines.map((l, i) => ({
      lineNo: l.lineNo,
      grossAmount: rupees(gross[i]!),
      lineDiscountAmount: rupees(lineDisc[i]!),
      billDiscountShare: rupees(share[i]!),
      taxRate: rupees(computed[i]!.rate),
      taxableAmount: rupees(computed[i]!.taxable),
      cgstAmount: rupees(computed[i]!.cgst),
      sgstAmount: rupees(computed[i]!.sgst),
      lineTotal: rupees(computed[i]!.total),
    })),
    subtotal: rupees(sum(gross)),
    lineDiscountTotal: rupees(sum(lineDisc)),
    billDiscountAmount: rupees(discount),
    taxableAmount: rupees(sum(computed.map((c) => c.taxable))),
    cgstAmount: rupees(cgst),
    sgstAmount: rupees(sgst),
    taxAmount: rupees(cgst + sgst),
    roundOff: rupees(grand - total),
    grandTotal: rupees(grand),
  };
}

export function exceedsCashierDiscount(t: BillTotals, maxPercent: number): boolean {
  const cap = divHalfUp(scaled(t.subtotal, 2) * scaled(maxPercent, 2), 10_000n);
  return scaled(t.lineDiscountTotal, 2) + scaled(t.billDiscountAmount, 2) > cap;
}
