import { httpLogOptions, runtimeReport } from '../../../src/core/logging.js';

/** Load test F12, F13 (2026-12-03). */
describe('request log (load test F12)', () => {
  const { serializers } = httpLogOptions('production');
  const req = {
    id: 7,
    method: 'GET',
    url: '/v1/catalog/home?zoneId=1',
    headers: { authorization: 'Bearer x', cookie: 'c', 'user-agent': 'okhttp', 'x-app-build': '141', 'x-app-platform': 'android', 'x-driver-location': '30,31' },
    raw: { ip: '41.1.2.3' },
  };

  it('keeps only what finds a request: method, address, build and platform, no headers', () => {
    expect(serializers.req(req)).toEqual({ id: 7, method: 'GET', url: '/v1/catalog/home?zoneId=1', ip: '41.1.2.3', build: '141', platform: 'android' });
  });

  it('never keeps the signature of a private photo link (review fix)', () => {
    const logged = serializers.req({ ...req, url: '/v1/files/requests/a1b2.jpg?exp=1796310000&sig=0123456789abcdef' });
    expect(logged.url).toBe('/v1/files/requests/a1b2.jpg?exp=1796310000&sig=[redacted]');
  });

  it('blanks the signature under an encoded name too, which the server still reads as sig', () => {
    const logged = serializers.req({ ...req, url: '/v1/files/requests/a1b2.jpg?exp=1&%73ig=0123456789abcdef&%73%69%67=fedcba' });
    expect(logged.url).toBe('/v1/files/requests/a1b2.jpg?exp=1&%73ig=[redacted]&%73%69%67=[redacted]');
    // A name that is not sig, or a broken one, stays as it came.
    expect(serializers.req({ ...req, url: '/v1/x?signal=1&%E0=2' }).url).toBe('/v1/x?signal=1&%E0=2');
  });

  it('keeps only the status of the answer', () => {
    const res = { statusCode: 200, headers: { 'content-type': 'application/json' } };
    expect(serializers.res(res)).toEqual({ statusCode: 200 });
  });

  it('names the account that sent the request (its number, never the token), once the sign-in check has run', () => {
    // pino-http asks at the start and again when the answer is sent; the account is known by then.
    expect(httpLogOptions('production').customProps({ user: { id: 42 } })).toEqual({ user: 42 });
    expect(httpLogOptions('production').customProps({})).toEqual({});
  });

  it('is silent in tests and info in production', () => {
    expect(httpLogOptions('test').level).toBe('silent');
    expect(httpLogOptions('production').level).toBe('info');
  });
});

describe('runtime report (load test F13)', () => {
  const ms = 1e6;
  it('gives the event loop lag in ms and the memory in MB', () => {
    const report = runtimeReport({ percentile: (p: number) => (p === 50 ? 2 * ms : 40 * ms), max: 90 * ms }, { rss: 160 * 1048576, heapUsed: 80 * 1048576 });
    expect(report).toEqual({ lagP50: 2, lagP99: 40, lagMax: 90, rssMB: 160, heapMB: 80, slow: false });
  });

  it('is slow when 1 in 100 waits went past 200 ms', () => {
    expect(runtimeReport({ percentile: () => 250 * ms, max: 300 * ms }, { rss: 0, heapUsed: 0 }).slow).toBe(true);
  });
});
