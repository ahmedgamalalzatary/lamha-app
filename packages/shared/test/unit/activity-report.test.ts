import { describe, expect, it } from 'vitest';
import { ACTIVITY_ACTION_LABELS, ACTIVITY_ACTIONS, ACTIVITY_RULES, type ActivityRow, activityAction, activityKpis, activityShown } from '../../src/activity-report.js';

describe('activityAction (D14): the suggested action, first rule that matches', () => {
  it('opened without ordering: a coupon', () => {
    expect(activityAction({ orders: 0, delivered: 0, cancelled: 0 })).toBe('coupon');
  });
  it('ordered but nothing delivered: a call', () => {
    expect(activityAction({ orders: 2, delivered: 0, cancelled: 2 })).toBe('call');
  });
  it('two or more stopped: check why', () => {
    expect(activityAction({ orders: 5, delivered: 3, cancelled: 2 })).toBe('check_cancels');
  });
  it('three or more delivered: loyalty', () => {
    expect(activityAction({ orders: 4, delivered: 3, cancelled: 1 })).toBe('loyalty');
  });
  it('otherwise: bring them back', () => {
    expect(activityAction({ orders: 1, delivered: 1, cancelled: 0 })).toBe('come_back');
    expect(activityAction({ orders: 3, delivered: 2, cancelled: 1 })).toBe('come_back');
  });
  it('has a label for each and one rule line per action', () => {
    expect(ACTIVITY_ACTIONS.every((a) => ACTIVITY_ACTION_LABELS[a])).toBe(true);
    expect(ACTIVITY_RULES).toHaveLength(ACTIVITY_ACTIONS.length);
  });
});

const row = (openDays: number, orders: number): ActivityRow => ({
  id: openDays * 10 + orders,
  name: 'x',
  phone: '0',
  canNotify: true,
  disabled: false,
  signedUp: '2026-11-01',
  openDays,
  lastOpened: openDays ? '2026-11-20' : null,
  orders,
  delivered: orders,
  cancelled: 0,
  spent: 0,
  lastOrder: orders ? '2026-11-20' : null,
  action: activityAction({ orders, delivered: orders, cancelled: 0 }),
});

describe('activityKpis and activityShown (D14)', () => {
  const rows = [row(3, 0), row(2, 1), row(1, 2), row(0, 1)];
  it('counts who opened, who ordered, who only opened, and the conversion of those who opened', () => {
    expect(activityKpis(rows)).toEqual({ customers: 4, opened: 3, ordered: 3, browsed: 1, orderedUnseen: 1, conversion: 66.7, orders: 4 });
    expect(activityKpis([]).conversion).toBe(0);
  });
  it('filters to those who ordered, or opened without ordering', () => {
    expect(activityShown(rows, 'all')).toHaveLength(4);
    expect(activityShown(rows, 'ordered').map((r) => r.orders)).toEqual([1, 2, 1]);
    expect(activityShown(rows, 'browsed').map((r) => r.openDays)).toEqual([3]);
  });
});
