import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { Env } from '../../../../src/core/config/env.js';
import { SocialVerifier } from '../../../../src/modules/auth/social-verifier.js';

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
});
