import { describe, expect, it } from 'vitest';
import { APPROVAL_MINUTES, approvalExpired, approveBy, minutesLeft, parseRequestPrice, REQUEST_IMAGE_PATTERN, requestComplete } from '../../src/pharmacy.js';

describe('pharmacy requests (contract §8.11)', () => {
  it('needs a photo or some text', () => {
    expect(requestComplete({ image: null, text: '' })).toBe(false);
    expect(requestComplete({ image: null, text: '   ' })).toBe(false);
    expect(requestComplete({ image: null, text: 'علبة بنادول' })).toBe(true);
    expect(requestComplete({ image: '/uploads/requests/a1.jpg', text: '' })).toBe(true);
  });

  it('takes only photos the API stored for requests', () => {
    expect(REQUEST_IMAGE_PATTERN.test('/uploads/requests/0f3c-9a.jpg')).toBe(true);
    expect(REQUEST_IMAGE_PATTERN.test('/uploads/catalog/0f3c.jpg')).toBe(false);
    expect(REQUEST_IMAGE_PATTERN.test('https://evil.example/x.jpg')).toBe(false);
    expect(REQUEST_IMAGE_PATTERN.test('/uploads/requests/../avatars/x.jpg')).toBe(false);
  });

  it('gives the customer 30 minutes from the price to approve it (L7 #19)', () => {
    const priced = new Date('2026-11-28T10:00:00Z');
    expect(APPROVAL_MINUTES).toBe(30);
    expect(approveBy(priced).toISOString()).toBe('2026-11-28T10:30:00.000Z');
    expect(approvalExpired(priced, new Date('2026-11-28T10:29:59Z'))).toBe(false);
    expect(approvalExpired(priced, new Date('2026-11-28T10:30:00Z'))).toBe(true);
    expect(minutesLeft('2026-11-28T10:30:00.000Z', new Date('2026-11-28T10:07:30Z'))).toBe(23);
    expect(minutesLeft('2026-11-28T10:30:00.000Z', new Date('2026-11-28T10:29:50Z'))).toBe(1);
    expect(minutesLeft('2026-11-28T10:30:00.000Z', new Date('2026-11-28T10:31:00Z'))).toBe(0);
  });

  it('reads the price a pharmacy types, in either digits', () => {
    expect(parseRequestPrice('120')).toBe(120);
    expect(parseRequestPrice(' 55.5 ')).toBe(55.5);
    expect(parseRequestPrice('١٢٠٫٧٥')).toBe(120.75);
    expect(parseRequestPrice('12,5')).toBe(12.5);
    expect(parseRequestPrice('')).toBeNull();
    expect(parseRequestPrice('0')).toBeNull();
    expect(parseRequestPrice('1.234')).toBeNull();
    expect(parseRequestPrice('-5')).toBeNull();
    expect(parseRequestPrice('abc')).toBeNull();
    expect(parseRequestPrice('100001')).toBeNull();
  });
});
