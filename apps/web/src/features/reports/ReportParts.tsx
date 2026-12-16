import type { ReportType } from '@stockwise/shared';
import { Download, FileText } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMe } from '@/app/auth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/States';
import { useErrorMessage } from '@/lib/errors';
import { barScale } from './report-rules';
import { useDownloadReport } from './queries';

export function KpiTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <Card className="p-4">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold tabular">{value}</p>
      {sub && <p className="truncate text-xs text-stone-500">{sub}</p>}
    </Card>
  );
}

export interface Column<Row> {
  key: string;
  label: string;
  align?: 'right';
  render: (row: Row) => ReactNode;
  /** Hidden on small screens, to keep the essentials readable on a phone. */
  hideOnMobile?: boolean;
}

/** A plain report table with an optional totals row. */
export function ReportTable<Row>({
  title,
  columns,
  rows,
  rowKey,
  totals,
  empty,
  footer,
}: {
  title: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  totals?: Record<string, ReactNode>;
  empty: string;
  footer?: ReactNode;
}) {
  const cls = (c: Column<Row>) =>
    `px-4 py-2 ${c.align === 'right' ? 'text-right tabular whitespace-nowrap' : ''} ${c.hideOnMobile ? 'hidden sm:table-cell' : ''}`;
  return (
    <Card>
      <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-stone-500">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium tracking-wide text-stone-500 uppercase">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className={cls(c)}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((c) => (
                    <td key={c.key} className={cls(c)}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {totals && (
              <tfoot className="border-t border-stone-300 font-semibold">
                <tr>
                  {columns.map((c) => (
                    <td key={c.key} className={cls(c)}>
                      {totals[c.key] ?? ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {footer}
    </Card>
  );
}

/**
 * Net sales per period as bars. Each bar has a text label and a title for screen readers,
 * so the chart is never the only way to read a number (docs/06 accessibility).
 */
export function SalesBars({
  title,
  points,
}: {
  title: string;
  /** `tick` is the short label under the bar; `label` the full one for screen readers. */
  points: { key: string; label: string; tick: string; value: string; display: string }[];
}) {
  const scale = barScale(points.map((p) => p.value));
  const dense = points.length > 14;
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      <div className="flex h-44 items-end gap-1" role="list">
        {points.map((p, i) => (
          <div
            key={p.key}
            role="listitem"
            aria-label={`${p.label} : ${p.display}`}
            title={`${p.label} : ${p.display}`}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
          >
            <div
              className="rounded-t bg-brand-600/80 transition-[height]"
              style={{ height: `${Math.max(scale[i] * 100, scale[i] > 0 ? 2 : 0)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-stone-500" aria-hidden>
        {points.map((p, i) => (
          <span
            key={p.key}
            className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap"
          >
            {!dense || i % Math.ceil(points.length / 10) === 0 ? p.tick : ''}
          </span>
        ))}
      </div>
    </Card>
  );
}

/** PDF (Business plan) and CSV downloads, in the language the app is shown in. */
export function DownloadButtons({
  type,
  query,
}: {
  type: ReportType;
  query?: Record<string, string | undefined>;
}) {
  const { t } = useTranslation();
  const { features } = useMe();
  const download = useDownloadReport();
  const errorMessage = useErrorMessage();
  const pending = download.isPending ? download.variables?.format : undefined;
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {features.includes('pdfReports') && (
          <Button
            variant="secondary"
            icon={<FileText className="size-4" />}
            loading={pending === 'pdf'}
            onClick={() => download.mutate({ type, format: 'pdf', query })}
          >
            {t('reports:download.pdf')}
          </Button>
        )}
        <Button
          variant="secondary"
          icon={<Download className="size-4" />}
          loading={pending === 'csv'}
          onClick={() => download.mutate({ type, format: 'csv', query })}
        >
          {t('reports:download.csv')}
        </Button>
      </div>
      {download.isError && (
        <p className="text-sm text-red-700" role="alert">
          {errorMessage(download.error)}
        </p>
      )}
    </div>
  );
}
