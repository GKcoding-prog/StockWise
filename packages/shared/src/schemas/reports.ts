import { z } from 'zod';
import { localDate } from './common';

/** Reports available in v1 (docs/05 §4.13). The others in that list come later. */
export const REPORT_TYPES = ['sales-performance', 'stock-valuation', 'inventory-summary'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** json: shown in the app. csv and pdf: downloads, audited as `report.export`. */
export const REPORT_FORMATS = ['json', 'csv', 'pdf'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_GROUPINGS = ['day', 'week', 'month'] as const;
export type ReportGrouping = (typeof REPORT_GROUPINGS)[number];

/** Longest period one report covers (docs/01 §11). */
export const REPORT_MAX_DAYS = 366;

const base = {
  format: z.enum(REPORT_FORMATS).default('json'),
  /** Language of the PDF/CSV; defaults to the user's, then the business's. */
  lang: z.enum(['fr', 'en']).optional(),
};

/** Business-local dates, both inclusive. Default: the last 7 days. */
export const SalesReportQuerySchema = z
  .object({
    ...base,
    from: localDate.optional(),
    to: localDate.optional(),
    groupBy: z.enum(REPORT_GROUPINGS).default('day'),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'sw.dateOrder',
    path: ['to'],
  });
export type SalesReportQuery = z.input<typeof SalesReportQuerySchema>;

/** Valuation now, or at the end of a past business-local day. */
export const StockReportQuerySchema = z.object({ ...base, asOf: localDate.optional() });
export type StockReportQuery = z.input<typeof StockReportQuerySchema>;

export const InventoryReportQuerySchema = z.object({ ...base });
export type InventoryReportQuery = z.input<typeof InventoryReportQuerySchema>;
