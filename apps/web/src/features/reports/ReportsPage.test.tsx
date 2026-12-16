import type { PermissionKey } from '@stockwise/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import { MemoryRouter } from 'react-router';
import type { SalesReport } from '@/lib/types';
import { ReportsPage } from './ReportsPage';

let permissions: PermissionKey[] = [];
let features: string[] = [];
vi.mock('@/app/auth', () => ({
  useCan: () => (p: PermissionKey) => permissions.includes(p),
  useMe: () => ({ features }),
  useBusinessKey: () => 'b1',
  useAuth: () => ({ me: { business: { currency: 'BIF', timezone: 'Africa/Bujumbura' } } }),
}));

const report = (withCost: boolean): SalesReport => ({
  type: 'sales-performance',
  from: '2026-12-10',
  to: '2026-12-16',
  groupBy: 'day',
  currency: 'BIF',
  withCost,
  summary: {
    salesCount: 2,
    voidedCount: 1,
    grossTotal: '7000.00',
    discountTotal: '0.00',
    returnedTotal: '1000.00',
    netTotal: '6000.00',
    averageSale: '3000.00',
    ...(withCost ? { cost: '3200.00', margin: '2800.00', marginPercent: '46.7' } : {}),
  },
  byPeriod: [
    {
      start: '2026-12-15',
      salesCount: 1,
      grossTotal: '3000.00',
      returnedTotal: '0.00',
      netTotal: '3000.00',
      ...(withCost ? { margin: '1200.00' } : {}),
    },
    {
      start: '2026-12-16',
      salesCount: 1,
      grossTotal: '4000.00',
      returnedTotal: '1000.00',
      netTotal: '3000.00',
      ...(withCost ? { margin: '1600.00' } : {}),
    },
  ],
  byPaymentMethod: [{ method: 'CASH', salesCount: 1, netTotal: '3000.00', sharePercent: '50.0' }],
  bySeller: [
    {
      user: { id: 'u1', name: 'Divine' },
      salesCount: 2,
      netTotal: '6000.00',
      sharePercent: '100.0',
    },
  ],
  byCategory: [
    {
      category: { id: 'c1', name: 'Boissons' },
      netRevenue: '4000.00',
      ...(withCost ? { margin: '1600.00', marginPercent: '40.0' } : {}),
    },
  ],
  products: [
    {
      product: { id: 'p1', name: 'Fanta 30 cl', sku: 'BOI-1', unit: 'pcs' },
      quantity: '4.000',
      netRevenue: '4000.00',
      ...(withCost ? { cost: '2400.00', margin: '1600.00', marginPercent: '40.0' } : {}),
    },
  ],
});

let calls: string[];
let withCost = true;

function mockApi() {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes('format=')) {
        return new Response(new Blob(['%PDF-1.3']), {
          headers: { 'Content-Disposition': 'attachment; filename="stockwise-sales.pdf"' },
        });
      }
      return Response.json(report(withCost));
    }),
  );
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ReportsPage (UC-55)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    permissions = ['reports.export', 'products.view_cost'];
    features = ['pdfReports'];
    withCost = true;
    mockApi();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the sales report for the last 7 days with margin', async () => {
    renderPage();
    expect(await screen.findByText('Net sales')).toBeInTheDocument();
    expect(calls[0]).toMatch(
      /\/api\/v1\/reports\/sales-performance\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&groupBy=day/,
    );
    expect(screen.getByText('Margin rate: 46.7 %')).toBeInTheDocument();
    expect(screen.getByText('2 sales')).toBeInTheDocument();
    expect(screen.getByText('1 voided sale')).toBeInTheDocument();
    const products = screen
      .getByRole('heading', { name: 'Top 10 products by revenue' })
      .closest('section')!;
    expect(within(products).getByRole('link', { name: 'Fanta 30 cl' })).toHaveAttribute(
      'href',
      '/products/p1',
    );
    expect(within(products).getByText('40 %')).toBeInTheDocument();
  });

  it('refetches when the period or the grouping changes', async () => {
    renderPage();
    await screen.findByText('Net sales');
    await userEvent.selectOptions(screen.getByLabelText('Period'), 'lastMonth');
    await userEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(calls.at(-1)).toMatch(/from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}&groupBy=week/);
  });

  it('downloads the PDF in the app language', async () => {
    renderPage();
    await screen.findByText('Net sales');
    await userEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(calls.at(-1)).toMatch(/sales-performance\?from=.*&groupBy=day&format=pdf&lang=en$/);
  });

  it('offers only CSV on plans without PDF reports', async () => {
    features = [];
    renderPage();
    await screen.findByText('Net sales');
    expect(screen.queryByRole('button', { name: 'PDF' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CSV (Excel)' })).toBeInTheDocument();
  });

  it('hides margin and stock value for roles that cannot see costs', async () => {
    permissions = ['reports.export'];
    withCost = false;
    renderPage();
    await screen.findByText('Net sales');
    expect(screen.queryByText('Gross margin')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Stock valuation' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Inventory summary' })).toBeInTheDocument();
  });
});
