import { Injectable } from '@nestjs/common';
import { planHasFeature, type PlanFeature } from '@stockwise/shared';
import { AppError } from '../../common/errors/app-error';
import { RequestContext } from '../../common/context/request-context';
import { D, Decimal, moneyString, qtyString, roundMoney, roundQty } from '../../common/decimal';
import { localDateOf, startOfLocalDay } from '../../common/time';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { computeReorder, daysOfHistory, type ReorderResult } from './intelligence';

const DAY_MS = 86_400_000;
const DEFAULT_LEAD_TIME_DAYS = 7;

interface ReorderRow {
  id: string;
  name: string;
  sku: string;
  unit: string;
  allowFractional: boolean;
  minStockLevel: string;
  targetStockLevel: string | null;
  reorderMultiple: string | null;
  leadTimeDaysOverride: number | null;
  supplierId: string | null;
  supplierName: string | null;
  supplierLeadTimeDays: number | null;
  onHand: string;
  onOrder: string;
  netSold: string;
  saleDays: number;
  firstMovementAt: Date | null;
}

export type LeadTimeSource = 'PRODUCT' | 'SUPPLIER' | 'DEFAULT';

/** Quantities rounded for the API; the maths stays exact until here. */
const q = (d: Decimal) => qtyString(roundQty(d));
const days = (d: Decimal | null) =>
  d === null ? null : d.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);

/** Read-side analytics (docs/04). Every query is scoped to the caller's business. */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContext,
  ) {}

  /** Throws PLAN_UPGRADE_REQUIRED unless the business's plan includes `feature` (docs/01 D12). */
  requireFeature(feature: PlanFeature): void {
    if (!planHasFeature(this.ctx.tenant.plan, feature)) {
      throw new AppError('PLAN_UPGRADE_REQUIRED', `Plan does not include ${feature}`, {
        feature,
      });
    }
  }

  /** Products that should be reordered now, most urgent first (docs/05 §4.12). */
  async reorderRecommendations() {
    const rows = await this.reorderRows();
    return rows
      .map((row) => this.toRecommendation(row))
      .filter((r) => r.needsReorder)
      .sort((a, b) => byUrgency(a, b) || a.product.name.localeCompare(b.product.name));
  }

  /** The full calculation for one product, whether or not it needs reordering. */
  async productReorder(productId: string) {
    const [row] = await this.reorderRows(productId);
    if (!row) throw AppError.notFound('Product');
    return this.toRecommendation(row);
  }

  /** Number of products to reorder, for the dashboard. */
  async reorderCount(): Promise<number> {
    return (await this.reorderRecommendations()).length;
  }

  /**
   * Role-shaped dashboard KPIs (docs/04 §10). Net sales = total − returned, for COMPLETED and
   * PARTIALLY_RETURNED sales in the business-local day and month. Employees see their own.
   */
  async dashboard() {
    const { businessId, timezone, userId } = this.ctx.tenant;
    const now = new Date();
    const today = localDateOf(now, timezone);
    const dayStart = startOfLocalDay(today, timezone);
    const monthStart = startOfLocalDay(`${today.slice(0, 8)}01`, timezone);
    const ownOnly = !this.ctx.can('sales.view_all');

    const salesSince = async (since: Date) => {
      const agg = await this.prisma.sale.aggregate({
        where: {
          businessId,
          status: { in: ['COMPLETED', 'PARTIALLY_RETURNED'] },
          soldAt: { gte: since },
          ...(ownOnly ? { soldById: userId } : {}),
        },
        _count: { _all: true },
        _sum: { total: true, returnedTotal: true },
      });
      const total = D(agg._sum.total ?? 0).minus(D(agg._sum.returnedTotal ?? 0));
      return { count: agg._count._all, netTotal: moneyString(roundMoney(total)) };
    };

    let pendingPurchases: { count: number; value?: string } | null = null;
    if (this.ctx.can('purchases.view')) {
      const agg = await this.prisma.purchase.aggregate({
        where: { businessId, status: { in: ['ORDERED', 'PARTIALLY_RECEIVED'] } },
        _count: { _all: true },
        _sum: { total: true },
      });
      pendingPurchases = {
        count: agg._count._all,
        ...(this.ctx.can('products.view_cost')
          ? { value: moneyString(roundMoney(D(agg._sum.total ?? 0))) }
          : {}),
      };
    }

    const canReorder =
      this.ctx.can('analytics.view') &&
      planHasFeature(this.ctx.tenant.plan, 'reorderRecommendations');

    return {
      scope: ownOnly ? 'OWN' : 'ALL',
      today: await salesSince(dayStart),
      month: await salesSince(monthStart),
      pendingPurchases,
      reorderCount: canReorder ? await this.reorderCount() : null,
    };
  }

  private toRecommendation(row: ReorderRow) {
    const { settings } = this.ctx.tenant;
    const now = new Date();
    const history = daysOfHistory(row.firstMovementAt, now);
    const { leadTimeDays, leadTimeSource } = leadTime(row);
    const params = {
      windowDays: settings.analysis.salesWindowDays,
      safetyStockDays: settings.analysis.safetyStockDays,
      reviewPeriodDays: settings.analysis.reviewPeriodDays,
    };
    const r: ReorderResult = computeReorder(
      {
        onHand: D(row.onHand),
        onOrder: D(row.onOrder),
        netSold: D(row.netSold),
        daysOfHistory: history,
        saleDays: row.saleDays,
        leadTimeDays,
        minStockLevel: D(row.minStockLevel),
        targetStockLevel: row.targetStockLevel ? D(row.targetStockLevel) : null,
        reorderMultiple: row.reorderMultiple ? D(row.reorderMultiple) : null,
      },
      params,
    );

    return {
      product: {
        id: row.id,
        name: row.name,
        sku: row.sku,
        unit: row.unit,
        allowFractional: row.allowFractional,
      },
      supplier: row.supplierId ? { id: row.supplierId, name: row.supplierName ?? '' } : null,
      method: r.method,
      confidence: r.confidence,
      needsReorder: r.needsReorder,
      onHand: q(D(row.onHand)),
      onOrder: q(D(row.onOrder)),
      inventoryPosition: q(r.inventoryPosition),
      netSold: q(D(row.netSold)),
      windowDays: params.windowDays,
      daysOfHistory: history,
      saleDays: row.saleDays,
      ads: q(r.ads),
      leadTimeDays,
      leadTimeSource,
      safetyStockDays: params.safetyStockDays,
      reviewPeriodDays: params.reviewPeriodDays,
      /** ADS × L: what sells while waiting for delivery (the "to cover the wait" figure). */
      leadTimeDemand: q(r.ads.times(leadTimeDays)),
      safetyStock: q(r.safetyStock),
      salesReorderPoint: r.salesReorderPoint ? q(r.salesReorderPoint) : null,
      reorderPoint: q(r.reorderPoint),
      /** SALES, or MIN when the owner's minimum is higher than what sales alone call for. */
      reorderPointSource: r.reorderPointSource,
      minStockLevel: q(D(row.minStockLevel)),
      target: q(r.target),
      targetSource: r.targetSource,
      reorderMultiple: row.reorderMultiple ? q(D(row.reorderMultiple)) : null,
      suggestedQuantity: q(r.suggestedQuantity),
      /** Whole packs in the suggestion, when the product has a pack size. */
      packCount:
        row.reorderMultiple && D(row.reorderMultiple).gt(0)
          ? r.suggestedQuantity.dividedBy(D(row.reorderMultiple)).toFixed(0)
          : null,
      positionAfterOrder: q(r.inventoryPosition.plus(r.suggestedQuantity)),
      daysOfCover: days(r.daysOfCover),
      daysOfCoverAfterOrder: days(r.daysOfCoverAfterOrder),
    };
  }

  /**
   * One row per active product with everything the reorder maths needs, in a single query:
   * stock on hand (all warehouses), quantity on order, net units sold and sale days in the
   * window, and the date of the first movement.
   */
  private async reorderRows(productId?: string): Promise<ReorderRow[]> {
    const { businessId, timezone, settings } = this.ctx.tenant;
    const since = new Date(Date.now() - settings.analysis.salesWindowDays * DAY_MS);
    const onlyProduct = productId ? Prisma.sql`AND p."id" = ${productId}::uuid` : Prisma.empty;

    return this.prisma.$queryRaw<ReorderRow[]>`
      WITH sales AS (
        SELECT m."productId",
               COALESCE(-SUM(m."quantityChange") FILTER (
                 WHERE m."type" IN ('SALE','SALE_VOID','CUSTOMER_RETURN')
                   AND m."occurredAt" >= ${since}), 0) AS "netSold",
               COUNT(DISTINCT (m."occurredAt" AT TIME ZONE ${timezone})::date) FILTER (
                 WHERE m."type" = 'SALE' AND m."occurredAt" >= ${since}) AS "saleDays",
               MIN(m."occurredAt") AS "firstMovementAt"
        FROM "stock_movements" m
        WHERE m."businessId" = ${businessId}::uuid
        GROUP BY m."productId"
      ),
      stock AS (
        SELECT "productId", SUM("quantityOnHand") AS "onHand"
        FROM "stock_levels"
        WHERE "businessId" = ${businessId}::uuid
        GROUP BY "productId"
      ),
      orders AS (
        SELECT pi."productId", SUM(pi."quantityOrdered" - pi."quantityReceived") AS "onOrder"
        FROM "purchase_items" pi
        JOIN "purchases" pu ON pu."id" = pi."purchaseId"
        WHERE pu."businessId" = ${businessId}::uuid
          AND pu."status" IN ('ORDERED', 'PARTIALLY_RECEIVED')
        GROUP BY pi."productId"
      )
      SELECT p."id", p."name", p."sku", p."unit", p."allowFractional",
             p."minStockLevel"::text AS "minStockLevel",
             p."targetStockLevel"::text AS "targetStockLevel",
             p."reorderMultiple"::text AS "reorderMultiple",
             p."leadTimeDaysOverride",
             s."id" AS "supplierId", s."name" AS "supplierName",
             s."leadTimeDays" AS "supplierLeadTimeDays",
             COALESCE(st."onHand", 0)::text AS "onHand",
             COALESCE(o."onOrder", 0)::text AS "onOrder",
             COALESCE(sa."netSold", 0)::text AS "netSold",
             COALESCE(sa."saleDays", 0)::int AS "saleDays",
             sa."firstMovementAt"
      FROM "products" p
      LEFT JOIN "suppliers" s
        ON s."id" = p."defaultSupplierId" AND s."businessId" = p."businessId" AND s."archivedAt" IS NULL
      LEFT JOIN stock st ON st."productId" = p."id"
      LEFT JOIN orders o ON o."productId" = p."id"
      LEFT JOIN sales sa ON sa."productId" = p."id"
      WHERE p."businessId" = ${businessId}::uuid AND p."archivedAt" IS NULL ${onlyProduct}`;
  }
}

/** L = product override ?? supplier lead time ?? 7 days (docs/04 §0). */
function leadTime(row: ReorderRow): { leadTimeDays: number; leadTimeSource: LeadTimeSource } {
  if (row.leadTimeDaysOverride !== null) {
    return { leadTimeDays: row.leadTimeDaysOverride, leadTimeSource: 'PRODUCT' };
  }
  if (row.supplierLeadTimeDays !== null) {
    return { leadTimeDays: row.supplierLeadTimeDays, leadTimeSource: 'SUPPLIER' };
  }
  return { leadTimeDays: DEFAULT_LEAD_TIME_DAYS, leadTimeSource: 'DEFAULT' };
}

/** Fewest days of cover first; products without sales history after those with it. */
function byUrgency(a: { daysOfCover: string | null }, b: { daysOfCover: string | null }): number {
  if (a.daysOfCover === null || b.daysOfCover === null) {
    return Number(a.daysOfCover === null) - Number(b.daysOfCover === null);
  }
  return D(a.daysOfCover).comparedTo(D(b.daysOfCover));
}
