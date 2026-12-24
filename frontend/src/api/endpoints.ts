import type * as T from '@/types/api';
import type { Gstr1Section, MovementType, ShopType } from '@/types/enums';
import { api, apiDownload, apiWithStatus } from './client';

const v1 = '/api/v1';
const post = <R>(path: string, body?: unknown, idempotent = false) =>
  api<R>(v1 + path, { method: 'POST', body, idempotent });
const put = <R>(path: string, body?: unknown) => api<R>(v1 + path, { method: 'PUT', body, idempotent: true });
const del = <R>(path: string) => api<R>(v1 + path, { method: 'DELETE', idempotent: true });
const get = <R>(path: string, query?: Record<string, string | number | boolean | null | undefined>, signal?: AbortSignal) =>
  api<R>(v1 + path, { query, signal });
const open = <R>(path: string, body: unknown) =>
  api<R>(v1 + path, { method: 'POST', body, auth: false });

export const authApi = {
  register: (b: T.RegisterRequest) => open<T.AuthResponse>('/auth/register', b),
  login: (b: T.LoginRequest) => open<T.AuthResponse>('/auth/login', b),
  demoLogin: (shopType: ShopType) =>
    api<T.AuthResponse>(`${v1}/auth/demo-login`, { method: 'POST', body: { shopType }, auth: false, idempotent: true }),
  pinSwitch: (b: T.PinSwitchRequest) => post<T.AuthResponse>('/auth/pin-switch', b),
  me: () => get<T.MeResponse>('/auth/me'),
  updateOwnPin: (b: T.PinUpdateRequest) => put<void>('/auth/me/pin', b),
};

export const staffApi = {
  list: () => get<T.UserResponse[]>('/staff'),
  switchable: () => get<T.SwitchableUserResponse[]>('/staff/switchable'),
  create: (b: T.StaffCreateRequest) => post<T.UserResponse>('/staff', b),
  update: (id: string, b: T.StaffUpdateRequest) => put<T.UserResponse>(`/staff/${id}`, b),
  setPin: (id: string, b: T.PinUpdateRequest) => put<void>(`/staff/${id}/pin`, b),
};

export const shopApi = {
  get: () => get<T.ShopResponse>('/shop'),
  update: (b: T.ShopUpdateRequest) => put<T.ShopResponse>('/shop', b),
  presets: () => get<T.ShopPresetResponse[]>('/shop/presets'),
  changeType: (shopType: ShopType) => put<T.ShopResponse>('/shop/type', { shopType }),
  updateConfig: (b: T.ShopConfig) => put<T.ShopResponse>('/shop/config', b),
  completeOnboarding: () => post<T.ShopResponse>('/shop/onboarding/complete', undefined, true),
  mediaSignature: () => post<T.MediaSignatureResponse>('/media/signature', undefined, true),
};

export const productApi = {
  list: (q: {
    q?: string; category?: string; lowStock?: boolean; missingImage?: boolean; missingBarcode?: boolean;
    page?: number; size?: number;
  }) => get<T.PageResponse<T.ProductResponse>>('/products', q),
  catalog: (updatedSince?: string, signal?: AbortSignal) =>
    get<T.CatalogResponse>('/products/catalog', { updatedSince }, signal),
  search: (q: string, limit = 20, signal?: AbortSignal) =>
    get<T.ProductResponse[]>('/products/search', { q, limit }, signal),
  byBarcode: (code: string) => get<T.ProductResponse>(`/products/barcode/${encodeURIComponent(code)}`),
  get: (id: string) => get<T.ProductResponse>(`/products/${id}`),
  create: (b: T.ProductCreateRequest) => post<T.ProductResponse>('/products', b),
  quickCreate: (b: T.QuickProductRequest) => post<T.ProductResponse>('/products/quick', b),
  update: (id: string, b: T.ProductUpdateRequest) => put<T.ProductResponse>(`/products/${id}`, b),
  remove: (id: string) => del<void>(`/products/${id}`),
  assignBarcode: (id: string) => post<T.ProductResponse>(`/products/${id}/barcode`, undefined, true),
  assignBarcodes: (productIds: string[]) => post<T.ProductResponse[]>('/products/barcodes', { productIds }, true),
  setImage: (id: string, b: T.ProductImageRequest) => put<T.ProductResponse>(`/products/${id}/image`, b),
  removeImage: (id: string) => del<T.ProductResponse>(`/products/${id}/image`),
  import: (b: T.ProductImportRequest) => post<T.ProductImportResponse>('/products/import', b, b.dryRun),
};

export const inventoryApi = {
  stockCount: (b: T.StockCountRequest) => post<T.StockChangeResponse>('/inventory/stock-counts', b),
  adjust: (b: T.StockAdjustmentRequest) => post<T.StockChangeResponse>('/inventory/adjustments', b),
  movements: (q: { productId?: string; movementType?: MovementType; page?: number; size?: number }) =>
    get<T.PageResponse<T.MovementResponse>>('/inventory/movements', q),
};

export const customerApi = {
  list: (q: { q?: string; page?: number; size?: number }) =>
    get<T.PageResponse<T.CustomerResponse>>('/customers', q),
  create: (b: T.CustomerRequest) => post<T.CustomerResponse>('/customers', b),
  get: (id: string) => get<T.CustomerResponse>(`/customers/${id}`),
  update: (id: string, b: T.CustomerRequest) => put<T.CustomerResponse>(`/customers/${id}`, b),
  remove: (id: string) => del<void>(`/customers/${id}`),
  ledger: (id: string, q: { page?: number; size?: number }) =>
    get<T.PageResponse<T.LedgerEntryResponse>>(`/customers/${id}/ledger`, q),
  pay: (id: string, b: T.UdhaarPaymentRequest) =>
    post<T.LedgerEntryResponse>(`/customers/${id}/payments`, b, true),
  adjust: (id: string, b: T.LedgerAdjustmentRequest) =>
    post<T.LedgerEntryResponse>(`/customers/${id}/ledger-adjustments`, b, true),
};

export const invoiceApi = {
  preview: (b: T.InvoicePreviewRequest) => post<T.InvoicePreviewResponse>('/invoices/preview', b, true),
  create: (b: T.InvoiceCreateRequest) =>
    apiWithStatus<T.InvoiceResponse>(`${v1}/invoices`, { method: 'POST', body: b, idempotent: true }),
  list: (q: { from?: string; to?: string; q?: string; customerId?: string; page?: number; size?: number }) =>
    get<T.PageResponse<T.InvoiceSummaryResponse>>('/invoices', q),
  get: (id: string) => get<T.InvoiceResponse>(`/invoices/${id}`),
  returns: (id: string) => get<T.ReturnResponse[]>(`/invoices/${id}/returns`),
  previewReturn: (id: string, b: T.ReturnPreviewRequest) =>
    post<T.ReturnPreviewResponse>(`/invoices/${id}/returns/preview`, b, true),
  createReturn: (id: string, b: T.ReturnCreateRequest) =>
    post<T.ReturnResponse>(`/invoices/${id}/returns`, b, true),
  publicBill: (token: string) =>
    api<T.PublicBillResponse>(`${v1}/public/bills/${encodeURIComponent(token)}`, { auth: false }),
};

export const analyticsApi = {
  dashboard: (from?: string, to?: string) => get<T.DashboardResponse>('/analytics/dashboard', { from, to }),
  lowStock: () => get<T.ProductResponse[]>('/analytics/low-stock'),
  udhaar: () => get<T.UdhaarSummaryResponse>('/analytics/udhaar'),
  expiring: () => get<T.ProductResponse[]>('/analytics/expiring'),
  gstr1: (month: string, section: Gstr1Section) => apiDownload(`${v1}/analytics/gstr1`, { month, section }),
  gstr1Warnings: (month: string) => get<T.Gstr1WarningsResponse>('/analytics/gstr1/warnings', { month }),
};
