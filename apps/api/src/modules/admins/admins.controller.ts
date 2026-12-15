import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { CreatedAccount, GeneratedPassword, PermissionKey, StaffAccount } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { AdminsService } from './admins.service.js';
import { CreateAdminDto, SetDisabledDto, SetPermissionsDto } from './dto/admins.dto.js';

/** Router for `/v1/admin/admins`: the dashboard's admin accounts (A23) and their permissions (A1). Admins only. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/admins')
export class AdminsController {
  constructor(
    private readonly admins: AdminsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permission('staff.read')
  list(@CurrentUser() me: AuthUser): Promise<StaffAccount[]> {
    return this.admins.list(me.id);
  }

  @Post()
  @Permission('staff.manage')
  async create(@CurrentUser() me: AuthUser, @Body() body: CreateAdminDto): Promise<CreatedAccount> {
    const created = await this.admins.create(me.id, body);
    await this.audit.recordAccount(me.id, 'admin.create', created.account.id, { phone: created.account.phone });
    return created;
  }

  @Post(':id/password')
  @Permission('staff.manage')
  async resetPassword(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<GeneratedPassword> {
    const generated = await this.admins.resetPassword(me.id, id);
    await this.audit.recordAccount(me.id, 'admin.password', id);
    return generated;
  }

  @Patch(':id')
  @Permission('staff.manage')
  async setDisabled(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: SetDisabledDto): Promise<StaffAccount> {
    const account = await this.admins.setDisabled(me.id, id, body.disabled);
    await this.audit.recordAccount(me.id, body.disabled ? 'admin.disable' : 'admin.enable', id);
    return account;
  }

  @Get(':id/permissions')
  @Permission('staff.permissions')
  permissions(@Param('id', ParseIntPipe) id: number): Promise<{ keys: PermissionKey[] }> {
    return this.admins.permissions(id);
  }

  @Put(':id/permissions')
  @Permission('staff.permissions')
  async setPermissions(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: SetPermissionsDto): Promise<{ keys: PermissionKey[] }> {
    const { before, keys } = await this.admins.setPermissions(me.id, id, body.keys);
    await this.audit.recordAccount(me.id, 'admin.permissions', id, { before, after: keys });
    return { keys };
  }
}
