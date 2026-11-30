import { describe, expect, it } from 'vitest';
import { CANCEL_NOTE_RULES, type CancelRow, cancelsReport, hourLabel } from '../../src/cancel-report.js';

const PERIOD = { from: '2026-11-10', to: '2026-11-12' };
let next = 1;

/** A stopped order; 08:00 UTC is 10:00 in Cairo. */
function row(over: Partial<CancelRow> = {}): CancelRow {
  const id = next++;
  return {
    id,
    code: String(100000 + id),
    status: 'cancelled',
    placedAt: '2026-11-10T08:00:00.000Z',
    cancelledAt: '2026-11-10T08:30:00.000Z',
    store: { id: 1, name: 'شاورما الساقية' },
    customer: { id: 10, name: 'أحمد علي', phone: '01554459196' },
    courier: null,
    stage: 'pending_review',
    party: 'customer',
    reason: 'changed_mind',
    note: null,
    value: 100,
    commission: 10,
    minutes: 30,
    ...over,
  };
}

describe('cancelsReport (D8)', () => {
  it('counts, rates and sums the stopped orders', () => {
    const r = cancelsReport(PERIOD, [row({ value: 120, commission: 12, minutes: 10 }), row({ value: 80.5, commission: 8.05, minutes: 21, stage: 'preparing' }), row({ reason: null, party: null })], 7);
    expect(r.kpis).toEqual({ count: 3, rate: 30, value: 300.5, commission: 30.05, avgMinutes: 20, late: 1, uncategorized: 1 });
  });

  it('has a zero rate and no average with nothing stopped', () => {
    const r = cancelsReport(PERIOD, [], 0);
    expect(r.kpis).toEqual({ count: 0, rate: 0, value: 0, commission: 0, avgMinutes: 0, late: 0, uncategorized: 0 });
    expect(r.notes).toEqual([]);
    expect(r.daily.map((d) => d.count)).toEqual([0, 0, 0]);
  });

  it('groups by party, reason and stage, most first, with each share', () => {
    const r = cancelsReport(PERIOD, [
      row({ party: 'supplier', reason: 'too_busy', status: 'rejected' }),
      row({ party: 'supplier', reason: 'item_unavailable', status: 'rejected' }),
      row({ party: 'customer' }),
      row({ party: null, reason: null, stage: null }),
    ], 0);
    expect(r.byParty).toEqual([
      { key: 'supplier', label: 'المورد', count: 2, share: 50 },
      { key: 'customer', label: 'العميل', count: 1, share: 25 },
      { key: 'unknown', label: 'غير محدد', count: 1, share: 25 },
    ]);
    expect(r.byReason.map((g) => [g.label, g.count])).toEqual([
      ['غيرت رأيي', 1],
      ['صنف أو أكتر مش متاح', 1],
      ['ضغط شغل كبير', 1],
      ['بدون سبب', 1],
    ]);
    expect(r.byStage.map((g) => [g.label, g.count])).toEqual([
      ['قيد المراجعة', 3],
      ['غير محدد', 1],
    ]);
  });

  it('counts each Cairo hour, and each day with a running total', () => {
    const r = cancelsReport(PERIOD, [
      row({ cancelledAt: '2026-11-10T08:30:00.000Z' }),
      row({ cancelledAt: '2026-11-12T17:10:00.000Z' }),
      // 22:30 UTC on the 11th is 00:30 on the 12th in Cairo.
      row({ cancelledAt: '2026-11-11T22:30:00.000Z' }),
    ], 0);
    expect(r.byHour).toHaveLength(24);
    expect([r.byHour[10], r.byHour[19], r.byHour[0]]).toEqual([1, 1, 1]);
    expect(r.daily).toEqual([
      { day: '2026-11-10', count: 1, total: 1 },
      { day: '2026-11-11', count: 0, total: 1 },
      { day: '2026-11-12', count: 2, total: 3 },
    ]);
  });

  it('lists the suppliers, customers and couriers with the most, five at most', () => {
    const courier = { id: 30, name: 'محمود' };
    const r = cancelsReport(PERIOD, [
      row({ store: { id: 2, name: 'كشري الحادقة' }, courier }),
      row({ store: { id: 2, name: 'كشري الحادقة' }, customer: { id: 11, name: 'سارة', phone: '01000000011' } }),
      row({ courier }),
      ...[3, 4, 5, 6, 7].map((id) => row({ store: { id, name: `مورد ${id}` } })),
    ], 0);
    expect(r.topStores).toHaveLength(5);
    expect(r.topStores[0]).toEqual({ id: 2, name: 'كشري الحادقة', count: 2 });
    expect(r.topCustomers).toEqual([
      { id: 10, name: 'أحمد علي', phone: '01554459196', count: 7 },
      { id: 11, name: 'سارة', phone: '01000000011', count: 1 },
    ]);
    expect(r.topCouriers).toEqual([{ id: 30, name: 'محمود', count: 2 }]);
  });

  it('keeps the rows, newest first', () => {
    const a = row({ cancelledAt: '2026-11-10T08:30:00.000Z' });
    const b = row({ cancelledAt: '2026-11-11T08:30:00.000Z' });
    expect(cancelsReport(PERIOD, [a, b], 0).rows.map((x) => x.id)).toEqual([b.id, a.id]);
  });
});

describe('the notes and suggestions (D8; fixed rules)', () => {
  const notes = (rows: CancelRow[], delivered = 100) => cancelsReport(PERIOD, rows, delivered).notes;
  const many = (n: number, over: Partial<CancelRow> = {}) => Array.from({ length: n }, () => row(over));

  it('says when the rate is high', () => {
    expect(notes(many(2), 98)).toEqual([]);
    expect(notes(many(20), 80).join('\n')).toContain('نسبة الإلغاء 20٪');
  });

  it('names a supplier with a big share of the supplier cancellations', () => {
    const rows = [...many(3, { party: 'supplier', store: { id: 2, name: 'كشري الحادقة' } }), ...many(2, { party: 'supplier' })];
    expect(notes(rows).join('\n')).toContain('كشري الحادقة عليه 3 من 5 إلغاءات بسبب المورد (60٪)');
    expect(notes(many(2, { party: 'supplier' })).join('\n')).not.toContain('بسبب المورد');
  });

  it('counts the uncategorized ones', () => {
    expect(notes([row({ reason: null })])).toContain('1 طلب ملغي من غير سبب: اترفض من نسخة قديمة من التطبيق أو اتلغى قبل ما الأسباب تتسجل.');
  });

  it('flags late cancellations', () => {
    expect(notes([...many(3, { stage: 'out_for_delivery' }), ...many(2)]).join('\n')).toContain('60٪ من الإلغاءات حصلت بعد ما المورد بدأ يجهز');
  });

  it('suggests more couriers at the hour with no courier', () => {
    expect(notes(many(3, { reason: 'no_courier', cancelledAt: '2026-11-10T17:10:00.000Z' })).join('\n')).toContain('3 طلبات اتلغت عشان مفيش مندوب، أغلبها من 19:00 لـ 20:00');
  });

  it('flags pharmacies running out of time', () => {
    expect(notes(many(3, { reason: 'approval_expired', party: 'supplier' })).join('\n')).toContain('3 طلبات صيدلية خلصت مهلتها');
  });

  it('names a customer and a courier with many', () => {
    const courier = { id: 30, name: 'محمود' };
    const text = notes([...many(3), ...many(3, { party: 'courier', courier, customer: { id: 11, name: 'سارة', phone: '01000000011' } })]).join('\n');
    expect(text).toContain('العميل أحمد علي (01554459196) لغى 3 طلبات');
    expect(text).toContain('المندوب محمود عليه 3 إلغاءات');
  });

  it('compares the thresholds before rounding (review): 14.99% shows as 15% but is not over it', () => {
    const r = cancelsReport(PERIOD, many(300, { customer: { id: 0, name: '', phone: '' }, party: null }), 1701);
    expect(r.kpis.rate).toBe(15);
    expect(r.notes.join('\n')).not.toContain('نسبة الإلغاء');
  });

  it('has a rule list to show on the page', () => {
    expect(CANCEL_NOTE_RULES.length).toBeGreaterThan(5);
  });

  it('writes an hour as a range', () => {
    expect(hourLabel(0)).toBe('من 00:00 لـ 01:00');
    expect(hourLabel(23)).toBe('من 23:00 لـ 00:00');
  });
});
