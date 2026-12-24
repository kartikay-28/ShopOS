import { useQuery } from '@tanstack/react-query';
import { Download, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useStore } from 'zustand';
import { analyticsApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { sessionStore } from '@/features/session/sessionStore';
import { istMonth } from '@/lib/dates';
import type { Gstr1Section } from '@/types/enums';

const SECTIONS: { code: Gstr1Section; label: string; desc: string }[] = [
  { code: 'B2B', label: 'B2B', desc: 'Invoices with customer GSTIN, grouped by tax rate' },
  { code: 'B2CS', label: 'B2CS', desc: 'Sales without GSTIN net of returns, by state & rate' },
  { code: 'CDNR', label: 'CDNR', desc: 'Credit notes issued against B2B invoices' },
  { code: 'HSN', label: 'HSN', desc: 'Summary by supply type, HSN, unit & rate' },
  { code: 'DOCS', label: 'DOCS', desc: 'Document serial ranges & counts for invoices / credit notes' },
];

export function GstExportPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const [month, setMonth] = useState(() => istMonth());
  const [downloading, setDownloading] = useState<Gstr1Section | null>(null);

  const isRegular = session?.shop.gstRegistrationType === 'REGULAR';

  const warningsQuery = useQuery({
    queryKey: ['analytics', 'gstr1', 'warnings', month],
    queryFn: () => analyticsApi.gstr1Warnings(month),
    enabled: Boolean(session && isRegular && /^\d{4}-\d{2}$/.test(month)),
  });

  if (!session) return null;

  if (!isRegular) {
    return (
      <div className="panel mx-auto max-w-xl space-y-2 p-6">
        <h2 className="text-xl font-bold text-ink">GSTR-1 working files</h2>
        <p className="text-base text-muted-ink">
          GSTR-1 export is for regular GST shops. Your shop is currently set to{' '}
          <strong>{session.shop.gstRegistrationType}</strong>.
        </p>
      </div>
    );
  }

  const handleDownload = async (section: Gstr1Section) => {
    setDownloading(section);
    try {
      await analyticsApi.gstr1(month, section);
      toast.success(`Downloaded ${section} CSV`);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setDownloading(null);
    }
  };

  const missingHsn = warningsQuery.data?.missingHsn ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="panel space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-ink">GSTR-1 working files</h2>
          <input
            type="month"
            aria-label="Export month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="control w-44"
          />
        </div>

        <p className="rounded-control bg-muted p-3 text-sm text-ink">
          These are working files for your accountant. They are <strong>not</strong> a filed return and have not been verified against the GSTN offline tool&apos;s import templates.
        </p>

        {missingHsn.length > 0 && (
          <div className="space-y-1 rounded-control border border-low bg-low-soft p-3 text-sm text-low" role="alert">
            <p className="flex items-center gap-2 font-semibold">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>
                {missingHsn.length} product{missingHsn.length === 1 ? ' has' : 's have'} no HSN code
              </span>
            </p>
            <p>{missingHsn.map((p) => p.productName).join(', ')}</p>
          </div>
        )}

        <div className="divide-y divide-border rounded-panel border border-border">
          {SECTIONS.map((sec) => (
            <div key={sec.code} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="font-mono font-bold text-ink">{sec.label}</p>
                <p className="text-sm text-muted-ink">{sec.desc}</p>
              </div>
              <Button
                icon={<Download className="size-4" aria-hidden="true" />}
                loading={downloading === sec.code}
                disabled={downloading !== null && downloading !== sec.code}
                onClick={() => void handleDownload(sec.code)}
              >
                Download
              </Button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
