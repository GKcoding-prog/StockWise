import { REPORT_GROUPINGS, type ReportGrouping } from '@stockwise/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAuth } from '@/app/auth';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { Card, ErrorState, SkeletonRows } from '@/components/ui/States';
import { useFormat } from '@/lib/format';
import type { SalesReport } from '@/lib/types';
import { DownloadButtons, KpiTile, ReportTable, SalesBars, type Column } from './ReportParts';
import { PERIOD_PRESETS, localToday, presetRange, type PeriodPreset } from './report-rules';
import { useSalesReport } from './queries';

const TOP_PRODUCTS = 10;

/** UC-55: sales for a period, by day/week/month, payment method, seller, category, product. */
export function SalesReportView() {
  const { t } = useTranslation();
  const f = useFormat();
  const { me } = useAuth();
  const today = localToday(me?.business?.timezone ?? 'Africa/Bujumbura');

  const [preset, setPreset] = useState<PeriodPreset>('last7');
  const [custom, setCustom] = useState(() => presetRange('last7', today));
  const [groupBy, setGroupBy] = useState<ReportGrouping>('day');
  const [allProducts, setAllProducts] = useState(false);

  const range = preset === 'custom' ? custom : presetRange(preset, today);
  const params = { from: range.from, to: range.to, groupBy };
  const query = useSalesReport(params);
  const r = query.data;

  const choosePreset = (p: PeriodPreset) => {
    setPreset(p);
    if (p !== 'custom') {
      const next = presetRange(p, today);
      setCustom(next);
      setGroupBy(next.groupBy);
    }
  };

  const periodLabel = (start: string) =>
    !r || r.groupBy === 'day'
      ? f.date(`${start}T12:00:00Z`)
      : r.groupBy === 'week'
        ? t('reports:sales.weekOf', { date: f.date(`${start}T12:00:00Z`) })
        : new Intl.DateTimeFormat(f.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
            .format(new Date(`${start}T12:00:00Z`))
            .replace(/^./, (c) => c.toUpperCase());

  const pct = (v: string | null | undefined) => (v == null ? '—' : `${f.number(v)} %`);

  /** Short label under a chart bar: 10/11 for days and weeks, "nov. 26" for months. */
  const tickLabel = (start: string) =>
    new Intl.DateTimeFormat(
      f.locale,
      r?.groupBy === 'month'
        ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
        : { day: '2-digit', month: '2-digit', timeZone: 'UTC' },
    ).format(new Date(`${start}T12:00:00Z`));

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end justify-between gap-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-stone-500">{t('reports:filters.period')}</span>
            <Select value={preset} onChange={(e) => choosePreset(e.target.value as PeriodPreset)}>
              {PERIOD_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {t(`reports:presets.${p}`)}
                </option>
              ))}
            </Select>
          </label>
          {preset === 'custom' && (
            <>
              <label className="text-sm">
                <span className="mb-1 block text-xs text-stone-500">
                  {t('reports:filters.from')}
                </span>
                <Input
                  type="date"
                  value={custom.from}
                  max={custom.to}
                  onChange={(e) =>
                    e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))
                  }
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs text-stone-500">{t('reports:filters.to')}</span>
                <Input
                  type="date"
                  value={custom.to}
                  min={custom.from}
                  max={today}
                  onChange={(e) =>
                    e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))
                  }
                />
              </label>
            </>
          )}
          <div className="text-sm">
            <span className="mb-1 block text-xs text-stone-500">
              {t('reports:filters.groupBy')}
            </span>
            <div className="flex rounded-lg border border-stone-300 p-0.5" role="group">
              {REPORT_GROUPINGS.map((g) => (
                <Button
                  key={g}
                  size="sm"
                  variant={groupBy === g ? 'primary' : 'ghost'}
                  aria-pressed={groupBy === g}
                  onClick={() => setGroupBy(g)}
                >
                  {t(`reports:grouping.${g}`)}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <DownloadButtons type="sales-performance" query={params} />
      </Card>

      {query.isPending ? (
        <Card>
          <SkeletonRows rows={6} />
        </Card>
      ) : query.isError ? (
        <Card>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Card>
      ) : (
        <SalesBody
          r={query.data}
          periodLabel={periodLabel}
          tickLabel={tickLabel}
          pct={pct}
          allProducts={allProducts}
          setAllProducts={setAllProducts}
        />
      )}
    </div>
  );
}

function SalesBody({
  r,
  periodLabel,
  tickLabel,
  pct,
  allProducts,
  setAllProducts,
}: {
  r: SalesReport;
  periodLabel: (start: string) => string;
  tickLabel: (start: string) => string;
  pct: (v: string | null | undefined) => string;
  allProducts: boolean;
  setAllProducts: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const s = r.summary;
  const w = r.withCost;
  const money = (v: string | undefined) => f.money(v);

  type PeriodRow = SalesReport['byPeriod'][number];
  const periodCols: Column<PeriodRow>[] = [
    { key: 'period', label: t('reports:sales.col.period'), render: (p) => periodLabel(p.start) },
    {
      key: 'count',
      label: t('reports:sales.col.count'),
      align: 'right',
      render: (p) => f.number(p.salesCount),
    },
    {
      key: 'gross',
      label: t('reports:sales.col.gross'),
      align: 'right',
      hideOnMobile: true,
      render: (p) => money(p.grossTotal),
    },
    {
      key: 'returns',
      label: t('reports:sales.col.returns'),
      align: 'right',
      hideOnMobile: true,
      render: (p) => money(p.returnedTotal),
    },
    {
      key: 'net',
      label: t('reports:sales.col.net'),
      align: 'right',
      render: (p) => money(p.netTotal),
    },
    ...(w
      ? [
          {
            key: 'margin',
            label: t('reports:sales.col.margin'),
            align: 'right' as const,
            render: (p: PeriodRow) => money(p.margin),
          },
        ]
      : []),
  ];

  type ProductRow = SalesReport['products'][number];
  const productCols: Column<ProductRow>[] = [
    {
      key: 'product',
      label: t('reports:sales.col.product'),
      render: (p) => (
        <Link to={`/products/${p.product.id}`} className="hover:underline">
          {p.product.name}
        </Link>
      ),
    },
    {
      key: 'qty',
      label: t('reports:sales.col.quantity'),
      align: 'right',
      render: (p) => f.quantity(p.quantity, p.product.unit),
    },
    {
      key: 'revenue',
      label: t('reports:sales.col.revenue'),
      align: 'right',
      render: (p) => money(p.netRevenue),
    },
    ...(w
      ? [
          {
            key: 'margin',
            label: t('reports:sales.col.margin'),
            align: 'right' as const,
            hideOnMobile: true,
            render: (p: ProductRow) => money(p.margin),
          },
          {
            key: 'marginPct',
            label: t('reports:sales.col.marginPct'),
            align: 'right' as const,
            render: (p: ProductRow) => pct(p.marginPercent),
          },
        ]
      : []),
  ];
  const products = allProducts ? r.products : r.products.slice(0, TOP_PRODUCTS);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          label={t('reports:sales.kpi.net')}
          value={money(s.netTotal)}
          sub={t('reports:sales.kpi.salesCount', { count: s.salesCount })}
        />
        <KpiTile label={t('reports:sales.kpi.basket')} value={money(s.averageSale)} />
        {w ? (
          <KpiTile
            label={t('reports:sales.kpi.margin')}
            value={money(s.margin)}
            sub={t('reports:sales.kpi.marginRate', { rate: pct(s.marginPercent) })}
          />
        ) : (
          <KpiTile label={t('reports:sales.kpi.discounts')} value={money(s.discountTotal)} />
        )}
        <KpiTile
          label={t('reports:sales.kpi.returns')}
          value={money(s.returnedTotal)}
          sub={
            s.voidedCount > 0 ? t('reports:sales.kpi.voided', { count: s.voidedCount }) : undefined
          }
        />
      </div>

      <SalesBars
        title={t('reports:sales.chart')}
        points={r.byPeriod.map((p) => ({
          key: p.start,
          label: periodLabel(p.start),
          tick: tickLabel(p.start),
          value: p.netTotal,
          display: money(p.netTotal),
        }))}
      />

      <ReportTable
        title={t('reports:sales.byPeriod')}
        columns={periodCols}
        rows={r.byPeriod}
        rowKey={(p) => p.start}
        empty={t('reports:empty')}
        totals={{
          period: t('reports:total'),
          count: f.number(s.salesCount),
          gross: money(s.grossTotal),
          returns: money(s.returnedTotal),
          net: money(s.netTotal),
          margin: money(s.margin),
        }}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportTable
          title={t('reports:sales.byPayment')}
          columns={[
            {
              key: 'method',
              label: t('reports:sales.col.method'),
              render: (p) => t(`sales:paymentMethods.${p.method}`),
            },
            {
              key: 'count',
              label: t('reports:sales.col.count'),
              align: 'right',
              render: (p) => f.number(p.salesCount),
            },
            {
              key: 'net',
              label: t('reports:sales.col.net'),
              align: 'right',
              render: (p) => money(p.netTotal),
            },
            {
              key: 'share',
              label: t('reports:sales.col.share'),
              align: 'right',
              render: (p) => pct(p.sharePercent),
            },
          ]}
          rows={r.byPaymentMethod}
          rowKey={(p) => p.method}
          empty={t('reports:empty')}
        />
        <ReportTable
          title={t('reports:sales.bySeller')}
          columns={[
            { key: 'seller', label: t('reports:sales.col.seller'), render: (p) => p.user.name },
            {
              key: 'count',
              label: t('reports:sales.col.count'),
              align: 'right',
              render: (p) => f.number(p.salesCount),
            },
            {
              key: 'net',
              label: t('reports:sales.col.net'),
              align: 'right',
              render: (p) => money(p.netTotal),
            },
            {
              key: 'share',
              label: t('reports:sales.col.share'),
              align: 'right',
              render: (p) => pct(p.sharePercent),
            },
          ]}
          rows={r.bySeller}
          rowKey={(p) => p.user.id}
          empty={t('reports:empty')}
        />
      </div>

      <ReportTable
        title={t('reports:sales.byCategory')}
        columns={[
          {
            key: 'category',
            label: t('reports:sales.col.category'),
            render: (c) => c.category?.name ?? t('reports:noCategory'),
          },
          {
            key: 'revenue',
            label: t('reports:sales.col.revenue'),
            align: 'right',
            render: (c) => money(c.netRevenue),
          },
          ...(w
            ? [
                {
                  key: 'margin',
                  label: t('reports:sales.col.margin'),
                  align: 'right' as const,
                  render: (c: SalesReport['byCategory'][number]) => money(c.margin),
                },
                {
                  key: 'marginPct',
                  label: t('reports:sales.col.marginPct'),
                  align: 'right' as const,
                  render: (c: SalesReport['byCategory'][number]) => pct(c.marginPercent),
                },
              ]
            : []),
        ]}
        rows={r.byCategory}
        rowKey={(c) => c.category?.id ?? 'none'}
        empty={t('reports:empty')}
      />

      <ReportTable
        title={
          allProducts
            ? t('reports:sales.allProducts')
            : t('reports:sales.topProducts', { count: TOP_PRODUCTS })
        }
        columns={productCols}
        rows={products}
        rowKey={(p) => p.product.id}
        empty={t('reports:empty')}
        footer={
          r.products.length > TOP_PRODUCTS && (
            <div className="border-t border-stone-100 px-4 py-2">
              <Button variant="ghost" size="sm" onClick={() => setAllProducts(!allProducts)}>
                {allProducts
                  ? t('reports:sales.showTop', { count: TOP_PRODUCTS })
                  : t('reports:sales.showAll', { count: r.products.length })}
              </Button>
            </div>
          )
        }
      />

      <p className="text-xs text-stone-500">
        {t('reports:sales.noteReturns')}
        {w && ` ${t('reports:sales.noteMargin')}`}
      </p>
    </>
  );
}
