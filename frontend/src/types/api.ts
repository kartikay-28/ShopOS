import type {
  AttributeType, BarcodeSource, DiscountType, GstRegistrationType, InvoiceStatus, LedgerEntryType,
  MovementType, PaymentMode, ReferenceType, RefundMode, Role, ShopType, Unit,
} from './enums';

export type UUID = string;
/** ISO-8601 UTC instant, e.g. "2026-12-24T09:15:30Z". */
export type Instant = string;
/** IST calendar date "YYYY-MM-DD". */
export type LocalDate = string;
export type AttributeValue = string | number | boolean;
export type AttributesJson = Record<string, AttributeValue>;

// ---------- errors ----------
export type ErrorCode =
  | 'VALIDATION_FAILED' | 'UNAUTHENTICATED' | 'INVALID_CREDENTIALS' | 'INVALID_PIN'
  | 'FORBIDDEN' | 'DEMO_RESTRICTED' | 'DISCOUNT_LIMIT_EXCEEDED' | 'NOT_FOUND'
  | 'INSUFFICIENT_STOCK' | 'PRICE_CHANGED' | 'STOCK_CHANGED' | 'IDEMPOTENCY_KEY_REUSED'
  | 'DUPLICATE_BARCODE' | 'DUPLICATE_SKU' | 'DUPLICATE_PHONE' | 'SERIAL_ALREADY_SOLD'
  | 'CREDIT_LIMIT_EXCEEDED' | 'UDHAAR_REFUND_EXCEEDS_BALANCE' | 'RETURN_QUANTITY_EXCEEDED'
  | 'GST_NOT_REGISTERED' | 'PAYMENT_EXCEEDS_BALANCE' | 'CUSTOMER_HAS_BALANCE' | 'OWNER_PROTECTED'
  | 'PREFIX_LOCKED' | 'SHOP_TYPE_LOCKED' | 'PRODUCT_LIMIT_REACHED' | 'CONCURRENT_UPDATE'
  | 'RATE_LIMITED' | 'PIN_LOCKED' | 'INTERNAL_ERROR';

export interface FieldError { field: string; message: string }

export interface ProblemDetail {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  instance?: string;
  code: ErrorCode;
  errors?: FieldError[];
  productId?: UUID;
  productName?: string;
  availableQty?: number;
  requestedQty?: number;
  serverGrandTotal?: number;
  currentStockQty?: number;
  serialNumbers?: string[];
  creditLimit?: number;
  udhaarBalance?: number;
  lockedUntil?: Instant;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

// ---------- auth & staff ----------
export interface RegisterRequest { fullName: string; phone: string; password: string; shopName: string; stateCode: string }
export interface LoginRequest { phone: string; password: string }
export interface PinSwitchRequest { userId: UUID; pin: string }
export interface DemoLoginRequest { shopType: ShopType }
export interface UserResponse {
  id: UUID; fullName: string; phone: string | null; role: Role; isActive: boolean; hasPin: boolean;
  lastLoginAt: Instant | null; createdAt: Instant;
}
export interface SwitchableUserResponse { id: UUID; fullName: string; role: Role }
export interface AuthResponse { token: string; expiresAt: Instant; user: UserResponse; shop: ShopResponse }
export interface MeResponse { user: UserResponse; shop: ShopResponse }
export interface StaffCreateRequest { fullName: string; role: Role; pin: string; phone: string | null; password: string | null }
export interface StaffUpdateRequest { fullName: string; role: Role; isActive: boolean; phone: string | null; password: string | null }
export interface PinUpdateRequest { pin: string }

// ---------- shop & media ----------
export interface ShopFeatures {
  trackExpiry: boolean; trackSizeColor: boolean; trackWarranty: boolean;
  trackSerialNumbers: boolean; allowFractionalQty: boolean;
}
export interface AttributeDefinition {
  key: string; label: string; type: AttributeType; required: boolean; options: string[] | null;
}
export interface ShopDefaults { unit: Unit; taxRate: number; taxInclusive: boolean; lowStockThreshold: number }
export interface ShopBilling {
  roundOffToRupee: boolean; maxCashierDiscountPercent: number;
  allowCashierQuickCreate: boolean; receiptFooter: string | null;
}
export interface ShopConfig {
  schemaVersion: number;
  features: ShopFeatures;
  productAttributes: AttributeDefinition[];
  categories: string[];
  defaults: ShopDefaults;
  billing: ShopBilling;
}
export interface ShopResponse {
  id: UUID; name: string; shopType: ShopType; phone: string | null; addressLine: string | null;
  city: string | null; stateCode: string; pincode: string | null;
  gstRegistrationType: GstRegistrationType; gstin: string | null; upiId: string | null;
  upiPayeeName: string | null; invoicePrefix: string; configJson: ShopConfig;
  onboardingCompleted: boolean; isDemo: boolean;
}
export interface ShopUpdateRequest {
  name: string; phone: string | null; addressLine: string | null; city: string | null; stateCode: string;
  pincode: string | null; gstRegistrationType: GstRegistrationType; gstin: string | null;
  upiId: string | null; upiPayeeName: string | null; invoicePrefix: string;
}
export interface ShopTypeRequest { shopType: ShopType }
export interface ShopPresetResponse { shopType: ShopType; configJson: ShopConfig }
export interface MediaSignatureResponse {
  cloudName: string; apiKey: string; timestamp: number; publicId: string;
  allowedFormats: string; signature: string; uploadUrl: string;
}

// ---------- catalog & inventory ----------
export interface ProductResponse {
  id: UUID; name: string; sku: string | null; barcode: string | null; barcodeSource: BarcodeSource | null;
  category: string | null; unit: Unit; hsnCode: string | null; sellingPrice: number; mrp: number | null;
  /** Absent (not null) for CASHIER. */
  costPrice?: number;
  taxRate: number; taxInclusive: boolean; stockQty: number; lowStockThreshold: number;
  imageUrl: string | null; imagePublicId: string | null; attributesJson: AttributesJson;
  isActive: boolean; createdAt: Instant; updatedAt: Instant;
}
export interface ProductUpdateRequest {
  name: string; sku: string | null; barcode: string | null; category: string | null; unit: Unit;
  hsnCode: string | null; sellingPrice: number; mrp: number | null; costPrice: number; taxRate: number;
  taxInclusive: boolean; lowStockThreshold: number; attributesJson: AttributesJson;
}
export interface ProductCreateRequest extends ProductUpdateRequest { stockQty: number }
export interface QuickProductRequest {
  name: string; barcode: string | null; unit: Unit; sellingPrice: number; taxRate: number; stockQty: number;
}
export interface CatalogResponse { serverTime: Instant; products: ProductResponse[] }
export interface ProductImageRequest { imageUrl: string; imagePublicId: string }
export interface BarcodeBatchRequest { productIds: UUID[] }
export interface ProductImportRow {
  name: string | null; barcode: string | null; sku: string | null; category: string | null;
  unit: string | null; hsnCode: string | null; sellingPrice: number | null; mrp: number | null;
  costPrice: number | null; taxRate: number | null; taxInclusive: boolean | null; stockQty: number | null;
  lowStockThreshold: number | null; attributesJson: AttributesJson | null;
}
export interface ProductImportRequest { dryRun: boolean; rows: ProductImportRow[] }
export interface RowError { rowNumber: number; field: string; message: string }
export interface ProductImportResponse {
  dryRun: boolean; totalRows: number; validRows: number; createdCount: number; errors: RowError[];
}
export interface StockCountRequest { productId: UUID; countedQty: number; expectedStockQty: number; note: string | null }
export interface StockAdjustmentRequest {
  productId: UUID; newStockQty: number; expectedStockQty: number;
  movementType: Extract<MovementType, 'PURCHASE' | 'MANUAL_ADJUSTMENT'>; note: string | null;
}
export interface StockChangeResponse {
  movementId: UUID; productId: UUID; productName: string; stockBefore: number; stockAfter: number;
  quantityDelta: number; createdAt: Instant;
}
export interface MovementResponse {
  id: UUID; productId: UUID; productName: string; movementType: MovementType; quantityDelta: number;
  stockBefore: number; stockAfter: number; referenceType: ReferenceType | null; referenceId: UUID | null;
  note: string | null; createdBy: UUID; createdByName: string; createdAt: Instant;
}

// ---------- customers ----------
export interface CustomerRequest {
  name: string; phone: string | null; gstin: string | null; addressLine: string | null; creditLimit: number | null;
}
export interface CustomerResponse {
  id: UUID; name: string; phone: string | null; gstin: string | null; addressLine: string | null;
  udhaarBalance: number; creditLimit: number | null; isActive: boolean; createdAt: Instant; updatedAt: Instant;
}
export interface LedgerEntryResponse {
  id: UUID; customerId: UUID; entryType: LedgerEntryType; amount: number; balanceAfter: number;
  paymentMode: PaymentMode | null; referenceType: ReferenceType | null; referenceId: UUID | null;
  referenceNumber: string | null; note: string | null; createdBy: UUID; createdByName: string; createdAt: Instant;
}
export interface UdhaarPaymentRequest {
  idempotencyKey: UUID; amount: number; paymentMode: Extract<PaymentMode, 'CASH' | 'UPI' | 'CARD'>; note: string | null;
}
export interface LedgerAdjustmentRequest {
  idempotencyKey: UUID; entryType: Extract<LedgerEntryType, 'OPENING_BALANCE' | 'ADJUSTMENT'>;
  amount: number; note: string;
}

// ---------- billing ----------
export interface CartItemRequest {
  productId: UUID; quantity: number; lineDiscountAmount: number; serialNumbers: string[];
}
export interface BillDiscountRequest { type: DiscountType; value: number }
export interface InvoicePreviewRequest {
  items: CartItemRequest[]; billDiscount: BillDiscountRequest | null; customerId: UUID | null;
}
export interface PreviewItemResponse {
  lineNo: number; productId: UUID; productNameSnapshot: string; unitSnapshot: Unit; quantity: number;
  unitPrice: number; grossAmount: number; lineDiscountAmount: number; billDiscountShare: number;
  taxRate: number; taxInclusive: boolean; taxableAmount: number; cgstAmount: number; sgstAmount: number;
  lineTotal: number;
}
export interface BillTotals {
  subtotal: number; lineDiscountTotal: number; billDiscountAmount: number; taxableAmount: number;
  cgstAmount: number; sgstAmount: number; taxAmount: number; roundOff: number; grandTotal: number;
}
export interface InvoicePreviewResponse extends BillTotals { items: PreviewItemResponse[] }
export interface PaymentSplit { mode: Exclude<PaymentMode, 'SPLIT'>; amount: number; reference: string | null }
export interface PaymentDetails { splits: PaymentSplit[]; cashTendered: number | null; changeReturned: number | null }
export interface InvoiceCreateRequest {
  idempotencyKey: UUID; expectedGrandTotal: number; customerId: UUID | null; items: CartItemRequest[];
  billDiscount: BillDiscountRequest | null; paymentDetails: PaymentDetails;
}
export interface InvoiceItemResponse {
  id: UUID; productId: UUID; lineNo: number; productNameSnapshot: string; barcodeSnapshot: string | null;
  hsnCodeSnapshot: string | null; unitSnapshot: Unit; quantity: number; unitPrice: number;
  mrpSnapshot: number | null; costPriceSnapshot?: number; taxRate: number; taxInclusive: boolean;
  grossAmount: number; lineDiscountAmount: number; billDiscountShare: number; taxableAmount: number;
  cgstAmount: number; sgstAmount: number; lineTotal: number; serialNumbers: string[]; returnedQuantity: number;
}
export interface InvoiceResponse extends BillTotals {
  id: UUID; invoiceNumber: string; financialYear: string; publicToken: string; publicUrl: string;
  idempotencyKey: UUID; customerId: UUID | null; customerNameSnapshot: string | null;
  customerPhoneSnapshot: string | null; customerGstinSnapshot: string | null;
  gstRegistrationTypeSnapshot: GstRegistrationType; createdBy: UUID; createdByName: string;
  paymentMode: PaymentMode; paidAmount: number; creditAmount: number; paymentDetails: PaymentDetails;
  status: InvoiceStatus; items: InvoiceItemResponse[]; createdAt: Instant; updatedAt: Instant;
}
export interface InvoiceSummaryResponse {
  id: UUID; invoiceNumber: string; customerNameSnapshot: string | null; grandTotal: number;
  paymentMode: PaymentMode; creditAmount: number; status: InvoiceStatus; createdByName: string; createdAt: Instant;
}
export interface ReturnLineRequest { invoiceItemId: UUID; quantity: number; restocked: boolean; serialNumbers: string[] }
export interface ReturnPreviewRequest { items: ReturnLineRequest[] }
export interface ReturnCreateRequest {
  idempotencyKey: UUID; refundMode: RefundMode; reason: string; items: ReturnLineRequest[];
}
export interface ReturnItemResponse {
  /** null in a preview. */
  id: UUID | null;
  invoiceItemId: UUID; productId: UUID; productNameSnapshot: string; quantity: number; restocked: boolean;
  taxableAmount: number; cgstAmount: number; sgstAmount: number; lineTotal: number; serialNumbers: string[];
}
export interface ReturnAmounts {
  taxableAmount: number; cgstAmount: number; sgstAmount: number; taxAmount: number;
  roundOff: number; refundTotal: number;
}
export interface ReturnPreviewResponse extends ReturnAmounts { items: ReturnItemResponse[] }
export interface ReturnResponse extends ReturnAmounts {
  id: UUID; invoiceId: UUID; returnNumber: string; financialYear: string; refundMode: RefundMode;
  reason: string; createdBy: UUID; createdByName: string; createdAt: Instant; items: ReturnItemResponse[];
}
export interface PublicShop {
  name: string; addressLine: string | null; city: string | null; stateCode: string; pincode: string | null;
  phone: string | null; gstin: string | null; receiptFooter: string | null;
}
export interface PublicBillItem {
  lineNo: number; productNameSnapshot: string; hsnCodeSnapshot: string | null; unitSnapshot: Unit;
  quantity: number; unitPrice: number; lineDiscountAmount: number; billDiscountShare: number; taxRate: number;
  taxableAmount: number; cgstAmount: number; sgstAmount: number; lineTotal: number;
  serialNumbers: string[]; returnedQuantity: number;
}
export interface PublicPayment { mode: PaymentMode; amount: number }
export interface PublicReturn { returnNumber: string; refundTotal: number; createdAt: Instant }
export interface PublicBillResponse extends BillTotals {
  shop: PublicShop; invoiceNumber: string; createdAt: Instant;
  gstRegistrationTypeSnapshot: GstRegistrationType; customerNameSnapshot: string | null;
  customerPhoneMasked: string | null; items: PublicBillItem[]; paymentMode: PaymentMode; paidAmount: number;
  creditAmount: number; payments: PublicPayment[]; status: InvoiceStatus; returns: PublicReturn[]; isDemo: boolean;
}

// ---------- analytics ----------
export interface PaymentModeTotal { mode: PaymentMode; amount: number }
export interface DailySales { date: LocalDate; netSales: number; billCount: number }
export interface TopProduct { productId: UUID; productName: string; quantity: number; netSales: number }
export interface DashboardResponse {
  from: LocalDate; to: LocalDate; netSales: number; billCount: number; averageBill: number; grossProfit: number;
  paymentSplit: PaymentModeTotal[]; salesTrend: DailySales[]; topProducts: TopProduct[];
  lowStockCount: number; udhaarOutstanding: number;
}
export interface UdhaarSummaryResponse { totalOutstanding: number; customers: CustomerResponse[] }
export interface MissingHsn { productId: UUID; productName: string }
export interface Gstr1WarningsResponse { month: string; missingHsn: MissingHsn[] }
