import { describe, expect, it } from 'vitest';
import { deliveryText, sinceText, spanText } from '@/features/orders/order-text';

describe('the orders table texts', () => {
  it('a length of time in its two largest parts', () => {
    expect(spanText(5)).toBe('5 د');
    expect(spanText(60)).toBe('1 س');
    expect(spanText(182)).toBe('3 س - 2 د');
    expect(spanText(1440)).toBe('1 ي');
    expect(spanText(2 * 1440 + 3 * 60 + 9)).toBe('2 ي - 3 س');
    expect(spanText(-4)).toBe('0 د');
  });

  it('منذ: the largest part only, and الآن within the first minute', () => {
    const now = new Date('2026-12-18T20:00:00Z').getTime();
    expect(sinceText('2026-12-18T19:59:30Z', now)).toBe('الآن');
    expect(sinceText('2026-12-18T19:18:00Z', now)).toBe('منذ 42 د');
    expect(sinceText('2026-12-18T16:58:00Z', now)).toBe('منذ 3 س');
    expect(sinceText('2026-12-16T10:00:00Z', now)).toBe('منذ 2 ي');
  });

  it('who brings the order', () => {
    expect(deliveryText({ mode: 'delivery', deliveredBy: 'platform' })).toBe('التطبيق');
    expect(deliveryText({ mode: 'delivery', deliveredBy: 'store' })).toBe('المتجر');
    expect(deliveryText({ mode: 'pickup', deliveredBy: 'store' })).toBe('استلام');
  });
});
