import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) =>
      o?.page !== undefined ? `${key}:${o.page}` : key,
  }),
}));

describe('Pagination', () => {
  it('jumps to a page number and to the last page', () => {
    const onPage = vi.fn();
    render(<Pagination page={1} pageSize={25} total={500} onPage={onPage} />);
    fireEvent.click(screen.getByLabelText('common:pagination.goTo:3'));
    expect(onPage).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByLabelText('common:pagination.last'));
    expect(onPage).toHaveBeenLastCalledWith(20);
  });

  it('disables first/previous on page 1', () => {
    render(<Pagination page={1} pageSize={25} total={500} onPage={vi.fn()} />);
    expect(screen.getByLabelText('common:pagination.first')).toBeDisabled();
  });

  it('changes the page size', () => {
    const onPageSize = vi.fn();
    render(
      <Pagination page={1} pageSize={25} total={500} onPage={vi.fn()} onPageSize={onPageSize} />,
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '100' } });
    expect(onPageSize).toHaveBeenCalledWith(100);
  });

  it('moves back when the page is past the end', () => {
    const onPage = vi.fn();
    render(<Pagination page={9} pageSize={25} total={60} onPage={onPage} />);
    expect(onPage).toHaveBeenCalledWith(3);
  });

  it('renders nothing for a single short page', () => {
    const { container } = render(<Pagination page={1} pageSize={25} total={10} onPage={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
