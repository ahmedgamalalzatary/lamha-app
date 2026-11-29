import { describe, expect, it } from 'vitest';
import {
  cairoDay,
  cairoDayRange,
  driverEarning,
  earningsStatement,
  fineProblem,
  isDayString,
  isFeeRuleOrNull,
  isSpeedLevels,
  MINUTES_PER_KM_MAX,
  minutesPerKm,
  netEarnings,
  speedPoints,
  weekDays,
} from '../../src/driver-money.js';

describe('minutesPerKm', () => {
  it('divides the minutes from taking the order to delivering it by the km, to two decimals', () => {
    expect(minutesPerKm(25, 2.5)).toBe(10);
    expect(minutesPerKm(20, 3)).toBe(6.67);
  });

  it('is null without a distance (a pickup, an order before distances)', () => {
    expect(minutesPerKm(20, null)).toBeNull();
    expect(minutesPerKm(20, 0)).toBeNull();
  });

  it('stops at the most the orders table holds, so a late, very short trip still delivers', () => {
    expect(minutesPerKm(101, 0.001)).toBe(MINUTES_PER_KM_MAX);
    expect(minutesPerKm(60 * 24 * 30, 0.01)).toBe(99_999.99);
  });
});

describe('speedPoints', () => {
  const levels = [
    { maxMinutesPerKm: 12, points: 2 },
    { maxMinutesPerKm: 10, points: 5 },
  ];

  it('gives the points of the fastest level he reached, whatever order the admin wrote them in', () => {
    expect(speedPoints(8, levels)).toBe(5);
    expect(speedPoints(10, levels)).toBe(5);
    expect(speedPoints(11.5, levels)).toBe(2);
    expect(speedPoints(12, levels)).toBe(2);
  });

  it('gives nothing slower than every level, without a speed, or without levels', () => {
    expect(speedPoints(12.01, levels)).toBe(0);
    expect(speedPoints(null, levels)).toBe(0);
    expect(speedPoints(5, [])).toBe(0);
  });
});

describe('isSpeedLevels', () => {
  it('takes up to 10 levels of a positive speed and whole points, no speed twice', () => {
    expect(isSpeedLevels([])).toBe(true);
    expect(isSpeedLevels([{ maxMinutesPerKm: 10, points: 5 }, { maxMinutesPerKm: 12.5, points: 2 }])).toBe(true);
    expect(isSpeedLevels([{ maxMinutesPerKm: 10, points: 5 }, { maxMinutesPerKm: 10, points: 2 }])).toBe(false);
    expect(isSpeedLevels([{ maxMinutesPerKm: 0, points: 5 }])).toBe(false);
    expect(isSpeedLevels([{ maxMinutesPerKm: 10, points: 1.5 }])).toBe(false);
    expect(isSpeedLevels([{ maxMinutesPerKm: 10, points: 0 }])).toBe(false);
    expect(isSpeedLevels(Array.from({ length: 11 }, (_, i) => ({ maxMinutesPerKm: i + 1, points: 1 })))).toBe(false);
    expect(isSpeedLevels(null)).toBe(false);
  });
});

describe('driverEarning', () => {
  const order = { distanceKm: 4.2, deliveryFee: 30, deliveryDiscount: 0 };

  it('is the fee the customer was asked for, a free delivery included, without his own rule', () => {
    expect(driverEarning(order, null)).toBe(30);
    expect(driverEarning({ ...order, deliveryFee: 0, deliveryDiscount: 30 }, null)).toBe(30);
  });

  it('follows his own rule on the same distance (§8.7): only his earning changes', () => {
    // 15 for 3 km, then 4 for each started km: 4.2 km is 2 more.
    expect(driverEarning(order, { baseFee: 15, baseKm: 3, perKm: 4 })).toBe(23);
  });

  it('keeps the fee when the order has no distance', () => {
    expect(driverEarning({ ...order, distanceKm: null }, { baseFee: 15, baseKm: 3, perKm: 4 })).toBe(30);
  });
});

describe('isFeeRuleOrNull', () => {
  it('takes null or three amounts within the delivery settings limits', () => {
    expect(isFeeRuleOrNull(null)).toBe(true);
    expect(isFeeRuleOrNull({ baseFee: 15, baseKm: 2.5, perKm: 4 })).toBe(true);
    expect(isFeeRuleOrNull({ baseFee: 15, baseKm: 2 })).toBe(false);
    expect(isFeeRuleOrNull({ baseFee: -1, baseKm: 2, perKm: 4 })).toBe(false);
    expect(isFeeRuleOrNull({ baseFee: 15.555, baseKm: 2, perKm: 4 })).toBe(false);
    expect(isFeeRuleOrNull({ baseFee: 15, baseKm: 2000, perKm: 4 })).toBe(false);
  });
});

describe('netEarnings', () => {
  it('is his earnings and speed points cash less his fines', () => {
    expect(netEarnings({ earnings: 525, pointsCash: 12.5, fines: 50 })).toBe(487.5);
  });
});

describe('isDayString and cairoDayRange', () => {
  it('takes real dates written YYYY-MM-DD', () => {
    expect(isDayString('2026-11-22')).toBe(true);
    expect(isDayString('2026-02-30')).toBe(false);
    expect(isDayString('2026-1-01')).toBe(false);
  });

  it('runs from the first day at midnight in Cairo to the end of the last day', () => {
    const { from, to } = cairoDayRange('2026-01-01', '2026-11-22');
    expect(from.toISOString()).toBe('2025-12-31T22:00:00.000Z');
    expect(to.toISOString()).toBe('2026-11-22T22:00:00.000Z');
  });

  it('swaps the days when they come the wrong way round', () => {
    expect(cairoDayRange('2026-11-22', '2026-11-20')).toEqual(cairoDayRange('2026-11-20', '2026-11-22'));
  });
});

describe('fineProblem', () => {
  it('needs an amount over 0 with at most two decimals, and a reason', () => {
    expect(fineProblem({ amount: 50, reason: 'تأخير في التوصيل' })).toBeNull();
    expect(fineProblem({ amount: 0, reason: 'x' })).toBe('amount');
    expect(fineProblem({ amount: 10.555, reason: 'x' })).toBe('amount');
    expect(fineProblem({ amount: 20_000, reason: 'x' })).toBe('amount');
    expect(fineProblem({ amount: 10, reason: '   ' })).toBe('reason');
    expect(fineProblem({ amount: 10, reason: 'x'.repeat(201) })).toBe('reason');
  });
});

describe('أرباحي (L9 #26): cairoDay, weekDays and earningsStatement', () => {
  it('names the Cairo day of an instant, past midnight in Cairo while still the day before in UTC', () => {
    expect(cairoDay(new Date('2026-11-28T21:30:00Z'))).toBe('2026-11-28');
    expect(cairoDay(new Date('2026-11-28T22:30:00Z'))).toBe('2026-11-29');
  });

  it('lists the seven days ending today, oldest first, across a month end', () => {
    expect(weekDays('2026-12-02')).toEqual(['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  });

  it("adds today's trips, fees and tips, and a total per day of the week", () => {
    const trip = (deliveredAt: string, fee: number, tip: number) => ({ deliveredAt, fee, tip });
    const statement = earningsStatement(
      [
        trip('2026-11-29T08:00:00Z', 26, 10),
        trip('2026-11-29T09:00:00Z', 24.5, 0),
        trip('2026-11-28T21:30:00Z', 30, 5), // 23:30 on the 28th in Cairo
        trip('2026-11-20T10:00:00Z', 99, 0), // older than the week
      ],
      '2026-11-29',
    );
    expect(statement).toMatchObject({ trips: 2, fees: 50.5, tips: 10, total: 60.5 });
    expect(statement.week).toEqual([
      { day: '2026-11-23', total: 0 },
      { day: '2026-11-24', total: 0 },
      { day: '2026-11-25', total: 0 },
      { day: '2026-11-26', total: 0 },
      { day: '2026-11-27', total: 0 },
      { day: '2026-11-28', total: 35 },
      { day: '2026-11-29', total: 60.5 },
    ]);
  });

  it('is all zeros on a day without trips', () => {
    expect(earningsStatement([], '2026-11-29')).toMatchObject({ trips: 0, fees: 0, tips: 0, total: 0 });
  });
});
