import { describe, expect, it } from 'vitest';
import { netEarnings } from '../../src/driver-money.js';
import {
  RECORD_AMOUNT_MAX,
  RECORD_AUDIENCE_LABELS,
  RECORD_KIND_LABELS,
  RECORD_NOTES_LIMIT,
  RECORD_REASON_LIMIT,
  recordProblem,
  recordSum,
  REGULATION_NAME_LIMIT,
  regulationProblem,
  signedAmount,
} from '../../src/regulation.js';

describe('the words (D5)', () => {
  it('names a reward and a penalty, a courier and a supplier, in Arabic', () => {
    expect(RECORD_KIND_LABELS).toEqual({ reward: 'مكافأة', penalty: 'مخالفة' });
    expect(RECORD_AUDIENCE_LABELS).toEqual({ driver: 'مندوب', store: 'مورد' });
  });
});

describe('regulationProblem (D5)', () => {
  const ok = { name: 'تأخير في التوصيل', kind: 'penalty', audience: 'driver', amount: 20 } as const;

  it('takes a name, a kind, who it is for and a default amount (0 means none)', () => {
    expect(regulationProblem(ok)).toBeNull();
    expect(regulationProblem({ ...ok, amount: 0 })).toBeNull();
    expect(regulationProblem({ ...ok, kind: 'reward', audience: 'store' })).toBeNull();
  });

  it('refuses an empty or long name', () => {
    expect(regulationProblem({ ...ok, name: '   ' })).toBe('name');
    expect(regulationProblem({ ...ok, name: 'ا'.repeat(REGULATION_NAME_LIMIT + 1) })).toBe('name');
  });

  it('refuses an amount below 0, over the maximum or with more than two decimals', () => {
    expect(regulationProblem({ ...ok, amount: -1 })).toBe('amount');
    expect(regulationProblem({ ...ok, amount: RECORD_AMOUNT_MAX + 1 })).toBe('amount');
    expect(regulationProblem({ ...ok, amount: 1.234 })).toBe('amount');
    expect(regulationProblem({ ...ok, amount: Number.NaN })).toBe('amount');
  });

  it('refuses an unknown kind or audience', () => {
    expect(regulationProblem({ ...ok, kind: 'bonus' as never })).toBe('kind');
    expect(regulationProblem({ ...ok, audience: 'customer' as never })).toBe('audience');
  });
});

describe('recordProblem (D5)', () => {
  const ok = { amount: 20, reason: 'اتأخر 40 دقيقة', notes: '' };

  it('takes an amount over 0 and a reason; the notes are optional', () => {
    expect(recordProblem(ok)).toBeNull();
    expect(recordProblem({ ...ok, notes: 'اتكلمنا معاه' })).toBeNull();
    expect(recordProblem({ amount: 5, reason: 'الزي' })).toBeNull();
  });

  it('refuses no amount, too much or more than two decimals', () => {
    expect(recordProblem({ ...ok, amount: 0 })).toBe('amount');
    expect(recordProblem({ ...ok, amount: RECORD_AMOUNT_MAX + 0.01 })).toBe('amount');
    expect(recordProblem({ ...ok, amount: 2.005 })).toBe('amount');
  });

  it('requires a reason and keeps the reason and notes short', () => {
    expect(recordProblem({ ...ok, reason: '  ' })).toBe('reason');
    expect(recordProblem({ ...ok, reason: 'ا'.repeat(RECORD_REASON_LIMIT + 1) })).toBe('reason');
    expect(recordProblem({ ...ok, notes: 'ا'.repeat(RECORD_NOTES_LIMIT + 1) })).toBe('notes');
  });
});

describe('signedAmount and recordSum (D5)', () => {
  it('adds a reward and takes off a penalty', () => {
    expect(signedAmount({ kind: 'reward', amount: 15 })).toBe(15);
    expect(signedAmount({ kind: 'penalty', amount: 15 })).toBe(-15);
  });

  it('sums rewards and penalties apart, to the cent', () => {
    const list = [
      { kind: 'reward' as const, amount: 10.1 },
      { kind: 'penalty' as const, amount: 5.2 },
      { kind: 'reward' as const, amount: 0.2 },
      { kind: 'penalty' as const, amount: 1 },
    ];
    expect(recordSum(list)).toEqual({ rewards: 10.3, penalties: 6.2, net: 4.1 });
    expect(recordSum([])).toEqual({ rewards: 0, penalties: 0, net: 0 });
  });
});

describe("the courier's net with rewards (D5)", () => {
  it('adds his rewards to his earnings and speed points, and takes off his penalties', () => {
    expect(netEarnings({ earnings: 525, pointsCash: 12.5, rewards: 30, fines: 50 })).toBe(517.5);
    expect(netEarnings({ earnings: 525, pointsCash: 12.5, fines: 50 })).toBe(487.5);
  });
});
