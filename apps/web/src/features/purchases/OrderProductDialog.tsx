import { CreatePurchaseSchema, type CreatePurchaseInput } from '@stockwise/shared';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useCan, useMe } from '@/app/auth';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Input, Select } from '@/components/ui/Field';
import { FormAlert } from '@/features/auth/AuthLayout';
import { useSupplierOptions } from '@/features/products/queries';
import { ReorderExplanation } from '@/features/reorder/ReorderExplanation';
import { useProductReorder } from '@/features/reorder/queries';
import { quantityError } from '@/features/reorder/reorder-rules';
import { useErrorMessage, useValidationMessage } from '@/lib/errors';
import { useFormat } from '@/lib/format';
import type { Product } from '@/lib/types';
import { trimDecimal } from './purchase-rules';
import { useSavePurchase } from './queries';

type Errors = Partial<Record<'supplierId' | 'quantity' | 'unitCost', string>>;

/**
 * Order more of one product without leaving its page: a one-line purchase, saved as a draft or
 * ordered straight away (UC-20). Pre-filled with the default supplier, the last purchase cost
 * and, on plans with recommendations, the suggested quantity and its "Pourquoi ?".
 */
export function OrderProductDialog({
  product,
  open,
  onClose,
}: {
  product: Product;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const can = useCan();
  const { features } = useMe();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const v = useValidationMessage();
  const suppliers = useSupplierOptions(open);
  const save = useSavePurchase();
  const withAdvice = can('analytics.view') && features.includes('reorderRecommendations');
  const advice = useProductReorder(product.id, open && withAdvice);

  const defaultCost = product.costPrice ?? product.averageCost ?? null;
  const [supplierId, setSupplierId] = useState('');
  /** null until the user types: then the suggestion (when it arrives) fills the field. */
  const [typedQuantity, setTypedQuantity] = useState<string | null>(null);
  const [unitCost, setUnitCost] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [showWhy, setShowWhy] = useState(false);
  const [ordering, setOrdering] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSupplierId(product.defaultSupplier?.id ?? '');
    setTypedQuantity(null);
    setUnitCost(defaultCost ? trimDecimal(defaultCost) : '');
    setErrors({});
    setShowWhy(false);
    save.reset();
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const suggestion = advice.data?.needsReorder ? trimDecimal(advice.data.suggestedQuantity) : '';
  const quantity = typedQuantity ?? suggestion;

  const submit = (markOrdered: boolean) => {
    const body: CreatePurchaseInput = {
      supplierId,
      markOrdered,
      items: [
        { productId: product.id, quantityOrdered: quantity.trim(), unitCost: unitCost.trim() },
      ],
    };
    const next: Errors = {};
    if (!supplierId) next.supplierId = t('validation:supplierRequired');
    const qtyError = quantityError(quantity, product.allowFractional);
    if (qtyError) next.quantity = t(qtyError);
    const parsed = CreatePurchaseSchema.safeParse(body);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path.join('.') === 'items.0.unitCost') next.unitCost ??= v(issue.message);
      }
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setOrdering(markOrdered);
    save.mutate(body, {
      onSuccess: (purchase) => {
        onClose();
        void navigate(`/purchases/${purchase.id}`);
      },
    });
  };

  const unit = product.unit;
  const noSuppliers = suppliers.isSuccess && suppliers.data.length === 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('purchases:orderProduct.title', { name: product.name })}
      description={t('purchases:orderProduct.intro')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            variant="secondary"
            disabled={noSuppliers}
            loading={save.isPending && !ordering}
            onClick={() => submit(false)}
          >
            {t('purchases:form.saveDraft')}
          </Button>
          <Button
            disabled={noSuppliers}
            loading={save.isPending && ordering}
            onClick={() => submit(true)}
          >
            {t('purchases:orderProduct.orderNow')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormAlert message={save.isError ? errorMessage(save.error) : null} />

        <p className="text-sm text-stone-600">
          {t('purchases:orderProduct.stock', {
            onHand: f.quantity(product.quantityOnHand, unit),
            min: f.quantity(product.minStockLevel, unit),
          })}
        </p>

        {advice.data?.needsReorder && (
          <div className="rounded-lg bg-brand-50 p-3 text-sm text-brand-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {t('purchases:orderProduct.suggestion', {
                  qty: f.quantity(advice.data.suggestedQuantity, unit),
                })}
              </span>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showWhy}
                icon={
                  showWhy ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />
                }
                onClick={() => setShowWhy((s) => !s)}
              >
                {showWhy ? t('reorder:hideWhy') : t('reorder:why')}
              </Button>
            </div>
            {showWhy && (
              <div className="mt-2">
                <ReorderExplanation rec={advice.data} />
              </div>
            )}
          </div>
        )}

        {noSuppliers ? (
          <p className="text-sm text-amber-800">
            {t('purchases:orderProduct.noSuppliers')}{' '}
            <Link to="/suppliers" className="underline">
              {t('purchases:orderProduct.addSupplier')}
            </Link>
          </p>
        ) : (
          <Field label={t('purchases:fields.supplier')} error={errors.supplierId}>
            {(p) =>
              suppliers.isPending ? (
                <Select {...p} disabled>
                  <option>{t('common:states.loading')}</option>
                </Select>
              ) : (
                <Select {...p} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">{t('purchases:form.chooseSupplier')}</option>
                  {suppliers.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )
            }
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field
            label={`${t('purchases:fields.quantityOrdered')}${unit === 'pcs' ? '' : ` (${unit})`}`}
            error={errors.quantity}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setTypedQuantity(e.target.value)}
              />
            )}
          </Field>
          <Field label={t('purchases:fields.unitCost')} error={errors.unitCost}>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
              />
            )}
          </Field>
        </div>
      </div>
    </Dialog>
  );
}
