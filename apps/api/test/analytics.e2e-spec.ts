import { randomUUID } from 'node:crypto';
import { Prisma } from '../src/generated/prisma/client';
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

/**
 * Reorder recommendations (docs/04 §3–6, docs/05 §4.12), drafts from recommendations (UC-25)
 * and the dashboard KPIs (docs/04 §10).
 */
describe('Analytics', () => {
  let t: TestApp;
  let owner: Actor;
  let employee: Actor;
  let starter: Actor;
  let warehouseId: string;
  let supplierId: string;
  let otherSupplierId: string;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t.prisma);
    owner = await registerOwner(t, 'Business plan shop');
    employee = await addMember(t, owner.businessId, 'EMPLOYEE');
    starter = await registerOwner(t, 'Starter plan shop');
    await t.prisma.business.update({ where: { id: owner.businessId }, data: { plan: 'BUSINESS' } });
    warehouseId = (
      await t.prisma.warehouse.findFirstOrThrow({ where: { businessId: owner.businessId } })
    ).id;
    supplierId = await newSupplier('Brarudi', 5);
    otherSupplierId = await newSupplier('Savonor', 10);
  });
  afterAll(() => t.close());

  async function newSupplier(name: string, leadTimeDays: number): Promise<string> {
    const res = await t
      .http()
      .post('/api/v1/suppliers')
      .set(auth(owner))
      .send({ name, leadTimeDays })
      .expect(201);
    return res.body.id;
  }

  /**
   * Writes a back-dated ledger row. Sales through the API are always "now"; the maths needs
   * weeks of history. Only the analytics read these rows, so the stock level is left alone.
   */
  function pastMovement(
    productId: string,
    type: 'OPENING_BALANCE' | 'SALE' | 'CUSTOMER_RETURN',
    change: number,
    daysAgo: number,
  ) {
    const before = new Prisma.Decimal(1000);
    return t.prisma.stockMovement.create({
      data: {
        businessId: owner.businessId,
        productId,
        warehouseId,
        type,
        quantityChange: new Prisma.Decimal(change),
        quantityBefore: before,
        quantityAfter: before.plus(change),
        unitCost: new Prisma.Decimal(0),
        averageCostAfter: new Prisma.Decimal(0),
        userId: owner.userId,
        occurredAt: new Date(Date.now() - daysAgo * DAY_MS - 3_600_000),
      },
    });
  }

  /** docs/04 §6: 252 sold on 26 different days, 12 returned, 50 on hand, pack of 25. */
  async function sugarLikeWorkedExample(name: string, supplier: string) {
    const product = await createProduct(t, owner, {
      name,
      sellingPrice: '3000',
      costPrice: '2500',
      openingQuantity: '50',
      openingUnitCost: '2500',
      minStockLevel: '20',
      reorderMultiple: '25',
      defaultSupplierId: supplier,
    });
    await pastMovement(product.id, 'OPENING_BALANCE', 300, 60);
    for (let day = 1; day <= 26; day++) {
      await pastMovement(product.id, 'SALE', day === 26 ? -2 : -10, day);
    }
    await pastMovement(product.id, 'CUSTOMER_RETURN', 12, 3);
    return product;
  }

  let sugar: { id: string };
  let soap: { id: string };

  describe('reorder recommendations', () => {
    beforeAll(async () => {
      sugar = await sugarLikeWorkedExample('Sucre 1 kg', supplierId);
      soap = await sugarLikeWorkedExample('Savon', otherSupplierId);
      // Plenty of stock, never sold: nothing to recommend.
      await createProduct(t, owner, {
        name: 'Bougies',
        openingQuantity: '40',
        openingUnitCost: '200',
      });
    });

    it('reproduces the worked example of docs/04 §6 from the ledger', async () => {
      const res = await t
        .http()
        .get(`/api/v1/analytics/products/${sugar.id}/reorder`)
        .set(auth(owner))
        .expect(200);
      expect(res.body).toMatchObject({
        product: { id: sugar.id, name: 'Sucre 1 kg' },
        supplier: { id: supplierId, name: 'Brarudi' },
        method: 'SALES_VELOCITY',
        confidence: 'HIGH',
        needsReorder: true,
        onHand: '50.000',
        onOrder: '0.000',
        netSold: '240.000',
        saleDays: 26,
        ads: '8.000',
        leadTimeDays: 5,
        leadTimeSource: 'SUPPLIER',
        leadTimeDemand: '40.000',
        safetyStock: '24.000',
        salesReorderPoint: '64.000',
        reorderPoint: '64.000',
        reorderPointSource: 'SALES',
        target: '176.000',
        targetSource: 'COMPUTED',
        suggestedQuantity: '150.000',
        packCount: '6',
        positionAfterOrder: '200.000',
        daysOfCover: '6.3',
        daysOfCoverAfterOrder: '25.0',
      });
    });

    it('lists only products to reorder, most urgent first, grouped data included', async () => {
      const res = await t
        .http()
        .get('/api/v1/analytics/reorder-recommendations')
        .set(auth(owner))
        .expect(200);
      const names = res.body.data.map((r: { product: { name: string } }) => r.product.name);
      expect(names).toEqual(['Savon', 'Sucre 1 kg']);
      // Savon's supplier takes 10 days: same sales, bigger order.
      // Target 8 × (10 + 14) + 24 = 216; 216 − 50 = 166 → 7 packs of 25.
      expect(res.body.data[0]).toMatchObject({
        leadTimeDays: 10,
        reorderPoint: '104.000',
        suggestedQuantity: '175.000',
      });
    });

    it('recommends a product under its minimum even when sales alone say it is fine', async () => {
      // 15 in stock, minimum 20, sells 1 a day, 5-day supplier: sales alone give a ROP of 8.
      const slow = await createProduct(t, owner, {
        name: 'Allumettes',
        sellingPrice: '200',
        costPrice: '150',
        openingQuantity: '15',
        openingUnitCost: '150',
        minStockLevel: '20',
        defaultSupplierId: supplierId,
      });
      await pastMovement(slow.id, 'OPENING_BALANCE', 100, 60);
      for (let day = 1; day <= 15; day++) await pastMovement(slow.id, 'SALE', -2, day * 2 - 1);

      const res = await t
        .http()
        .get('/api/v1/analytics/reorder-recommendations')
        .set(auth(owner))
        .expect(200);
      const rec = res.body.data.find((r: { product: { id: string } }) => r.product.id === slow.id);
      expect(rec).toMatchObject({
        method: 'SALES_VELOCITY',
        ads: '1.000',
        salesReorderPoint: '8.000',
        reorderPoint: '20.000',
        reorderPointSource: 'MIN',
        target: '34.000',
        suggestedQuantity: '19.000',
      });
    });

    it('counts stock already on order and stops recommending it', async () => {
      await t
        .http()
        .post('/api/v1/purchases')
        .set(auth(owner))
        .send({
          supplierId,
          markOrdered: true,
          items: [{ productId: sugar.id, quantityOrdered: '100', unitCost: '2500' }],
        })
        .expect(201);
      const res = await t
        .http()
        .get(`/api/v1/analytics/products/${sugar.id}/reorder`)
        .set(auth(owner))
        .expect(200);
      expect(res.body).toMatchObject({
        onOrder: '100.000',
        inventoryPosition: '150.000',
        needsReorder: false,
        suggestedQuantity: '0.000',
      });
    });

    it('needs analytics.view', async () => {
      const res = await t
        .http()
        .get('/api/v1/analytics/reorder-recommendations')
        .set(auth(employee))
        .expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('is a Business-plan feature', async () => {
      const res = await t
        .http()
        .get('/api/v1/analytics/reorder-recommendations')
        .set(auth(starter))
        .expect(403);
      expect(res.body.error).toMatchObject({
        code: 'PLAN_UPGRADE_REQUIRED',
        details: { feature: 'reorderRecommendations' },
      });
    });
  });

  describe('purchases from recommendations', () => {
    it('creates one DRAFT per default supplier, costed at the last purchase cost', async () => {
      const res = await t
        .http()
        .post('/api/v1/purchases/from-recommendations')
        .set(auth(owner))
        .send({
          lines: [
            { productId: sugar.id, quantity: '150' },
            { productId: soap.id, quantity: '175' },
          ],
        })
        .expect(201);
      expect(res.body.data).toHaveLength(2);
      const bySupplier = Object.fromEntries(
        res.body.data.map((p: { supplier: { id: string } }) => [p.supplier.id, p]),
      );
      expect(bySupplier[supplierId]).toMatchObject({
        status: 'DRAFT',
        total: '375000.00',
        items: [{ productId: sugar.id, quantityOrdered: '150.000', unitCost: '2500.0000' }],
      });
      expect(bySupplier[otherSupplierId]).toMatchObject({ status: 'DRAFT' });
      // Drafts are not "on order": the recommendation for soap stays until it's ordered.
      const after = await t
        .http()
        .get(`/api/v1/analytics/products/${soap.id}/reorder`)
        .set(auth(owner))
        .expect(200);
      expect(after.body.needsReorder).toBe(true);
    });

    it('refuses products without a default supplier and creates nothing', async () => {
      const orphan = await createProduct(t, owner, { name: 'Sans fournisseur' });
      const before = await t.prisma.purchase.count({ where: { businessId: owner.businessId } });
      const res = await t
        .http()
        .post('/api/v1/purchases/from-recommendations')
        .set(auth(owner))
        .send({
          lines: [
            { productId: sugar.id, quantity: '25' },
            { productId: orphan.id, quantity: '5' },
          ],
        })
        .expect(400);
      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ path: 'lines.1.productId', message: 'sw.noDefaultSupplier' }],
      });
      expect(await t.prisma.purchase.count({ where: { businessId: owner.businessId } })).toBe(
        before,
      );
    });

    it('needs purchases.manage', async () => {
      await t
        .http()
        .post('/api/v1/purchases/from-recommendations')
        .set(auth(employee))
        .send({ lines: [{ productId: sugar.id, quantity: '25' }] })
        .expect(403);
    });
  });

  describe('dashboard', () => {
    it('shows net sales for today and the month, pending purchases and reorder count', async () => {
      const product = await createProduct(t, owner, {
        sellingPrice: '1000',
        openingQuantity: '10',
        openingUnitCost: '600',
      });
      await t
        .http()
        .post('/api/v1/sales')
        .set(auth(employee))
        .set('Idempotency-Key', randomUUID())
        .send({ paymentMethod: 'CASH', items: [{ productId: product.id, quantity: '3' }] })
        .expect(201);

      const res = await t.http().get('/api/v1/analytics/dashboard').set(auth(owner)).expect(200);
      expect(res.body).toMatchObject({
        scope: 'ALL',
        today: { count: 1, netTotal: '3000.00' },
        month: { count: 1, netTotal: '3000.00' },
        pendingPurchases: { count: 1, value: '250000.00' },
        // Savon (draft only, not on order) and Allumettes (under its minimum).
        reorderCount: 2,
      });
    });

    it('shows an employee only their own sales, no purchase value, no recommendations', async () => {
      const res = await t.http().get('/api/v1/analytics/dashboard').set(auth(employee)).expect(200);
      expect(res.body).toMatchObject({
        scope: 'OWN',
        today: { count: 1, netTotal: '3000.00' },
        pendingPurchases: { count: 1 },
        reorderCount: null,
      });
      expect(res.body.pendingPurchases.value).toBeUndefined();
    });

    it('is empty, not an error, for a new business', async () => {
      const res = await t.http().get('/api/v1/analytics/dashboard').set(auth(starter)).expect(200);
      expect(res.body).toMatchObject({
        today: { count: 0, netTotal: '0.00' },
        month: { count: 0, netTotal: '0.00' },
        pendingPurchases: { count: 0, value: '0.00' },
        reorderCount: null,
      });
    });
  });
});
