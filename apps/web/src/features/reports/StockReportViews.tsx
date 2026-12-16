import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAuth } from '@/app/auth';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Card, ErrorState, SkeletonRows } from '@/components/ui/States';
import { useFormat } from '@/lib/format';
import type { InventorySummaryReport, ReportStockStatus } from '@/lib/types';
import { DownloadButtons, KpiTile, ReportTable } from './ReportParts';
import { localToday } from './report-rules';
import { useInventorySummaryReport, useStockValuationReport } from './queries';

/** Stock value at weighted average cost, now or at the end of a past day (docs/04 §9). */
export function StockValuationView() {
  const { t } = useTranslation();
  const f = useFormat();
  const { me } = useAuth();
  const today = localToday(me?.business?.timezone ?? 'Africa/Bujumbura');
  const [asOf, setAsOf] = useState<string | null>(null);
  const query = useStockValuationReport(asOf, true);

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end justify-between gap-3 p-4">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-stone-500">{t('reports:valuation.asOf')}</span>
          <div className="flex gap-2">
            <Input
              type="date"
              value={asOf ?? ''}
              max={today}
              onChange={(e) => setAsOf(e.target.value || null)}
            />
            {asOf && (
              <Button variant="ghost" onClick={() => setAsOf(null)}>
                {t('reports:valuation.now')}
              </Button>
            )}
          </div>
        </label>
        <DownloadButtons type="stock-valuation" query={{ asOf: asOf ?? undefined }} />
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
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile
              label={t('reports:valuation.total')}
              value={f.money(query.data.totalValue)}
              sub={
                query.data.asOf
                  ? f.date(`${query.data.asOf}T12:00:00Z`)
                  : t('reports:valuation.now')
              }
            />
            <KpiTile
              label={t('reports:valuation.products')}
              value={f.number(query.data.productCount)}
            />
          </div>
          <ReportTable
            title={t('reports:valuation.byCategory')}
            columns={[
              {
                key: 'category',
                label: t('reports:valuation.col.category'),
                render: (c) => c.category?.name ?? t('reports:noCategory'),
              },
              {
                key: 'products',
                label: t('reports:valuation.col.products'),
                align: 'right',
                render: (c) => f.number(c.productCount),
              },
              {
                key: 'value',
                label: t('reports:valuation.col.value'),
                align: 'right',
                render: (c) => f.money(c.value),
              },
              {
                key: 'share',
                label: t('reports:valuation.col.share'),
                align: 'right',
                render: (c) => (c.sharePercent == null ? '—' : `${f.number(c.sharePercent)} %`),
              },
            ]}
            rows={query.data.byCategory}
            rowKey={(c) => c.category?.id ?? 'none'}
            totals={{
              category: t('reports:total'),
              products: f.number(query.data.productCount),
              value: f.money(query.data.totalValue),
            }}
            empty={t('reports:valuation.empty')}
          />
          <ReportTable
            title={t('reports:valuation.byProduct')}
            columns={[
              {
                key: 'product',
                label: t('reports:valuation.col.product'),
                render: (p) => (
                  <Link to={`/products/${p.product.id}`} className="hover:underline">
                    {p.product.name}
                  </Link>
                ),
              },
              {
                key: 'qty',
                label: t('reports:valuation.col.quantity'),
                align: 'right',
                render: (p) => f.quantity(p.quantity, p.product.unit),
              },
              {
                key: 'avg',
                label: t('reports:valuation.col.avgCost'),
                align: 'right',
                hideOnMobile: true,
                render: (p) => f.money(p.averageCost),
              },
              {
                key: 'value',
                label: t('reports:valuation.col.value'),
                align: 'right',
                render: (p) => f.money(p.value),
              },
            ]}
            rows={query.data.products}
            rowKey={(p) => p.product.id}
            totals={{ product: t('reports:total'), value: f.money(query.data.totalValue) }}
            empty={t('reports:valuation.empty')}
          />
          <p className="text-xs text-stone-500">{t('reports:valuation.note')}</p>
        </>
      )}
    </div>
  );
}

const STATUS_TONE = { OUT_OF_STOCK: 'red', LOW_STOCK: 'amber', OK: 'green' } as const;
const FILTERS = ['ALL', 'OUT_OF_STOCK', 'LOW_STOCK'] as const;

/** Every active product with its stock, minimum and status; out of stock first. */
export function InventorySummaryView() {
  const { t } = useTranslation();
  const f = useFormat();
  const query = useInventorySummaryReport(true);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');

  type Row = InventorySummaryReport['products'][number];
  const rows = query.data?.products.filter((p) => filter === 'ALL' || p.status === filter) ?? [];
  const w = query.data?.withCost ?? false;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end justify-between gap-3 p-4">
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label={t('reports:inventory.filter')}
        >
          {FILTERS.map((key) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? 'primary' : 'secondary'}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {t(`reports:inventory.filters.${key}`)}
            </Button>
          ))}
        </div>
        <DownloadButtons type="inventory-summary" />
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
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile
              label={t('reports:inventory.products')}
              value={f.number(query.data.productCount)}
            />
            <KpiTile
              label={t('reports:inventory.out')}
              value={f.number(query.data.outOfStockCount)}
            />
            <KpiTile
              label={t('reports:inventory.low')}
              value={f.number(query.data.lowStockCount)}
            />
            {w && (
              <KpiTile
                label={t('reports:inventory.value')}
                value={f.money(query.data.totalValue)}
              />
            )}
          </div>
          <ReportTable<Row>
            title={t('reports:inventory.title')}
            columns={[
              {
                key: 'product',
                label: t('reports:inventory.col.product'),
                render: (p) => (
                  <Link to={`/products/${p.product.id}`} className="hover:underline">
                    {p.product.name}
                  </Link>
                ),
              },
              {
                key: 'category',
                label: t('reports:inventory.col.category'),
                hideOnMobile: true,
                render: (p) => p.categoryName ?? t('reports:noCategory'),
              },
              {
                key: 'onHand',
                label: t('reports:inventory.col.onHand'),
                align: 'right',
                render: (p) => f.quantity(p.onHand, p.product.unit),
              },
              {
                key: 'min',
                label: t('reports:inventory.col.min'),
                align: 'right',
                hideOnMobile: true,
                render: (p) => f.quantity(p.minStockLevel, p.product.unit),
              },
              {
                key: 'status',
                label: t('reports:inventory.col.status'),
                render: (p) => <StatusBadge status={p.status} />,
              },
              ...(w
                ? [
                    {
                      key: 'value',
                      label: t('reports:inventory.col.value'),
                      align: 'right' as const,
                      render: (p: Row) => f.money(p.value),
                    },
                  ]
                : []),
            ]}
            rows={rows}
            rowKey={(p) => p.product.id}
            empty={t('reports:inventory.empty')}
          />
        </>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: ReportStockStatus }) {
  const { t } = useTranslation();
  return <Badge tone={STATUS_TONE[status]}>{t(`reports:inventory.status.${status}`)}</Badge>;
}
