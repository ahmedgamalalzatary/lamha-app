import { describe, expect, it } from 'vitest';
import { isLateDelivery, PEAK_NOTE_RULES, PEAK_SIZE, type PeakOrder, peakReport, WEEKDAY_LABELS, weekdaysIn } from '../../src/peak-report.js';

// 2026-11-10 is a Tuesday. 17:00 UTC is 19:00 in Cairo.
const PERIOD = { from: '2026-11-10', to: '2026-11-11' };
const at = (day: string, cairoHour: number, minute = 0) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), cairoHour - 2, minute)).toISOString();

function order(over: Partial<PeakOrder> = {}): PeakOrder {
  return {
    placedAt: at('2026-11-10', 19),
    status: 'delivered',
    store: { id: 1, name: 'شاورما الساقية' },
    value: 100,
    deliveryMinutes: 30,
    late: false,
    acceptMinutes: 5,
    prepareMinutes: 15,
    ...over,
  };
}
const many = (n: number, over: Partial<PeakOrder> = {}) => Array.from({ length: n }, () => order(over));

describe('isLateDelivery (D9)', () => {
  const placed = new Date('2026-11-10T17:00:00Z');
  it('is late after the store\'s minutes, or after the time a later delivery was set for', () => {
    expect(isLateDelivery({ placedAt: placed, scheduledFor: null, deliveredAt: new Date('2026-11-10T17:30:00Z'), promisedMinutes: 30 })).toBe(false);
    expect(isLateDelivery({ placedAt: placed, scheduledFor: null, deliveredAt: new Date('2026-11-10T17:31:00Z'), promisedMinutes: 30 })).toBe(true);
    expect(isLateDelivery({ placedAt: placed, scheduledFor: new Date('2026-11-10T19:00:00Z'), deliveredAt: new Date('2026-11-10T18:50:00Z'), promisedMinutes: 30 })).toBe(false);
    expect(isLateDelivery({ placedAt: placed, scheduledFor: new Date('2026-11-10T19:00:00Z'), deliveredAt: new Date('2026-11-10T19:05:00Z'), promisedMinutes: 30 })).toBe(true);
  });
});

describe('weekdaysIn', () => {
  it('counts each weekday in the period, Sunday first', () => {
    expect(weekdaysIn({ from: '2026-11-08', to: '2026-11-15' })).toEqual([2, 1, 1, 1, 1, 1, 1]);
    expect(WEEKDAY_LABELS[0]).toBe('الأحد');
  });
});

describe('peakReport (D9)', () => {
  it('finds the peak hour, the peak hours, the busiest day and the concentration', () => {
    const r = peakReport(PERIOD, [
      ...many(4, { placedAt: at('2026-11-10', 19) }),
      ...many(3, { placedAt: at('2026-11-11', 20) }),
      ...many(2, { placedAt: at('2026-11-11', 13) }),
      order({ placedAt: at('2026-11-11', 9) }),
    ]);
    expect(r.kpis.peakHour).toBe(19);
    expect(r.kpis.peakHours).toEqual([19, 20, 13]);
    expect(r.kpis.concentration).toBe(90);
    // Tuesday 4, Wednesday 6.
    expect(r.kpis.busiestDay).toBe(3);
    expect(r.kpis.orders).toBe(10);
    expect(r.kpis.avgPerDay).toBe(5);
    expect(PEAK_SIZE).toBe(3);
  });

  it('has nothing to find without orders', () => {
    const r = peakReport(PERIOD, []);
    expect(r.kpis).toMatchObject({ orders: 0, peakHour: null, peakHours: [], busiestDay: null, concentration: 0 });
    expect(r.notes).toEqual([]);
    expect(r.hours).toHaveLength(24);
  });

  it('fills the day × hour heat map in Cairo time', () => {
    const r = peakReport(PERIOD, [order({ placedAt: at('2026-11-10', 19) }), order({ placedAt: at('2026-11-11', 0, 30) })]);
    expect(r.heat).toHaveLength(7);
    expect(r.heat[2]![19]).toBe(1);
    expect(r.heat[3]![0]).toBe(1);
  });

  it('has a row per hour', () => {
    const r = peakReport(PERIOD, [
      order({ value: 100, deliveryMinutes: 20 }),
      order({ value: 200, deliveryMinutes: 40, late: true }),
      order({ status: 'cancelled', deliveryMinutes: null, late: null }),
      order({ status: 'preparing', deliveryMinutes: null, late: null }),
    ]);
    expect(r.hours[19]).toEqual({ hour: 19, orders: 4, avgPerDay: 2, delivered: 2, cancelled: 1, late: 1, deliveryMinutes: 30, value: 150, peak: true });
    expect(r.hours[18]).toEqual({ hour: 18, orders: 0, avgPerDay: 0, delivered: 0, cancelled: 0, late: 0, deliveryMinutes: null, value: null, peak: false });
  });

  it('sets the peak against the rest of the day', () => {
    const r = peakReport(PERIOD, [
      // Peak hours: 19, 20, 21.
      ...many(4, { placedAt: at('2026-11-10', 19), late: true, deliveryMinutes: 50, value: 300 }),
      ...many(3, { placedAt: at('2026-11-10', 20), status: 'cancelled', late: null, deliveryMinutes: null }),
      ...many(3, { placedAt: at('2026-11-10', 21) }),
      ...many(1, { placedAt: at('2026-11-10', 10), deliveryMinutes: 20, value: 100 }),
      ...many(1, { placedAt: at('2026-11-10', 11), status: 'rejected', late: null, deliveryMinutes: null }),
    ]);
    expect(r.kpis.peakHours).toEqual([19, 20, 21]);
    expect(r.compare).toEqual({
      late: { peak: 57.1, rest: 0 },
      cancelled: { peak: 30, rest: 50 },
      deliveryMinutes: { peak: 41, rest: 20 },
      value: { peak: 214.29, rest: 100 },
    });
  });

  it('lists the suppliers slower at peak, slowest first', () => {
    const fast = { id: 2, name: 'كشري الحادقة' };
    const r = peakReport(PERIOD, [
      ...many(5, { placedAt: at('2026-11-10', 19), acceptMinutes: 15, prepareMinutes: 25 }),
      ...many(2, { placedAt: at('2026-11-10', 10) }),
      ...many(3, { placedAt: at('2026-11-10', 20), store: fast }),
      ...many(3, { placedAt: at('2026-11-10', 21), store: { id: 3, name: 'بيتزا إيطالي' } }),
      ...many(2, { placedAt: at('2026-11-10', 12), store: fast }),
    ]);
    expect(r.stores).toEqual([{ id: 1, name: 'شاورما الساقية', peakOrders: 5, accept: { peak: 15, rest: 5 }, prepare: { peak: 25, rest: 15 }, slower: 20 }]);
  });
});

describe('peakReport review fixes', () => {
  it('picks the busiest weekday before rounding: 1/3 beats 1/4', () => {
    // 2026-11-01 is a Sunday: the period has four Sundays and three Mondays.
    const r = peakReport({ from: '2026-11-01', to: '2026-11-22' }, [order({ placedAt: at('2026-11-01', 19) }), order({ placedAt: at('2026-11-02', 19) })]);
    expect(r.kpis.busiestDay).toBe(1);
  });

  it('does not compare a store without timings on both sides', () => {
    const r = peakReport(PERIOD, [
      ...many(5, { placedAt: at('2026-11-10', 19), acceptMinutes: 10, prepareMinutes: 20 }),
      ...many(3, { placedAt: at('2026-11-10', 20), store: { id: 2, name: 'كشري الحادقة' } }),
      ...many(3, { placedAt: at('2026-11-10', 21), store: { id: 2, name: 'كشري الحادقة' } }),
      // Off peak: cancelled before the store answered, so no timings to compare with.
      ...many(2, { placedAt: at('2026-11-10', 10), status: 'cancelled', acceptMinutes: null, prepareMinutes: null, late: null, deliveryMinutes: null }),
    ]);
    expect(r.kpis.peakHours).toEqual([19, 20, 21]);
    expect(r.stores).toEqual([]);
  });
});

describe('the peak notes (D9; fixed rules)', () => {
  it('says how concentrated the orders are and which day is busiest', () => {
    const text = peakReport(PERIOD, many(10)).notes.join('\n');
    expect(text).toContain('100٪ من الطلبات في ساعات الذروة');
    expect(text).toContain('أكتر يوم شغل: الثلاثاء');
  });

  it('flags late, cancelled and slow orders at peak, and slow suppliers', () => {
    const fast = { id: 2, name: 'كشري الحادقة' };
    const text = peakReport(PERIOD, [
      ...many(5, { placedAt: at('2026-11-10', 19), late: true, deliveryMinutes: 60, acceptMinutes: 20, prepareMinutes: 30 }),
      ...many(2, { placedAt: at('2026-11-10', 19), store: fast, status: 'cancelled', late: null, deliveryMinutes: null, acceptMinutes: null, prepareMinutes: null }),
      ...many(2, { placedAt: at('2026-11-10', 20), store: fast }),
      ...many(2, { placedAt: at('2026-11-10', 21), store: fast }),
      ...[9, 10, 11, 12].map((h) => order({ placedAt: at('2026-11-10', h) })),
    ]).notes.join('\n');
    expect(text).toContain('التأخير في الذروة');
    expect(text).toContain('الإلغاء في الذروة');
    expect(text).toContain('التوصيل في الذروة بياخد');
    expect(text).toContain('شاورما الساقية بيتأخر 30 دقيقة زيادة في الذروة');
    expect(PEAK_NOTE_RULES.length).toBeGreaterThan(4);
  });
});
