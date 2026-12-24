import type { JwtService } from '@nestjs/jwt';
import type { AccessPayload } from '../auth.service.js';

/** Most tokens kept; the oldest goes first. */
const MAX = 5000;

/**
 * Access tokens whose signature was already checked, until each one ends: a phone sends the same
 * token on every request, and checking it took more time than reading it back from here. This says
 * only that the token is ours and has not ended: whether its account may still use it is read from
 * the database on every request, by the guard.
 */
export class VerifiedTokens {
  private readonly kept = new Map<string, AccessPayload & { exp: number }>();

  constructor(private readonly jwt: Pick<JwtService, 'verifyAsync'>) {}

  /** What the token says, or undefined for a bad or ended one. */
  async read(token: string): Promise<AccessPayload | undefined> {
    const hit = this.kept.get(token);
    if (hit) {
      if (hit.exp * 1000 > Date.now()) return hit;
      this.kept.delete(token);
      return undefined;
    }
    const payload = await this.jwt.verifyAsync<AccessPayload & { exp?: number }>(token).catch(() => undefined);
    // Without an end time it could never be dropped: checked every time.
    if (payload?.exp !== undefined) {
      this.kept.set(token, { ...payload, exp: payload.exp });
      if (this.kept.size > MAX) this.kept.delete(this.kept.keys().next().value!);
    }
    return payload;
  }
}
