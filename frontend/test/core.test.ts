import { describe, expect, it, vi } from 'vitest';
import { normalizeBarcode } from '@/lib/barcode';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { attachBurstDetector } from '@/features/scan/useHardwareBarcodeScanner';
import { toImportRows } from '@/features/import/csvImport';
import { buildUpiUri } from '@/features/payments/UpiQrCode';

const line = (lineNo: number, unitPrice: number, quantity: number, lineDiscountAmount: number, taxRate: number) =>
  ({ lineNo, unitPrice, quantity, lineDiscountAmount, taxRate, taxInclusive: true });

describe('calculateInvoice', () => {
  it('matches the PRD worked example', () => {
    const t = calculateInvoice([line(1, 265, 2, 0, 5), line(2, 120, 1, 10, 18)], { type: 'AMOUNT', value: 20 }, true, true);
    expect(t.lines.map((l) => [l.billDiscountShare, l.taxableAmount, l.cgstAmount, l.sgstAmount, l.lineTotal]))
      .toEqual([[16.56, 488.99, 12.23, 12.22, 513.44], [3.44, 90.31, 8.13, 8.12, 106.56]]);
    expect(t).toMatchObject({
      subtotal: 650, lineDiscountTotal: 10, billDiscountAmount: 20, taxableAmount: 579.3,
      cgstAmount: 20.36, sgstAmount: 20.34, roundOff: 0, grandTotal: 620,
    });
  });
  it('handles exclusive tax, fractions and no tax registration', () => {
    const l = { ...line(1, 70, 0.375, 0, 5), taxInclusive: false };
    expect(calculateInvoice([l], null, true, false).grandTotal).toBe(27.56);
    expect(calculateInvoice([l], null, false, true)).toMatchObject({ grandTotal: 26, roundOff: -0.25, taxAmount: 0 });
  });
  it('rejects an oversized discount', () => {
    expect(() => calculateInvoice([line(1, 10, 1, 0, 0)], { type: 'AMOUNT', value: 11 }, true, true)).toThrow();
  });
});

describe('normalizeBarcode', () => {
  it('follows PRD 4.5', () => {
    expect(normalizeBarcode(' 0123456789012\n')).toBe('123456789012');
    expect(normalizeBarcode('shp-000001')).toBe('SHP-000001');
    expect(normalizeBarcode('a/b1')).toBeNull();
    expect(normalizeBarcode('abc')).toBeNull();
  });
});

describe('HID burst detector', () => {
  const type = (el: EventTarget, keys: string[], gap: number, start: number) =>
    keys.map((key, i) => {
      const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: start + i * gap });
      el.dispatchEvent(e);
      if (el instanceof HTMLInputElement && key.length === 1) el.value += key;
      return e;
    });

  it('detects a burst, restores a capture field and ignores slow typing and plain fields', () => {
    const onScan = vi.fn();
    const stop = attachBurstDetector(window, onScan);
    const qty = document.body.appendChild(document.createElement('input'));
    qty.setAttribute('data-scan-capture', '');
    qty.value = '2';
    const events = type(qty, [...'SHP-000001', 'Enter'], 10, 1000);
    expect(onScan).toHaveBeenCalledWith('SHP-000001');
    expect(qty.value).toBe('2');
    expect(events.at(-1)!.defaultPrevented).toBe(true);

    type(qty, [...'12345', 'Enter'], 200, 5000);
    const plain = document.body.appendChild(document.createElement('input'));
    type(plain, [...'890123', 'Enter'], 10, 9000);
    expect(onScan).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe('toImportRows', () => {
  it('types cells and reports damaged values', () => {
    const attrs = [{ key: 'warrantyMonths', label: 'W', type: 'NUMBER' as const, required: false, options: null }];
    const r = toImportRows([{ Name: 'X', sellingprice: '1,299.50', warrantyMonths: '12', barcode: '8.9E+12', junk: '1' }], attrs);
    expect(r.rows[0]).toMatchObject({ name: 'X', sellingPrice: 1299.5, barcode: null, attributesJson: { warrantyMonths: 12 } });
    expect(r.errors).toHaveLength(1);
    expect(r.ignoredColumns).toEqual(['junk']);
  });
});

describe('buildUpiUri', () => {
  it('percent-encodes', () => {
    expect(buildUpiUri({ upiId: 'a.b@bank', payeeName: 'Sharma Kirana', amount: 620, note: 'Bill & more' }))
      .toBe('upi://pay?pa=a.b@bank&pn=Sharma%20Kirana&am=620.00&cu=INR&tn=Bill%20%26%20more');
  });
});

describe('submitCheckout', () => {
  const body = {
    idempotencyKey: 'k1', expectedGrandTotal: 10, customerId: null, billDiscount: null,
    items: [{ productId: 'p', quantity: 1, lineDiscountAmount: 0, serialNumbers: [] }],
    paymentDetails: { splits: [{ mode: 'CASH' as const, amount: 10, reference: null }], cashTendered: null, changeReturned: null },
  };
  const reply = (status: number, json: unknown, type = 'application/json') =>
    new Response(JSON.stringify(json), { status, headers: { 'Content-Type': type } });

  it('freezes the cart on an unknown outcome and replays the identical body', async () => {
    const sent: string[] = [];
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('liveness')) return reply(200, { status: 'UP' });
      sent.push(String(init?.body));
      return fail
        ? reply(500, { status: 500, code: 'INTERNAL_ERROR' }, 'application/problem+json')
        : reply(200, { id: 'i1' });
    }));
    const { cart, cartStore, openCart, submitCheckout } = await import('@/features/cart/cartStore');
    openCart('shop-1');
    cart.add({ id: 'p', name: 'P' });

    expect((await submitCheckout(body)).kind).toBe('unknown');
    expect(cart.add({ id: 'q', name: 'Q' })).toBe(false);
    fail = false;
    expect(await submitCheckout()).toMatchObject({ kind: 'completed', replayed: true });
    expect(sent[1]).toBe(sent[0]);
    expect(cartStore.getState().lines).toEqual([]);
    vi.unstubAllGlobals();
  });
});

describe('sessionStore counter lock', () => {
  it('persists locked state in localStorage and clears it on unlock or signOut', async () => {
    const { LOCKED_KEY, lockCounter, sessionStore, setSession, signOut, unlockCounter } =
      await import('@/features/session/sessionStore');
    const auth = {
      token: 'tok-1',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      user: {
        id: 'u1', fullName: 'Owner', phone: '9876543210', role: 'OWNER' as const,
        isActive: true, hasPin: true, lastLoginAt: null, createdAt: '2026-12-01T00:00:00Z',
      },
      shop: {
        id: 's1', name: 'Test Shop', shopType: 'GROCERY' as const, phone: null, addressLine: null,
        city: null, stateCode: '27', pincode: null, gstRegistrationType: 'UNREGISTERED' as const,
        gstin: null, upiId: null, upiPayeeName: null, invoicePrefix: 'TS',
        configJson: {
          schemaVersion: 1,
          features: { trackExpiry: true, trackSizeColor: false, trackWarranty: false, trackSerialNumbers: false, allowFractionalQty: true },
          productAttributes: [],
          categories: ['Staples'],
          defaults: { unit: 'NOS' as const, taxRate: 0, taxInclusive: true, lowStockThreshold: 5 },
          billing: { roundOffToRupee: true, maxCashierDiscountPercent: 5, allowCashierQuickCreate: true, receiptFooter: null },
        },
        onboardingCompleted: true,
        isDemo: false,
      },
    };

    setSession(auth);
    expect(sessionStore.getState().locked).toBe(false);
    lockCounter();
    expect(sessionStore.getState().locked).toBe(true);
    expect(localStorage.getItem(LOCKED_KEY)).toBe('true');

    unlockCounter();
    expect(sessionStore.getState().locked).toBe(false);
    expect(localStorage.getItem(LOCKED_KEY)).toBeNull();

    lockCounter();
    expect(sessionStore.getState().locked).toBe(true);
    signOut();
    expect(sessionStore.getState().locked).toBe(false);
    expect(localStorage.getItem(LOCKED_KEY)).toBeNull();
  });
});
