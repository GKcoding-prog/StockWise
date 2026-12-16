import { useTranslation } from 'react-i18next';
import { useFormat } from '@/lib/format';
import type { ReorderRecommendation } from '@/lib/types';
import { explanationParts } from './reorder-rules';

/**
 * The "Pourquoi ?" text (docs/04 §6): every number the recommendation used, in plain words,
 * and a reminder that it's an estimate. Numbers come from the API, never recomputed here.
 */
export function ReorderExplanation({ rec }: { rec: ReorderRecommendation }) {
  const { t } = useTranslation();
  const f = useFormat();
  const qty = (v: string) => f.quantity(v, rec.product.unit);
  const packs =
    rec.packCount && rec.reorderMultiple
      ? t('reorder:explain.packs', {
          count: f.number(rec.packCount),
          size: qty(rec.reorderMultiple),
        })
      : '';

  const sentence = (part: ReturnType<typeof explanationParts>[number]) => {
    switch (part) {
      case 'velocity':
        return t('reorder:explain.velocity', {
          ads: qty(rec.ads),
          window: f.number(rec.windowDays),
          netSold: qty(rec.netSold),
        });
      case 'leadTime':
        return t(`reorder:explain.leadTime.${rec.leadTimeSource}`, {
          days: f.number(rec.leadTimeDays),
          demand: qty(rec.leadTimeDemand),
          safety: qty(rec.safetyStock),
          safetyDays: f.number(rec.safetyStockDays),
        });
      case 'position':
        return t('reorder:explain.position', {
          onHand: qty(rec.onHand),
          onOrder: qty(rec.onOrder),
          rop: qty(rec.reorderPoint),
        });
      case 'positionMin':
        return t('reorder:explain.positionMin', {
          onHand: qty(rec.onHand),
          onOrder: qty(rec.onOrder),
          min: qty(rec.minStockLevel),
          sales: qty(rec.salesReorderPoint ?? '0'),
        });
      case 'orderComputed':
        return t('reorder:explain.orderComputed', {
          qty: qty(rec.suggestedQuantity),
          packs,
          after: qty(rec.positionAfterOrder),
          cover: f.number(rec.daysOfCoverAfterOrder),
        });
      case 'orderTarget':
        return t('reorder:explain.orderTarget', {
          qty: qty(rec.suggestedQuantity),
          packs,
          target: qty(rec.target),
        });
      case 'lowHistory':
        return t('reorder:explain.lowHistory', {
          days: f.number(rec.daysOfHistory),
          saleDays: f.number(rec.saleDays),
        });
      case 'lowPosition':
        return t('reorder:explain.lowPosition', {
          onHand: qty(rec.onHand),
          onOrder: qty(rec.onOrder),
          min: qty(rec.minStockLevel),
        });
      case 'orderMin':
        return t('reorder:explain.orderMin', {
          qty: qty(rec.suggestedQuantity),
          packs,
          target: qty(rec.target),
        });
      case 'noReorder':
        return t('reorder:explain.noReorder');
    }
  };

  return (
    <div className="space-y-1.5 text-sm text-stone-700">
      <p>{explanationParts(rec).map(sentence).join(' ')}</p>
      <p className="text-xs text-stone-500 italic">{t('reorder:explain.disclaimer')}</p>
    </div>
  );
}
