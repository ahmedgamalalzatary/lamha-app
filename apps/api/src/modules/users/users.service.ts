import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { type Me, normalizePermissions, PERMISSION_KEYS } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { verifyPassword } from '../auth/password.js';
import { SessionsRepository } from '../auth/sessions.repository.js';
import { UploadsService } from '../uploads/uploads.service.js';
import type { UpdateMeDto } from './dto/me.dto.js';
import { newInviteCode } from './invite-code.js';
import { UsersRepository } from './users.repository.js';
import { type UserRow } from '@tawsela/db';

/** What the apps see of an account: never the password hash or internal dates. */
export function toMe(row: UserRow): Me {
  return {
    id: row.id,
    role: row.role,
    phone: row.phone,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    gender: row.gender,
    region: row.region,
    locale: row.locale,
    avatar: row.avatar,
    inviteCode: row.inviteCode,
    notificationsEnabled: row.notificationsEnabled,
    notificationSound: row.notificationSound,
    offersEnabled: row.offersOptIn,
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly uploads: UploadsService,
    private readonly sessions: SessionsRepository,
  ) {}

  /** An admin's also says whether it is the owner and what it may do (A1), so the dashboard hides the rest. */
  async getMe(id: number): Promise<Me> {
    const row = await this.users.findLiveById(id);
    if (!row) throw new UnauthorizedException();
    if (row.role !== 'admin') return toMe(row);
    const permissions = normalizePermissions(row.isOwner ? PERMISSION_KEYS : await this.users.permissionsOf(id));
    return { ...toMe(row), isOwner: row.isOwner, permissions };
  }

  /** The profile screen (contract §8.14): gender and language. Name and region stay locked; phone and email change with a code. */
  async updateMe(id: number, body: UpdateMeDto): Promise<Me> {
    const { offersEnabled, ...rest } = body;
    await this.users.update(id, { ...rest, ...(offersEnabled === undefined ? {} : { offersOptIn: offersEnabled }) });
    return this.getMe(id);
  }

  /** The profile photo ("اختر صورة"): the path of the saved image. The old photo's file goes (review F13). */
  async setAvatar(id: number, avatar: string): Promise<Me> {
    const before = await this.users.findLiveById(id);
    await this.users.update(id, { avatar });
    if (before?.avatar && before.avatar !== avatar) await this.uploads.remove(before.avatar);
    return this.getMe(id);
  }

  /**
   * "حذف الحساب" (customers only). The row stays for the orders that point at it, but the phone,
   * email, name and password go, so the number can sign up again. Every session ends.
   */
  async deleteMe(id: number, password: string): Promise<void> {
    const row = await this.users.findLiveById(id);
    if (!row) throw new UnauthorizedException();
    if (!(await verifyPassword(row.passwordHash, password))) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'WRONG_PASSWORD', 'Wrong password');
    }
    if (!(await this.erase(row))) throw new UnauthorizedException();
  }

  /**
   * An admin deletes a delivery man's or a partner's account (store review S8 b; they are made by the
   * company, so they ask it to). The same as a customer's own deletion; 404 for another role or one
   * already gone. A driver's running shift ends with it.
   */
  async deleteStaff(id: number, role: 'driver' | 'partner'): Promise<void> {
    const row = await this.users.findLiveById(id);
    if (!row || row.role !== role) throw new ApiException(HttpStatus.NOT_FOUND, 'ACCOUNT_NOT_FOUND', `No ${role} has this id`);
    if (!(await this.erase(row))) throw new ApiException(HttpStatus.NOT_FOUND, 'ACCOUNT_NOT_FOUND', `No ${role} has this id`);
  }

  /**
   * An admin bans a customer or lets them back in (owner, 2026-12-31). A banned one is signed out of every
   * phone at once and cannot sign in; the wallet, points and orders stay, and an order on its way goes on.
   */
  async setCustomerDisabled(id: number, disabled: boolean): Promise<void> {
    const row = await this.users.findLiveById(id);
    if (!row || row.role !== 'customer') throw new ApiException(HttpStatus.NOT_FOUND, 'ACCOUNT_NOT_FOUND', 'No customer has this id');
    if (!disabled) return this.users.update(id, { disabledAt: null });
    await this.users.endSessions(id, { disabledAt: row.disabledAt ?? new Date() });
    await this.sessions.revokeAllForUser(id);
  }

  /** Erases an account's personal data (UsersRepository.deleteAccount); false when already gone. */
  private async erase(row: UserRow): Promise<boolean> {
    const id = row.id;
    const deleted = await this.users.deleteAccount(id, {
      phone: `deleted-${id}`,
      email: null,
      // The Google or Apple account may sign up again (L8 #17).
      googleSub: null,
      appleSub: null,
      firstName: '',
      lastName: '',
      passwordHash: '',
      gender: null,
      avatar: null,
      inviteCode: null,
      deletedAt: new Date(),
    });
    if (deleted) await this.uploads.remove(row.avatar);
    return deleted;
  }

  /** A fresh invite code no one has yet. */
  async uniqueInviteCode(): Promise<string> {
    for (;;) {
      const code = newInviteCode();
      if (!(await this.users.inviteCodeInUse(code))) return code;
    }
  }
}
