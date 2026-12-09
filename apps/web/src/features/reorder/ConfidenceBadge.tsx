import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import type { ReorderConfidence } from '@/lib/types';

const TONE = { HIGH: 'green', MEDIUM: 'amber', LOW: 'stone' } as const;

/** How far a recommendation can be trusted (docs/04 §5); always a text label, not colour only. */
export function ConfidenceBadge({ level }: { level: ReorderConfidence }) {
  const { t } = useTranslation();
  return <Badge tone={TONE[level]}>{t(`reorder:confidence.${level}`)}</Badge>;
}
