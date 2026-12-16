import { describe, expect, it } from 'vitest';
import { emailKey, isValidEmail, isValidPassword, maskEmail, normalizeEmail } from '../../src/auth.js';

describe('isValidPassword (8 characters at least: letters, numbers or symbols, §8.1)', () => {
  it.each(['12345678', 'abcdefgh', 'a1!b2@c3', 'كلمةسر12'])('accepts %s', (p) => {
    expect(isValidPassword(p)).toBe(true);
  });

  it.each(['', '1234567', '        ', '12 34 56'])('refuses "%s"', (p) => {
    expect(isValidPassword(p)).toBe(false);
  });
});

describe('isValidEmail', () => {
  it.each(['a@b.co', 'ahmed.z+1@gmail.com'])('accepts %s', (e) => expect(isValidEmail(e)).toBe(true));
  it.each(['', 'ahmed', 'ahmed@', '@gmail.com', 'a b@c.com', 'a@b'])('refuses "%s"', (e) => expect(isValidEmail(e)).toBe(false));
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ahmed@Gmail.COM ')).toBe('ahmed@gmail.com');
  });
});

describe('emailKey (one account per real inbox: Gmail ignores dots and +tags)', () => {
  it.each([
    ['Ahmed.Zatary@Gmail.com', 'ahmedzatary@gmail.com'],
    ['a.h.m.e.d+promo@gmail.com', 'ahmed@gmail.com'],
    ['ahmed+1+2@googlemail.com', 'ahmed@gmail.com'],
    ['  AHMED@GOOGLEMAIL.COM ', 'ahmed@gmail.com'],
    ['ahmed@gmail.com', 'ahmed@gmail.com'],
  ])('Gmail %s → %s', (email, want) => expect(emailKey(email)).toBe(want));

  it.each([
    ['Ahmed.Z+shop@Yahoo.com', 'ahmed.z+shop@yahoo.com'],
    ['a.b@outlook.com', 'a.b@outlook.com'],
    ['a.b@gmail.com.eg', 'a.b@gmail.com.eg'],
  ])('other providers only lower-case: %s → %s', (email, want) => expect(emailKey(email)).toBe(want));
});

describe('maskEmail (where the reset code went, without showing the whole address)', () => {
  it.each([
    ['ahmed@gmail.com', 'a***d@gmail.com'],
    ['ab@x.com', 'a***@x.com'],
    ['a@x.com', 'a***@x.com'],
  ])('%s → %s', (email, want) => {
    expect(maskEmail(email)).toBe(want);
  });
});
