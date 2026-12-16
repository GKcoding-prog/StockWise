import { Injectable } from '@nestjs/common';
import {
  REPORT_MAX_DAYS,
  type InventoryReportQuerySchema,
  type ReportGrouping,
  type SalesReportQuerySchema,
  type StockReportQuerySchema,
} from '@stockwise/shared';
import type { z } from 'zod';
import { RequestContext } from '../../common/context/request-context';
import { D, ZERO, moneyString, qtyString, roundMoney, type Decimal } from '../../common/decimal';
import { AppError } from '../../common/errors/app-error';
import { addDays, localDateOf, startOfLocalDay } from '../../common/time';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { ReportCell, ReportDocument } from './report-document';
import { REPORT_TEXT, reportFormat } from './report-i18n';

type SalesQuery = z.output<typeof SalesReportQuerySchema>;
type StockQuery = z.output<typeof StockReportQuerySchema>;
type InventoryQuery = z.output<typeof InventoryReportQuerySchema>;
type Lang = 'fr' | 'en';

const DAY_MS = 86_400_000;
const pct = (part: Decimal, whole: Decimal) =>
  whole.gt(0) ? part.dividedBy(whole).times(100).toDecimalPlaces(1).toFixed(1) : null;
const money = (d: Decimal) => moneyString(roundMoney(d));

/**
 * Reports (docs/05 §4.13, UC-55). Each report has a JSON form shown in the app and a document
 * form rendered as PDF or CSV. All figures come from the database, scoped to the caller's
 * business, with Decimal maths throughout.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContext,
  ) {}

  // ── Sales performance ───────────────────────────────────────────────────────────────────

  async salesPerformance(q: SalesQuery) {
    const { businessId, timezone } = this.ctx.tenant;
    const { from, to } = this.range(q.from, q.to);
    const start = startOfLocalDay(from, timezone);
    const end = startOfLocalDay(addDays(to, 1), timezone);
    const period = periodSql(q.groupBy, timezone);
    const withCost = this.ctx.can('products.view_cost');

    const [periods, costs, payments, sellers, products] = await Promise.all([
      this.prisma.$queryRaw<
        {
          start: string;
          salesCount: number;
          voidedCount: number;
          gross: string;
          discounts: string;
          returns: string;
        }[]
      >`
        SELECT ${period}::text AS "start",
               (COUNT(*) FILTER (WHERE s."status" <> 'VOIDED'))::int AS "salesCount",
               (COUNT(*) FILTER (WHERE s."status" = 'VOIDED'))::int AS "voidedCount",
               COALESCE(SUM(s."total") FILTER (WHERE s."status" <> 'VOIDED'), 0)::text AS "gross",
               COALESCE(SUM(s."discountTotal") FILTER (WHERE s."status" <> 'VOIDED'), 0)::text AS "discounts",
               COALESCE(SUM(s."returnedTotal") FILTER (WHERE s."status" <> 'VOIDED'), 0)::text AS "returns"
        FROM "sales" s
        WHERE s."businessId" = ${businessId}::uuid AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ start: string; cost: string }[]>`
        SELECT ${period}::text AS "start",
               COALESCE(SUM((i."quantity" - i."quantityReturned") * i."unitCost"), 0)::text AS "cost"
        FROM "sale_items" i JOIN "sales" s ON s."id" = i."saleId"
        WHERE s."businessId" = ${businessId}::uuid AND s."status" <> 'VOIDED'
          AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ method: string; salesCount: number; net: string }[]>`
        SELECT s."paymentMethod"::text AS "method", COUNT(*)::int AS "salesCount",
               SUM(s."total" - s."returnedTotal")::text AS "net"
        FROM "sales" s
        WHERE s."businessId" = ${businessId}::uuid AND s."status" <> 'VOIDED'
          AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ id: string; name: string; salesCount: number; net: string }[]>`
        SELECT u."id", u."fullName" AS "name", COUNT(*)::int AS "salesCount",
               SUM(s."total" - s."returnedTotal")::text AS "net"
        FROM "sales" s JOIN "users" u ON u."id" = s."soldById"
        WHERE s."businessId" = ${businessId}::uuid AND s."status" <> 'VOIDED'
          AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY u."id", u."fullName"`,
      // Net revenue per line = line total − its pro-rata refund, as the sales module computes it.
      this.prisma.$queryRaw<
        {
          id: string;
          name: string;
          sku: string;
          unit: string;
          categoryId: string | null;
          categoryName: string | null;
          quantity: string;
          revenue: string;
          cost: string;
        }[]
      >`
        SELECT p."id", p."name", p."sku", p."unit",
               c."id" AS "categoryId", c."name" AS "categoryName",
               SUM(i."quantity" - i."quantityReturned")::text AS "quantity",
               SUM(i."lineTotal" - ROUND(i."lineTotal" * i."quantityReturned" / i."quantity", 2))::text AS "revenue",
               SUM((i."quantity" - i."quantityReturned") * i."unitCost")::text AS "cost"
        FROM "sale_items" i
        JOIN "sales" s ON s."id" = i."saleId"
        JOIN "products" p ON p."id" = i."productId"
        LEFT JOIN "categories" c ON c."id" = p."categoryId"
        WHERE s."businessId" = ${businessId}::uuid AND s."status" <> 'VOIDED'
          AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY p."id", p."name", p."sku", p."unit", c."id", c."name"`,
    ]);

    const byStart = new Map(periods.map((p) => [p.start, p]));
    const costByStart = new Map(costs.map((c) => [c.start, D(c.cost)]));
    const byPeriod = periodStarts(from, to, q.groupBy).map((startDate) => {
      const p = byStart.get(startDate);
      const gross = D(p?.gross ?? 0);
      const returns = D(p?.returns ?? 0);
      const net = gross.minus(returns);
      return {
        start: startDate,
        salesCount: p?.salesCount ?? 0,
        grossTotal: money(gross),
        returnedTotal: money(returns),
        netTotal: money(net),
        ...(withCost ? { margin: money(net.minus(costByStart.get(startDate) ?? ZERO)) } : {}),
      };
    });

    const totalOf = (key: 'gross' | 'discounts' | 'returns') =>
      periods.reduce((acc, p) => acc.plus(D(p[key])), ZERO);
    const gross = totalOf('gross');
    const returns = totalOf('returns');
    const net = gross.minus(returns);
    const salesCount = periods.reduce((n, p) => n + p.salesCount, 0);
    const cogs = costs.reduce((acc, c) => acc.plus(D(c.cost)), ZERO);
    const margin = net.minus(cogs);

    const byCategory = new Map<
      string,
      { category: { id: string; name: string } | null; revenue: Decimal; cost: Decimal }
    >();
    for (const p of products) {
      const key = p.categoryId ?? '';
      const entry = byCategory.get(key) ?? {
        category: p.categoryId ? { id: p.categoryId, name: p.categoryName ?? '' } : null,
        revenue: ZERO,
        cost: ZERO,
      };
      entry.revenue = entry.revenue.plus(D(p.revenue));
      entry.cost = entry.cost.plus(D(p.cost));
      byCategory.set(key, entry);
    }

    const marginFields = (revenue: Decimal, cost: Decimal) =>
      withCost
        ? {
            cost: money(cost),
            margin: money(revenue.minus(cost)),
            marginPercent: pct(revenue.minus(cost), revenue),
          }
        : {};

    return {
      type: 'sales-performance' as const,
      from,
      to,
      groupBy: q.groupBy,
      currency: this.ctx.tenant.currency,
      withCost,
      summary: {
        salesCount,
        voidedCount: periods.reduce((n, p) => n + p.voidedCount, 0),
        grossTotal: money(gross),
        discountTotal: money(totalOf('discounts')),
        returnedTotal: money(returns),
        netTotal: money(net),
        averageSale: salesCount > 0 ? money(net.dividedBy(salesCount)) : money(ZERO),
        ...(withCost
          ? { cost: money(cogs), margin: money(margin), marginPercent: pct(margin, net) }
          : {}),
      },
      byPeriod,
      byPaymentMethod: payments
        .map((p) => ({
          method: p.method,
          salesCount: p.salesCount,
          netTotal: money(D(p.net)),
          sharePercent: pct(D(p.net), net),
        }))
        .sort((a, b) => D(b.netTotal).comparedTo(D(a.netTotal))),
      bySeller: sellers
        .map((s) => ({
          user: { id: s.id, name: s.name },
          salesCount: s.salesCount,
          netTotal: money(D(s.net)),
          sharePercent: pct(D(s.net), net),
        }))
        .sort((a, b) => D(b.netTotal).comparedTo(D(a.netTotal))),
      byCategory: [...byCategory.values()]
        .map((c) => ({
          category: c.category,
          netRevenue: money(c.revenue),
          ...marginFields(c.revenue, c.cost),
        }))
        .sort((a, b) => D(b.netRevenue).comparedTo(D(a.netRevenue))),
      products: products
        .map((p) => ({
          product: { id: p.id, name: p.name, sku: p.sku, unit: p.unit },
          quantity: qtyString(D(p.quantity)),
          netRevenue: money(D(p.revenue)),
          ...marginFields(D(p.revenue), D(p.cost)),
        }))
        .sort(
          (a, b) =>
            D(b.netRevenue).comparedTo(D(a.netRevenue)) ||
            a.product.name.localeCompare(b.product.name),
        ),
    };
  }

  async salesDocument(
    r: Awaited<ReturnType<ReportsService['salesPerformance']>>,
    lang: Lang,
  ): Promise<ReportDocument> {
    const tx = REPORT_TEXT[lang];
    const s = tx.sales;
    const f = this.format(lang);
    const m = (v: string) => cell(f.money(v), v);
    const n = (v: string | number) => cell(f.number(String(v)), String(v));
    const p = (v: string | null) => (v === null ? cell('—', '') : cell(f.percent(v), v));
    const periodLabel = (d: string) =>
      r.groupBy === 'day'
        ? f.date(d)
        : r.groupBy === 'week'
          ? `${tx.weekOf} ${f.date(d)}`
          : capitalize(f.month(d));
    const w = r.withCost;

    return {
      ...(await this.header(lang, s.title)),
      filters: [
        `${tx.period} : ${f.date(r.from)} – ${f.date(r.to)}`,
        `${tx.groupedBy} : ${tx.grouping[r.groupBy]}`,
      ].map((l) => (lang === 'en' ? l.replace(' :', ':') : l)),
      kpis: [
        { label: s.kpi.net, value: f.money(r.summary.netTotal) },
        { label: s.kpi.count, value: f.number(String(r.summary.salesCount)) },
        { label: s.kpi.basket, value: f.money(r.summary.averageSale) },
        { label: s.kpi.returns, value: f.money(r.summary.returnedTotal) },
        ...(w && r.summary.margin
          ? [
              { label: s.kpi.margin, value: f.money(r.summary.margin) },
              {
                label: s.kpi.marginPct,
                value: r.summary.marginPercent ? f.percent(r.summary.marginPercent) : '—',
              },
            ]
          : []),
        { label: s.kpi.discounts, value: f.money(r.summary.discountTotal) },
        { label: s.kpi.voided, value: f.number(String(r.summary.voidedCount)) },
      ],
      sections: [
        {
          title: s.byPeriod,
          columns: [
            { label: s.col.period, width: '*' },
            { label: s.col.count, align: 'right', width: 'auto' },
            { label: s.col.gross, align: 'right', width: 'auto' },
            { label: s.col.returns, align: 'right', width: 'auto' },
            { label: s.col.net, align: 'right', width: 'auto' },
            ...(w
              ? [{ label: s.col.margin, align: 'right' as const, width: 'auto' as const }]
              : []),
          ],
          rows: r.byPeriod.map((row) => [
            cell(periodLabel(row.start), row.start),
            n(row.salesCount),
            m(row.grossTotal),
            m(row.returnedTotal),
            m(row.netTotal),
            ...(w && row.margin ? [m(row.margin)] : []),
          ]),
          totals: [
            cell(tx.total),
            n(r.summary.salesCount),
            m(r.summary.grossTotal),
            m(r.summary.returnedTotal),
            m(r.summary.netTotal),
            ...(w && r.summary.margin ? [m(r.summary.margin)] : []),
          ],
        },
        {
          title: s.byPayment,
          columns: [
            { label: s.col.method },
            { label: s.col.count, align: 'right', width: 'auto' },
            { label: s.col.net, align: 'right', width: 'auto' },
            { label: s.col.share, align: 'right', width: 'auto' },
          ],
          rows: r.byPaymentMethod.map((row) => [
            cell(s.payment[row.method] ?? row.method),
            n(row.salesCount),
            m(row.netTotal),
            p(row.sharePercent),
          ]),
          emptyText: tx.none,
        },
        {
          title: s.bySeller,
          columns: [
            { label: s.col.seller },
            { label: s.col.count, align: 'right', width: 'auto' },
            { label: s.col.net, align: 'right', width: 'auto' },
            { label: s.col.share, align: 'right', width: 'auto' },
          ],
          rows: r.bySeller.map((row) => [
            cell(row.user.name),
            n(row.salesCount),
            m(row.netTotal),
            p(row.sharePercent),
          ]),
          emptyText: tx.none,
        },
        {
          title: s.byCategory,
          columns: [
            { label: s.col.category },
            { label: s.col.revenue, align: 'right', width: 'auto' },
            ...(w
              ? [
                  { label: s.col.margin, align: 'right' as const, width: 'auto' as const },
                  { label: s.col.marginPct, align: 'right' as const, width: 'auto' as const },
                ]
              : []),
          ],
          rows: r.byCategory.map((row) => [
            cell(row.category?.name ?? tx.noCategory),
            m(row.netRevenue),
            ...(w && 'margin' in row && row.margin
              ? [m(row.margin), p(row.marginPercent ?? null)]
              : []),
          ]),
          emptyText: tx.none,
        },
        {
          title: s.topProducts,
          columns: [
            { label: s.col.product },
            { label: s.col.sku, width: 'auto' },
            { label: s.col.quantity, align: 'right', width: 'auto' },
            { label: s.col.revenue, align: 'right', width: 'auto' },
            ...(w
              ? [
                  { label: s.col.cost, align: 'right' as const, width: 'auto' as const },
                  { label: s.col.margin, align: 'right' as const, width: 'auto' as const },
                  { label: s.col.marginPct, align: 'right' as const, width: 'auto' as const },
                ]
              : []),
          ],
          rows: r.products.map((row) => [
            cell(row.product.name),
            cell(row.product.sku),
            n(row.quantity),
            m(row.netRevenue),
            ...(w && 'margin' in row && row.margin && row.cost
              ? [m(row.cost), m(row.margin), p(row.marginPercent ?? null)]
              : []),
          ]),
          emptyText: tx.none,
        },
      ],
      notes: [s.notes.returns, ...(w ? [s.notes.margin] : [])],
    };
  }

  // ── Stock valuation ─────────────────────────────────────────────────────────────────────

  /** Weighted-average-cost valuation by product, now or at the end of a past day (docs/04 §9). */
  async stockValuation(q: StockQuery) {
    const { businessId, timezone } = this.ctx.tenant;
    const today = localDateOf(new Date(), timezone);
    if (q.asOf && q.asOf > today) {
      throw new AppError('VALIDATION_ERROR', 'asOf is in the future', [
        { path: 'asOf', code: 'custom', message: 'sw.dateInFuture' },
      ]);
    }
    type Row = {
      id: string;
      name: string;
      sku: string;
      unit: string;
      categoryId: string | null;
      categoryName: string | null;
      quantity: string;
      value: string;
    };
    const rows = q.asOf
      ? await this.prisma.$queryRaw<Row[]>`
          WITH last AS (
            SELECT DISTINCT ON (m."productId", m."warehouseId")
                   m."productId", m."quantityAfter", m."averageCostAfter"
            FROM "stock_movements" m
            WHERE m."businessId" = ${businessId}::uuid
              AND m."occurredAt" < ${startOfLocalDay(addDays(q.asOf, 1), timezone)}
            ORDER BY m."productId", m."warehouseId", m."seq" DESC
          )
          SELECT p."id", p."name", p."sku", p."unit",
                 c."id" AS "categoryId", c."name" AS "categoryName",
                 SUM(last."quantityAfter")::text AS "quantity",
                 SUM(last."quantityAfter" * last."averageCostAfter")::text AS "value"
          FROM last
          JOIN "products" p ON p."id" = last."productId"
          LEFT JOIN "categories" c ON c."id" = p."categoryId"
          GROUP BY p."id", p."name", p."sku", p."unit", c."id", c."name"`
      : await this.prisma.$queryRaw<Row[]>`
          SELECT p."id", p."name", p."sku", p."unit",
                 c."id" AS "categoryId", c."name" AS "categoryName",
                 SUM(sl."quantityOnHand")::text AS "quantity",
                 SUM(sl."quantityOnHand" * sl."averageCost")::text AS "value"
          FROM "stock_levels" sl
          JOIN "products" p ON p."id" = sl."productId"
          LEFT JOIN "categories" c ON c."id" = p."categoryId"
          WHERE sl."businessId" = ${businessId}::uuid
          GROUP BY p."id", p."name", p."sku", p."unit", c."id", c."name"`;

    const inStock = rows.filter((r) => !D(r.quantity).isZero());
    const total = inStock.reduce((acc, r) => acc.plus(D(r.value)), ZERO);
    const categories = new Map<
      string,
      { category: { id: string; name: string } | null; productCount: number; value: Decimal }
    >();
    for (const r of inStock) {
      const key = r.categoryId ?? '';
      const entry = categories.get(key) ?? {
        category: r.categoryId ? { id: r.categoryId, name: r.categoryName ?? '' } : null,
        productCount: 0,
        value: ZERO,
      };
      entry.productCount += 1;
      entry.value = entry.value.plus(D(r.value));
      categories.set(key, entry);
    }

    return {
      type: 'stock-valuation' as const,
      asOf: q.asOf ?? null,
      currency: this.ctx.tenant.currency,
      method: 'WEIGHTED_AVERAGE_COST' as const,
      totalValue: money(total),
      productCount: inStock.length,
      byCategory: [...categories.values()]
        .map((c) => ({
          category: c.category,
          productCount: c.productCount,
          value: money(c.value),
          sharePercent: pct(c.value, total),
        }))
        .sort((a, b) => D(b.value).comparedTo(D(a.value))),
      products: inStock
        .map((r) => ({
          product: { id: r.id, name: r.name, sku: r.sku, unit: r.unit },
          category: r.categoryId ? { id: r.categoryId, name: r.categoryName ?? '' } : null,
          quantity: qtyString(D(r.quantity)),
          averageCost: D(r.quantity).gt(0)
            ? D(r.value).dividedBy(D(r.quantity)).toDecimalPlaces(4).toFixed(4)
            : null,
          value: money(D(r.value)),
        }))
        .sort((a, b) => D(b.value).comparedTo(D(a.value))),
    };
  }

  async valuationDocument(
    r: Awaited<ReturnType<ReportsService['stockValuation']>>,
    lang: Lang,
  ): Promise<ReportDocument> {
    const tx = REPORT_TEXT[lang];
    const v = tx.valuation;
    const f = this.format(lang);
    const m = (x: string) => cell(f.money(x), x);
    const share = (x: string | null) => (x === null ? cell('—', '') : cell(f.percent(x), x));
    return {
      ...(await this.header(lang, v.title)),
      filters: [r.asOf ? `${tx.asOf} ${f.date(r.asOf)}` : tx.now],
      kpis: [
        { label: v.kpi.value, value: f.money(r.totalValue) },
        { label: v.kpi.products, value: f.number(String(r.productCount)) },
      ],
      sections: [
        {
          title: v.byCategory,
          columns: [
            { label: v.col.category },
            { label: v.col.products, align: 'right', width: 'auto' },
            { label: v.col.value, align: 'right', width: 'auto' },
            { label: v.col.share, align: 'right', width: 'auto' },
          ],
          rows: r.byCategory.map((c) => [
            cell(c.category?.name ?? tx.noCategory),
            cell(f.number(String(c.productCount)), String(c.productCount)),
            m(c.value),
            share(c.sharePercent),
          ]),
          totals: [
            cell(tx.total),
            cell(f.number(String(r.productCount)), String(r.productCount)),
            m(r.totalValue),
            cell(''),
          ],
          emptyText: tx.none,
        },
        {
          title: v.products,
          columns: [
            { label: v.col.product },
            { label: v.col.sku, width: 'auto' },
            { label: v.col.quantity, align: 'right', width: 'auto' },
            { label: v.col.avgCost, align: 'right', width: 'auto' },
            { label: v.col.value, align: 'right', width: 'auto' },
          ],
          rows: r.products.map((p) => [
            cell(p.product.name),
            cell(p.product.sku),
            cell(f.number(p.quantity), p.quantity),
            p.averageCost ? m(p.averageCost) : cell('—', ''),
            m(p.value),
          ]),
          totals: [cell(tx.total), cell(''), cell(''), cell(''), m(r.totalValue)],
          emptyText: tx.none,
        },
      ],
      notes: [v.note],
    };
  }

  // ── Inventory summary ───────────────────────────────────────────────────────────────────

  /** Every active product with stock, minimum and status; value for cost roles (docs/04 §1). */
  async inventorySummary(_q: InventoryQuery) {
    const { businessId } = this.ctx.tenant;
    const withCost = this.ctx.can('products.view_cost');
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        sku: string;
        unit: string;
        categoryName: string | null;
        minStockLevel: string;
        onHand: string;
        value: string;
      }[]
    >`
      SELECT p."id", p."name", p."sku", p."unit", c."name" AS "categoryName",
             p."minStockLevel"::text AS "minStockLevel",
             COALESCE(SUM(sl."quantityOnHand"), 0)::text AS "onHand",
             COALESCE(SUM(sl."quantityOnHand" * sl."averageCost"), 0)::text AS "value"
      FROM "products" p
      LEFT JOIN "categories" c ON c."id" = p."categoryId"
      LEFT JOIN "stock_levels" sl ON sl."productId" = p."id" AND sl."businessId" = p."businessId"
      WHERE p."businessId" = ${businessId}::uuid AND p."archivedAt" IS NULL
      GROUP BY p."id", p."name", p."sku", p."unit", c."name", p."minStockLevel"`;

    const rank = { OUT_OF_STOCK: 0, LOW_STOCK: 1, OK: 2 } as const;
    const products = rows
      .map((r) => {
        const onHand = D(r.onHand);
        const min = D(r.minStockLevel);
        const status: keyof typeof rank = onHand.lte(0)
          ? 'OUT_OF_STOCK'
          : onHand.lte(min)
            ? 'LOW_STOCK'
            : 'OK';
        return {
          product: { id: r.id, name: r.name, sku: r.sku, unit: r.unit },
          categoryName: r.categoryName,
          onHand: qtyString(onHand),
          minStockLevel: qtyString(min),
          status,
          ...(withCost ? { value: money(D(r.value)) } : {}),
        };
      })
      .sort(
        (a, b) => rank[a.status] - rank[b.status] || a.product.name.localeCompare(b.product.name),
      );

    const count = (s: keyof typeof rank) => products.filter((p) => p.status === s).length;
    return {
      type: 'inventory-summary' as const,
      currency: this.ctx.tenant.currency,
      withCost,
      productCount: products.length,
      outOfStockCount: count('OUT_OF_STOCK'),
      lowStockCount: count('LOW_STOCK'),
      ...(withCost
        ? { totalValue: money(rows.reduce((acc, r) => acc.plus(D(r.value)), ZERO)) }
        : {}),
      products,
    };
  }

  async inventoryDocument(
    r: Awaited<ReturnType<ReportsService['inventorySummary']>>,
    lang: Lang,
  ): Promise<ReportDocument> {
    const tx = REPORT_TEXT[lang];
    const i = tx.inventory;
    const f = this.format(lang);
    const w = r.withCost;
    return {
      ...(await this.header(lang, i.title)),
      filters: [`${tx.asOf} ${f.dateTime(new Date())}`],
      kpis: [
        { label: i.kpi.products, value: f.number(String(r.productCount)) },
        { label: i.kpi.out, value: f.number(String(r.outOfStockCount)) },
        { label: i.kpi.low, value: f.number(String(r.lowStockCount)) },
        ...(w && r.totalValue ? [{ label: i.kpi.value, value: f.money(r.totalValue) }] : []),
      ],
      sections: [
        {
          title: i.products,
          columns: [
            { label: i.col.product },
            { label: i.col.sku, width: 'auto' },
            { label: i.col.category, width: 'auto' },
            { label: i.col.onHand, align: 'right', width: 'auto' },
            { label: i.col.min, align: 'right', width: 'auto' },
            { label: i.col.status, width: 'auto' },
            ...(w ? [{ label: i.col.value, align: 'right' as const, width: 'auto' as const }] : []),
          ],
          rows: r.products.map((p) => [
            cell(p.product.name),
            cell(p.product.sku),
            cell(p.categoryName ?? tx.noCategory),
            cell(f.number(p.onHand), p.onHand),
            cell(f.number(p.minStockLevel), p.minStockLevel),
            cell(i.status[p.status] ?? p.status),
            ...(w && 'value' in p && p.value ? [cell(f.money(p.value), p.value)] : []),
          ]),
          emptyText: tx.none,
        },
      ],
      notes: [i.note],
    };
  }

  // ── Shared ──────────────────────────────────────────────────────────────────────────────

  /** The report's language: the query's, else the user's, else the business's. */
  async language(requested?: Lang): Promise<Lang> {
    if (requested) return requested;
    const { userId, businessId } = this.ctx.tenant;
    const [user, business] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { locale: true } }),
      this.prisma.business.findFirst({ where: { id: businessId }, select: { locale: true } }),
    ]);
    return (user?.locale ?? business?.locale) === 'en' ? 'en' : 'fr';
  }

  /** Default range is the last 7 days; longer than REPORT_MAX_DAYS is refused (docs/01 §11). */
  private range(from?: string, to?: string): { from: string; to: string } {
    const today = localDateOf(new Date(), this.ctx.tenant.timezone);
    const end = to ?? today;
    const start = from ?? addDays(end, -6);
    if (start > end) {
      throw new AppError('VALIDATION_ERROR', 'from is after to', [
        { path: 'to', code: 'custom', message: 'sw.dateOrder' },
      ]);
    }
    const days = Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
    if (days > REPORT_MAX_DAYS) {
      throw new AppError('VALIDATION_ERROR', 'Period too long', [
        { path: 'from', code: 'custom', message: 'sw.rangeTooLong' },
      ]);
    }
    return { from: start, to: end };
  }

  private format(lang: Lang) {
    return reportFormat(lang, this.ctx.tenant.currency, this.ctx.tenant.timezone);
  }

  private async header(lang: Lang, title: string) {
    const business = await this.prisma.business.findFirst({
      where: { id: this.ctx.tenant.businessId },
      select: { name: true },
    });
    const tx = REPORT_TEXT[lang];
    return {
      title,
      businessName: business?.name ?? '',
      generatedAt: this.format(lang).dateTime(new Date()),
      labels: { page: tx.page, of: tx.of, generated: tx.generated },
    };
  }
}

function cell(text: string, raw?: string): ReportCell {
  return raw === undefined ? { text } : { text, raw };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The business-local start of each sale's period, as a date. `groupBy` is a closed enum. */
function periodSql(groupBy: ReportGrouping, timezone: string): Prisma.Sql {
  const local = Prisma.sql`(s."soldAt" AT TIME ZONE ${timezone})`;
  if (groupBy === 'day') return Prisma.sql`${local}::date`;
  return groupBy === 'week'
    ? Prisma.sql`date_trunc('week', ${local})::date`
    : Prisma.sql`date_trunc('month', ${local})::date`;
}

/** Every period start between `from` and `to`, so days without sales show as zero. */
export function periodStarts(from: string, to: string, groupBy: ReportGrouping): string[] {
  const first =
    groupBy === 'day'
      ? from
      : groupBy === 'week'
        ? addDays(from, -((new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7))
        : `${from.slice(0, 8)}01`;
  const out: string[] = [];
  for (let d = first; d <= to;) {
    out.push(d);
    if (groupBy === 'day') d = addDays(d, 1);
    else if (groupBy === 'week') d = addDays(d, 7);
    else {
      const [y, m] = d.split('-').map(Number);
      d = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    }
  }
  return out;
}
