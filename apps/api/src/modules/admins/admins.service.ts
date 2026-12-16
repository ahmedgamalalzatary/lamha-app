import { HttpStatus, Injectable } from '@nestjs/common';
import { type CreatedAccount, type GeneratedPassword, normalizePermissions, PERMISSION_KEYS, type PermissionKey, type StaffAccount } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { hashPassword } from '../auth/password.js';
import { SessionsRepository } from '../auth/sessions.repository.js';
import { generatePassword } from '../users/generated-password.js';
import { UsersRepository } from '../users/users.repository.js';
import type { UserRow } from '../users/users.schema.js';
import { toStaffAccount } from '../users/staff-account.js';
import type { CreateAdminDto } from './dto/admins.dto.js';

const ownerAccount = () => new ApiException(HttpStatus.FORBIDDEN, 'OWNER_ACCOUNT', 'Nobody changes the owner account from the dashboard');

/**
 * الإعدادات › حسابات الإدارة (contract §1.1 A23). Like partner and driver accounts (§2), an admin
 * account is made by another admin with a generated password shown once. An admin cannot reset or
 * disable their own account here, so the team is never left without a working admin. The owner
 * account (A1) is changed by nobody from here: no reset, no disable, no permissions.
 */
@Injectable()
export class AdminsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
  ) {}

  async list(meId: number): Promise<StaffAccount[]> {
    return (await this.users.listLiveByRole('admin')).map((row) => toStaffAccount(row, meId));
  }

  async create(meId: number, body: CreateAdminDto): Promise<CreatedAccount> {
    if (await this.users.phoneInUse(body.phone)) {
      throw new ApiException(HttpStatus.CONFLICT, 'PHONE_TAKEN', 'This phone already has an account');
    }
    const password = generatePassword();
    const id = await this.users.create({
      role: 'admin',
      phone: body.phone,
      firstName: body.firstName,
      lastName: body.lastName ?? '',
      passwordHash: await hashPassword(password),
    });
    return { account: toStaffAccount((await this.users.findLiveById(id))!, meId), password };
  }

  /** A new generated password; the old one and every session of the account stop working. */
  async resetPassword(me: AuthUser, id: number): Promise<GeneratedPassword> {
    await this.other(me, id);
    const password = generatePassword();
    await this.users.endSessions(id, { passwordHash: await hashPassword(password) });
    await this.sessions.revokeAllForUser(id);
    return { password };
  }

  /**
   * A disabled account is signed out at once (the access-token guard re-reads the account). The
   * last enabled admin cannot be disabled, even by two admins disabling each other at once.
   */
  async setDisabled(me: AuthUser, id: number, disabled: boolean): Promise<StaffAccount> {
    await this.other(me, id);
    if (!(await this.users.setAdminDisabled(id, disabled))) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'LAST_ADMIN', 'At least one admin must stay enabled');
    }
    if (disabled) await this.sessions.revokeAllForUser(id);
    return toStaffAccount((await this.users.findLiveById(id))!, me.id);
  }

  /** A1: the keys of an admin account (every key for the owner), with any the catalog dropped left out. */
  async permissions(id: number): Promise<{ keys: PermissionKey[] }> {
    const row = await this.admin(id);
    return { keys: row.isOwner ? normalizePermissions(PERMISSION_KEYS) : normalizePermissions(await this.users.permissionsOf(id)) };
  }

  /**
   * A1: replaces a staff account's keys, with what they need. Not the owner's; and nobody takes away
   * their own staff.permissions (only another holder can), so the page is never left with no one.
   * Takes effect on the account's next call; nobody is signed out. Returns before and after, for the audit.
   */
  async setPermissions(meId: number, id: number, keys: string[]): Promise<{ before: PermissionKey[]; keys: PermissionKey[] }> {
    const row = await this.admin(id);
    if (row.isOwner) throw ownerAccount();
    const next = normalizePermissions(keys);
    if (id === meId && !next.includes('staff.permissions')) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'OWN_ACCOUNT', 'Another admin must take away your own permissions page');
    }
    const before = normalizePermissions(await this.users.permissionsOf(id));
    await this.users.setPermissions(id, next);
    return { before, keys: next };
  }

  /**
   * Another admin's account, which this one may reset or disable: not its own, not the owner's, and
   * (A1) not one holding a key it lacks, or a new password would hand it that key.
   */
  private async other(me: AuthUser, id: number): Promise<UserRow> {
    if (id === me.id) throw new ApiException(HttpStatus.BAD_REQUEST, 'OWN_ACCOUNT', 'Another admin must change your own account');
    const row = await this.admin(id);
    if (row.isOwner) throw ownerAccount();
    if (!me.owner) {
      const mine = new Set(await this.users.permissionsOf(me.id));
      if ((await this.users.permissionsOf(id)).some((key) => !mine.has(key))) {
        throw new ApiException(HttpStatus.FORBIDDEN, 'NO_PERMISSION', 'This account has permissions you do not have');
      }
    }
    return row;
  }

  private async admin(id: number): Promise<UserRow> {
    const row = await this.users.findLiveById(id);
    if (row?.role !== 'admin') throw new ApiException(HttpStatus.NOT_FOUND, 'ACCOUNT_NOT_FOUND', 'No admin has this id');
    return row;
  }
}
