import { describe, expect, it } from 'vitest';
import { APPROVAL_MINUTES, approvalExpired, approveBy, minutesLeft, parseRequestPrice, prescriptionPhotoMissing, requestComplete } from '../../src/pharmacy.js';
import { fileLinkExpiry, isRequestImage, REQUEST_IMAGE_PATTERN } from '../../src/private-files.js';

describe('pharmacy requests (contract §8.11)', () => {
  it('a product photo request needs a photo or some text', () => {
    expect(requestComplete({ kind: 'product', image: null, text: '' })).toBe(false);
    expect(requestComplete({ kind: 'product', image: null, text: '   ' })).toBe(false);
    expect(requestComplete({ kind: 'product', image: null, text: 'علبة بنادول' })).toBe(true);
    expect(requestComplete({ kind: 'product', image: '/uploads/requests/a1.jpg', text: '' })).toBe(true);
  });

  it('a prescription needs its photo; words alone are not a prescription (store review S8 f)', () => {
    expect(requestComplete({ kind: 'prescription', image: null, text: 'أوجمنتين 1 جم' })).toBe(false);
    expect(requestComplete({ kind: 'prescription', image: '/uploads/requests/a1.jpg', text: '' })).toBe(true);
    expect(prescriptionPhotoMissing({ kind: 'prescription', image: null })).toBe(true);
    expect(prescriptionPhotoMissing({ kind: 'product', image: null })).toBe(false);
  });

  it('takes only photos the API stored for requests', () => {
    expect(REQUEST_IMAGE_PATTERN.test('/uploads/requests/0f3c-9a.jpg')).toBe(true);
    expect(REQUEST_IMAGE_PATTERN.test('/uploads/catalog/0f3c.jpg')).toBe(false);
    expect(REQUEST_IMAGE_PATTERN.test('https://evil.example/x.jpg')).toBe(false);
    expect(REQUEST_IMAGE_PATTERN.test('/uploads/requests/../avatars/x.jpg')).toBe(false);
  });

  it('takes a private photo back as its stored path or the signed link it was shown as (S8 a)', () => {
    const sig = 'a'.repeat(64);
    expect(isRequestImage('/uploads/requests/0f3c-9a.jpg')).toBe(true);
    expect(isRequestImage(`/v1/files/requests/0f3c-9a.jpg?exp=1796230800&sig=${sig}`)).toBe(true);
    expect(isRequestImage(`/v1/files/requests/../x.jpg?exp=1&sig=${sig}`)).toBe(false);
    expect(isRequestImage('/v1/files/requests/0f3c.jpg?exp=1&sig=short')).toBe(false);
    expect(isRequestImage('/uploads/catalog/0f3c.jpg')).toBe(false);
  });

  it('a signed link lasts until the end of the hour after next', () => {
    // 10:20 UTC: an hour from now is 11:20, so it lasts until 12:00.
    expect(fileLinkExpiry(new Date('2026-12-02T10:20:00Z'))).toBe(Date.parse('2026-12-02T12:00:00Z') / 1000);
    expect(fileLinkExpiry(new Date('2026-12-02T10:00:00Z'))).toBe(Date.parse('2026-12-02T11:00:00Z') / 1000);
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
