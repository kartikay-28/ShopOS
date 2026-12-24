/** Port of BarcodeNormalizer (PRD §4.5). Returns null for an unusable value. */
export function normalizeBarcode(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  // eslint-disable-next-line no-control-regex
  let s = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (/^0\d{12}$/.test(s)) s = s.slice(1);
  if (/^shp-/i.test(s)) s = s.toUpperCase();
  return /^[A-Za-z0-9._-]{4,48}$/.test(s) ? s : null;
}
