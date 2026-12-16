import type { PermissionKey } from '@stockwise/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import { MemoryRouter } from 'react-router';
import type { ReorderRecommendation } from '@/lib/types';
import { ReorderPage } from './ReorderPage';

let permissions: PermissionKey[] = [];
vi.mock('@/app/auth', () => ({
  useCan: () => (p: PermissionKey) => permissions.includes(p),
  useBusinessKey: () => 'b1',
  useAuth: () => ({ me: { business: { currency: 'BIF', timezone: 'Africa/Bujumbura' } } }),
}));

/** The worked example of docs/04 §6, as the API returns it. */
const sugar: ReorderRecommendation = {
  product: { id: 'p1', name: 'Sucre 1 kg', sku: 'SUC-0001', unit: 'pcs', allowFractional: false },
  supplier: { id: 's1', name: 'Brarudi' },
  method: 'SALES_VELOCITY',
  confidence: 'HIGH',
  needsReorder: true,
  onHand: '50.000',
  onOrder: '0.000',
  inventoryPosition: '50.000',
  netSold: '240.000',
  windowDays: 30,
  daysOfHistory: 120,
  saleDays: 26,
  ads: '8.000',
  leadTimeDays: 5,
  leadTimeSource: 'SUPPLIER',
  safetyStockDays: 3,
  reviewPeriodDays: 14,
  leadTimeDemand: '40.000',
  safetyStock: '24.000',
  salesReorderPoint: '64.000',
  reorderPoint: '64.000',
  reorderPointSource: 'SALES',
  minStockLevel: '20.000',
  target: '176.000',
  targetSource: 'COMPUTED',
  reorderMultiple: '25.000',
  suggestedQuantity: '150.000',
  packCount: '6',
  positionAfterOrder: '200.000',
  daysOfCover: '6.3',
  daysOfCoverAfterOrder: '25.0',
};

const orphan: ReorderRecommendation = {
  ...sugar,
  product: { id: 'p2', name: 'Bougies', sku: 'BOU-0001', unit: 'pcs', allowFractional: false },
  supplier: null,
  leadTimeSource: 'DEFAULT',
};

type Call = { url: string; method: string; body: unknown };
let calls: Call[];

function mockApi() {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : null });
      if (method === 'POST') {
        return Response.json(
          {
            data: [
              { id: 'd1', reference: 'PUR-2026-000012', supplier: { id: 's1', name: 'Brarudi' } },
            ],
          },
          { status: 201 },
        );
      }
      return Response.json({ data: [sugar, orphan] });
    }),
  );
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReorderPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ReorderPage (UC-24, UC-25)', () => {
  beforeEach(() => {
    permissions = ['analytics.view', 'purchases.manage'];
    mockApi();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('explains a recommendation in French with the numbers of docs/04 §6', async () => {
    await i18n.changeLanguage('fr');
    renderPage();
    const why = await screen.findAllByRole('button', { name: 'Pourquoi ?' });
    await userEvent.click(why[0]);
    const text = screen.getByText(/Vous avez vendu environ 8 par jour/).textContent;
    expect(text).toContain('sur les 30 derniers jours (240 au total).');
    expect(text).toContain('livre en général en 5 jours');
    expect(text).toContain('environ 40 pour couvrir l’attente, plus 24 de marge de sécurité');
    expect(text).toContain('Le seuil de réapprovisionnement est de 64.');
    expect(text).toContain('Commande suggérée : 150 (6 paquets de 25).');
    expect(text).toContain('environ 200, soit à peu près 25 jours de ventes.');
    expect(screen.getByText(/pas une garantie/)).toBeInTheDocument();
  });

  it('groups by supplier and only lets products with a supplier be ordered', async () => {
    await i18n.changeLanguage('en');
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Brarudi' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No default supplier' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Sucre 1 kg' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select Bougies' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Quantity to order for Bougies')).toBeDisabled();
  });

  it('creates draft purchases with the edited quantities and links to them', async () => {
    await i18n.changeLanguage('en');
    renderPage();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Sucre 1 kg' }));
    const qty = screen.getByLabelText('Quantity to order for Sucre 1 kg');
    expect(qty).toHaveValue('150');
    await userEvent.clear(qty);
    await userEvent.type(qty, '175');
    await userEvent.click(screen.getByRole('button', { name: 'Create 1 purchase order' }));

    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe('/api/v1/purchases/from-recommendations');
    expect(post?.body).toEqual({ lines: [{ productId: 'p1', quantity: '175' }] });
    const status = await screen.findByRole('status');
    expect(within(status).getByText('1 draft created:')).toBeInTheDocument();
    expect(within(status).getByRole('link', { name: 'PUR-2026-000012 · Brarudi' })).toHaveAttribute(
      'href',
      '/purchases/d1',
    );
  });

  it('blocks invalid quantities before sending', async () => {
    await i18n.changeLanguage('en');
    renderPage();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Sucre 1 kg' }));
    const qty = screen.getByLabelText('Quantity to order for Sucre 1 kg');
    await userEvent.clear(qty);
    await userEvent.type(qty, '2.5');
    expect(screen.getByText('Whole numbers only for this product')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create 1 purchase order' })).toBeDisabled();
  });

  it('shows ordering controls only with purchases.manage', async () => {
    await i18n.changeLanguage('en');
    permissions = ['analytics.view'];
    renderPage();
    await screen.findByRole('heading', { name: 'Brarudi' });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
