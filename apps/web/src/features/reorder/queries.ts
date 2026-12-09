import type { PurchasesFromRecommendationsInput } from '@stockwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBusinessKey } from '@/app/auth';
import { api } from '@/lib/api';
import type { DashboardKpis, PurchaseDetail, ReorderRecommendation } from '@/lib/types';

export function useReorderRecommendations() {
  const b = useBusinessKey();
  return useQuery({
    queryKey: [b, 'analytics', 'reorder'],
    queryFn: () => api<{ data: ReorderRecommendation[] }>('/analytics/reorder-recommendations'),
    select: (r) => r.data,
  });
}

export function useProductReorder(productId: string, enabled: boolean) {
  const b = useBusinessKey();
  return useQuery({
    queryKey: [b, 'analytics', 'reorder', productId],
    queryFn: () => api<ReorderRecommendation>(`/analytics/products/${productId}/reorder`),
    enabled,
  });
}

export function useDashboardKpis() {
  const b = useBusinessKey();
  return useQuery({
    queryKey: [b, 'analytics', 'dashboard'],
    queryFn: () => api<DashboardKpis>('/analytics/dashboard'),
  });
}

/** One DRAFT purchase per supplier; refreshes purchases and the recommendations. */
export function useCreatePurchasesFromRecommendations() {
  const qc = useQueryClient();
  const b = useBusinessKey();
  return useMutation({
    mutationFn: (body: PurchasesFromRecommendationsInput) =>
      api<{ data: PurchaseDetail[] }>('/purchases/from-recommendations', {
        method: 'POST',
        body,
      }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: [b, 'purchases'] }),
        qc.invalidateQueries({ queryKey: [b, 'suppliers'] }),
        qc.invalidateQueries({ queryKey: [b, 'analytics'] }),
      ]),
  });
}
