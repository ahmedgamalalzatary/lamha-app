import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { Env } from '../../../../src/core/config/env.js';
import { identityOf, SocialVerifier } from '../../../../src/modules/auth/social-verifier.js';

const verifier = (google: string[], apple: string[]) =>
  new SocialVerifier({ get: (key: string) => (key === 'GOOGLE_CLIENT_IDS' ? google : apple) } as unknown as ConfigService<Env, true>);

describe('SocialVerifier (L8 #17)', () => {
  it('shows a button only for a provider with client ids', () => {
    expect(verifier([], []).enabled()).toEqual({ google: false, apple: false });
    expect(verifier(['x.apps.googleusercontent.com'], []).enabled()).toEqual({ google: true, apple: false });
  });

  it('refuses every token while a provider is off, without asking it', async () => {
    expect(await verifier([], []).verify('google', 'eyJhbGciOiJSUzI1NiJ9.e30.sig')).toBeNull();
    expect(await verifier([], []).verify('apple', 'anything')).toBeNull();
  });

  // Google vouches for a Gmail address, or a Workspace one (hd); any other address it once verified may
  // have changed hands since, so it never links an account by itself.
  it('counts an email as verified only where the provider is the authority for it', () => {
    const google = (email: string, extra: Record<string, unknown> = {}) => identityOf('google', { sub: 'g1', email, email_verified: true, ...extra })?.emailVerified;
    expect(google('Mona@Gmail.com')).toBe(true);
    expect(google('mona@googlemail.com')).toBe(true);
    expect(google('mona@company.com', { hd: 'company.com' })).toBe(true);
    expect(google('mona@company.com')).toBe(false);
    expect(google('mona@gmail.com', { email_verified: false })).toBe(false);
    // Apple sends "true" as a string, and verifies the addresses it hands out.
    expect(identityOf('apple', { sub: 'a1', email: 'x@privaterelay.appleid.com', email_verified: 'true' })?.emailVerified).toBe(true);
    expect(identityOf('google', { email: 'mona@gmail.com' })).toBeNull();
  });
});
