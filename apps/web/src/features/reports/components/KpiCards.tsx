import { cellText } from './ReportTable';

export interface Kpi {
  label: string;
  value: number | string;
  kind?: 'number' | 'money' | 'text';
  /** A short grey line under the value: what it counts. */
  hint?: string;
}

/** The reports' KPI cards (D0): each card's name, its value, and an optional note. */
export function KpiCards({ items }: { items: Kpi[] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
      {items.map((k) => (
        <div key={k.label} className="flex flex-col gap-1 rounded-2xl border border-tw-line bg-white p-4">
          <dt className="text-sm text-tw-ink-2">{k.label}</dt>
          <dd className="text-2xl font-bold text-tw-ink">{cellText(k, k.value)}</dd>
          {k.hint ? <p className="text-xs text-tw-ink-2">{k.hint}</p> : null}
        </div>
      ))}
    </dl>
  );
}
