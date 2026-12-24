import Papa from 'papaparse';
import { productApi } from '@/api/endpoints';
import type { AttributeDefinition, AttributesJson, ProductImportResponse, ProductImportRow, RowError } from '@/types/api';

export const MAX_ROWS = 500;
export const BASE_COLUMNS = [
  'name', 'barcode', 'sku', 'category', 'unit', 'hsnCode', 'sellingPrice', 'mrp', 'costPrice', 'taxRate',
  'taxInclusive', 'stockQty', 'lowStockThreshold',
] as const;
const NUMERIC = new Set(['sellingPrice', 'mrp', 'costPrice', 'taxRate', 'stockQty', 'lowStockThreshold']);

export interface ParsedImport { rows: ProductImportRow[]; errors: RowError[]; ignoredColumns: string[] }
type Raw = Record<string, unknown>;

export const templateCsv = (attributes: AttributeDefinition[]): string =>
  `${[...BASE_COLUMNS, ...attributes.map((a) => a.key)].join(',')}\r\n`;

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

function toNumber(v: string): number | undefined {
  const cleaned = v.replace(/^₹/, '').replace(/,/g, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function toBoolean(v: string): boolean | undefined {
  const s = v.toLowerCase();
  if (['true', 'yes', 'y', '1'].includes(s)) return true;
  if (['false', 'no', 'n', '0'].includes(s)) return false;
  return undefined;
}

/** Converts untyped records into DTO rows. A bad number would fail the whole request, so catch it here. */
export function toImportRows(records: Raw[], attributes: AttributeDefinition[]): ParsedImport {
  const columns = new Map<string, string>(); // lower-case header -> canonical name
  for (const c of BASE_COLUMNS) columns.set(c.toLowerCase(), c);
  for (const a of attributes) columns.set(a.key.toLowerCase(), a.key);
  const types = new Map(attributes.map((a) => [a.key, a.type]));
  const ignored = new Set<string>();
  const errors: RowError[] = [];

  const rows = records.map((record, index) => {
    const rowNumber = index + 1;
    const row: Record<string, unknown> = Object.fromEntries(BASE_COLUMNS.map((c) => [c, null]));
    const attributesJson: AttributesJson = {};
    const nested = record.attributesJson && typeof record.attributesJson === 'object'
      ? (record.attributesJson as Raw) : {};

    for (const [header, cell] of Object.entries({ ...record, ...nested })) {
      if (header === 'attributesJson') continue;
      const key = columns.get(header.trim().toLowerCase());
      if (!key) { if (header.trim()) ignored.add(header); continue; }
      const value = text(cell);
      if (value === '') continue;
      const fail = (message: string) => errors.push({ rowNumber, field: key, message });
      const type = types.get(key);

      if (NUMERIC.has(key) || type === 'NUMBER') {
        const n = toNumber(value);
        if (n === undefined) fail(`"${value}" is not a number`);
        else if (type) attributesJson[key] = n;
        else row[key] = n;
      } else if (key === 'taxInclusive' || type === 'BOOLEAN') {
        const b = toBoolean(value);
        if (b === undefined) fail('Use yes or no');
        else if (type) attributesJson[key] = b;
        else row[key] = b;
      } else if (key === 'barcode' && /^\d(\.\d+)?e\+\d+$/i.test(value)) {
        fail('Spreadsheet damaged this barcode. Format the column as text and export again.');
      } else if (type) {
        attributesJson[key] = value;
      } else {
        row[key] = key === 'unit' ? value.toUpperCase() : value;
      }
    }
    row.attributesJson = attributesJson;
    return row as unknown as ProductImportRow;
  });

  return { rows, errors, ignoredColumns: [...ignored] };
}

export async function parseImportFile(file: File, attributes: AttributeDefinition[]): Promise<ParsedImport> {
  if (file.size > 1_000_000) throw new Error('The file is larger than 1 MB');
  const content = (await file.text()).replace(/^\uFEFF/, '');
  let records: Raw[];
  if (file.name.toLowerCase().endsWith('.json')) {
    const data: unknown = JSON.parse(content);
    if (!Array.isArray(data) || data.some((r) => !r || typeof r !== 'object')) {
      throw new Error('The JSON file must be an array of product objects');
    }
    records = data as Raw[];
  } else {
    const result = Papa.parse<Raw>(content, { header: true, skipEmptyLines: 'greedy', dynamicTyping: false });
    const broken = result.errors.find((e) => e.type === 'Quotes' || e.code === 'TooManyFields');
    if (broken) throw new Error(`Row ${(broken.row ?? 0) + 1}: ${broken.message}`);
    records = result.data;
  }
  if (records.length === 0) throw new Error('The file has no rows');
  if (records.length > MAX_ROWS) throw new Error(`Split the file: at most ${MAX_ROWS} rows per import`);
  return toImportRows(records, attributes);
}

export const dryRunImport = (rows: ProductImportRow[]): Promise<ProductImportResponse> =>
  productApi.import({ dryRun: true, rows });
/** Not idempotent: never auto-retried. */
export const commitImport = (rows: ProductImportRow[]): Promise<ProductImportResponse> =>
  productApi.import({ dryRun: false, rows });
