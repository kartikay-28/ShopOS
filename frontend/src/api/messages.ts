import type { ErrorCode, ProblemDetail } from '@/types/api';
import { ApiError, NetworkError } from './errors';

const MESSAGES: Record<ErrorCode, (p: ProblemDetail) => string> = {
  VALIDATION_FAILED: (p) =>
    p.errors?.[0] ? `${p.errors[0].field}: ${p.errors[0].message}` : (p.detail ?? 'Please check the entered values.'),
  UNAUTHENTICATED: () => 'Please sign in again. Your cart is saved.',
  INVALID_CREDENTIALS: () => 'Invalid phone number or password.',
  INVALID_PIN: () => 'Incorrect PIN.',
  FORBIDDEN: () => 'You do not have permission to perform this action.',
  DEMO_RESTRICTED: () => 'Not available in the demo shop.',
  DISCOUNT_LIMIT_EXCEEDED: () => 'Discount exceeds the cashier limit.',
  NOT_FOUND: () => 'The requested item was not found.',
  INSUFFICIENT_STOCK: (p) =>
    p.availableQty !== undefined && p.productName
      ? `Only ${p.availableQty} of ${p.productName} left.`
      : (p.detail ?? 'Not enough stock available.'),
  PRICE_CHANGED: (p) =>
    p.serverGrandTotal !== undefined
      ? `Prices changed. New total is ₹${p.serverGrandTotal.toFixed(2)}. Please confirm again.`
      : 'Prices changed. Please review the updated total.',
  STOCK_CHANGED: (p) =>
    p.currentStockQty !== undefined
      ? `Stock changed on the server (now ${p.currentStockQty}).`
      : 'Stock changed on the server. Please review and try again.',
  IDEMPOTENCY_KEY_REUSED: () => 'This request was already used with different details. Check recent records first.',
  DUPLICATE_BARCODE: () => 'Another product already uses this barcode.',
  DUPLICATE_SKU: () => 'Another product already uses this SKU.',
  DUPLICATE_PHONE: () => 'This phone number is already registered.',
  SERIAL_ALREADY_SOLD: (p) =>
    p.serialNumbers?.length
      ? `Serial number already sold: ${p.serialNumbers.join(', ')}.`
      : 'One or more serial numbers have already been sold.',
  CREDIT_LIMIT_EXCEEDED: (p) =>
    p.creditLimit !== undefined && p.udhaarBalance !== undefined
      ? `Exceeds credit limit of ₹${p.creditLimit.toFixed(2)} (current udhaar ₹${p.udhaarBalance.toFixed(2)}).`
      : 'This exceeds the customer credit limit.',
  UDHAAR_REFUND_EXCEEDS_BALANCE: () => 'Udhaar refund cannot exceed the customer’s outstanding balance.',
  RETURN_QUANTITY_EXCEEDED: () => 'Return quantity exceeds what remains on this bill.',
  GST_NOT_REGISTERED: () => 'GSTR-1 export is only available for GST-registered shops.',
  PAYMENT_EXCEEDS_BALANCE: () => 'Payment exceeds the customer’s udhaar balance.',
  CUSTOMER_HAS_BALANCE: () => 'Cannot delete a customer with an outstanding udhaar balance.',
  OWNER_PROTECTED: () => 'The shop owner account cannot be modified or demoted here.',
  PREFIX_LOCKED: () => 'Invoice prefix cannot be changed after invoices have been issued.',
  SHOP_TYPE_LOCKED: () => 'Shop type cannot be changed after products have been added.',
  PRODUCT_LIMIT_REACHED: () => 'Active product limit (5,000) reached.',
  CONCURRENT_UPDATE: () => 'Someone else updated this record at the same time. Please try again.',
  RATE_LIMITED: () => 'Too many attempts. Please wait a moment and try again.',
  PIN_LOCKED: (p) =>
    p.lockedUntil
      ? `Too many wrong PINs. Try again after ${new Date(p.lockedUntil).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}.`
      : 'Too many wrong PINs. Try again later.',
  INTERNAL_ERROR: () => 'Something went wrong on the server. Please try again.',
};

export function messageFor(error: unknown): string {
  if (error instanceof ApiError) return MESSAGES[error.code](error.problem);
  if (error instanceof NetworkError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
