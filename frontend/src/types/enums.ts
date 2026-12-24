export type Role = 'OWNER' | 'MANAGER' | 'CASHIER';
export type ShopType = 'GROCERY' | 'APPAREL' | 'ELECTRONICS' | 'GENERAL';
export type Unit = 'NOS' | 'KGS' | 'GMS' | 'LTR' | 'MLT' | 'MTR' | 'PAC' | 'BOX' | 'DOZ' | 'PRS';
export type GstRegistrationType = 'UNREGISTERED' | 'REGULAR' | 'COMPOSITION';
export type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT';
export type RefundMode = 'CASH' | 'UPI' | 'CARD' | 'UDHAAR';
export type DiscountType = 'AMOUNT' | 'PERCENT';
export type InvoiceStatus = 'COMPLETED' | 'PARTIALLY_RETURNED' | 'RETURNED';
export type MovementType = 'OPENING' | 'SALE' | 'RETURN' | 'PURCHASE' | 'AUDIT_ADJUSTMENT' | 'MANUAL_ADJUSTMENT';
export type ReferenceType = 'INVOICE' | 'RETURN' | 'STOCK_COUNT' | 'IMPORT' | 'PRODUCT';
export type LedgerEntryType = 'OPENING_BALANCE' | 'SALE_CREDIT' | 'PAYMENT' | 'RETURN_CREDIT' | 'ADJUSTMENT';
export type BarcodeSource = 'MANUFACTURER' | 'INTERNAL';
export type AttributeType = 'TEXT' | 'NUMBER' | 'DATE' | 'SELECT' | 'BOOLEAN';
export type Gstr1Section = 'B2B' | 'B2CS' | 'CDNR' | 'HSN' | 'DOCS';

export const FRACTIONAL_UNITS: ReadonlySet<Unit> = new Set<Unit>(['KGS', 'GMS', 'LTR', 'MLT', 'MTR']);
