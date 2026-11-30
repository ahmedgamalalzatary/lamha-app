import { describe, expect, it } from 'vitest';
import {
  cairoHour,
  DEFAULT_REPORT_PRESET,
  periodDays,
  periodProblem,
  presetOf,
  presetPeriod,
  REPORT_DAYS_MAX,
  REPORT_PRESET_LABELS,
  REPORT_PRESETS,
} from '../../src/report.js';

describe('the report period presets (D0)', () => {
  it('offers the presets in the owner\'s words, then two dates', () => {
    expect(REPORT_PRESETS.map((p) => REPORT_PRESET_LABELS[p])).toEqual([
      'اليوم',
      'أمس',
      'آخر 7 أيام',
      'آخر 30 يوم',
      'الشهر ده',
      'الشهر اللي فات',
      'من تاريخ لتاريخ',
    ]);
  });

  it('works each preset out from today, both days included', () => {
    const today = '2026-11-30';
    expect(presetPeriod('today', today)).toEqual({ from: '2026-11-30', to: '2026-11-30' });
    expect(presetPeriod('yesterday', today)).toEqual({ from: '2026-11-29', to: '2026-11-29' });
    expect(presetPeriod('last7', today)).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    expect(presetPeriod('last30', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetPeriod('thisMonth', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetPeriod('lastMonth', today)).toEqual({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('crosses month and year ends', () => {
    expect(presetPeriod('yesterday', '2026-03-01')).toEqual({ from: '2026-02-28', to: '2026-02-28' });
    expect(presetPeriod('lastMonth', '2026-03-15')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetPeriod('lastMonth', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(presetPeriod('last7', '2026-01-03')).toEqual({ from: '2025-12-28', to: '2026-01-03' });
  });

  it('ends today by default', () => {
    expect(presetPeriod(DEFAULT_REPORT_PRESET, '2026-11-30').to).toBe('2026-11-30');
  });

  it('names the preset a period matches, else two dates', () => {
    expect(presetOf({ from: '2026-11-24', to: '2026-11-30' }, '2026-11-30')).toBe('last7');
    expect(presetOf({ from: '2026-11-30', to: '2026-11-30' }, '2026-11-30')).toBe('today');
    expect(presetOf({ from: '2026-11-03', to: '2026-11-20' }, '2026-11-30')).toBe('custom');
  });

  it('names the first preset in the list when two fit the same days', () => {
    expect(presetOf({ from: '2026-11-01', to: '2026-11-30' }, '2026-11-30')).toBe('last30');
    expect(presetOf({ from: '2026-12-01', to: '2026-12-15' }, '2026-12-15')).toBe('thisMonth');
  });
});

describe('periodDays and periodProblem', () => {
  it('counts the days, both ends included', () => {
    expect(periodDays({ from: '2026-11-30', to: '2026-11-30' })).toBe(1);
    expect(periodDays({ from: '2026-02-01', to: '2026-03-01' })).toBe(29);
  });

  it('takes a period of real days, the first not after the last, not past today', () => {
    const today = '2026-11-30';
    expect(periodProblem({ from: '2026-11-01', to: '2026-11-30' }, today)).toBeNull();
    expect(periodProblem({ from: '2026-02-30', to: '2026-11-30' }, today)).toBe('date');
    expect(periodProblem({ from: '2026-11-01', to: 'tomorrow' }, today)).toBe('date');
    expect(periodProblem({ from: '2026-11-20', to: '2026-11-10' }, today)).toBe('order');
    expect(periodProblem({ from: '2026-11-20', to: '2026-12-01' }, today)).toBe('future');
  });

  it(`refuses a period longer than ${REPORT_DAYS_MAX} days`, () => {
    expect(periodProblem({ from: '2025-11-30', to: '2026-11-30' }, '2026-11-30')).toBeNull();
    expect(periodProblem({ from: '2025-11-28', to: '2026-11-30' }, '2026-11-30')).toBe('long');
  });
});

describe('cairoHour (D4)', () => {
  it('reads the hour in Cairo, winter (UTC+2) and summer (UTC+3)', () => {
    expect(cairoHour(new Date('2026-11-30T22:30:00Z'))).toBe(0);
    expect(cairoHour(new Date('2026-11-30T09:05:00Z'))).toBe(11);
    expect(cairoHour(new Date('2026-07-15T09:05:00Z'))).toBe(12);
  });
});
