import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, TriangleAlert, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { useStore } from 'zustand';
import { ApiError, NetworkError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { refreshCatalog } from '@/features/catalog/catalog';
import { sessionStore } from '@/features/session/sessionStore';
import type { ProductImportRow, RowError } from '@/types/api';
import { commitImport, dryRunImport, MAX_ROWS, parseImportFile, templateCsv } from './csvImport';

type ImportStage = 'idle' | 'checking' | 'ready' | 'committing' | 'done' | 'unknown';

export function ImportPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<ImportStage>('idle');
  const [fileName, setFileName] = useState<string>('');
  const [isCsv, setIsCsv] = useState(true);
  const [rows, setRows] = useState<ProductImportRow[]>([]);
  const [ignoredColumns, setIgnoredColumns] = useState<string[]>([]);
  const [errors, setErrors] = useState<RowError[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [validRows, setValidRows] = useState(0);
  const [createdCount, setCreatedCount] = useState(0);
  const [topError, setTopError] = useState<string | null>(null);

  if (!session) return null;
  const attributes = session.shop.configJson.productAttributes;

  const reset = () => {
    setStage('idle');
    setFileName('');
    setRows([]);
    setIgnoredColumns([]);
    setErrors([]);
    setTotalRows(0);
    setValidRows(0);
    setCreatedCount(0);
    setTopError(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const downloadTemplate = () => {
    const csv = '\uFEFF' + templateCsv(attributes);
    const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = 'shopos-products-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1_000);
  };

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    reset();
    setFileName(file.name);
    const csv = !file.name.toLowerCase().endsWith('.json');
    setIsCsv(csv);
    setStage('checking');

    try {
      const parsed = await parseImportFile(file, attributes);
      setRows(parsed.rows);
      setIgnoredColumns(parsed.ignoredColumns);
      setTotalRows(parsed.rows.length);

      if (parsed.errors.length > 0) {
        setErrors(parsed.errors);
        setValidRows(0);
        setStage('idle');
        return;
      }

      const dry = await dryRunImport(parsed.rows);
      setTotalRows(dry.totalRows);
      setValidRows(dry.validRows);
      setErrors(dry.errors);
      setStage(dry.errors.length === 0 ? 'ready' : 'idle');
    } catch (err) {
      setTopError(messageFor(err));
      setStage('idle');
    }
  };

  const handleCommit = async () => {
    if (stage !== 'ready' || rows.length === 0) return;
    setStage('committing');
    setTopError(null);
    try {
      const result = await commitImport(rows);
      if (result.errors.length > 0) {
        setErrors(result.errors);
        setValidRows(result.validRows);
        setStage('idle');
        return;
      }
      setCreatedCount(result.createdCount);
      await refreshCatalog(queryClient);
      toast.success(`Imported ${result.createdCount} products`);
      setStage('done');
    } catch (err) {
      if (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500)) {
        setStage('unknown');
        void refreshCatalog(queryClient);
      } else {
        setTopError(messageFor(err));
        setStage('ready');
      }
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/inventory"
            className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Stock</span>
          </Link>
          <h2 className="text-xl font-bold text-ink">Import products</h2>
        </div>
        <Button icon={<Download className="size-4" aria-hidden="true" />} onClick={downloadTemplate}>
          Download template
        </Button>
      </div>

      <section className="panel space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            icon={<Upload className="size-4" aria-hidden="true" />}
            loading={stage === 'checking'}
            disabled={stage === 'committing'}
            onClick={() => fileRef.current?.click()}
          >
            {fileName ? 'Choose another file' : 'Choose CSV or JSON file'}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            className="sr-only"
            onChange={(e) => void handleFile(e)}
          />
          <span className="text-sm text-muted-ink">Max {MAX_ROWS} rows, 1 MB</span>
        </div>

        {fileName && <p className="text-sm font-medium text-ink">File: {fileName}</p>}

        {ignoredColumns.length > 0 && (
          <p className="flex items-center gap-2 rounded-control border border-low bg-low-soft p-3 text-sm text-low">
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            <span>Ignored columns: {ignoredColumns.join(', ')}</span>
          </p>
        )}

        {topError && (
          <p className="rounded-control border border-danger bg-expired-soft p-3 text-sm font-semibold text-expired" role="alert">
            {topError}
          </p>
        )}

        {stage === 'unknown' && (
          <div className="space-y-3 rounded-control border border-low bg-low-soft p-4 text-low" role="alert">
            <p className="font-semibold">
              We couldn't confirm the import. Check your stock list before trying again.
            </p>
            <Link
              to="/inventory"
              className="inline-flex min-h-11 items-center rounded-control border border-current bg-surface px-4 text-sm font-semibold text-ink"
            >
              Open stock list
            </Link>
          </div>
        )}

        {stage === 'done' && (
          <div className="space-y-3 rounded-control border border-paid bg-paid-soft p-4 text-paid" role="status">
            <p className="font-semibold">Imported {createdCount} products successfully.</p>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/inventory"
                className="inline-flex min-h-11 items-center rounded-control bg-primary px-4 text-sm font-semibold text-on-primary"
              >
                View stock
              </Link>
              <Button onClick={reset}>Import another file</Button>
            </div>
          </div>
        )}

        {totalRows > 0 && stage !== 'done' && stage !== 'unknown' && (
          <p className="num text-base font-medium text-ink">
            Checked {totalRows} rows: {validRows} ready{errors.length > 0 ? `, ${errors.length} problem${errors.length === 1 ? '' : 's'} to fix` : ''}.
          </p>
        )}

        {errors.length > 0 && (
          <div className="space-y-2">
            <div className="hidden overflow-x-auto rounded-panel border border-border lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/60 font-semibold text-muted-ink">
                    <th className="px-3 py-2">{isCsv ? 'CSV row' : 'Item'}</th>
                    <th className="px-3 py-2">Field</th>
                    <th className="px-3 py-2">Problem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {errors.map((err, i) => (
                    <tr key={i}>
                      <td className="num px-3 py-2 font-semibold">{isCsv ? err.rowNumber + 1 : err.rowNumber}</td>
                      <td className="px-3 py-2 font-mono">{err.field}</td>
                      <td className="px-3 py-2 text-expired">{err.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 lg:hidden">
              {errors.map((err, i) => (
                <div key={i} className="rounded-control border border-danger bg-expired-soft p-3 text-sm">
                  <p className="font-semibold text-ink">
                    {isCsv ? `Row ${err.rowNumber + 1}` : `Item ${err.rowNumber}`} · <span className="font-mono">{err.field}</span>
                  </p>
                  <p className="text-expired">{err.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {stage === 'ready' && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button onClick={reset}>Cancel</Button>
            <Button variant="primary" size="lg" onClick={() => void handleCommit()}>
              Import {totalRows} products
            </Button>
          </div>
        )}

        {stage === 'committing' && (
          <div className="flex justify-end border-t border-border pt-4">
            <Button variant="primary" size="lg" loading>
              Importing…
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
