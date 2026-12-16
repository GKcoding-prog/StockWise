/**
 * PDF rendering worker (docs/01 D8: pdfmake, pure JS). Started by `toPdf` in
 * report-document.ts with a ReportDocument as workerData; posts back the PDF bytes.
 * Plain data in, bytes out: no database, no network, and file access only to the fonts.
 * CommonJS TypeScript with erasable syntax only, so Node can run the source as is.
 */
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { ReportCell, ReportDocument } from './report-document';

const { parentPort, workerData } =
  require('node:worker_threads') as typeof import('node:worker_threads');
const { dirname } = require('node:path') as typeof import('node:path');
const pdfmake = require('pdfmake') as typeof import('pdfmake');
const fonts = require('pdfmake/fonts/Roboto.js') as (typeof import('pdfmake'))['fonts'];

const fontDir = dirname(require.resolve('pdfmake/fonts/Roboto.js'));
pdfmake.setFonts(fonts);
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path: string) => path.startsWith(fontDir));

const INK = '#1c1917';
const MUTED = '#57534e';
const RULE = '#d6d3d1';
const BAND = '#f5f5f4';

function definition(doc: ReportDocument): TDocumentDefinitions {
  const content: Content[] = [
    { text: doc.businessName, style: 'business' },
    { text: doc.title, style: 'title' },
    ...doc.filters.map((f): Content => ({ text: f, style: 'filter' })),
  ];

  if (doc.kpis.length) {
    const perRow = 4;
    const rows: Content[][] = [];
    for (let i = 0; i < doc.kpis.length; i += perRow) {
      const cells: Content[] = doc.kpis.slice(i, i + perRow).map((k) => ({
        stack: [
          { text: k.label, style: 'kpiLabel' },
          { text: k.value, style: 'kpiValue' },
        ],
        fillColor: BAND,
        margin: [6, 5, 6, 5],
      }));
      while (cells.length < perRow) cells.push({ text: '' });
      rows.push(cells);
    }
    content.push({
      table: { widths: Array(perRow).fill('*'), body: rows },
      layout: {
        hLineWidth: () => 3,
        vLineWidth: () => 3,
        hLineColor: () => '#ffffff',
        vLineColor: () => '#ffffff',
      },
      margin: [-3, 10, -3, 6],
    });
  }

  for (const section of doc.sections) {
    content.push({ text: section.title, style: 'section' });
    if (section.rows.length === 0) {
      content.push({ text: section.emptyText ?? '—', style: 'note' });
      continue;
    }
    const align = (i: number) => section.columns[i]?.align ?? 'left';
    const cell = (c: ReportCell, i: number, bold = false): Content => ({
      text: c.text,
      alignment: align(i),
      bold,
    });
    const body: Content[][] = [
      section.columns.map((c, i): Content => ({ text: c.label, style: 'th', alignment: align(i) })),
      ...section.rows.map((r) => r.map((c, i) => cell(c, i))),
    ];
    const lastRow = section.totals ? body.length : -1;
    if (section.totals) body.push(section.totals.map((c, i) => cell(c, i, true)));
    content.push({
      table: {
        headerRows: 1,
        widths: section.columns.map((c) => c.width ?? '*'),
        body,
        dontBreakRows: true,
      },
      layout: {
        hLineWidth: (i: number) => (i === 1 || i === lastRow ? 0.8 : 0.3),
        vLineWidth: () => 0,
        hLineColor: () => RULE,
        paddingTop: () => 3,
        paddingBottom: () => 3,
        fillColor: (row: number) => (row === 0 ? BAND : null),
      },
      style: 'table',
    });
  }

  if (doc.notes.length) {
    content.push({ text: '', margin: [0, 6, 0, 0] });
    for (const n of doc.notes) content.push({ text: n, style: 'note' });
  }

  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 50],
    info: { title: doc.title, creator: 'StockWise' },
    defaultStyle: { font: 'Roboto', fontSize: 9, color: INK },
    content,
    footer: (current: number, total: number) => ({
      columns: [
        { text: `${doc.labels.generated} ${doc.generatedAt} · StockWise`, style: 'footer' },
        {
          text: `${doc.labels.page} ${current} ${doc.labels.of} ${total}`,
          style: 'footer',
          alignment: 'right',
        },
      ],
      margin: [40, 15, 40, 0],
    }),
    styles: {
      business: { fontSize: 10, color: MUTED },
      title: { fontSize: 17, bold: true, margin: [0, 2, 0, 4] },
      filter: { fontSize: 9, color: MUTED },
      kpiLabel: { fontSize: 8, color: MUTED },
      kpiValue: { fontSize: 12, bold: true, margin: [0, 2, 0, 0] },
      section: { fontSize: 11, bold: true, margin: [0, 14, 0, 5] },
      th: { bold: true, fontSize: 8.5, color: MUTED },
      table: { fontSize: 8.5 },
      note: { fontSize: 8, color: MUTED, italics: true, margin: [0, 2, 0, 0] },
      footer: { fontSize: 7.5, color: MUTED },
    },
  };
}

pdfmake
  .createPdf(definition(workerData as ReportDocument))
  .getBuffer()
  .then((bytes: Buffer) => {
    const copy = new Uint8Array(bytes);
    parentPort?.postMessage(copy, [copy.buffer]);
  });
