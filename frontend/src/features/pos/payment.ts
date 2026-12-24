import type { PaymentDetails, PaymentSplit } from '@/types/api';

export type SingleMode = PaymentSplit['mode'];

export type CheckoutChoice =
  | { kind: 'CASH'; cashTendered: number | null }
  | { kind: 'UPI'; reference: string | null }
  | { kind: 'CARD'; reference: string | null }
  | { kind: 'CREDIT' }
  | { kind: 'SPLIT'; splits: PaymentSplit[]; cashTendered: number | null };

export class PaymentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentValidationError';
  }
}

export const toPaise = (amount: number): number => Math.round(amount * 100);
const fromPaise = (paise: number): number => paise / 100;

export function buildPaymentDetails(
  grandTotal: number,
  choice: CheckoutChoice,
  customerId: string | null,
): PaymentDetails {
  if (!Number.isFinite(grandTotal) || grandTotal < 0) {
    throw new PaymentValidationError('Invalid bill total.');
  }

  const totalPaise = toPaise(grandTotal);

  if (totalPaise === 0) {
    return {
      splits: [{ mode: 'CASH', amount: 0, reference: null }],
      cashTendered: null,
      changeReturned: null,
    };
  }

  if (choice.kind === 'CASH') {
    let cashTendered: number | null = null;
    if (choice.cashTendered !== null) {
      if (!Number.isFinite(choice.cashTendered) || toPaise(choice.cashTendered) < totalPaise) {
        throw new PaymentValidationError('Cash received must be at least the bill total.');
      }
      cashTendered = fromPaise(toPaise(choice.cashTendered));
    }
    return {
      splits: [{ mode: 'CASH', amount: fromPaise(totalPaise), reference: null }],
      cashTendered,
      changeReturned: null,
    };
  }

  if (choice.kind === 'UPI' || choice.kind === 'CARD') {
    return {
      splits: [{
        mode: choice.kind,
        amount: fromPaise(totalPaise),
        reference: choice.reference?.trim() || null,
      }],
      cashTendered: null,
      changeReturned: null,
    };
  }

  if (choice.kind === 'CREDIT') {
    if (!customerId) {
      throw new PaymentValidationError('Select a customer for udhaar.');
    }
    return {
      splits: [{ mode: 'CREDIT', amount: fromPaise(totalPaise), reference: null }],
      cashTendered: null,
      changeReturned: null,
    };
  }

  // SPLIT
  if (choice.splits.length === 0) {
    throw new PaymentValidationError('Add at least one payment amount.');
  }
  if (choice.splits.length > 4) {
    throw new PaymentValidationError('At most 4 payment splits are allowed.');
  }

  const seen = new Set<SingleMode>();
  let sumPaise = 0;
  let cashPaise: number | null = null;
  const normalized: PaymentSplit[] = [];

  for (const split of choice.splits) {
    if (seen.has(split.mode)) {
      throw new PaymentValidationError(`Duplicate payment mode: ${split.mode}.`);
    }
    seen.add(split.mode);

    const amountPaise = toPaise(split.amount);
    if (!Number.isFinite(split.amount) || amountPaise <= 0) {
      throw new PaymentValidationError('Each split amount must be greater than zero.');
    }
    if (split.mode === 'CREDIT' && !customerId) {
      throw new PaymentValidationError('Select a customer for the udhaar split.');
    }
    if (split.mode === 'CASH') {
      cashPaise = amountPaise;
    }
    sumPaise += amountPaise;
    normalized.push({
      mode: split.mode,
      amount: fromPaise(amountPaise),
      reference: split.reference?.trim() || null,
    });
  }

  if (sumPaise !== totalPaise) {
    throw new PaymentValidationError('Split amounts must add up exactly to the bill total.');
  }

  let cashTendered: number | null = null;
  if (choice.cashTendered !== null) {
    if (cashPaise === null) {
      throw new PaymentValidationError('Cash received is only allowed when there is a cash split.');
    }
    if (!Number.isFinite(choice.cashTendered) || toPaise(choice.cashTendered) < cashPaise) {
      throw new PaymentValidationError('Cash received must be at least the cash split amount.');
    }
    cashTendered = fromPaise(toPaise(choice.cashTendered));
  }

  return {
    splits: normalized,
    cashTendered,
    changeReturned: null,
  };
}
