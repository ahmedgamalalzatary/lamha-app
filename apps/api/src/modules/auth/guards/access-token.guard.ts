import { type CanActivate, type ExecutionContext, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { APP_PLATFORMS, APP_SEEN_EVERY_MS, APP_VERSION_HEADERS, type AppPlatform, readAppBuild } from '@tawsela/shared';
import type { Request } from 'express';
import type { AuthUser } from '../../../common/decorators/current-user.decorator.js';
import { GUEST_OK, IS_PUBLIC, SIGN_IN_OPTIONAL } from '../../../common/decorators/public.decorator.js';
import { keepVerifiedStore } from '../../../common/guards/verified-store.js';
import { UsersRepository } from '../../users/users.repository.js';
import { type UserRow } from '@tawsela/db';
import { VerifiedTokens } from './verified-tokens.js';

/**
 * Global guard: every route needs a valid access token unless it is @Public(). The account is
 * re-read, so a deleted or disabled account, or one whose password was reset, loses access at once.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  private readonly log = new Logger(AccessTokenGuard.name);
  private readonly tokens: VerifiedTokens;

  constructor(
    private readonly reflector: Reflector,
    jwt: JwtService,
    private readonly users: UsersRepository,
  ) {
    this.tokens = new VerifiedTokens(jwt);
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (this.reflector.getAllAndOverride<boolean>(SIGN_IN_OPTIONAL, [ctx.getHandler(), ctx.getClass()])) {
      req.user = await this.userOf(req);
      return true;
    }
    // A guest (L8 #17) sends no token at all; one that is sent must still be good.
    const guestOk = this.reflector.getAllAndOverride<boolean>(GUEST_OK, [ctx.getHandler(), ctx.getClass()]);
    if (guestOk && !req.headers.authorization) return true;
    const user = await this.userOf(req);
    if (!user) throw new UnauthorizedException();
    req.user = user;
    return true;
  }

  private async userOf(req: Request): Promise<AuthUser | undefined> {
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) return undefined;
    const payload = await this.tokens.read(token);
    if (payload?.typ !== 'access') return undefined;
    const row = await this.users.findLiveById(payload.sub);
    if (!row || row.disabledAt) return undefined;
    if (payload.ver !== row.sessionVersion) return undefined;
    keepVerifiedStore(req, row.storeId);
    await this.noteApp(req, row);
    return row.role === 'admin' ? { id: row.id, role: row.role, owner: row.isOwner } : { id: row.id, role: row.role };
  }

  /**
   * Keeps the account's app build for the app versions report (contract §14): when it changed, or
   * when the same one was last written 6 hours ago or more. A failed write never fails the call.
   */
  private async noteApp(req: Request, row: UserRow): Promise<void> {
    const build = readAppBuild(req.header(APP_VERSION_HEADERS.build));
    const platform = req.header(APP_VERSION_HEADERS.platform) as AppPlatform | undefined;
    if (build === null || !platform || !APP_PLATFORMS.includes(platform)) return;
    const fresh = row.appBuild === build && row.appPlatform === platform && row.appSeenAt !== null && Date.now() - row.appSeenAt.getTime() < APP_SEEN_EVERY_MS;
    if (fresh) return;
    await this.users.recordApp(row.id, build, platform).catch((e: unknown) => this.log.warn(`app build not kept for user ${row.id}: ${String(e)}`));
  }
}
