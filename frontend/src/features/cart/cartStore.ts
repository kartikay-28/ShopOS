import { createStore } from 'zustand/vanilla';
import { invoiceApi } from '@/api/endpoints';
import { ApiError } from '@/api/errors';
import type {
  BillDiscountRequest, InvoiceCreateRequest, InvoiceResponse, ProductResponse,
} from '@/types/api';

export interface CartLine {
  productId: string;
  /** Shown until the catalog has loaded. Never sent to the server. */
  nameSnapshot: string;
  quantity: number;
  lineDiscountAmount: number;
  serialNumbers: string[];
}
export interface CartData {
  lines: CartLine[];
  billDiscount: BillDiscountRequest | null;
  customerId: string | null;
  idempotencyKey: string;
  /** A checkout that was sent but whose outcome is unknown. While set, the cart is frozen. */
  pending: InvoiceCreateRequest | null;
}
export interface CartState extends CartData { shopId: string | null }

const storageKey = (shopId: string) => `shopos.cart.v1.${shopId}`;
const emptyCart = (): CartData => ({
  lines: [], billDiscount: null, customerId: null, idempotencyKey: crypto.randomUUID(), pending: null,
});

function read(shopId: string): CartData {
  try {
    const raw = localStorage.getItem(storageKey(shopId));
    return raw ? { ...emptyCart(), ...(JSON.parse(raw) as Partial<CartData>) } : emptyCart();
  } catch {
    return emptyCart();
  }
}

export const cartStore = createStore<CartState>(() => ({ shopId: null, ...emptyCart() }));

function write(patch: Partial<CartData>): void {
  cartStore.setState(patch);
  const { shopId, ...data } = cartStore.getState();
  if (shopId) localStorage.setItem(storageKey(shopId), JSON.stringify(data));
}

/** Call on sign-in, app start and PIN switch. */
export function openCart(shopId: string): void {
  cartStore.setState({ shopId, ...read(shopId) });
}

/** Any change to what is being sold gets a new key. Refused while a checkout is unresolved. */
function edit(change: (c: CartData) => Partial<CartData>): boolean {
  const current = cartStore.getState();
  if (current.pending) return false;
  write({ ...change(current), idempotencyKey: crypto.randomUUID() });
  return true;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const cart = {
  /** One line per product: invoice_items is unique on (invoice_id, product_id). */
  add: (p: Pick<ProductResponse, 'id' | 'name'>, quantity = 1) =>
    edit((c) => ({
      lines: c.lines.some((l) => l.productId === p.id)
        ? c.lines.map((l) => (l.productId === p.id ? { ...l, quantity: round3(l.quantity + quantity) } : l))
        : [...c.lines, { productId: p.id, nameSnapshot: p.name, quantity, lineDiscountAmount: 0, serialNumbers: [] }],
    })),
  setLine: (productId: string, patch: Partial<Omit<CartLine, 'productId'>>) =>
    edit((c) => ({ lines: c.lines.map((l) => (l.productId === productId ? { ...l, ...patch } : l)) })),
  remove: (productId: string) => edit((c) => ({ lines: c.lines.filter((l) => l.productId !== productId) })),
  setBillDiscount: (billDiscount: BillDiscountRequest | null) => edit(() => ({ billDiscount })),
  setCustomer: (customerId: string | null) => edit(() => ({ customerId })),
  clear: () => edit(() => emptyCart()),
};

export const toItems = (lines: CartLine[]) =>
  lines.map(({ productId, quantity, lineDiscountAmount, serialNumbers }) => ({
    productId, quantity, lineDiscountAmount, serialNumbers,
  }));

export type CheckoutOutcome =
  | { kind: 'completed'; invoice: InvoiceResponse; replayed: boolean }
  | { kind: 'rejected'; error: ApiError }
  | { kind: 'unknown'; error: unknown };

// Another tab changed this shop's cart.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    const { shopId } = cartStore.getState();
    if (shopId && e.key === storageKey(shopId)) cartStore.setState(read(shopId));
  });
}

let inFlight: Promise<CheckoutOutcome> | null = null;

/**
 * Sends `request`, or re-sends the pending one byte for byte.
 * The body is stored before the call so a closed tab cannot lose it.
 */
export function submitCheckout(request?: InvoiceCreateRequest): Promise<CheckoutOutcome> {
  // A double click joins the first call, so a late reply can never wipe the next customer's cart.
  inFlight ??= send(request).finally(() => { inFlight = null; });
  return inFlight;
}

function writeForShop(targetShopId: string | null, patch: Partial<CartData>): void {
  if (targetShopId === cartStore.getState().shopId) {
    write(patch);
    return;
  }
  if (targetShopId) {
    const next: CartData = { ...read(targetShopId), ...patch };
    localStorage.setItem(storageKey(targetShopId), JSON.stringify(next));
  }
}

async function send(request?: InvoiceCreateRequest): Promise<CheckoutOutcome> {
  const submittedShopId = cartStore.getState().shopId;
  const isRetry = cartStore.getState().pending !== null;
  const body = cartStore.getState().pending ?? request;
  if (!body) throw new Error('Nothing to submit');
  writeForShop(submittedShopId, { pending: body });
  try {
    const { status, data } = await invoiceApi.create(body);
    writeForShop(submittedShopId, emptyCart());
    return { kind: 'completed', invoice: data, replayed: status === 200 };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500) return { kind: 'unknown', error };
    // On a retry, 401 says nothing about the first attempt: keep it pending until signed in again.
    if (error.status === 401 && isRetry) return { kind: 'unknown', error };
    writeForShop(submittedShopId, { pending: null }); // the server refused it, so nothing was saved under this key
    return { kind: 'rejected', error };
  }
}
