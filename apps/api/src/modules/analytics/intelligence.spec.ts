import { D } from '../../common/decimal';
import {
  averageDailySales,
  computeReorder,
  confidenceLevel,
  daysOfHistory,
  roundUpToPack,
  type ReorderInput,
} from './intelligence';

const params = { windowDays: 30, safetyStockDays: 3, reviewPeriodDays: 14 };

/** docs/04 §6: Sugar 1 kg, lead time 5 days, pack of 25, W = 30, S_d = 3, R = 14. */
const sugar: ReorderInput = {
  onHand: D(50),
  onOrder: D(0),
  netSold: D(252).minus(12),
  daysOfHistory: 120,
  saleDays: 26,
  leadTimeDays: 5,
  minStockLevel: D(20),
  targetStockLevel: null,
  reorderMultiple: D(25),
};

describe('daysOfHistory', () => {
  const now = new Date('2026-12-09T12:00:00Z');

  it('is 0 without any movement', () => {
    expect(daysOfHistory(null, now)).toBe(0);
  });

  it('counts started days and never returns less than 1', () => {
    expect(daysOfHistory(new Date('2026-12-09T11:00:00Z'), now)).toBe(1);
    expect(daysOfHistory(new Date('2026-11-29T12:00:00Z'), now)).toBe(10);
    expect(daysOfHistory(new Date('2026-11-29T11:59:00Z'), now)).toBe(11);
  });
});

describe('averageDailySales (docs/04 §2)', () => {
  it('divides net units sold by the window', () => {
    expect(averageDailySales(D(240), 30, 120).toString()).toBe('8');
  });

  it("doesn't penalise a new product: divides by its days of history", () => {
    // 50 sold in a product's first 10 days → 5 a day, not 50 / 30.
    expect(averageDailySales(D(50), 30, 10).toString()).toBe('5');
  });

  it('is 0 without history, without sales, or when returns exceed sales', () => {
    expect(averageDailySales(D(10), 30, 0).toString()).toBe('0');
    expect(averageDailySales(D(0), 30, 60).toString()).toBe('0');
    expect(averageDailySales(D(-2), 30, 60).toString()).toBe('0');
  });

  it('keeps fractional quantities exact', () => {
    expect(averageDailySales(D('7.5'), 30, 60).toString()).toBe('0.25');
  });
});

describe('confidenceLevel (docs/04 §5)', () => {
  it('is HIGH with ≥ 30 days of history and sales on ≥ 10 days', () => {
    expect(confidenceLevel(30, 10)).toBe('HIGH');
  });

  it('is MEDIUM with 14–29 days of history, or sales on 3–9 days', () => {
    expect(confidenceLevel(14, 10)).toBe('MEDIUM');
    expect(confidenceLevel(90, 3)).toBe('MEDIUM');
  });

  it('is LOW under 14 days of history or under 3 sale days', () => {
    expect(confidenceLevel(13, 13)).toBe('LOW');
    expect(confidenceLevel(200, 2)).toBe('LOW');
  });
});

describe('roundUpToPack', () => {
  it('rounds up to whole packs', () => {
    expect(roundUpToPack(D(126), D(25)).toString()).toBe('150');
    expect(roundUpToPack(D(125), D(25)).toString()).toBe('125');
  });

  it('rounds up to a whole unit without a pack size', () => {
    expect(roundUpToPack(D('12.2'), null).toString()).toBe('13');
  });

  it('is 0 for nothing to order', () => {
    expect(roundUpToPack(D(-4), D(25)).toString()).toBe('0');
  });
});

describe('computeReorder (docs/04 §3–4)', () => {
  it('matches the worked example in docs/04 §6 step by step', () => {
    const r = computeReorder(sugar, params);
    expect(r.method).toBe('SALES_VELOCITY');
    expect(r.confidence).toBe('HIGH');
    expect(r.ads.toString()).toBe('8');
    expect(r.safetyStock.toString()).toBe('24');
    expect(r.reorderPoint.toString()).toBe('64');
    expect(r.reorderPointSource).toBe('SALES');
    expect(r.inventoryPosition.toString()).toBe('50');
    expect(r.needsReorder).toBe(true);
    expect(r.target.toString()).toBe('176');
    expect(r.targetSource).toBe('COMPUTED');
    expect(r.rawQuantity.toString()).toBe('126');
    expect(r.suggestedQuantity.toString()).toBe('150');
    expect(r.daysOfCoverAfterOrder?.toString()).toBe('25');
  });

  it('counts stock already on order: no reorder when the position is above the ROP', () => {
    const r = computeReorder({ ...sugar, onOrder: D(100) }, params);
    expect(r.inventoryPosition.toString()).toBe('150');
    expect(r.needsReorder).toBe(false);
    expect(r.suggestedQuantity.toString()).toBe('0');
  });

  it('never lets sales lower the reorder point below the minimum stock level', () => {
    // Soap: minimum 20, 15 in stock, sells 1 a day, delivered in 5 days.
    // Sales alone say 1 × 5 + 3 = 8, so 15 would look fine. The minimum wins.
    const r = computeReorder(
      {
        ...sugar,
        onHand: D(15),
        netSold: D(30),
        saleDays: 20,
        minStockLevel: D(20),
        reorderMultiple: null,
      },
      params,
    );
    expect(r.method).toBe('SALES_VELOCITY');
    expect(r.salesReorderPoint?.toString()).toBe('8');
    expect(r.reorderPoint.toString()).toBe('20');
    expect(r.reorderPointSource).toBe('MIN');
    expect(r.needsReorder).toBe(true);
    // Back above the minimum: 20 + 14 days × 1 = 34; 34 − 15 = 19.
    expect(r.target.toString()).toBe('34');
    expect(r.suggestedQuantity.toString()).toBe('19');
  });

  it('orders even for a slow seller sitting below its minimum', () => {
    // 6 sold in 30 days (0.2 a day): the old formula's target (4.4) was under the stock.
    const r = computeReorder(
      { ...sugar, onHand: D(12), netSold: D(6), saleDays: 5, reorderMultiple: null },
      params,
    );
    expect(r.reorderPointSource).toBe('MIN');
    expect(r.needsReorder).toBe(true);
    // 20 + 14 × 0.2 = 22.8; 22.8 − 12 = 10.8 → 11.
    expect(r.suggestedQuantity.toString()).toBe('11');
  });

  it('lifts an owner target that sits below the reorder point', () => {
    const r = computeReorder({ ...sugar, targetStockLevel: D(30) }, params);
    expect(r.targetSource).toBe('COMPUTED');
    expect(r.target.toString()).toBe('176');
  });

  it("uses the owner's target stock when set", () => {
    const r = computeReorder({ ...sugar, targetStockLevel: D(100) }, params);
    expect(r.targetSource).toBe('OWNER');
    // 100 − 50 = 50 → two packs of 25.
    expect(r.suggestedQuantity.toString()).toBe('50');
  });

  it('falls back to the minimum stock level when history is too short', () => {
    const r = computeReorder(
      { ...sugar, daysOfHistory: 5, saleDays: 4, onHand: D(15), minStockLevel: D(20) },
      params,
    );
    expect(r.method).toBe('MIN_THRESHOLD');
    expect(r.confidence).toBe('LOW');
    expect(r.reorderPoint.toString()).toBe('20');
    expect(r.targetSource).toBe('MIN');
    // 20 − 15 = 5 → one pack of 25.
    expect(r.suggestedQuantity.toString()).toBe('25');
  });

  it('recommends nothing without history and without a minimum', () => {
    const r = computeReorder(
      {
        ...sugar,
        netSold: D(0),
        daysOfHistory: 0,
        saleDays: 0,
        onHand: D(0),
        minStockLevel: D(0),
        targetStockLevel: null,
      },
      params,
    );
    expect(r.needsReorder).toBe(false);
    expect(r.daysOfCover).toBeNull();
  });

  it('flags an out-of-stock product with sales history', () => {
    const r = computeReorder({ ...sugar, onHand: D(0) }, params);
    expect(r.needsReorder).toBe(true);
    expect(r.daysOfCover?.toString()).toBe('0');
    // 176 − 0 = 176 → 8 packs of 25.
    expect(r.suggestedQuantity.toString()).toBe('200');
  });
});
