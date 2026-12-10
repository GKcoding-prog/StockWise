import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCan, useMe } from '@/app/auth';
import { Card, ErrorState, SkeletonRows } from '@/components/ui/States';
import { ConfidenceBadge } from './ConfidenceBadge';
import { ReorderExplanation } from './ReorderExplanation';
import { useProductReorder } from './queries';

/**
 * Reorder explanation on the product page (docs/06 §3.3): whether to order now and why.
 * Shown only to roles with analytics.view on a plan with recommendations.
 */
export function ReorderCard({ productId }: { productId: string }) {
  const { t } = useTranslation();
  const can = useCan();
  const { features } = useMe();
  const enabled = can('analytics.view') && features.includes('reorderRecommendations');
  const query = useProductReorder(productId, enabled);
  if (!enabled) return null;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('reorder:card.title')}</h2>
        {query.data && <ConfidenceBadge level={query.data.confidence} />}
      </div>
      {query.isPending ? (
        <SkeletonRows rows={2} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="mt-2 space-y-3">
          <ReorderExplanation rec={query.data} />
          {query.data.needsReorder && (
            <Link
              to="/reorder"
              className="inline-flex items-center gap-1 text-sm text-brand-800 hover:underline"
            >
              {t('reorder:card.seeAll')} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}
