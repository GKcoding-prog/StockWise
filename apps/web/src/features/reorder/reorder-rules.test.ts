import { describe, expect, it } from 'vitest';
import type { ReorderRecommendation } from '@/lib/types';
import { explanationParts, groupBySupplier, quantityError } from './reorder-rules';

/** The worked example of docs/04 §6, as the API returns it. */
const sugar: ReorderRecommendation = {
  product: { id: 'p1', name: 'Sucre 1 kg', sku: 'SUC-0001', unit: 'pcs', allowFractional: false },
  supplier: { id: 's1', name: 'Brarudi' },
  method: 'SALES_VELOCITY',
  confidence: 'HIGH',
  needsReorder: true,
  onHand: '50.000',
  onOrder: '0.000',
  inventoryPosition: '50.000',
  netSold: '240.000',
  windowDays: 30,
  daysOfHistory: 120,
  saleDays: 26,
  ads: '8.000',
  leadTimeDays: 5,
  leadTimeSource: 'SUPPLIER',
  safetyStockDays: 3,
  reviewPeriodDays: 14,
  leadTimeDemand: '40.000',
  safetyStock: '24.000',
  salesReorderPoint: '64.000',
  reorderPoint: '64.000',
  reorderPointSource: 'SALES',
  minStockLevel: '20.000',
  target: '176.000',
  targetSource: 'COMPUTED',
  reorderMultiple: '25.000',
  suggestedQuantity: '150.000',
  packCount: '6',
  positionAfterOrder: '200.000',
  daysOfCover: '6.3',
  daysOfCoverAfterOrder: '25.0',
};

const rec = (over: Partial<ReorderRecommendation>): ReorderRecommendation => ({
  ...sugar,
  ...over,
});

describe('groupBySupplier', () => {
  it('groups by supplier in name order, products without a supplier last', () => {
    const groups = groupBySupplier([
      rec({ product: { ...sugar.product, id: 'a' }, supplier: null }),
      rec({ product: { ...sugar.product, id: 'b' }, supplier: { id: 's2', name: 'Savonor' } }),
      rec({ product: { ...sugar.product, id: 'c' } }),
      rec({ product: { ...sugar.product, id: 'd' }, supplier: { id: 's2', name: 'Savonor' } }),
    ]);
    expect(groups.map((g) => g.supplier?.name ?? null)).toEqual(['Brarudi', 'Savonor', null]);
    expect(groups[1].items.map((i) => i.product.id)).toEqual(['b', 'd']);
  });
});

describe('quantityError', () => {
  it('accepts positive quantities', () => {
    expect(quantityError('150', false)).toBeNull();
    expect(quantityError('2.5', true)).toBeNull();
    expect(quantityError('150.000', false)).toBeNull();
  });

  it('rejects empty, zero, negative and non-numbers', () => {
    expect(quantityError('', false)).toBe('validation:positive');
    expect(quantityError('0', false)).toBe('validation:positive');
    expect(quantityError('-3', false)).toBe('validation:positive');
    expect(quantityError('abc', false)).toBe('validation:positive');
  });

  it('enforces whole numbers and 3 decimals', () => {
    expect(quantityError('2.5', false)).toBe('validation:wholeNumber');
    expect(quantityError('1.2345', true)).toBe('validation:decimals3');
  });
});

describe('explanationParts', () => {
  it('explains a velocity-based recommendation like docs/04 §6', () => {
    expect(explanationParts(sugar)).toEqual(['velocity', 'leadTime', 'position', 'orderComputed']);
  });

  it('says when the minimum stock level set the reorder point', () => {
    expect(explanationParts(rec({ reorderPointSource: 'MIN' }))).toContain('positionMin');
  });

  it("mentions the owner's target when it was used", () => {
    expect(explanationParts(rec({ targetSource: 'OWNER' })).at(-1)).toBe('orderTarget');
  });

  it('falls back to the minimum with little history', () => {
    expect(explanationParts(rec({ method: 'MIN_THRESHOLD', confidence: 'LOW' }))).toEqual([
      'lowHistory',
      'lowPosition',
      'orderMin',
    ]);
  });

  it('says when nothing needs ordering', () => {
    expect(explanationParts(rec({ needsReorder: false })).at(-1)).toBe('noReorder');
  });
});
