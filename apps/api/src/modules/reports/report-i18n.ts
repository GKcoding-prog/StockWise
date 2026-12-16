/**
 * Server-side words for PDF and CSV reports (docs/01 §12: reports are rendered in the
 * user's language). The API still returns codes, never sentences, in its JSON.
 */
const fr = {
  generated: 'Généré le',
  page: 'Page',
  of: 'sur',
  period: 'Période',
  groupedBy: 'Regroupé par',
  grouping: { day: 'jour', week: 'semaine', month: 'mois' },
  weekOf: 'Sem. du',
  asOf: 'Au',
  now: 'Maintenant',
  total: 'Total',
  none: 'Aucune donnée pour cette période.',
  noCategory: 'Sans catégorie',
  sales: {
    title: 'Rapport des ventes',
    kpi: {
      net: 'Ventes nettes',
      count: 'Nombre de ventes',
      basket: 'Panier moyen',
      returns: 'Retours',
      discounts: 'Remises',
      margin: 'Marge brute',
      marginPct: 'Taux de marge',
      voided: 'Ventes annulées',
    },
    byPeriod: 'Ventes par période',
    byPayment: 'Par moyen de paiement',
    bySeller: 'Par vendeur',
    byCategory: 'Par catégorie',
    topProducts: 'Produits',
    col: {
      period: 'Période',
      count: 'Ventes',
      gross: 'Montant brut',
      returns: 'Retours',
      net: 'Net',
      margin: 'Marge',
      marginPct: 'Marge %',
      method: 'Moyen',
      share: 'Part',
      seller: 'Vendeur',
      category: 'Catégorie',
      product: 'Produit',
      sku: 'Réf.',
      quantity: 'Qté nette',
      revenue: 'Chiffre net',
      cost: 'Coût',
    },
    payment: {
      CASH: 'Espèces',
      MOBILE_MONEY: 'Mobile money',
      CARD: 'Carte',
      BANK_TRANSFER: 'Virement',
      OTHER: 'Autre',
    } as Record<string, string>,
    notes: {
      returns:
        'Les retours sont comptés à la date de la vente d’origine. Les ventes annulées sont exclues.',
      margin:
        'Marge = chiffre net − coût des articles vendus, au coût moyen pondéré du moment de la vente.',
    },
  },
  valuation: {
    title: 'Valorisation du stock',
    kpi: { value: 'Valeur du stock', products: 'Produits en stock', quantity: 'Quantité totale' },
    byCategory: 'Par catégorie',
    products: 'Détail par produit',
    col: {
      category: 'Catégorie',
      products: 'Produits',
      product: 'Produit',
      sku: 'Réf.',
      quantity: 'Quantité',
      avgCost: 'Coût moyen',
      value: 'Valeur',
      share: 'Part',
    },
    note: 'Valorisation au coût moyen pondéré (CMP), à partir du journal des mouvements.',
  },
  inventory: {
    title: 'État du stock',
    kpi: { products: 'Produits', out: 'En rupture', low: 'Stock bas', value: 'Valeur du stock' },
    products: 'Produits',
    col: {
      product: 'Produit',
      sku: 'Réf.',
      category: 'Catégorie',
      onHand: 'En stock',
      min: 'Minimum',
      status: 'État',
      value: 'Valeur',
    },
    status: { OUT_OF_STOCK: 'Rupture', LOW_STOCK: 'Bas', OK: 'OK' } as Record<string, string>,
    note: 'Trié par état : ruptures d’abord, puis stocks bas.',
  },
};

type Dict = typeof fr;

const en: Dict = {
  generated: 'Generated',
  page: 'Page',
  of: 'of',
  period: 'Period',
  groupedBy: 'Grouped by',
  grouping: { day: 'day', week: 'week', month: 'month' },
  weekOf: 'Week of',
  asOf: 'As of',
  now: 'Now',
  total: 'Total',
  none: 'No data for this period.',
  noCategory: 'No category',
  sales: {
    title: 'Sales report',
    kpi: {
      net: 'Net sales',
      count: 'Number of sales',
      basket: 'Average sale',
      returns: 'Returns',
      discounts: 'Discounts',
      margin: 'Gross margin',
      marginPct: 'Margin rate',
      voided: 'Voided sales',
    },
    byPeriod: 'Sales by period',
    byPayment: 'By payment method',
    bySeller: 'By seller',
    byCategory: 'By category',
    topProducts: 'Products',
    col: {
      period: 'Period',
      count: 'Sales',
      gross: 'Gross',
      returns: 'Returns',
      net: 'Net',
      margin: 'Margin',
      marginPct: 'Margin %',
      method: 'Method',
      share: 'Share',
      seller: 'Seller',
      category: 'Category',
      product: 'Product',
      sku: 'SKU',
      quantity: 'Net qty',
      revenue: 'Net revenue',
      cost: 'Cost',
    },
    payment: {
      CASH: 'Cash',
      MOBILE_MONEY: 'Mobile money',
      CARD: 'Card',
      BANK_TRANSFER: 'Bank transfer',
      OTHER: 'Other',
    },
    notes: {
      returns: 'Returns count on the date of the original sale. Voided sales are excluded.',
      margin: 'Margin = net revenue − cost of goods sold, at the weighted average cost when sold.',
    },
  },
  valuation: {
    title: 'Stock valuation',
    kpi: { value: 'Stock value', products: 'Products in stock', quantity: 'Total quantity' },
    byCategory: 'By category',
    products: 'By product',
    col: {
      category: 'Category',
      products: 'Products',
      product: 'Product',
      sku: 'SKU',
      quantity: 'Quantity',
      avgCost: 'Average cost',
      value: 'Value',
      share: 'Share',
    },
    note: 'Valued at weighted average cost (WAC), from the movement ledger.',
  },
  inventory: {
    title: 'Inventory summary',
    kpi: { products: 'Products', out: 'Out of stock', low: 'Low stock', value: 'Stock value' },
    products: 'Products',
    col: {
      product: 'Product',
      sku: 'SKU',
      category: 'Category',
      onHand: 'On hand',
      min: 'Minimum',
      status: 'Status',
      value: 'Value',
    },
    status: { OUT_OF_STOCK: 'Out', LOW_STOCK: 'Low', OK: 'OK' },
    note: 'Sorted by status: out of stock first, then low stock.',
  },
};

export const REPORT_TEXT: Record<'fr' | 'en', Dict> = { fr, en };
export type ReportText = Dict;

/** Number, money and date formatting in the report's language, like the web app's format.ts. */
export function reportFormat(lang: 'fr' | 'en', currency: string, timeZone: string) {
  const locale = lang === 'en' ? 'en-GB' : 'fr-BI';
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' });
  const month = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });
  const dateTime = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  // Intl accepts exact decimal strings at runtime; its types predate that.
  const n = (v: string) => v as unknown as number;
  // French separates thousands with U+202F, which the PDF font (Roboto) has no glyph for.
  const nbsp = (s: string) => s.replace(/\u202f/g, '\u00a0');
  /** A business-local date "YYYY-MM-DD" as a calendar date, whatever the server's zone. */
  const local = (d: string) => new Date(`${d}T00:00:00Z`);
  return {
    money: (v: string) => nbsp(money.format(n(v))),
    number: (v: string) => nbsp(number.format(n(v))),
    percent: (v: string) => `${nbsp(percent.format(n(v)))}\u00a0%`,
    date: (d: string) => nbsp(date.format(local(d))),
    month: (d: string) => nbsp(month.format(local(d))),
    dateTime: (d: Date) => nbsp(dateTime.format(d)),
  };
}
