import type { Ref, ReorderRecommendation } from '@/lib/types';

export interface SupplierGroup {
  supplier: Ref | null;
  items: ReorderRecommendation[];
}

/**
 * Groups recommendations by default supplier, as the purchase drafts will be (docs/04 §4).
 * Suppliers in name order; products without a supplier last, since they can't be ordered here.
 * Each group keeps the API's order (most urgent first).
 */
export function groupBySupplier(recs: ReorderRecommendation[]): SupplierGroup[] {
  const groups = new Map<string, SupplierGroup>();
  for (const rec of recs) {
    const key = rec.supplier?.id ?? '';
    const group = groups.get(key) ?? { supplier: rec.supplier, items: [] };
    group.items.push(rec);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (!a.supplier) return 1;
    if (!b.supplier) return -1;
    return a.supplier.name.localeCompare(b.supplier.name);
  });
}

/**
 * Checks a quantity typed in the reorder list before it goes to the API. Returns a
 * `validation:` translation key, or null when it's fine. String checks only: no float maths.
 */
export function quantityError(value: string, allowFractional: boolean): string | null {
  const v = value.trim();
  if (!/^\d{1,15}(\.\d+)?$/.test(v)) return 'validation:positive';
  if (!/[1-9]/.test(v)) return 'validation:positive';
  const decimals = v.split('.')[1] ?? '';
  if (decimals.length > 3) return 'validation:decimals3';
  if (!allowFractional && /[1-9]/.test(decimals)) return 'validation:wholeNumber';
  return null;
}

export type ExplanationPart =
  | 'velocity'
  | 'leadTime'
  | 'position'
  | 'positionMin'
  | 'orderComputed'
  | 'orderTarget'
  | 'lowHistory'
  | 'lowPosition'
  | 'orderMin'
  | 'noReorder';

/**
 * Which sentences explain this recommendation (docs/04 §6). The numbers come from the API;
 * the sentences live in locales/{fr,en}/reorder.json.
 */
export function explanationParts(rec: ReorderRecommendation): ExplanationPart[] {
  if (rec.method === 'MIN_THRESHOLD') {
    return ['lowHistory', 'lowPosition', rec.needsReorder ? 'orderMin' : 'noReorder'];
  }
  const order: ExplanationPart = !rec.needsReorder
    ? 'noReorder'
    : rec.targetSource === 'OWNER'
      ? 'orderTarget'
      : 'orderComputed';
  const position: ExplanationPart = rec.reorderPointSource === 'MIN' ? 'positionMin' : 'position';
  return ['velocity', 'leadTime', position, order];
}
