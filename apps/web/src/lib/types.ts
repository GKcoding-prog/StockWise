import type {
  MovementType,
  PaymentMethod,
  PermissionKey,
  Plan,
  SaleStatus,
  StockStatus,
} from '@stockwise/shared';

/** GET /me — drives navigation, permissions and formatting. */
export interface Me {
  user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    locale: string | null;
  };
  business: {
    id: string;
    name: string;
    currency: string;
    locale: string;
    timezone: string;
    plan: Plan;
  } | null;
  role: { id: string; key: string; name: string } | null;
  permissions: PermissionKey[];
  features: string[];
  memberships: { businessId: string; businessName: string; role: { key: string; name: string } }[];
}

export interface Ref {
  id: string;
  name: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  description: string | null;
  unit: string;
  allowFractional: boolean;
  sellingPrice: string;
  minStockLevel: string;
  targetStockLevel: string | null;
  reorderMultiple: string | null;
  leadTimeDaysOverride: number | null;
  category: Ref | null;
  defaultSupplier: (Ref & { leadTimeDays: number }) | null;
  quantityOnHand: string;
  stockStatus: StockStatus;
  lastMovementAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Only with products.view_cost
  costPrice?: string | null;
  averageCost?: string;
  stockValue?: string;
}

export interface ProductDetail extends Product {
  stockByWarehouse: {
    warehouseId: string;
    warehouseName: string;
    quantityOnHand: string;
    averageCost?: string;
  }[];
  velocity: {
    daysOfHistory: number;
    windows: { days: number; netSold: string; averageDailySales: string }[];
  };
}

export interface Movement {
  id: string;
  seq: string;
  type: MovementType;
  productId: string;
  quantityChange: string;
  quantityBefore: string;
  quantityAfter: string;
  reason: string | null;
  note: string | null;
  documentRef: string | null;
  isFlagged: boolean;
  flagReasons: string[];
  occurredAt: string;
  product?: { id: string; name: string; sku: string; unit: string };
  user?: { id: string; fullName: string };
  sale?: { id: string; reference: string } | null;
  purchase?: { id: string; reference: string } | null;
  unitCost?: string;
  averageCostAfter?: string;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  parentId: string | null;
  parent: Ref | null;
  productCount: number;
  archivedAt: string | null;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  nif: string | null;
  leadTimeDays: number;
  notes: string | null;
  archivedAt: string | null;
  productCount?: number;
  openPurchases?: { count: number; value?: string };
}

export type PurchaseStatus = 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';

/** GET /purchases row. `total` only with products.view_cost. */
export interface PurchaseSummary {
  id: string;
  reference: string;
  status: PurchaseStatus;
  supplier: Ref;
  itemCount: number;
  orderedAt: string | null;
  expectedAt: string | null;
  receivedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  total?: string;
}

export interface PurchaseItem {
  id: string;
  productId: string;
  product: { id: string; name: string; sku: string; unit: string; allowFractional: boolean };
  quantityOrdered: string;
  quantityReceived: string;
  quantityReturned: string;
  quantityRemaining: string;
  // Only with products.view_cost
  unitCost?: string;
  lineTotal?: string;
}

export interface PurchaseDetail extends Omit<PurchaseSummary, 'supplier' | 'itemCount'> {
  supplier: Ref & { phone: string | null; leadTimeDays: number };
  createdBy: { id: string; fullName: string };
  items: PurchaseItem[];
}

export type { PaymentMethod, SaleStatus };

/** GET /sales row. Selling amounts only: no costs. */
export interface SaleSummary {
  id: string;
  reference: string;
  status: SaleStatus;
  paymentMethod: PaymentMethod;
  customerName: string | null;
  customerPhone: string | null;
  subtotal: string;
  discountTotal: string;
  total: string;
  returnedTotal: string;
  /** total − refunds, or 0 once voided. */
  netTotal: string;
  soldAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  soldBy: { id: string; fullName: string };
  itemCount: number;
}

export interface SaleItem {
  id: string;
  productId: string;
  /** Name at the time of sale, as printed on the receipt. */
  productName: string;
  product: { id: string; name: string; sku: string; unit: string; allowFractional: boolean };
  quantity: string;
  quantityReturned: string;
  quantityReturnable: string;
  unitPrice: string;
  discountAmount: string;
  lineTotal: string;
  // Only with products.view_cost
  unitCost?: string;
  lineCost?: string;
}

export interface SaleDetail extends Omit<SaleSummary, 'itemCount'> {
  amountTendered: string | null;
  changeDue: string | null;
  notes: string | null;
  voidedBy: { id: string; fullName: string } | null;
  createdAt: string;
  items: SaleItem[];
  /** Only in the response to POST /sales. */
  stockAfter?: { productId: string; quantityOnHand: string; stockStatus: StockStatus }[];
}

/** GET /business (the parts the sale screen and receipt use). */
export interface BusinessProfile {
  id: string;
  name: string;
  legalName: string | null;
  nif: string | null;
  address: string | null;
  phone: string | null;
  settings: { employeeMaxDiscountPercent: number };
}

export type ReorderConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

/** One product's reorder calculation (docs/04 §3–6); all quantities are decimal strings. */
export interface ReorderRecommendation {
  product: { id: string; name: string; sku: string; unit: string; allowFractional: boolean };
  supplier: Ref | null;
  method: 'SALES_VELOCITY' | 'MIN_THRESHOLD';
  confidence: ReorderConfidence;
  needsReorder: boolean;
  onHand: string;
  onOrder: string;
  inventoryPosition: string;
  netSold: string;
  windowDays: number;
  daysOfHistory: number;
  saleDays: number;
  ads: string;
  leadTimeDays: number;
  leadTimeSource: 'PRODUCT' | 'SUPPLIER' | 'DEFAULT';
  safetyStockDays: number;
  reviewPeriodDays: number;
  leadTimeDemand: string;
  safetyStock: string;
  /** ADS × L + SS before the minimum floor; null with too little history. */
  salesReorderPoint: string | null;
  reorderPoint: string;
  reorderPointSource: 'SALES' | 'MIN';
  minStockLevel: string;
  target: string;
  targetSource: 'OWNER' | 'COMPUTED' | 'MIN';
  reorderMultiple: string | null;
  suggestedQuantity: string;
  packCount: string | null;
  positionAfterOrder: string;
  daysOfCover: string | null;
  daysOfCoverAfterOrder: string | null;
}

/** Role-shaped dashboard KPIs (docs/04 §10). */
export interface DashboardKpis {
  scope: 'ALL' | 'OWN';
  today: { count: number; netTotal: string };
  month: { count: number; netTotal: string };
  pendingPurchases: { count: number; value?: string } | null;
  reorderCount: number | null;
}

/** GET /reports/sales-performance (docs/05 §4.13). Cost fields only with products.view_cost. */
export interface SalesReport {
  type: 'sales-performance';
  from: string;
  to: string;
  groupBy: 'day' | 'week' | 'month';
  currency: string;
  withCost: boolean;
  summary: {
    salesCount: number;
    voidedCount: number;
    grossTotal: string;
    discountTotal: string;
    returnedTotal: string;
    netTotal: string;
    averageSale: string;
    cost?: string;
    margin?: string;
    marginPercent?: string | null;
  };
  byPeriod: {
    start: string;
    salesCount: number;
    grossTotal: string;
    returnedTotal: string;
    netTotal: string;
    margin?: string;
  }[];
  byPaymentMethod: {
    method: string;
    salesCount: number;
    netTotal: string;
    sharePercent: string | null;
  }[];
  bySeller: { user: Ref; salesCount: number; netTotal: string; sharePercent: string | null }[];
  byCategory: {
    category: Ref | null;
    netRevenue: string;
    cost?: string;
    margin?: string;
    marginPercent?: string | null;
  }[];
  products: {
    product: { id: string; name: string; sku: string; unit: string };
    quantity: string;
    netRevenue: string;
    cost?: string;
    margin?: string;
    marginPercent?: string | null;
  }[];
}

/** GET /reports/stock-valuation. */
export interface StockValuationReport {
  type: 'stock-valuation';
  asOf: string | null;
  totalValue: string;
  productCount: number;
  byCategory: {
    category: Ref | null;
    productCount: number;
    value: string;
    sharePercent: string | null;
  }[];
  products: {
    product: { id: string; name: string; sku: string; unit: string };
    category: Ref | null;
    quantity: string;
    averageCost: string | null;
    value: string;
  }[];
}

/** Stock status as the inventory report spells it (docs/04 §1). */
export type ReportStockStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'OK';

/** GET /reports/inventory-summary. */
export interface InventorySummaryReport {
  type: 'inventory-summary';
  withCost: boolean;
  productCount: number;
  outOfStockCount: number;
  lowStockCount: number;
  totalValue?: string;
  products: {
    product: { id: string; name: string; sku: string; unit: string };
    categoryName: string | null;
    onHand: string;
    minStockLevel: string;
    status: ReportStockStatus;
    value?: string;
  }[];
}
