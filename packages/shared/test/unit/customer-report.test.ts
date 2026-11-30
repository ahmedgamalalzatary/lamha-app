import { describe, expect, it } from 'vitest';
import { ACTIVE_FROM_DAY, activeFrom, CUSTOMER_REPORT_TABS, daysBetween, defaultInactiveSince, inactiveSinceProblem } from '../../src/customer-report.js';

describe('the customer reports (D11)', () => {
  it('has five tabs, and D14 adds نشاط العملاء', () => {
    expect(CUSTOMER_REPORT_TABS.map((t) => t.label)).toEqual([
      'العملاء غير النشطين',
      'العملاء اللي لم يطلبوا',
      'الأكثر طلباً',
      'العملاء ومشترياتهم',
      'النشطين بعد أسبوع',
      'نشاط العملاء',
    ]);
  });

  it('counts "active after a week" from day 8: the sign-up day is day 1', () => {
    expect(ACTIVE_FROM_DAY).toBe(8);
    expect(activeFrom('2026-11-01')).toBe('2026-11-08');
    expect(activeFrom('2026-11-28')).toBe('2026-12-05');
  });

  it('defaults "inactive since" to 30 days ago and checks it', () => {
    expect(defaultInactiveSince('2026-11-30')).toBe('2026-10-31');
    expect(inactiveSinceProblem('2026-11-30', '2026-11-30')).toBeNull();
    expect(inactiveSinceProblem('2026-12-01', '2026-11-30')).toBe('future');
    expect(inactiveSinceProblem('2026-02-30', '2026-11-30')).toBe('date');
  });

  it('counts whole days between two days', () => {
    expect(daysBetween('2026-11-01', '2026-11-30')).toBe(29);
    expect(daysBetween('2026-11-30', '2026-11-30')).toBe(0);
  });
});
