export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

/**
 * Page buttons to show: always the first and last page, the current page with one neighbour on
 * each side, and a `'gap'` wherever pages are skipped. Short lists show every page.
 */
export function pageWindow(page: number, pages: number): (number | 'gap')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const current = Math.min(Math.max(page, 1), pages);
  const wanted = new Set([1, pages, current - 1, current, current + 1]);
  // Near either end, show a longer run so the strip keeps a steady width.
  if (current <= 3) [2, 3, 4].forEach((n) => wanted.add(n));
  if (current >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => wanted.add(n));
  const sorted = [...wanted].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) out.push('gap');
    out.push(n);
  });
  return out;
}
