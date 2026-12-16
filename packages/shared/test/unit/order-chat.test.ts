import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES } from '../../src/enums.js';
import { notice } from '../../src/notification.js';
import { PERMISSION_DEPENDENCIES, PERMISSION_KEYS } from '../../src/permissions.js';
import { ORDER_CHAT_QUICK, orderChatOpen, orderChatProblem, quickText } from '../../src/order-chat.js';

describe('orderChatOpen (B3): from the driver\'s accept until the order ends', () => {
  it('is open while his order is being prepared, ready or on its way', () => {
    for (const status of ['preparing', 'ready', 'out_for_delivery'] as const) expect(orderChatOpen({ status, driverId: 7 })).toBe(true);
  });

  it('is closed with no driver, before acceptance and once the order ends', () => {
    expect(orderChatOpen({ status: 'preparing', driverId: null })).toBe(false);
    for (const status of ORDER_STATUSES.filter((s) => !['preparing', 'ready', 'out_for_delivery'].includes(s))) {
      expect(orderChatOpen({ status, driverId: 7 })).toBe(false);
    }
  });
});

describe('orderChatProblem', () => {
  it('takes words, photos or a quick reply', () => {
    expect(orderChatProblem({ text: 'أنا وصلت' })).toBeNull();
    expect(orderChatProblem({ text: '', photos: ['private/a.jpg'] })).toBeNull();
    expect(orderChatProblem({ text: '', quick: 'downstairs' })).toBeNull();
  });

  it('refuses an empty message, a long one, too many photos and an unknown quick reply', () => {
    expect(orderChatProblem({ text: '   ' })).toBe('empty');
    expect(orderChatProblem({ text: 'x'.repeat(1001) })).toBe('long');
    expect(orderChatProblem({ text: '', photos: ['a', 'b', 'c', 'd'] })).toBe('photos');
    expect(orderChatProblem({ text: '', quick: 'nope' as never })).toBe('quick');
  });
});

describe('the quick replies', () => {
  it('are the five from the plan, worded in both languages', () => {
    expect(ORDER_CHAT_QUICK.map((q) => quickText(q, 'ar'))).toEqual(['أنا عند المطعم', 'أنا تحت البيت', 'اتأخرت شوية', 'انزل استلم', 'فين بالظبط؟']);
    for (const q of ORDER_CHAT_QUICK) expect(quickText(q, 'en')).not.toBe('');
  });
});

describe('the admin\'s key and the push', () => {
  it('orders.chat.read needs orders.read', () => {
    expect(PERMISSION_KEYS).toContain('orders.chat.read');
    expect(PERMISSION_DEPENDENCIES['orders.chat.read']).toEqual(['orders.read']);
  });

  it('words the other side\'s push', () => {
    expect(notice('order_chat', 'ar', { from: 'المندوب', code: '506898', text: 'أنا تحت البيت' })).toEqual({
      kind: 'order_chat',
      title: 'رسالة من المندوب',
      body: 'طلب #506898: أنا تحت البيت',
    });
  });
});
