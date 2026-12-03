import { validateEnv } from '../../../../src/core/config/env.js';

const valid = {
  DATABASE_URL: 'mysql://root:pw@localhost:3306/tawsela',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('accepts the minimum and defaults the port to 4000', () => {
    expect(validateEnv(valid)).toMatchObject({ PORT: 4000, DATABASE_URL: valid.DATABASE_URL });
  });

  it('keeps catalog answers 30 s by default, none in tests, or the seconds given', () => {
    expect(validateEnv(valid).CATALOG_CACHE_SECONDS).toBe(30);
    expect(validateEnv({ ...valid, NODE_ENV: 'test' }).CATALOG_CACHE_SECONDS).toBe(0);
    expect(validateEnv({ ...valid, NODE_ENV: 'test', CATALOG_CACHE_SECONDS: '5' }).CATALOG_CACHE_SECONDS).toBe(5);
    expect(() => validateEnv({ ...valid, CATALOG_CACHE_SECONDS: '-1' })).toThrow(/CATALOG_CACHE_SECONDS/);
  });

  it('turns PORT into a number', () => {
    expect(validateEnv({ ...valid, PORT: '4001' }).PORT).toBe(4001);
  });

  it('refuses to start without a database URL', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });

  it('refuses a database URL that is not MySQL', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: 'postgres://x@y/z' })).toThrow(/DATABASE_URL/);
  });

  it('refuses a missing or short JWT secret', () => {
    expect(() => validateEnv({ ...valid, JWT_ACCESS_SECRET: undefined })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => validateEnv({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('refuses a port that is not a number', () => {
    expect(() => validateEnv({ ...valid, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('splits CORS_ORIGINS on commas and drops blanks', () => {
    expect(validateEnv({ ...valid, CORS_ORIGINS: 'https://a.test, https://b.test,' }).CORS_ORIGINS).toEqual([
      'https://a.test',
      'https://b.test',
    ]);
    expect(validateEnv(valid).CORS_ORIGINS).toEqual([]);
  });

  it('refuses an unknown NODE_ENV', () => {
    expect(() => validateEnv({ ...valid, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('refuses production without a mail server: sign-up and reset codes would never arrive (review F03)', () => {
    expect(() => validateEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/SMTP_HOST[\s\S]*SMTP_USER[\s\S]*SMTP_PASS/);
    const mail = { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'a@gmail.com', SMTP_PASS: 'app-password' };
    expect(validateEnv({ ...valid, ...mail, NODE_ENV: 'production' }).SMTP_HOST).toBe('smtp.gmail.com');
    expect(validateEnv(valid).SMTP_HOST).toBeUndefined();
  });

  it('reads TRUST_PROXY as the number of proxy hops in front of the API, none by default (review F14)', () => {
    expect(validateEnv(valid).TRUST_PROXY).toBe(0);
    expect(validateEnv({ ...valid, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(() => validateEnv({ ...valid, TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY/);
  });

  it('lists every problem at once', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL[\s\S]*JWT_ACCESS_SECRET/);
  });
});
