import { D, ZERO, type Decimal } from '../../common/decimal';

/**
 * Inventory intelligence: pure functions, no database (docs/04 §2–6).
 * Every result keeps the numbers it was built from, so the UI can explain it ("Pourquoi ?").
 */

const DAY_MS = 86_400_000;

export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';
/** SALES_VELOCITY: ROP from average daily sales. MIN_THRESHOLD: too little history (§5). */
export type ReorderMethod = 'SALES_VELOCITY' | 'MIN_THRESHOLD';
/** Where the target stock came from: the owner's target, the formula, or the minimum. */
export type TargetSource = 'OWNER' | 'COMPUTED' | 'MIN';

/** Whole days since the product's first stock movement; 0 if it has none (docs/04 §2). */
export function daysOfHistory(firstMovementAt: Date | null, now: Date): number {
  if (!firstMovementAt) return 0;
  return Math.max(1, Math.ceil((now.getTime() - firstMovementAt.getTime()) / DAY_MS));
}

/**
 * ADS = netSold(W) / min(W, days of history). New products aren't divided by the full window.
 * More returns than sales in the window counts as no demand, never negative demand.
 */
export function averageDailySales(netSold: Decimal, windowDays: number, history: number): Decimal {
  const effectiveDays = Math.min(windowDays, history);
  if (effectiveDays <= 0 || netSold.lte(0)) return ZERO;
  return netSold.dividedBy(effectiveDays);
}

/** docs/04 §5: how much the recommendation can be trusted. */
export function confidenceLevel(history: number, saleDays: number): Confidence {
  if (history < 14 || saleDays < 3) return 'LOW';
  if (history >= 30 && saleDays >= 10) return 'HIGH';
  return 'MEDIUM';
}

export interface ReorderInput {
  onHand: Decimal;
  /** Ordered but not yet received, from ORDERED and PARTIALLY_RECEIVED purchases. */
  onOrder: Decimal;
  /** Net units sold in the window (sales − voids − customer returns). */
  netSold: Decimal;
  daysOfHistory: number;
  /** Distinct business-local days with at least one sale in the window. */
  saleDays: number;
  leadTimeDays: number;
  minStockLevel: Decimal;
  targetStockLevel: Decimal | null;
  /** Pack size: quantities are rounded up to a multiple of it. */
  reorderMultiple: Decimal | null;
}

export interface ReorderParams {
  windowDays: number;
  safetyStockDays: number;
  reviewPeriodDays: number;
}

export interface ReorderResult {
  method: ReorderMethod;
  confidence: Confidence;
  ads: Decimal;
  inventoryPosition: Decimal;
  safetyStock: Decimal;
  reorderPoint: Decimal;
  target: Decimal;
  targetSource: TargetSource;
  rawQuantity: Decimal;
  suggestedQuantity: Decimal;
  needsReorder: boolean;
  /** Days the current inventory position lasts at ADS; null without sales. */
  daysOfCover: Decimal | null;
  /** Days of cover once the suggested quantity arrives; null without sales. */
  daysOfCoverAfterOrder: Decimal | null;
}

/** ceil(q / pack) × pack, or ceil(q) without a pack size (docs/04 §4). */
export function roundUpToPack(quantity: Decimal, pack: Decimal | null): Decimal {
  if (quantity.lte(0)) return ZERO;
  if (pack && pack.gt(0)) return quantity.dividedBy(pack).ceil().times(pack);
  return quantity.ceil();
}

/**
 * Reorder point, target and suggested quantity (docs/04 §3–4).
 * Uses the inventory position (on hand + on order), so stock already on its way counts.
 */
export function computeReorder(input: ReorderInput, params: ReorderParams): ReorderResult {
  const ip = input.onHand.plus(input.onOrder);
  const ads = averageDailySales(input.netSold, params.windowDays, input.daysOfHistory);
  const confidence = confidenceLevel(input.daysOfHistory, input.saleDays);

  let method: ReorderMethod;
  let safetyStock: Decimal;
  let reorderPoint: Decimal;
  let target: Decimal;
  let targetSource: TargetSource;

  if (confidence === 'LOW') {
    // Not enough history for a velocity-based ROP: fall back to the owner's own thresholds.
    method = 'MIN_THRESHOLD';
    safetyStock = ZERO;
    reorderPoint = input.minStockLevel;
    target = input.targetStockLevel ?? input.minStockLevel;
    targetSource = input.targetStockLevel ? 'OWNER' : 'MIN';
  } else {
    method = 'SALES_VELOCITY';
    safetyStock = ads.times(params.safetyStockDays);
    reorderPoint = ads.times(input.leadTimeDays).plus(safetyStock);
    target =
      input.targetStockLevel ??
      ads.times(input.leadTimeDays + params.reviewPeriodDays).plus(safetyStock);
    targetSource = input.targetStockLevel ? 'OWNER' : 'COMPUTED';
  }

  const rawQuantity = D(target).minus(ip);
  const needsReorder = ip.lte(reorderPoint) && rawQuantity.gt(0);
  const suggestedQuantity = needsReorder ? roundUpToPack(rawQuantity, input.reorderMultiple) : ZERO;

  return {
    method,
    confidence,
    ads,
    inventoryPosition: ip,
    safetyStock,
    reorderPoint,
    target,
    targetSource,
    rawQuantity: rawQuantity.gt(0) ? rawQuantity : ZERO,
    suggestedQuantity,
    needsReorder,
    daysOfCover: ads.gt(0) ? ip.dividedBy(ads) : null,
    daysOfCoverAfterOrder: ads.gt(0) ? ip.plus(suggestedQuantity).dividedBy(ads) : null,
  };
}
