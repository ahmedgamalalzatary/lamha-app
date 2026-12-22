import { describe, expect, it } from 'vitest';
import { CHAT, CHAT_PARTIES, CHAT_PARTY_KEYS, chatAutoReplyProblem, chatMessageProblem, chatPartiesFor, chatPartyOf, DRIVER_SUPPORT_QUICK, faqProblem, FAQ_LIMITS, SUPPORT_QUICK } from '../../src/chat.js';
import { isPermissionKey } from '../../src/permissions.js';

describe('the support chat (L12 #15)', () => {
  it('a message needs words or a photo', () => {
    expect(chatMessageProblem({ text: '  ' })).toBe('empty');
    expect(chatMessageProblem({ text: '', photos: [] })).toBe('empty');
    expect(chatMessageProblem({ text: '', photos: ['/uploads/a.jpg'] })).toBeNull();
    expect(chatMessageProblem({ text: 'فين طلبي؟' })).toBeNull();
  });

  it('caps the words and the photos', () => {
    expect(chatMessageProblem({ text: 'ا'.repeat(CHAT.textMax) })).toBeNull();
    expect(chatMessageProblem({ text: 'ا'.repeat(CHAT.textMax + 1) })).toBe('long');
    expect(chatMessageProblem({ text: 'x', photos: Array(CHAT.photosMax + 1).fill('/uploads/a.jpg') })).toBe('photos');
  });

  it("offers the demo's ready messages", () => {
    expect(SUPPORT_QUICK.ar).toEqual(['فين طلبي؟', 'عايز أغير العنوان', 'في مشكلة في الدفع', 'عايز أكلم حد']);
    expect(SUPPORT_QUICK.en).toHaveLength(4);
  });
});

describe('the drivers\' live chat (B1, items 10 and 11)', () => {
  it('a driver writes on the drivers\' side; customers and stores stay on the customers\' side', () => {
    expect(CHAT_PARTIES).toEqual(['customer', 'driver']);
    expect(chatPartyOf('driver')).toBe('driver');
    expect(chatPartyOf('customer')).toBe('customer');
    expect(chatPartyOf('partner')).toBe('customer');
  });

  it('each side has its own keys to read and to answer', () => {
    expect(CHAT_PARTY_KEYS.customer).toEqual({ read: 'chats.customers.read', reply: 'chats.customers.reply' });
    expect(CHAT_PARTY_KEYS.driver).toEqual({ read: 'chats.drivers.read', reply: 'chats.drivers.reply' });
    for (const party of CHAT_PARTIES) for (const key of Object.values(CHAT_PARTY_KEYS[party])) expect(isPermissionKey(key)).toBe(true);
  });

  it('an account sees only the sides its keys open; the owner sees both', () => {
    expect(chatPartiesFor({ owner: true, keys: [] })).toEqual(['customer', 'driver']);
    expect(chatPartiesFor({ owner: false, keys: ['chats.drivers.read'] })).toEqual(['driver']);
    expect(chatPartiesFor({ owner: false, keys: ['chats.customers.read', 'chats.drivers.read'] })).toEqual(['customer', 'driver']);
    expect(chatPartiesFor({ owner: false, keys: ['orders.read'] })).toEqual([]);
  });

  it('offers a driver his own ready messages', () => {
    expect(DRIVER_SUPPORT_QUICK.ar).toEqual(['العميل مش بيرد', 'العنوان مش واضح', 'المورد اتأخر في التجهيز', 'مشكلة في التطبيق', 'عايز أكلم حد']);
    expect(DRIVER_SUPPORT_QUICK.en).toHaveLength(5);
  });
});

describe('أسئلة بتتكرر (L12 #15)', () => {
  it('a question and its answer are both needed, within their limits', () => {
    expect(faqProblem({ question: 'هل في رسوم خدمة؟', answer: 'لأ.' })).toBeNull();
    expect(faqProblem({ question: ' ', answer: 'لأ.' })).toBe('question');
    expect(faqProblem({ question: 'سؤال؟', answer: '' })).toBe('answer');
    expect(faqProblem({ question: 'س'.repeat(FAQ_LIMITS.question + 1), answer: 'لأ.' })).toBe('question');
    expect(faqProblem({ question: 'سؤال؟', answer: 'ج'.repeat(FAQ_LIMITS.answer + 1) })).toBe('answer');
  });

  it('الرد التلقائي: switched on needs a text; off may keep one or none; never longer than a message', () => {
    expect(chatAutoReplyProblem({ enabled: true, text: '  ' })).toBe('empty');
    expect(chatAutoReplyProblem({ enabled: true, text: 'وصلتنا رسالتك' })).toBeNull();
    expect(chatAutoReplyProblem({ enabled: false, text: '' })).toBeNull();
    expect(chatAutoReplyProblem({ enabled: false, text: 'ر'.repeat(CHAT.textMax + 1) })).toBe('long');
  });
});
