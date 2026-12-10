import { CheckCircle2, ChevronDown, ChevronUp, PackageCheck, ShoppingBasket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCan } from '@/app/auth';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Card, EmptyState, ErrorState, PageHeader, SkeletonRows } from '@/components/ui/States';
import { trimDecimal } from '@/features/purchases/purchase-rules';
import { useErrorMessage } from '@/lib/errors';
import { useFormat } from '@/lib/format';
import type { PurchaseDetail, ReorderRecommendation } from '@/lib/types';
import { ConfidenceBadge } from './ConfidenceBadge';
import { ReorderExplanation } from './ReorderExplanation';
import { useCreatePurchasesFromRecommendations, useReorderRecommendations } from './queries';
import { groupBySupplier, quantityError } from './reorder-rules';

/**
 * UC-24/UC-25: what to buy now, grouped by supplier, each with its "Pourquoi ?" explanation;
 * selected lines become one DRAFT purchase per supplier (docs/04 §3–6, docs/06 §3.7).
 */
export function ReorderPage() {
  const { t } = useTranslation();
  const can = useCan();
  const errorMessage = useErrorMessage();
  const query = useReorderRecommendations();
  const create = useCreatePurchasesFromRecommendations();
  const canOrder = can('purchases.manage');

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<PurchaseDetail[]>([]);

  const recs = useMemo(() => query.data ?? [], [query.data]);
  const groups = useMemo(() => groupBySupplier(recs), [recs]);
  const byId = useMemo(() => new Map(recs.map((r) => [r.product.id, r])), [recs]);

  const quantityOf = (r: ReorderRecommendation) =>
    quantities[r.product.id] ?? trimDecimal(r.suggestedQuantity);
  const errorOf = (r: ReorderRecommendation) =>
    quantityError(quantityOf(r), r.product.allowFractional);

  const chosen = [...selected].map((id) => byId.get(id)).filter((r) => r !== undefined);
  const hasErrors = chosen.some((r) => errorOf(r) !== null);
  const supplierCount = new Set(chosen.map((r) => r.supplier?.id)).size;

  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const submit = () =>
    create.mutate(
      { lines: chosen.map((r) => ({ productId: r.product.id, quantity: quantityOf(r).trim() })) },
      {
        onSuccess: (res) => {
          setCreated(res.data);
          setSelected(new Set());
          setQuantities({});
        },
      },
    );

  return (
    <>
      <PageHeader title={t('reorder:title')} description={t('reorder:subtitle')} />

      {created.length > 0 && (
        <div
          className="mb-4 flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900"
          role="status"
        >
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{t('reorder:created', { count: created.length })}</p>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {created.map((p) => (
                <li key={p.id}>
                  <Link to={`/purchases/${p.id}`} className="underline">
                    {p.reference} · {p.supplier.name}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-green-800">{t('reorder:draftsHint')}</p>
          </div>
        </div>
      )}

      {query.isPending ? (
        <Card>
          <SkeletonRows rows={6} />
        </Card>
      ) : query.isError ? (
        <Card>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Card>
      ) : recs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PackageCheck className="size-6" />}
            title={t('reorder:emptyTitle')}
            description={t('reorder:emptyText')}
          />
        </Card>
      ) : (
        <div className="space-y-4 pb-36 md:pb-20">
          {groups.map((group) => {
            const orderable = canOrder && group.supplier !== null;
            const ids = group.items.map((r) => r.product.id);
            const allOn = ids.every((id) => selected.has(id));
            const groupName = group.supplier?.name ?? t('reorder:noSupplierGroup');
            return (
              <Card key={group.supplier?.id ?? 'none'}>
                <div className="flex items-center gap-3 border-b border-stone-200 px-4 py-3">
                  {orderable && (
                    <input
                      type="checkbox"
                      className="size-4 rounded border-stone-300 accent-brand-800"
                      checked={allOn}
                      onChange={(e) => toggle(ids, e.target.checked)}
                      aria-label={t('reorder:selectGroup', { name: groupName })}
                    />
                  )}
                  <h2 className="font-semibold">
                    {group.supplier ? (
                      <Link to={`/suppliers/${group.supplier.id}`} className="hover:underline">
                        {groupName}
                      </Link>
                    ) : (
                      groupName
                    )}
                  </h2>
                </div>
                {!group.supplier && (
                  <p className="border-b border-stone-100 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                    {t('reorder:noSupplierHint')}
                  </p>
                )}
                <ul className="divide-y divide-stone-100">
                  {group.items.map((r) => (
                    <ReorderRow
                      key={r.product.id}
                      rec={r}
                      orderable={orderable}
                      checked={selected.has(r.product.id)}
                      onCheck={(on) => toggle([r.product.id], on)}
                      quantity={quantityOf(r)}
                      error={errorOf(r)}
                      onQuantity={(v) => setQuantities((q) => ({ ...q, [r.product.id]: v }))}
                    />
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {canOrder && chosen.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-20 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur md:bottom-0 md:left-60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-stone-700">
              <p>{t('reorder:selected', { count: chosen.length })}</p>
              {create.isError && (
                <p className="text-red-700" role="alert">
                  {errorMessage(create.error)}
                </p>
              )}
            </div>
            <Button
              icon={<ShoppingBasket className="size-4" />}
              loading={create.isPending}
              disabled={hasErrors}
              onClick={submit}
            >
              {t('reorder:create', { count: supplierCount })}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function ReorderRow({
  rec,
  orderable,
  checked,
  onCheck,
  quantity,
  error,
  onQuantity,
}: {
  rec: ReorderRecommendation;
  orderable: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
  quantity: string;
  error: string | null;
  onQuantity: (value: string) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const [open, setOpen] = useState(false);
  const unit = rec.product.unit;
  const inputId = `qty-${rec.product.id}`;

  const metric = (label: string, value: string) => (
    <div>
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="tabular font-medium text-stone-800">{value}</dd>
    </div>
  );

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
          {orderable && (
            <input
              type="checkbox"
              className="mt-1 size-4 rounded border-stone-300 accent-brand-800"
              checked={checked}
              onChange={(e) => onCheck(e.target.checked)}
              aria-label={t('reorder:select', { name: rec.product.name })}
            />
          )}
          <div className="min-w-0">
            <Link
              to={`/products/${rec.product.id}`}
              className="font-medium text-stone-900 hover:underline"
            >
              {rec.product.name}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span>{rec.product.sku}</span>
              <ConfidenceBadge level={rec.confidence} />
            </div>
          </div>
        </div>

        <dl className="grid flex-1 basis-72 grid-cols-4 gap-3 text-sm">
          {metric(t('reorder:columns.stock'), f.quantity(rec.onHand, unit))}
          {metric(t('reorder:columns.onOrder'), f.quantity(rec.onOrder, unit))}
          {metric(t('reorder:columns.perDay'), f.quantity(rec.ads, unit))}
          {metric(
            t('reorder:columns.cover'),
            rec.daysOfCover === null
              ? '—'
              : t('reorder:coverDays', { days: f.number(rec.daysOfCover) }),
          )}
        </dl>

        <div className="flex items-start gap-2">
          <div className="w-28">
            <label htmlFor={inputId} className="text-xs text-stone-500">
              {t('reorder:columns.quantity')}
            </label>
            <Input
              id={inputId}
              inputMode="decimal"
              value={quantity}
              disabled={!orderable}
              onChange={(e) => onQuantity(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
              aria-label={t('reorder:quantityFor', { name: rec.product.name })}
              className="h-9 tabular"
            />
            {error && (
              <p id={`${inputId}-error`} className="mt-1 text-xs text-red-700">
                {t(error)}
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-5"
            aria-expanded={open}
            icon={open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? t('reorder:hideWhy') : t('reorder:why')}
          </Button>
        </div>
      </div>
      {open && (
        <div className="mt-3 rounded-lg bg-stone-50 p-3">
          <ReorderExplanation rec={rec} />
        </div>
      )}
    </li>
  );
}
