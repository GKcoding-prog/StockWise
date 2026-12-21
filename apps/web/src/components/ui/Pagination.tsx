import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { Select } from './Field';
import { PAGE_SIZE_OPTIONS, pageWindow } from './pagination-rules';

/**
 * Footer for paged lists: range, page numbers with first/last, and (when `onPageSize` is given)
 * a rows-per-page selector. Always shown when a selector is available, so it stays reachable.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize?: (size: number) => void;
}) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));

  // A stale link (or a smaller list after filtering) can point past the last page.
  useEffect(() => {
    if (total > 0 && page > pages) onPage(pages);
  }, [page, pages, total, onPage]);

  const smallest = onPageSize ? Math.min(...PAGE_SIZE_OPTIONS) : pageSize;
  if (total <= smallest) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const atStart = page <= 1;
  const atEnd = page >= pages;
  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 px-4 py-3 text-sm"
      aria-label={t('common:pagination.label')}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-stone-600 tabular">
          {t('common:pagination.range', { from, to, total })}
        </p>
        {onPageSize && (
          <label className="flex items-center gap-2 text-stone-600">
            {t('common:pagination.perPage')}
            <Select
              className="!h-8 w-20 py-0"
              value={pageSize}
              onChange={(e) => onPageSize(Number(e.target.value))}
            >
              {[...new Set([...PAGE_SIZE_OPTIONS, pageSize])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </Select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          disabled={atStart}
          onClick={() => onPage(1)}
          aria-label={t('common:pagination.first')}
          icon={<ChevronsLeft className="size-4" />}
        />
        <Button
          variant="secondary"
          size="sm"
          disabled={atStart}
          onClick={() => onPage(page - 1)}
          icon={<ChevronLeft className="size-4" />}
        >
          <span className="sr-only sm:not-sr-only">{t('common:pagination.previous')}</span>
        </Button>
        <ul className="hidden items-center gap-1 sm:flex">
          {pageWindow(page, pages).map((n, i) =>
            n === 'gap' ? (
              <li key={`gap-${i}`} className="px-1 text-stone-400" aria-hidden>
                …
              </li>
            ) : (
              <li key={n}>
                <button
                  type="button"
                  onClick={() => onPage(n)}
                  aria-current={n === page ? 'page' : undefined}
                  aria-label={t('common:pagination.goTo', { page: n })}
                  className={`h-8 min-w-8 rounded-md px-2 tabular ${n === page ? 'bg-brand-800 font-semibold text-white' : 'text-stone-700 hover:bg-stone-100'}`}
                >
                  {n}
                </button>
              </li>
            ),
          )}
        </ul>
        <span className="px-1 text-stone-600 tabular sm:hidden">
          {t('common:pagination.pageOf', { page, pages })}
        </span>
        <Button variant="secondary" size="sm" disabled={atEnd} onClick={() => onPage(page + 1)}>
          <span className="sr-only sm:not-sr-only">{t('common:pagination.next')}</span>
          <ChevronRight className="size-4" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={atEnd}
          onClick={() => onPage(pages)}
          aria-label={t('common:pagination.last')}
          icon={<ChevronsRight className="size-4" />}
        />
      </div>
    </nav>
  );
}
