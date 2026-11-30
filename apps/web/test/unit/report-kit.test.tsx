import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReportPeriod } from '@tawsela/shared';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { PeriodPicker } from '@/features/reports/components/PeriodPicker';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { type ReportColumn, ReportTable } from '@/features/reports/components/ReportTable';
import { reportSearch } from '@/features/reports/period';

interface Row {
  id: number;
  name: string;
  orders: number;
  sales: number | null;
}

const ROWS: Row[] = [
  { id: 1, name: 'مطعم الأمل', orders: 12, sales: 1500 },
  { id: 2, name: 'صيدلية النور', orders: 3, sales: null },
  { id: 3, name: 'بيتزا إيطالي', orders: 40, sales: 250.5 },
];

const COLUMNS: ReportColumn<Row>[] = [
  { key: 'name', label: 'المورد', value: (r) => r.name },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (r) => r.orders },
  { key: 'sales', label: 'المبيعات', kind: 'money', value: (r) => r.sales },
];

/** The first cell of each body row, top to bottom. */
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

describe('ReportTable (D0)', () => {
  it('shows each row, money with two decimals, an empty value as a dash, and the count', () => {
    render(<ReportTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(names()).toEqual(['مطعم الأمل', 'صيدلية النور', 'بيتزا إيطالي']);
    expect(screen.getByRole('cell', { name: '1500.00 ج.م' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
    expect(screen.getByText('3 نتيجة')).toBeInTheDocument();
  });

  it('sorts by a header: first up, then down, numbers as numbers, empty values last', async () => {
    const user = userEvent.setup();
    render(<ReportTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    const orders = screen.getByRole('button', { name: 'الطلبات' });

    await user.click(orders);
    expect(names()).toEqual(['صيدلية النور', 'مطعم الأمل', 'بيتزا إيطالي']);
    expect(screen.getByRole('columnheader', { name: 'الطلبات' })).toHaveAttribute('aria-sort', 'ascending');

    await user.click(orders);
    expect(names()).toEqual(['بيتزا إيطالي', 'مطعم الأمل', 'صيدلية النور']);
    expect(screen.getByRole('columnheader', { name: 'الطلبات' })).toHaveAttribute('aria-sort', 'descending');

    await user.click(screen.getByRole('button', { name: 'المبيعات' }));
    expect(names()).toEqual(['بيتزا إيطالي', 'مطعم الأمل', 'صيدلية النور']);
    await user.click(screen.getByRole('button', { name: 'المبيعات' }));
    expect(names()).toEqual(['مطعم الأمل', 'بيتزا إيطالي', 'صيدلية النور']);
    expect(screen.getByRole('columnheader', { name: 'الطلبات' })).not.toHaveAttribute('aria-sort');
  });

  it('searches every column, ignoring alef and taa marbuta spellings', async () => {
    const user = userEvent.setup();
    render(<ReportTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    await user.type(screen.getByRole('searchbox', { name: 'بحث سريع' }), 'الامل');
    expect(names()).toEqual(['مطعم الأمل']);
    expect(screen.getByText('1 نتيجة')).toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox', { name: 'بحث سريع' }));
    await user.type(screen.getByRole('searchbox', { name: 'بحث سريع' }), '40');
    expect(names()).toEqual(['بيتزا إيطالي']);
  });

  it('says when the search finds nothing, and when the period has no rows', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ReportTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    await user.type(screen.getByRole('searchbox', { name: 'بحث سريع' }), 'zzz');
    expect(screen.getByText('مفيش نتائج للبحث ده')).toBeInTheDocument();

    rerender(<ReportTable columns={COLUMNS} rows={[]} rowKey={(r) => r.id} />);
    expect(screen.getByRole('heading', { name: 'مفيش بيانات في الفترة دي' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  function Selectable({ onChange }: { onChange: (ids: number[]) => void }) {
    const [selected, setSelected] = useState<number[]>([]);
    return (
      <ReportTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        selected={selected}
        onSelectedChange={(ids) => {
          setSelected(ids as number[]);
          onChange(ids as number[]);
        }}
      />
    );
  }

  it('puts the selection box first, and picks rows one by one or all shown at once', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Selectable onChange={onChange} />);
    const first = within(screen.getAllByRole('row')[1]!).getAllByRole('cell')[0]!;
    expect(within(first).getByRole('checkbox', { name: 'اختيار مطعم الأمل' })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'اختيار صيدلية النور' }));
    expect(onChange).toHaveBeenLastCalledWith([2]);
    expect(screen.getByText('تم اختيار 1')).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'بحث سريع' }), 'بيتزا');
    await user.click(screen.getByRole('checkbox', { name: 'اختيار الكل' }));
    expect(onChange).toHaveBeenLastCalledWith([2, 3]);

    await user.click(screen.getByRole('checkbox', { name: 'اختيار الكل' }));
    expect(onChange).toHaveBeenLastCalledWith([2]);
  });

  it('has no selection boxes on a table that does not select', () => {
    render(<ReportTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});

function Picker({ start, today, onChange }: { start: ReportPeriod; today: string; onChange: (p: ReportPeriod) => void }) {
  const [period, setPeriod] = useState(start);
  return (
    <PeriodPicker
      value={period}
      today={today}
      onChange={(p) => {
        setPeriod(p);
        onChange(p);
      }}
    />
  );
}

describe('PeriodPicker (D0)', () => {
  const today = '2026-11-30';

  it('shows the preset the period matches, and changes the days with a preset', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Picker start={{ from: '2026-11-24', to: today }} today={today} onChange={onChange} />);
    const select = screen.getByRole('combobox', { name: 'الفترة' });
    expect(select).toHaveValue('last7');
    expect(screen.queryByLabelText('من')).not.toBeInTheDocument();

    await user.selectOptions(select, 'lastMonth');
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('opens on two dates for days no preset covers', () => {
    render(<Picker start={{ from: '2026-11-03', to: '2026-11-20' }} today={today} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'الفترة' })).toHaveValue('custom');
    expect(screen.getByLabelText('من')).toHaveValue('2026-11-03');
    expect(screen.getByLabelText('إلى')).toHaveValue('2026-11-20');
  });

  it('takes two dates, and says what is wrong instead of sending bad ones', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Picker start={{ from: '2026-11-24', to: today }} today={today} onChange={onChange} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'الفترة' }), 'custom');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('من'), { target: { value: '2026-11-10' } });
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-11-10', to: today });
    expect(screen.getByRole('combobox', { name: 'الفترة' })).toHaveValue('custom');

    onChange.mockClear();
    fireEvent.change(screen.getByLabelText('إلى'), { target: { value: '2026-11-05' } });
    expect(screen.getByRole('alert')).toHaveTextContent('تاريخ البداية بعد تاريخ النهاية');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('إلى'), { target: { value: '2026-12-02' } });
    expect(screen.getByRole('alert')).toHaveTextContent('التاريخ بعد النهارده');

    fireEvent.change(screen.getByLabelText('من'), { target: { value: '2024-01-01' } });
    fireEvent.change(screen.getByLabelText('إلى'), { target: { value: '2026-11-30' } });
    expect(screen.getByRole('alert')).toHaveTextContent('الفترة أطول من سنة');

    fireEvent.change(screen.getByLabelText('من'), { target: { value: '' } });
    expect(screen.getByRole('alert')).toHaveTextContent('اختار التاريخين');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('KpiCards (D0)', () => {
  it('shows each card\'s name and value, with its note', () => {
    render(
      <KpiCards
        items={[
          { label: 'الطلبات', value: 120 },
          { label: 'المبيعات', value: 15230.5, kind: 'money', hint: 'من الطلبات المستلمة' },
        ]}
      />,
    );
    const terms = screen.getAllByRole('term').map((t) => t.textContent);
    const values = screen.getAllByRole('definition').map((d) => d.textContent);
    expect(terms).toEqual(['الطلبات', 'المبيعات']);
    expect(values).toEqual(['120', '15230.50 ج.م']);
    expect(screen.getByText('من الطلبات المستلمة')).toBeInTheDocument();
  });
});

describe('ReportBody (D0: loading, error, then the report)', () => {
  it('shows the loading block, then the error with a retry, then the report', async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const { rerender } = render(
      <ReportBody query={{ isPending: true, isError: false, error: null, refetch: retry }}>
        <p>التقرير</p>
      </ReportBody>,
    );
    expect(screen.queryByText('التقرير')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'جاري التحميل' })).toBeInTheDocument();

    rerender(
      <ReportBody query={{ isPending: false, isError: true, error: new Error('x'), refetch: retry }}>
        <p>التقرير</p>
      </ReportBody>,
    );
    await user.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(retry).toHaveBeenCalled();

    rerender(
      <ReportBody query={{ isPending: false, isError: false, error: null, refetch: retry }}>
        <p>التقرير</p>
      </ReportBody>,
    );
    expect(screen.getByText('التقرير')).toBeInTheDocument();
  });
});

describe('reportSearch (D0)', () => {
  it('sends the days, and the store only when one is picked', () => {
    expect(reportSearch({ from: '2026-11-01', to: '2026-11-30' })).toBe('from=2026-11-01&to=2026-11-30');
    expect(reportSearch({ from: '2026-11-01', to: '2026-11-30' }, 7)).toBe('from=2026-11-01&to=2026-11-30&storeId=7');
  });
});
