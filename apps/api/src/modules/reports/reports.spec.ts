import { neutralise, toCsv, type ReportDocument } from './report-document';
import { reportFormat } from './report-i18n';
import { periodStarts } from './reports.service';

describe('periodStarts', () => {
  it('lists every day, both ends included', () => {
    expect(periodStarts('2026-12-30', '2027-01-02', 'day')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('starts weeks on Monday', () => {
    // 2026-12-16 is a Wednesday.
    expect(periodStarts('2026-12-16', '2026-12-29', 'week')).toEqual([
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
  });

  it('starts months on the 1st and crosses the year', () => {
    expect(periodStarts('2026-11-15', '2027-01-10', 'month')).toEqual([
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
    ]);
  });
});

const doc: ReportDocument = {
  title: 'Rapport des ventes',
  businessName: 'Boutique "Ubuntu"',
  filters: ['Période : 1 déc. 2026 – 7 déc. 2026'],
  generatedAt: '7 déc. 2026, 18:00',
  kpis: [],
  sections: [
    {
      title: 'Produits',
      columns: [{ label: 'Produit' }, { label: 'Qté' }, { label: 'Net' }],
      rows: [
        [
          { text: 'Riz; vrac' },
          { text: '12,5', raw: '12.500' },
          { text: '1 000 FBu', raw: '1000.00' },
        ],
      ],
      totals: [{ text: 'Total' }, { text: '' }, { text: '1 000 FBu', raw: '1000.00' }],
    },
  ],
  notes: [],
  labels: { page: 'Page', of: 'sur', generated: 'Généré le' },
};

describe('toCsv', () => {
  it('uses ; and decimal commas in French, with a BOM', () => {
    const csv = toCsv(doc, 'fr');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toContain('Produit;Qté;Net');
    // The separator inside a value is quoted; numbers keep full precision.
    expect(lines).toContain('"Riz; vrac";12,500;1000,00');
    expect(lines).toContain('Total;;1000,00');
    expect(lines).toContain('"Boutique ""Ubuntu"""');
  });

  it('uses , and decimal points in English', () => {
    const lines = toCsv(doc, 'en').slice(1).split('\r\n');
    expect(lines).toContain('Riz; vrac,12.500,1000.00');
  });
});

describe('CSV formula injection', () => {
  it('turns text that a spreadsheet would run as a formula into plain text', () => {
    expect(neutralise('=HYPERLINK("http://evil.test","Cliquez")')).toBe(
      `'=HYPERLINK("http://evil.test","Cliquez")`,
    );
    expect(neutralise('+cmd|calc')).toBe(`'+cmd|calc`);
    expect(neutralise('@SUM(A1:A9)')).toBe(`'@SUM(A1:A9)`);
    expect(neutralise('-2+3')).toBe(`'-2+3`);
    expect(neutralise('\t=1')).toBe(`'\t=1`);
  });

  it('leaves numbers, negative ones included, and ordinary text alone', () => {
    expect(neutralise('-12.5')).toBe('-12.5');
    expect(neutralise('-12,5')).toBe('-12,5');
    expect(neutralise('1000.00')).toBe('1000.00');
    expect(neutralise('Riz 25 kg')).toBe('Riz 25 kg');
  });

  it('neutralises a hostile product name in a real export', () => {
    const hostile: ReportDocument = {
      ...doc,
      sections: [
        { ...doc.sections[0]!, rows: [[{ text: '=1+1' }, { text: '1' }, { text: '-5.00' }]] },
      ],
    };
    const lines = toCsv(hostile, 'en').slice(1).split('\r\n');
    expect(lines).toContain(`'=1+1,1,-5.00`);
  });
});

describe('reportFormat', () => {
  it('formats money in the business currency without the narrow space the PDF font lacks', () => {
    const f = reportFormat('fr', 'BIF', 'Africa/Bujumbura');
    expect(f.money('3133000.00')).not.toMatch(/ /);
    expect(f.money('3133000.00').replace(/ /g, ' ')).toBe('3 133 000 FBu');
    expect(f.date('2026-12-01')).toBe('1 déc. 2026');
  });

  it('formats English with the currency code', () => {
    const f = reportFormat('en', 'BIF', 'Africa/Bujumbura');
    expect(f.money('4337292.00').replace(/\u00a0/g, ' ')).toBe('BIF 4,337,292');
  });
});
