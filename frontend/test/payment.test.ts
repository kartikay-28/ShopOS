import { describe, expect, it } from 'vitest';
import { buildPaymentDetails, PaymentValidationError } from '@/features/pos/payment';

describe('buildPaymentDetails', () => {
  it('handles cash without tendered amount', () => {
    expect(buildPaymentDetails(620, { kind: 'CASH', cashTendered: null }, null)).toEqual({
      splits: [{ mode: 'CASH', amount: 620, reference: null }],
      cashTendered: null,
      changeReturned: null,
    });
  });

  it('handles cash with tendered amount >= grandTotal', () => {
    expect(buildPaymentDetails(620, { kind: 'CASH', cashTendered: 700 }, null)).toEqual({
      splits: [{ mode: 'CASH', amount: 620, reference: null }],
      cashTendered: 700,
      changeReturned: null,
    });
  });

  it('rejects under-tendered cash', () => {
    expect(() => buildPaymentDetails(620, { kind: 'CASH', cashTendered: 619.99 }, null)).toThrow(
      PaymentValidationError,
    );
  });

  it('handles UPI and Card with optional trimmed reference', () => {
    expect(buildPaymentDetails(120.5, { kind: 'UPI', reference: '  435512345678  ' }, null)).toEqual({
      splits: [{ mode: 'UPI', amount: 120.5, reference: '435512345678' }],
      cashTendered: null,
      changeReturned: null,
    });
    expect(buildPaymentDetails(120.5, { kind: 'CARD', reference: '   ' }, null)).toEqual({
      splits: [{ mode: 'CARD', amount: 120.5, reference: null }],
      cashTendered: null,
      changeReturned: null,
    });
  });

  it('handles udhaar credit and requires customerId', () => {
    expect(() => buildPaymentDetails(450, { kind: 'CREDIT' }, null)).toThrow(PaymentValidationError);
    expect(buildPaymentDetails(450, { kind: 'CREDIT' }, 'cust-1')).toEqual({
      splits: [{ mode: 'CREDIT', amount: 450, reference: null }],
      cashTendered: null,
      changeReturned: null,
    });
  });

  it('handles split payments with exact paise sum (floating-point safe)', () => {
    expect(
      buildPaymentDetails(
        0.3,
        {
          kind: 'SPLIT',
          splits: [
            { mode: 'CASH', amount: 0.1, reference: null },
            { mode: 'UPI', amount: 0.2, reference: 'ref-1' },
          ],
          cashTendered: 0.5,
        },
        null,
      ),
    ).toEqual({
      splits: [
        { mode: 'CASH', amount: 0.1, reference: null },
        { mode: 'UPI', amount: 0.2, reference: 'ref-1' },
      ],
      cashTendered: 0.5,
      changeReturned: null,
    });
  });

  it('rejects duplicate split modes, mismatch, zero split, and cashTendered without cash split', () => {
    expect(() =>
      buildPaymentDetails(
        100,
        {
          kind: 'SPLIT',
          splits: [
            { mode: 'CASH', amount: 50, reference: null },
            { mode: 'CASH', amount: 50, reference: null },
          ],
          cashTendered: null,
        },
        null,
      ),
    ).toThrow(PaymentValidationError);

    expect(() =>
      buildPaymentDetails(
        100,
        {
          kind: 'SPLIT',
          splits: [
            { mode: 'CASH', amount: 40, reference: null },
            { mode: 'UPI', amount: 59.99, reference: null },
          ],
          cashTendered: null,
        },
        null,
      ),
    ).toThrow(PaymentValidationError);

    expect(() =>
      buildPaymentDetails(
        100,
        {
          kind: 'SPLIT',
          splits: [
            { mode: 'CASH', amount: 0, reference: null },
            { mode: 'UPI', amount: 100, reference: null },
          ],
          cashTendered: null,
        },
        null,
      ),
    ).toThrow(PaymentValidationError);

    expect(() =>
      buildPaymentDetails(
        100,
        {
          kind: 'SPLIT',
          splits: [{ mode: 'UPI', amount: 100, reference: null }],
          cashTendered: 100,
        },
        null,
      ),
    ).toThrow(PaymentValidationError);

    expect(() =>
      buildPaymentDetails(
        100,
        {
          kind: 'SPLIT',
          splits: [
            { mode: 'CASH', amount: 60, reference: null },
            { mode: 'CREDIT', amount: 40, reference: null },
          ],
          cashTendered: 50,
        },
        'cust-1',
      ),
    ).toThrow(PaymentValidationError);

    expect(() =>
      buildPaymentDetails(
        100,
        {
          kind: 'SPLIT',
          splits: [
            { mode: 'CASH', amount: 60, reference: null },
            { mode: 'CREDIT', amount: 40, reference: null },
          ],
          cashTendered: null,
        },
        null,
      ),
    ).toThrow(PaymentValidationError);
  });

  it('handles zero-total bill as a single zero CASH split', () => {
    expect(buildPaymentDetails(0, { kind: 'UPI', reference: 'ignored' }, null)).toEqual({
      splits: [{ mode: 'CASH', amount: 0, reference: null }],
      cashTendered: null,
      changeReturned: null,
    });
  });
});
