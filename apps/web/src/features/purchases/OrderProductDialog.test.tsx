import type { PermissionKey } from '@stockwise/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Product, ReorderRecommendation } from '@/lib/types';
import { OrderProductDialog } from './OrderProductDialog';

let permissions: PermissionKey[] = [];
let features: string[] = [];
vi.mock('@/app/auth', () => ({
  useCan: () => (p: PermissionKey) => permissions.includes(p),
  useMe: () => ({ features }),
  useBusinessKey: () => 'b1',
  useAuth: () => ({ me: { business: { currency: 'BIF', timezone: 'Africa/Bujumbura' } } }),
}));

// jsdom has no <dialog> modal support.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const product = {
  id: 'p1',
  name: 'Allumettes',
  sku: 'ALL-0001',
  unit: 'pcs',
  allowFractional: false,
  quantityOnHand: '15.000',
  minStockLevel: '20.000',
  costPrice: '150.0000',
  defaultSupplier: { id: 's1', name: 'Brarudi', leadTimeDays: 5 },
} as unknown as Product;

const advice = {
  needsReorder: true,
  suggestedQuantity: '19.000',
  method: 'SALES_VELOCITY',
  reorderPointSource: 'MIN',
} as unknown as ReorderRecommendation;

type Call = { url: string; method: string; body: unknown };
let calls: Call[];

function mockApi() {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : null });
      if (method === 'POST') return Response.json({ id: 'new-purchase' }, { status: 201 });
      if (url.startsWith('/api/v1/suppliers')) {
        return Response.json({
          data: [
            { id: 's1', name: 'Brarudi' },
            { id: 's2', name: 'Savonor' },
          ],
          total: 2,
        });
      }
      return Response.json(advice);
    }),
  );
}

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/products/p1']}>
        <Routes>
          <Route
            path="/products/:id"
            element={<OrderProductDialog product={product} open onClose={vi.fn()} />}
          />
          <Route path="/purchases/:id" element={<p>purchase page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('OrderProductDialog', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    permissions = ['purchases.manage', 'analytics.view'];
    features = ['reorderRecommendations'];
    mockApi();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('prefills the default supplier, the suggested quantity and the last cost', async () => {
    renderDialog();
    expect(await screen.findByText('Suggested from your sales: 19')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Brarudi' });
    expect(screen.getByLabelText('Supplier')).toHaveValue('s1');
    expect(screen.getByLabelText('Ordered')).toHaveValue('19');
    expect(screen.getByLabelText('Unit cost')).toHaveValue('150');
    expect(screen.getByText('In stock: 15 · Minimum stock: 20')).toBeInTheDocument();
  });

  it('orders straight away and opens the new purchase', async () => {
    renderDialog();
    await screen.findByText('Suggested from your sales: 19');
    await userEvent.click(screen.getByRole('button', { name: 'Order now' }));

    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe('/api/v1/purchases');
    expect(post?.body).toEqual({
      supplierId: 's1',
      markOrdered: true,
      items: [{ productId: 'p1', quantityOrdered: '19', unitCost: '150' }],
    });
    expect(await screen.findByText('purchase page')).toBeInTheDocument();
  });

  it('saves a draft with the quantity the user typed', async () => {
    renderDialog();
    await screen.findByText('Suggested from your sales: 19');
    const qty = screen.getByLabelText('Ordered');
    await userEvent.clear(qty);
    await userEvent.type(qty, '50');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ markOrdered: false, items: [{ quantityOrdered: '50' }] });
  });

  it('checks the supplier and the quantity before sending', async () => {
    renderDialog();
    await screen.findByText('Suggested from your sales: 19');
    await userEvent.selectOptions(screen.getByLabelText('Supplier'), '');
    const qty = screen.getByLabelText('Ordered');
    await userEvent.clear(qty);
    await userEvent.type(qty, '2.5');
    await userEvent.click(screen.getByRole('button', { name: 'Order now' }));

    expect(screen.getByLabelText('Supplier')).toHaveAccessibleDescription('Choose a supplier');
    expect(screen.getByLabelText('Ordered')).toHaveAccessibleDescription(
      'Whole numbers only for this product',
    );
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('works without recommendations: no suggestion, empty quantity', async () => {
    features = [];
    renderDialog();
    await screen.findByRole('option', { name: 'Brarudi' });
    expect(screen.getByLabelText('Supplier')).toHaveValue('s1');
    expect(screen.getByLabelText('Ordered')).toHaveValue('');
    expect(screen.queryByText(/Suggested from your sales/)).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('/analytics/'))).toBe(false);
  });
});
