import { describe, expect, it } from 'vitest';
import { COURIER_SPEED_LABELS, type CourierOrder, courierReport, speedBand } from '../../src/courier-report.js';

const DAYS = { from: '2026-11-01', to: '2026-11-10' };

/** A delivery taking `minutes` from taking it, on `day`. */
function order(courierId: number, minutes: number, day: string, over: Partial<CourierOrder> = {}): CourierOrder {
  const taken = Date.parse(`${day}T10:00:00.000Z`);
  return {
    courierId,
    courier: `مندوب ${courierId}`,
    phone: `0100000000${courierId}`,
    zone: 'الفيوم',
    fee: 20,
    earning: 15,
    takenAt: new Date(taken).toISOString(),
    deliveredAt: new Date(taken + minutes * 60_000).toISOString(),
    day,
    ...over,
  };
}

describe('courierReport (D16)', () => {
  const orders = [
    // Courier 1: 4 orders over 2 days, 20 minutes each.
    order(1, 20, '2026-11-01'),
    order(1, 20, '2026-11-01'),
    order(1, 20, '2026-11-01'),
    order(1, 20, '2026-11-02', { zone: 'سنورس' }),
    // Courier 2: 3 orders on 1 day, 40 minutes each, a bigger fee.
    order(2, 40, '2026-11-03', { fee: 30, earning: 20 }),
    order(2, 40, '2026-11-03', { fee: 30, earning: 20 }),
    order(2, 40, '2026-11-03', { fee: 30, earning: 20 }),
    // Courier 3: one order, not ranked.
    order(3, 10, '2026-11-04', { zone: null }),
  ];
  const r = courierReport(DAYS, orders);

  it('has the eight KPIs: orders, couriers, the fees and the commission, the average fee and time, orders per courier per day, concentration, the slowest', () => {
    expect(r.kpis).toEqual({
      orders: 8,
      couriers: 3,
      fees: 190,
      commission: 55,
      averageFee: 23.75,
      // (4×20 + 3×40 + 10) / 8
      averageMinutes: 26.3,
      // 8 orders over 2 + 1 + 1 courier-days
      perCourierDay: 2,
      // The busiest 20% of 3 is one courier: 4 of 8.
      concentration: 50,
      slowest: { name: 'مندوب 2', minutes: 40 },
    });
  });

  it('ranks the most orders, and the fastest and slowest with 3 orders or more', () => {
    expect(r.top.most.map((c) => c.id)).toEqual([1, 2, 3]);
    expect(r.top.fastest.map((c) => c.id)).toEqual([1, 2]);
    expect(r.top.slowest.map((c) => c.id)).toEqual([2, 1]);
  });

  it('gives each courier his numbers and speed against the overall average', () => {
    expect(r.couriers[0]).toEqual({
      id: 1,
      name: 'مندوب 1',
      phone: '01000000001',
      orders: 4,
      days: 2,
      perDay: 2,
      fees: 80,
      earnings: 60,
      commission: 20,
      averageFee: 20,
      averageMinutes: 20,
      speed: 'fast',
    });
    expect(r.couriers.map((c) => COURIER_SPEED_LABELS[c.speed])).toEqual(['سريع', 'بطيء', 'سريع']);
    expect(speedBand(27, 26)).toBe('normal');
    expect(speedBand(5, 0)).toBe('normal');
  });

  it('compares zones and groups couriers by orders per day', () => {
    expect(r.zones).toEqual([
      { zone: 'الفيوم', orders: 6, couriers: 2, fees: 150, averageMinutes: 30 },
      { zone: 'سنورس', orders: 1, couriers: 1, fees: 20, averageMinutes: 20 },
      { zone: 'من غير منطقة', orders: 1, couriers: 1, fees: 20, averageMinutes: 10 },
    ]);
    expect(r.buckets.map((b) => b.couriers)).toEqual([2, 1, 0, 0]);
  });

  it('groups by the exact average per day, not the rounded one (review)', () => {
    // 59 orders over 20 days is 2.95 a day: shown as 3, still under 3.
    const many = Array.from({ length: 59 }, (_, i) => order(9, 20, `2026-11-${String((i % 20) + 1).padStart(2, '0')}`));
    const r = courierReport(DAYS, many);
    expect(r.couriers[0]!.perDay).toBe(3);
    expect(r.buckets.map((b) => b.couriers)).toEqual([1, 0, 0, 0]);
  });

  it('is all zeros with no orders', () => {
    const empty = courierReport(DAYS, []);
    expect(empty.kpis).toMatchObject({ orders: 0, couriers: 0, averageFee: 0, averageMinutes: 0, perCourierDay: 0, concentration: 0, slowest: null });
    expect(empty.couriers).toEqual([]);
  });
});
