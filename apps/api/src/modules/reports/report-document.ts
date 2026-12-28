import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

/**
 * One report, ready to render. Built once by the report service in the user's language and
 * rendered as PDF (pdfmake, docs/01 D8) or CSV. Cells are display strings for the PDF and
 * raw values for the CSV, so a spreadsheet gets numbers it can add up.
 */
export interface ReportDocument {
  title: string;
  businessName: string;
  /** Filters used, one line each ("Période : 1–7 déc. 2026"). */
  filters: string[];
  generatedAt: string;
  kpis: { label: string; value: string }[];
  sections: ReportSection[];
  notes: string[];
  labels: { page: string; of: string; generated: string };
}

export interface ReportColumn {
  label: string;
  align?: 'left' | 'right';
  /** Relative width in the PDF ('*' shares what's left). */
  width?: number | '*' | 'auto';
}

export interface ReportCell {
  /** Shown in the PDF. */
  text: string;
  /** Written to the CSV; defaults to `text`. Numbers use the CSV's decimal separator. */
  raw?: string;
}

export interface ReportSection {
  title: string;
  columns: ReportColumn[];
  rows: ReportCell[][];
  totals?: ReportCell[];
  emptyText?: string;
}

// ── CSV ─────────────────────────────────────────────────────────────────────────────────────

/**
 * CSV in the user's conventions, so it opens in Excel without an import wizard:
 * French uses `;` between fields and `,` for decimals, English `,` and `.`.
 * Starts with a UTF-8 BOM so accents show correctly. One block per section.
 */
/**
 * Stops CSV formula injection (OWASP): a product or supplier name such as `=HYPERLINK(…)`
 * would run as a formula when the file opens in Excel. Text starting with = + - @ or a
 * tab/CR gets a leading apostrophe, which spreadsheets show as plain text. Plain numbers,
 * negative ones included, are left alone so they stay numbers.
 */
export function neutralise(v: string): string {
  if (/^-?\d+([.,]\d+)?$/.test(v)) return v;
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function toCsv(doc: ReportDocument, lang: 'fr' | 'en'): string {
  const sep = lang === 'fr' ? ';' : ',';
  const decimal = (v: string) =>
    lang === 'fr' && /^-?\d+(\.\d+)?$/.test(v) ? v.replace('.', ',') : v;
  const quote = (v: string) =>
    v.includes(sep) || /["\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const line = (cells: string[]) => cells.map((c) => quote(neutralise(c))).join(sep);
  const value = (c: ReportCell) => decimal(c.raw ?? c.text);

  const out: string[] = [
    line([doc.title]),
    line([doc.businessName]),
    ...doc.filters.map((f) => line([f])),
  ];
  for (const section of doc.sections) {
    out.push('', line([section.title]), line(section.columns.map((c) => c.label)));
    for (const row of section.rows) out.push(line(row.map(value)));
    if (section.totals) out.push(line(section.totals.map(value)));
  }
  return `﻿${out.join('\r\n')}\r\n`;
}

// ── PDF ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Renders the PDF in a worker thread (pdf.worker.cts): a long report doesn't block other
 * requests while pdfmake lays it out, and pdfmake's font stack (ES modules) loads in plain
 * Node, outside Jest's module registry. The document is plain data, so it crosses threads as is.
 */
export function toPdf(doc: ReportDocument): Promise<Buffer> {
  // Sources run as .cts (Node strips the types); the build emits .cjs next to this file.
  const file = join(__dirname, __filename.endsWith('.ts') ? 'pdf.worker.cts' : 'pdf.worker.cjs');
  return new Promise((resolve, reject) => {
    const worker = new Worker(file, { workerData: doc });
    worker.once('message', (bytes: Uint8Array) => resolve(Buffer.from(bytes)));
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`PDF worker stopped with exit code ${code}`));
    });
  });
}
