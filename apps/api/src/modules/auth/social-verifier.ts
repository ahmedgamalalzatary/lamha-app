import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthProviders, SocialProvider } from '@tawsela/shared';
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from 'jose';
import type { Env } from '../../core/config/env.js';

/** Who the provider says signed in. */
export interface SocialIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
}

const ISSUERS: Record<SocialProvider, string[]> = {
  google: ['https://accounts.google.com', 'accounts.google.com'],
  apple: ['https://appleid.apple.com'],
};

const KEYS: Record<SocialProvider, ReturnType<typeof createRemoteJWKSet>> = {
  google: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  apple: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
};

/**
 * Checks a Google or Apple ID token (L8 #17): signed by the provider's published keys, issued by it, for
 * one of our client ids, not expired. A provider with no client ids is off: its button is hidden and
 * every token is refused. The tests replace this class with a fake (no network).
 */
@Injectable()
export class SocialVerifier {
  private readonly audiences: Record<SocialProvider, string[]>;

  constructor(config: ConfigService<Env, true>) {
    this.audiences = { google: config.get('GOOGLE_CLIENT_IDS', { infer: true }), apple: config.get('APPLE_CLIENT_IDS', { infer: true }) };
  }

  enabled(): AuthProviders {
    return { google: this.audiences.google.length > 0, apple: this.audiences.apple.length > 0 };
  }

  async verify(provider: SocialProvider, token: string): Promise<SocialIdentity | null> {
    const audience = this.audiences[provider];
    if (!audience.length) return null;
    const verified = await jwtVerify(token, KEYS[provider], { issuer: ISSUERS[provider], audience }).catch(() => null);
    if (!verified) return null;
    return identityOf(verified.payload);
  }
}

function identityOf(claims: JWTPayload & Record<string, unknown>): SocialIdentity | null {
  if (typeof claims.sub !== 'string' || !claims.sub) return null;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const email = text(claims.email).toLowerCase() || null;
  // Apple sends "true" as a string.
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  return { sub: claims.sub, email, emailVerified, firstName: text(claims.given_name), lastName: text(claims.family_name) };
}
