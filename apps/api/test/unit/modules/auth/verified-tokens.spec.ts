import { JwtService } from '@nestjs/jwt';
import type { AccessPayload } from '../../../../src/modules/auth/auth.service.js';
import { VerifiedTokens } from '../../../../src/modules/auth/guards/verified-tokens.js';

describe('VerifiedTokens', () => {
  const jwt = new JwtService({ secret: 'unit-test-secret' });
  const payload = { sub: 7, typ: 'access', ver: 1 } as unknown as AccessPayload;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('checks a token\'s signature once', async () => {
    const verify = vi.spyOn(jwt, 'verifyAsync');
    const tokens = new VerifiedTokens(jwt);
    const token = await jwt.signAsync({ ...payload }, { expiresIn: 900 });
    expect(await tokens.read(token)).toMatchObject(payload);
    expect(await tokens.read(token)).toMatchObject(payload);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('refuses a kept token from the second it ends', async () => {
    const tokens = new VerifiedTokens(jwt);
    const token = await jwt.signAsync({ ...payload }, { expiresIn: 900 });
    await tokens.read(token);
    vi.advanceTimersByTime(899_000);
    expect(await tokens.read(token)).toMatchObject(payload);
    vi.advanceTimersByTime(1_000);
    expect(await tokens.read(token)).toBeUndefined();
    expect(await tokens.read(token)).toBeUndefined();
  });

  it('refuses a changed token, and one signed with another secret, also after the good one was kept', async () => {
    const tokens = new VerifiedTokens(jwt);
    const token = await jwt.signAsync({ ...payload }, { expiresIn: 900 });
    await tokens.read(token);
    const [head, , sign] = token.split('.');
    const other = Buffer.from(JSON.stringify({ ...payload, sub: 8, exp: 9_999_999_999 })).toString('base64url');
    expect(await tokens.read(`${head}.${other}.${sign}`)).toBeUndefined();
    expect(await tokens.read(await new JwtService({ secret: 'another' }).signAsync({ ...payload }, { expiresIn: 900 }))).toBeUndefined();
  });

  it('checks a token with no end time every time', async () => {
    const verify = vi.spyOn(jwt, 'verifyAsync');
    const tokens = new VerifiedTokens(jwt);
    const token = await jwt.signAsync({ ...payload });
    await tokens.read(token);
    await tokens.read(token);
    expect(verify).toHaveBeenCalledTimes(2);
  });
});
