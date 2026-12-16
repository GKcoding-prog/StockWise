import { randomUUID } from 'node:crypto';
import {
  addMember,
  auth,
  createProduct,
  createTestApp,
  registerOwner,
  resetDatabase,
  type Actor,
  type TestApp,
} from './utils';

const DAY_MS = 86_400_000;

/** Reports (UC-55, docs/05 §4.13): sales performance, stock valuation, inventory summary. */
describe('Reports', () => {
  let t: TestApp;
  let owner: Actor;
  let employee: Actor;
  let starter: Actor;
  let drinks: { id: string };
  let fanta: { id: string };
  let soap: { id: string };
  let empty: { id: string };

  const sell = (actor: Actor, method: string, items: { productId: string; quantity: string }[]) =>
    t
      .http()
      .post('/api/v1/sales')
      .set(auth(actor))
      .set('Idempotency-Key', randomUUID())
      .send({ paymentMethod: method, items })
      .expect(201);

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t.prisma);
    owner = await registerOwner(t, 'Boutique Rapports');
    employee = await addMember(t, owner.businessId, 'EMPLOYEE');
    starter = await registerOwner(t, 'Starter shop');
    await t.prisma.business.update({ where: { id: owner.businessId }, data: { plan: 'BUSINESS' } });

    drinks = (
      await t
        .http()
        .post('/api/v1/categories')
        .set(auth(owner))
        .send({ name: 'Boissons' })
        .expect(201)
    ).body;
    fanta = await createProduct(t, owner, {
      name: 'Fanta 30 cl',
      sellingPrice: '1000',
      costPrice: '600',
      openingQuantity: '100',
      openingUnitCost: '600',
      categoryId: drinks.id,
    });
    soap = await createProduct(t, owner, {
      name: 'Savon',
      sellingPrice: '500',
      costPrice: '200',
      openingQuantity: '100',
      openingUnitCost: '200',
      minStockLevel: '100',
    });
    empty = await createProduct(t, owner, { name: 'Bougies', sellingPrice: '300' });

    // Two days ago: 3 Fanta, cash, by the owner.
    const first = await sell(owner, 'CASH', [{ productId: fanta.id, quantity: '3' }]);
    await t.prisma.sale.updateMany({
      where: { id: first.body.id, businessId: owner.businessId },
      data: { soldAt: new Date(Date.now() - 2 * DAY_MS) },
    });
    // Today: 2 Fanta + 4 soap, mobile money, by the employee; then 1 Fanta returned.
    const second = await sell(employee, 'MOBILE_MONEY', [
      { productId: fanta.id, quantity: '2' },
      { productId: soap.id, quantity: '4' },
    ]);
    const fantaLine = second.body.items.find(
      (i: { productId: string }) => i.productId === fanta.id,
    );
    await t
      .http()
      .post(`/api/v1/sales/${second.body.id}/returns`)
      .set(auth(owner))
      .set('Idempotency-Key', randomUUID())
      .send({ reason: 'DEFECTIVE', lines: [{ saleItemId: fantaLine.id, quantity: '1' }] })
      .expect(200);
    // Today: 1 soap, voided. Excluded everywhere except the voided count.
    const third = await sell(owner, 'CASH', [{ productId: soap.id, quantity: '1' }]);
    await t
      .http()
      .post(`/api/v1/sales/${third.body.id}/void`)
      .set(auth(owner))
      .send({ reason: 'mistake' })
      .expect(200);
  });
  afterAll(() => t.close());

  describe('sales performance', () => {
    it('adds up net sales, returns, margin and the breakdowns', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance')
        .set(auth(owner))
        .expect(200);
      const r = res.body;
      expect(r).toMatchObject({ type: 'sales-performance', groupBy: 'day', withCost: true });
      expect(r.summary).toEqual({
        salesCount: 2,
        voidedCount: 1,
        grossTotal: '7000.00',
        discountTotal: '0.00',
        returnedTotal: '1000.00',
        netTotal: '6000.00',
        averageSale: '3000.00',
        // 3 × 600 + 1 × 600 + 4 × 200
        cost: '3200.00',
        margin: '2800.00',
        marginPercent: '46.7',
      });
      expect(r.byPaymentMethod).toEqual([
        { method: 'CASH', salesCount: 1, netTotal: '3000.00', sharePercent: '50.0' },
        { method: 'MOBILE_MONEY', salesCount: 1, netTotal: '3000.00', sharePercent: '50.0' },
      ]);
      expect(r.bySeller).toHaveLength(2);
      expect(r.byCategory).toEqual([
        {
          category: { id: drinks.id, name: 'Boissons' },
          netRevenue: '4000.00',
          cost: '2400.00',
          margin: '1600.00',
          marginPercent: '40.0',
        },
        {
          category: null,
          netRevenue: '2000.00',
          cost: '800.00',
          margin: '1200.00',
          marginPercent: '60.0',
        },
      ]);
      expect(r.products.map((p: { product: { name: string } }) => p.product.name)).toEqual([
        'Fanta 30 cl',
        'Savon',
      ]);
      expect(r.products[0]).toMatchObject({ quantity: '4.000', netRevenue: '4000.00' });
    });

    it('lists every day of the period, including days without sales', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance')
        .set(auth(owner))
        .expect(200);
      expect(res.body.byPeriod).toHaveLength(7);
      const withSales = res.body.byPeriod.filter((p: { salesCount: number }) => p.salesCount > 0);
      expect(withSales).toEqual([
        expect.objectContaining({ salesCount: 1, netTotal: '3000.00', margin: '1200.00' }),
        expect.objectContaining({
          salesCount: 1,
          grossTotal: '4000.00',
          returnedTotal: '1000.00',
          netTotal: '3000.00',
          margin: '1600.00',
        }),
      ]);
      expect(res.body.byPeriod.at(-1).start).toBe(res.body.to);
    });

    it('groups by month', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance?groupBy=month')
        .set(auth(owner))
        .expect(200);
      const total = res.body.byPeriod.reduce(
        (n: number, p: { salesCount: number }) => n + p.salesCount,
        0,
      );
      expect(total).toBe(2);
      for (const p of res.body.byPeriod) expect(p.start).toMatch(/^\d{4}-\d{2}-01$/);
    });

    it('downloads a French CSV that opens in Excel, and audits it', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance?format=csv&lang=fr')
        .set(auth(owner))
        .buffer(true)
        .expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toMatch(
        /attachment; filename="stockwise-sales-performance-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv"/,
      );
      const text = res.text;
      expect(text.charCodeAt(0)).toBe(0xfeff);
      expect(text).toContain('Rapport des ventes');
      expect(text).toContain('Total;2;7000,00;1000,00;6000,00;2800,00');
      expect(text).toContain('Fanta 30 cl;');
      const audit = await t.prisma.auditLog.findFirst({
        where: { businessId: owner.businessId, action: 'report.export' },
      });
      expect(audit?.after).toMatchObject({ type: 'sales-performance', format: 'csv', lang: 'fr' });
    });

    it('downloads a PDF on the Business plan', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance?format=pdf&lang=en')
        .set(auth(owner))
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('keeps PDF for the Business plan; CSV works on every plan', async () => {
      const pdf = await t
        .http()
        .get('/api/v1/reports/sales-performance?format=pdf')
        .set(auth(starter))
        .expect(403);
      expect(pdf.body.error).toMatchObject({
        code: 'PLAN_UPGRADE_REQUIRED',
        details: { feature: 'pdfReports' },
      });
      await t
        .http()
        .get('/api/v1/reports/sales-performance?format=csv')
        .set(auth(starter))
        .expect(200);
    });

    it("only counts the caller's business", async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance')
        .set(auth(starter))
        .expect(200);
      expect(res.body.summary).toMatchObject({ salesCount: 0, netTotal: '0.00' });
      expect(res.body.products).toEqual([]);
    });

    it('is for Owners and Managers (reports.export)', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/sales-performance')
        .set(auth(employee))
        .expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('refuses periods over 366 days and reversed dates', async () => {
      const long = await t
        .http()
        .get('/api/v1/reports/sales-performance?from=2024-01-01&to=2025-06-30')
        .set(auth(owner))
        .expect(400);
      expect(long.body.error.details).toEqual([
        expect.objectContaining({ path: 'from', message: 'sw.rangeTooLong' }),
      ]);
      const reversed = await t
        .http()
        .get('/api/v1/reports/sales-performance?from=2026-12-10&to=2026-12-01')
        .set(auth(owner))
        .expect(400);
      expect(reversed.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('stock valuation', () => {
    it('values stock at weighted average cost by product and category', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/stock-valuation')
        .set(auth(owner))
        .expect(200);
      // Fanta: 100 − 3 − 2 + 1 = 96 × 600; soap: 100 − 4 = 96 × 200 (the void put 1 back).
      expect(res.body).toMatchObject({
        type: 'stock-valuation',
        asOf: null,
        totalValue: '76800.00',
        productCount: 2,
        byCategory: [
          {
            category: { id: drinks.id, name: 'Boissons' },
            productCount: 1,
            value: '57600.00',
            sharePercent: '75.0',
          },
          { category: null, productCount: 1, value: '19200.00', sharePercent: '25.0' },
        ],
      });
      expect(res.body.products[0]).toMatchObject({
        product: { id: fanta.id },
        quantity: '96.000',
        averageCost: '600.0000',
        value: '57600.00',
      });
    });

    it('values stock at a past date from the ledger', async () => {
      const yesterday = new Date(Date.now() - 3 * DAY_MS).toISOString().slice(0, 10);
      const res = await t
        .http()
        .get(`/api/v1/reports/stock-valuation?asOf=${yesterday}`)
        .set(auth(owner))
        .expect(200);
      expect(res.body.asOf).toBe(yesterday);
    });
  });

  describe('inventory summary', () => {
    it('lists products by status: out of stock, then low, then OK', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/inventory-summary')
        .set(auth(owner))
        .expect(200);
      expect(res.body).toMatchObject({
        productCount: 3,
        outOfStockCount: 1,
        lowStockCount: 1,
        totalValue: '76800.00',
      });
      expect(
        res.body.products.map((p: { product: { id: string }; status: string }) => [
          p.product.id,
          p.status,
        ]),
      ).toEqual([
        [empty.id, 'OUT_OF_STOCK'],
        [soap.id, 'LOW_STOCK'],
        [fanta.id, 'OK'],
      ]);
    });

    it('downloads as CSV in English', async () => {
      const res = await t
        .http()
        .get('/api/v1/reports/inventory-summary?format=csv&lang=en')
        .set(auth(owner))
        .buffer(true)
        .expect(200);
      expect(res.text).toContain('Inventory summary');
      expect(res.text).toContain('Savon,');
      expect(res.text).toContain(',Low,');
    });
  });
});
