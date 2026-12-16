import { describe, expect, it } from 'vitest';
import { audienceLabel, audienceProblem, CAMPAIGN_LIMITS, campaignPath } from '../../src/campaign-audience.js';

describe('campaign audiences (D1)', () => {
  it('every kind with its fields is accepted', () => {
    expect(audienceProblem({ kind: 'all' })).toBeNull();
    expect(audienceProblem({ kind: 'zone', zoneId: 3 })).toBeNull();
    expect(audienceProblem({ kind: 'picked', userIds: [1, 2] })).toBeNull();
    expect(audienceProblem({ kind: 'ordered_from_store', storeId: 4 })).toBeNull();
    expect(audienceProblem({ kind: 'inactive', days: 30 })).toBeNull();
    expect(audienceProblem({ kind: 'top', by: 'spent', from: '2026-11-01', to: '2026-11-30', limit: 50 })).toBeNull();
  });

  it('picked needs from 1 to the limit of distinct customers', () => {
    expect(audienceProblem({ kind: 'picked', userIds: [] })).toBe('picked');
    expect(audienceProblem({ kind: 'picked', userIds: Array.from({ length: CAMPAIGN_LIMITS.picked + 1 }, (_, i) => i + 1) })).toBe('picked');
    expect(audienceProblem({ kind: 'picked', userIds: [1, 1] })).toBe('picked');
  });

  it('inactive days are whole, from 1 to the limit', () => {
    expect(audienceProblem({ kind: 'inactive', days: 0 })).toBe('days');
    expect(audienceProblem({ kind: 'inactive', days: 1.5 })).toBe('days');
    expect(audienceProblem({ kind: 'inactive', days: CAMPAIGN_LIMITS.days + 1 })).toBe('days');
  });

  it('top needs real days in order and a limit', () => {
    expect(audienceProblem({ kind: 'top', by: 'orders', from: '2026-11-31', to: '2026-12-01', limit: 10 })).toBe('top');
    expect(audienceProblem({ kind: 'top', by: 'orders', from: '2026-12-02', to: '2026-12-01', limit: 10 })).toBe('top');
    expect(audienceProblem({ kind: 'top', by: 'orders', from: '2026-12-01', to: '2026-12-01', limit: 0 })).toBe('top');
    expect(audienceProblem({ kind: 'top', by: 'orders', from: '2026-12-01', to: '2026-12-01', limit: CAMPAIGN_LIMITS.top + 1 })).toBe('top');
  });

  it('a tap opens the store, or the product inside it', () => {
    expect(campaignPath(null, null)).toBeNull();
    expect(campaignPath(7, null)).toBe('/store/7');
    expect(campaignPath(7, 42)).toBe('/store/7?product=42');
  });

  it('the history names who it went to', () => {
    expect(audienceLabel({ kind: 'all' }, {})).toBe('كل العملاء');
    expect(audienceLabel({ kind: 'zone', zoneId: 1 }, { zone: 'الفيوم' })).toBe('منطقة الفيوم');
    expect(audienceLabel({ kind: 'picked', userIds: [1, 2, 3] }, {})).toBe('3 عملاء مختارين');
    expect(audienceLabel({ kind: 'ordered_from_store', storeId: 1 }, { store: 'بيتزا' })).toBe('طلبوا من بيتزا');
    expect(audienceLabel({ kind: 'inactive', days: 30 }, {})).toBe('مطلبوش من 30 يوم');
    expect(audienceLabel({ kind: 'top', by: 'spent', from: '2026-11-01', to: '2026-11-30', limit: 50 }, {})).toBe('أعلى 50 عميل في الصرف (2026-11-01 – 2026-11-30)');
    expect(audienceLabel({ kind: 'top', by: 'orders', from: '2026-11-01', to: '2026-11-30', limit: 5 }, {})).toBe('أعلى 5 عميل في عدد الطلبات (2026-11-01 – 2026-11-30)');
  });
});
