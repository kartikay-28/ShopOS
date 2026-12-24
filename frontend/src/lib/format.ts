const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const qtyFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

export function formatINR(amount: number): string {
  return inrFormatter.format(amount);
}

export function formatQty(qty: number): string {
  return qtyFormatter.format(qty);
}
