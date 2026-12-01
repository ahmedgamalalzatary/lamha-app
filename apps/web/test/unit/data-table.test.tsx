import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { type Column, DataTable } from '@/components/DataTable';

interface Row {
  id: number;
  name: string;
  orders: number;
  joined: string | null;
}

const ROWS: Row[] = [
  { id: 1, name: 'مطعم الأمل', orders: 12, joined: '2026-11-02' },
  { id: 2, name: 'صيدلية النور', orders: 3, joined: null },
  { id: 3, name: 'بيتزا إيطالي', orders: 40, joined: '2026-10-15' },
];

const COLUMNS: Column<Row>[] = [
  { key: 'name', label: 'المتجر', value: (r) => r.name, render: (r) => <strong>{r.name}</strong> },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (r) => r.orders },
  { key: 'joined', label: 'الانضمام', value: (r) => r.joined },
  { key: 'actions', label: 'العمليات', render: (r) => <button type="button">تعديل {r.name}</button> },
];

/** The first cell of each body row, top to bottom. */
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

describe('DataTable', () => {
  it('shows the rows in their own order, a custom cell as rendered, an empty value as a dash', () => {
    render(<DataTable label="المتاجر" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(screen.getByRole('table', { name: 'المتاجر' })).toBeInTheDocument();
    expect(names()).toEqual(['مطعم الأمل', 'صيدلية النور', 'بيتزا إيطالي']);
    expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تعديل مطعم الأمل' })).toBeInTheDocument();
  });

  it('cycles a header through up, down and back to the original order', async () => {
    const user = userEvent.setup();
    render(<DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    const header = () => screen.getByRole('columnheader', { name: 'الطلبات' });
    const sort = screen.getByRole('button', { name: 'الطلبات' });
    expect(header()).not.toHaveAttribute('aria-sort');

    await user.click(sort);
    expect(names()).toEqual(['صيدلية النور', 'مطعم الأمل', 'بيتزا إيطالي']);
    expect(header()).toHaveAttribute('aria-sort', 'ascending');

    await user.click(sort);
    expect(names()).toEqual(['بيتزا إيطالي', 'مطعم الأمل', 'صيدلية النور']);
    expect(header()).toHaveAttribute('aria-sort', 'descending');

    await user.click(sort);
    expect(names()).toEqual(['مطعم الأمل', 'صيدلية النور', 'بيتزا إيطالي']);
    expect(header()).not.toHaveAttribute('aria-sort');
  });

  it('keeps empty values last both ways, and a new header starts again from up', async () => {
    const user = userEvent.setup();
    render(<DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    await user.click(screen.getByRole('button', { name: 'الانضمام' }));
    expect(names()).toEqual(['بيتزا إيطالي', 'مطعم الأمل', 'صيدلية النور']);
    await user.click(screen.getByRole('button', { name: 'الانضمام' }));
    expect(names()).toEqual(['مطعم الأمل', 'بيتزا إيطالي', 'صيدلية النور']);

    await user.click(screen.getByRole('button', { name: 'المتجر' }));
    expect(names()).toEqual(['بيتزا إيطالي', 'صيدلية النور', 'مطعم الأمل']);
    expect(screen.getByRole('columnheader', { name: 'الانضمام' })).not.toHaveAttribute('aria-sort');
  });

  it('gives a column with nothing to sort by (the actions) a plain header', () => {
    render(<DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(screen.getByRole('columnheader', { name: 'العمليات' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'العمليات' })).not.toBeInTheDocument();
  });
});
