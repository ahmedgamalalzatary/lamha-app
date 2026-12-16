import { Injectable } from '@nestjs/common';
import { type AppPlatform, allows, emailKey, type PermissionKey, type Role, type SocialProvider } from '@tawsela/shared';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { addresses } from '../addresses/addresses.schema.js';
import { otpCodes, refreshTokens } from '../auth/auth.schema.js';
import { carts } from '../cart/cart.schema.js';
import { favoriteStores } from '../favorites/favorites.schema.js';
import { notifications, pushTokens } from '../notifications/notifications.schema.js';
import { ratings } from '../support/support.schema.js';
import { adminPermissions, type NewUser, type UserRow, users } from './users.schema.js';

/** Any write that sets the email sets its inbox key too (item 18), so the two never part. */
function keyed<T extends Partial<NewUser>>(values: T): T {
  return 'email' in values ? { ...values, emailKey: values.email ? emailKey(values.email) : null } : values;
}

/** Database access for accounts. "Live" means not deleted (a disabled account is still live). */
@Injectable()
export class UsersRepository {
  constructor(@InjectDb() private readonly db: Db) {}

  async findLiveById(id: number): Promise<UserRow | undefined> {
    const [row] = await this.db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt)));
    return row;
  }

  /** These live accounts, in one query per 1,000 (the live connections recheck, load test F9). */
  async findLiveByIds(ids: number[]): Promise<UserRow[]> {
    const rows: UserRow[] = [];
    for (let i = 0; i < ids.length; i += 1000) {
      rows.push(...(await this.db.select().from(users).where(and(inArray(users.id, ids.slice(i, i + 1000)), isNull(users.deletedAt)))));
    }
    return rows;
  }

  /** The account's app build, platform and now (contract §14); `updated_at` stays as it was. */
  async recordApp(id: number, build: number, platform: AppPlatform): Promise<void> {
    await this.db.update(users).set({ appBuild: build, appPlatform: platform, appSeenAt: new Date(), updatedAt: sql`${users.updatedAt}` }).where(eq(users.id, id));
  }

  /** Oldest first. */
  async listLiveByRole(role: Role): Promise<UserRow[]> {
    return this.db.select().from(users).where(and(eq(users.role, role), isNull(users.deletedAt))).orderBy(asc(users.id));
  }

  /** The partner accounts of these stores, oldest first (contract §2). */
  async listLivePartnersOf(storeIds: number[]): Promise<UserRow[]> {
    if (!storeIds.length) return [];
    return this.db
      .select()
      .from(users)
      .where(and(eq(users.role, 'partner'), inArray(users.storeId, storeIds), isNull(users.deletedAt)))
      .orderBy(asc(users.id));
  }

  async findLiveByPhone(phone: string): Promise<UserRow | undefined> {
    const [row] = await this.db.select().from(users).where(and(eq(users.phone, phone), isNull(users.deletedAt)));
    return row;
  }

  /** The account a Google or Apple account signs in to (L8 #17). */
  async findLiveBySocial(provider: SocialProvider, sub: string): Promise<UserRow | undefined> {
    const column = provider === 'google' ? users.googleSub : users.appleSub;
    const [row] = await this.db.select().from(users).where(and(eq(column, sub), isNull(users.deletedAt)));
    return row;
  }

  /** The live account on this inbox (item 18: any spelling of it); the exact address first, if older accounts share one. */
  async findLiveByEmail(email: string): Promise<UserRow | undefined> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.emailKey, emailKey(email)), isNull(users.deletedAt)))
      .orderBy(desc(sql`${users.email} = ${email}`), asc(users.id))
      .limit(1);
    return row;
  }

  /** Whether any account (deleted ones too, until scrubbed) holds this Google or Apple account. */
  async socialInUse(provider: SocialProvider, sub: string): Promise<boolean> {
    const column = provider === 'google' ? users.googleSub : users.appleSub;
    const [row] = await this.db.select({ id: users.id }).from(users).where(eq(column, sub));
    return !!row;
  }

  async phoneInUse(phone: string): Promise<boolean> {
    const [row] = await this.db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
    return !!row;
  }

  /** Whether another account already has this email's inbox (item 18: any spelling of it). */
  async emailInUse(email: string, exceptId?: number): Promise<boolean> {
    const where = eq(users.emailKey, emailKey(email));
    const [row] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(exceptId === undefined ? where : and(where, sql`${users.id} <> ${exceptId}`))
      .limit(1);
    return !!row;
  }

  async findByInviteCode(code: string): Promise<UserRow | undefined> {
    const [row] = await this.db.select().from(users).where(and(eq(users.inviteCode, code), isNull(users.deletedAt)));
    return row;
  }

  async inviteCodeInUse(code: string): Promise<boolean> {
    const [row] = await this.db.select({ id: users.id }).from(users).where(eq(users.inviteCode, code));
    return !!row;
  }

  async create(values: NewUser): Promise<number> {
    const [res] = await this.db.insert(users).values(keyed(values)).$returningId();
    return res!.id;
  }

  async update(id: number, values: Partial<NewUser>): Promise<void> {
    await this.db.update(users).set(keyed(values)).where(eq(users.id, id));
  }

  /** Saves the changes and moves the session version on in one statement: every token stops working. */
  async endSessions(id: number, values: Partial<NewUser> = {}): Promise<void> {
    await this.db
      .update(users)
      .set({ ...keyed(values), sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(eq(users.id, id));
  }

  /**
   * "حذف الحساب" in one transaction (review F04): the account row is locked (address writes lock it
   * too, so none lands after), its personal data goes, every session ends, and its addresses,
   * favourites and the codes sent to its phone or email go (F13), and its push tokens and inbox
   * (store review S2: the privacy policy says so). An interruption leaves the account as it was, so
   * the customer can try again. False when already gone.
   */
  async deleteAccount(id: number, scrub: Partial<NewUser>): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: users.id, phone: users.phone, email: users.email })
        .from(users)
        .where(and(eq(users.id, id), isNull(users.deletedAt)))
        .for('update');
      if (!row) return false;
      await tx.delete(favoriteStores).where(eq(favoriteStores.userId, id));
      await tx.delete(carts).where(eq(carts.userId, id));
      await tx.delete(otpCodes).where(row.email ? or(eq(otpCodes.phone, row.phone), eq(otpCodes.email, row.email)) : eq(otpCodes.phone, row.phone));
      await tx
        .update(users)
        .set({ ...keyed(scrub), sessionVersion: sql`${users.sessionVersion} + 1` })
        .where(eq(users.id, id));
      await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
      await tx.delete(addresses).where(eq(addresses.userId, id));
      await tx.delete(pushTokens).where(eq(pushTokens.userId, id));
      await tx.delete(notifications).where(eq(notifications.userId, id));
      // S8 b: their published words go; the stars stay in the store's rating, without a name.
      await tx.update(ratings).set({ text: '' }).where(eq(ratings.customerId, id));
      return true;
    });
  }

  /**
   * The forgotten-password reset: only while the account is still at the version the emailed code
   * was checked under, so a ticket works once and never for an account made since.
   */
  async resetPasswordAt(id: number, version: number, passwordHash: string): Promise<boolean> {
    const [res] = await this.db
      .update(users)
      .set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(and(eq(users.id, id), eq(users.sessionVersion, version), isNull(users.deletedAt)));
    return res.affectedRows === 1;
  }

  /**
   * Disables or enables an admin. The enabled admins are locked first, so two admins disabling
   * each other at the same moment cannot leave none: false when this would disable the last one.
   */
  async setAdminDisabled(id: number, disabled: boolean): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const enabled = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), isNull(users.deletedAt), isNull(users.disabledAt)))
        .for('update');
      if (disabled && !enabled.some((a) => a.id !== id)) return false;
      await tx
        .update(users)
        .set(disabled ? { disabledAt: new Date(), sessionVersion: sql`${users.sessionVersion} + 1` } : { disabledAt: null })
        .where(eq(users.id, id));
      return true;
    });
  }

  /** The permission keys stored for an admin account (A1); the owner's are not looked at. */
  async permissionsOf(id: number): Promise<string[]> {
    const rows = await this.db.select({ key: adminPermissions.key }).from(adminPermissions).where(eq(adminPermissions.userId, id));
    return rows.map((r) => r.key);
  }

  /** The permission keys of these accounts, in one query (the live connections recheck). */
  async permissionsOfMany(ids: number[]): Promise<Map<number, string[]>> {
    const out = new Map<number, string[]>(ids.map((id) => [id, []]));
    if (!ids.length) return out;
    const rows = await this.db.select().from(adminPermissions).where(inArray(adminPermissions.userId, ids));
    for (const row of rows) out.get(row.userId)?.push(row.key);
    return out;
  }

  /** Replaces an admin account's keys with these (already normalized). */
  async setPermissions(id: number, keys: PermissionKey[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(adminPermissions).where(eq(adminPermissions.userId, id));
      if (keys.length) await tx.insert(adminPermissions).values(keys.map((key) => ({ userId: id, key })));
    });
  }

  /** The live, enabled admins who may do this (any one of the keys; the owner always): who hears an admin event. */
  async adminIdsAllowed(anyOf: readonly PermissionKey[]): Promise<number[]> {
    const admins = await this.db
      .select({ id: users.id, owner: users.isOwner })
      .from(users)
      .where(and(eq(users.role, 'admin'), isNull(users.disabledAt), isNull(users.deletedAt)));
    const keys = await this.permissionsOfMany(admins.filter((a) => !a.owner).map((a) => a.id));
    return admins.filter((a) => allows({ owner: a.owner, keys: keys.get(a.id) ?? [] }, anyOf)).map((a) => a.id);
  }
}
