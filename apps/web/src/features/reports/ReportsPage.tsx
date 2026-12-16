import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '@/app/auth';
import { PageHeader } from '@/components/ui/States';
import { SalesReportView } from './SalesReportView';
import { InventorySummaryView, StockValuationView } from './StockReportViews';

type Tab = 'sales' | 'valuation' | 'inventory';

/** UC-55 (docs/06 §3.8): see a report on screen, then download it as PDF or CSV. */
export function ReportsPage() {
  const { t } = useTranslation();
  const can = useCan();
  const tabs: Tab[] = [
    'sales',
    ...(can('products.view_cost') ? (['valuation'] as Tab[]) : []),
    'inventory',
  ];
  const [tab, setTab] = useState<Tab>('sales');

  return (
    <>
      <PageHeader title={t('reports:title')} description={t('reports:subtitle')} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-stone-200" role="tablist">
        {tabs.map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === key ? 'border-brand-800 text-brand-900' : 'border-transparent text-stone-600 hover:text-stone-900'}`}
          >
            {t(`reports:tabs.${key}`)}
          </button>
        ))}
      </div>
      {tab === 'sales' ? (
        <SalesReportView />
      ) : tab === 'valuation' ? (
        <StockValuationView />
      ) : (
        <InventorySummaryView />
      )}
    </>
  );
}
