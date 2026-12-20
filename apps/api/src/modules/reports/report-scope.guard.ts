import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ApiException } from '../../common/api-exception.js';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { partnerStoreId } from '../../common/guards/verified-store.js';
import { CatalogRepository } from '../catalog/catalog.repository.js';
import { UsersRepository } from '../users/users.repository.js';

type ReportRequest = { user?: AuthUser; query: Record<string, unknown>; reportStoreId?: number | null };

/**
 * D0: who sees a report. The admin sees every store, or one with `?storeId=`. A partner sees only
 * its own store, taken from its account (as PartnerStoreGuard does), never from the request.
 */
@Injectable()
export class ReportScopeGuard implements CanActivate {
  constructor(
    private readonly users: UsersRepository,
    private readonly catalog: CatalogRepository,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<ReportRequest>();
    if (req.user?.role === 'admin') {
      req.reportStoreId = await this.adminStore(req.query.storeId);
      return true;
    }
    if (req.user?.role !== 'partner') throw new ForbiddenException('Your account cannot do this');
    const storeId = await partnerStoreId(req, req.user.id, this.users);
    const store = storeId ? await this.catalog.findStore(storeId) : undefined;
    if (!store) throw new ApiException(HttpStatus.FORBIDDEN, 'NO_STORE', 'This partner account has no store');
    req.reportStoreId = store.id;
    return true;
  }

  private async adminStore(raw: unknown): Promise<number | null> {
    if (raw === undefined || raw === '') return null;
    const id = Number(raw);
    const store = Number.isSafeInteger(id) && id > 0 ? await this.catalog.findStore(id) : undefined;
    if (!store) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    return store.id;
  }
}

/** Put on every report route: the admin and partners, with the store the report covers. */
export const ReportArea = () => applyDecorators(Roles('admin', 'partner'), UseGuards(ReportScopeGuard));

/** The store a report covers, set by ReportScopeGuard: null for all of them (the admin only). */
export const ReportStore = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): number | null => ctx.switchToHttp().getRequest<{ reportStoreId: number | null }>().reportStoreId,
);
