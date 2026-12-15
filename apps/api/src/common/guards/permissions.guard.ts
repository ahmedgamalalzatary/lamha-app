import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import { allows, type PermissionKey } from '@tawsela/shared';
import { UsersRepository } from '../../modules/users/users.repository.js';
import { ApiException } from '../api-exception.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { PERMISSION_KEY } from '../decorators/permission.decorator.js';

/**
 * A1 (item 19). Runs after RolesGuard, for admins only: the owner passes; anyone else needs one of
 * the route's keys, read fresh on every call, so a change works at once without signing anyone out.
 * An /admin route without @Permission is refused (fail closed); the route catalog test catches it first.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersRepository,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const user = ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (user?.role !== 'admin') return true;
    const anyOf = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(PERMISSION_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!anyOf) {
      const path = String(Reflect.getMetadata(PATH_METADATA, ctx.getClass()) ?? '');
      if (path.startsWith('admin')) throw noPermission();
      return true;
    }
    if (user.owner || anyOf.length === 0) return true;
    if (allows({ owner: false, keys: await this.users.permissionsOf(user.id) }, anyOf)) return true;
    throw noPermission();
  }
}

const noPermission = () => new ApiException(HttpStatus.FORBIDDEN, 'NO_PERMISSION', 'This account has no permission for this');
