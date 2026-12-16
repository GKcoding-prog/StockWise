import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import {
  InventoryReportQuerySchema,
  planHasFeature,
  SalesReportQuerySchema,
  StockReportQuerySchema,
  type ReportFormat,
  type ReportType,
} from '@stockwise/shared';
import type { Response } from 'express';
import { RequirePermissions } from '../../common/auth/decorators';
import { RequestContext } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ZodPipe, type Out } from '../../common/pipes/zod.pipe';
import { localDateOf } from '../../common/time';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { toCsv, toPdf, type ReportDocument } from './report-document';
import { ReportsService } from './reports.service';

/**
 * UC-55 (docs/05 §4.13). `format=json` returns the data for the in-app view; `csv` and `pdf`
 * download a file in the user's language. PDF is a Business-plan feature (`pdfReports`).
 * Every download is audited as `report.export`.
 */
@Controller('reports')
@RequirePermissions('reports.export')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly ctx: RequestContext,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('sales-performance')
  async sales(
    @Query(new ZodPipe(SalesReportQuerySchema)) q: Out<typeof SalesReportQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.checkFormat(q.format);
    const data = await this.reports.salesPerformance(q);
    if (q.format === 'json') return data;
    const lang = await this.reports.language(q.lang);
    const doc = await this.reports.salesDocument(data, lang);
    return this.send(res, 'sales-performance', q.format, doc, lang, `${data.from}_${data.to}`, {
      from: data.from,
      to: data.to,
      groupBy: data.groupBy,
    });
  }

  @Get('stock-valuation')
  @RequirePermissions('reports.export', 'products.view_cost')
  async valuation(
    @Query(new ZodPipe(StockReportQuerySchema)) q: Out<typeof StockReportQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.checkFormat(q.format);
    const data = await this.reports.stockValuation(q);
    if (q.format === 'json') return data;
    const lang = await this.reports.language(q.lang);
    const doc = await this.reports.valuationDocument(data, lang);
    return this.send(res, 'stock-valuation', q.format, doc, lang, data.asOf ?? this.today(), {
      asOf: data.asOf,
    });
  }

  @Get('inventory-summary')
  async inventory(
    @Query(new ZodPipe(InventoryReportQuerySchema)) q: Out<typeof InventoryReportQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.checkFormat(q.format);
    const data = await this.reports.inventorySummary(q);
    if (q.format === 'json') return data;
    const lang = await this.reports.language(q.lang);
    const doc = await this.reports.inventoryDocument(data, lang);
    return this.send(res, 'inventory-summary', q.format, doc, lang, this.today(), {});
  }

  private checkFormat(format: ReportFormat) {
    if (format === 'pdf' && !planHasFeature(this.ctx.tenant.plan, 'pdfReports')) {
      throw new AppError('PLAN_UPGRADE_REQUIRED', 'Plan does not include PDF reports', {
        feature: 'pdfReports',
      });
    }
  }

  private today() {
    return localDateOf(new Date(), this.ctx.tenant.timezone);
  }

  private async send(
    res: Response,
    type: ReportType,
    format: Exclude<ReportFormat, 'json'>,
    doc: ReportDocument,
    lang: 'fr' | 'en',
    suffix: string,
    filters: Record<string, unknown>,
  ): Promise<StreamableFile> {
    const body = format === 'pdf' ? await toPdf(doc) : Buffer.from(toCsv(doc, lang), 'utf8');
    await this.prisma.$transaction((tx) =>
      this.audit.record(tx, {
        action: 'report.export',
        entityType: 'Report',
        after: { type, format, lang, ...filters },
      }),
    );
    const filename = `stockwise-${type}-${suffix}.${format}`;
    res.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(body, {
      type: format === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${filename}"`,
      length: body.length,
    });
  }
}
