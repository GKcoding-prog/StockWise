import type { ReportGrouping, ReportType } from '@stockwise/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useBusinessKey } from '@/app/auth';
import { api, apiDownload } from '@/lib/api';
import type { InventorySummaryReport, SalesReport, StockValuationReport } from '@/lib/types';

export interface SalesReportParams {
  from: string;
  to: string;
  groupBy: ReportGrouping;
}

export function useSalesReport(params: SalesReportParams) {
  const b = useBusinessKey();
  return useQuery({
    queryKey: [b, 'reports', 'sales', params],
    queryFn: () => api<SalesReport>('/reports/sales-performance', { query: { ...params } }),
    placeholderData: (previous) => previous,
  });
}

export function useStockValuationReport(asOf: string | null, enabled: boolean) {
  const b = useBusinessKey();
  return useQuery({
    queryKey: [b, 'reports', 'valuation', asOf],
    queryFn: () =>
      api<StockValuationReport>('/reports/stock-valuation', { query: { asOf: asOf ?? undefined } }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useInventorySummaryReport(enabled: boolean) {
  const b = useBusinessKey();
  return useQuery({
    queryKey: [b, 'reports', 'inventory'],
    queryFn: () => api<InventorySummaryReport>('/reports/inventory-summary'),
    enabled,
  });
}

/** Downloads a report as PDF or CSV in the current UI language, and saves it. */
export function useDownloadReport() {
  const { i18n } = useTranslation();
  return useMutation({
    mutationFn: async (args: {
      type: ReportType;
      format: 'pdf' | 'csv';
      query?: Record<string, string | undefined>;
    }) => {
      const { blob, filename } = await apiDownload(`/reports/${args.type}`, {
        ...args.query,
        format: args.format,
        lang: i18n.language === 'en' ? 'en' : 'fr',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
}
