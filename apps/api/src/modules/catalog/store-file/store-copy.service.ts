import { HttpStatus, Injectable } from '@nestjs/common';
import { copiedCouponCode, normalizeCode, type StoreCopied, type StoreCopyInput, type StoreSnapshot } from '@tawsela/shared';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../../common/api-exception.js';
import { type Db, InjectDb } from '../../../core/db/db.module.js';
import { AuditService } from '../../audit/audit.service.js';
import { hashPassword } from '../../auth/password.js';
import { coupons } from '../../offers/offers.schema.js';
import { generatePassword } from '../../users/generated-password.js';
import { toStaffAccount } from '../../users/staff-account.js';
import { UsersRepository } from '../../users/users.repository.js';
import { users } from '../../users/users.schema.js';
import { AdminCatalogService } from '../admin-catalog.service.js';
import type { Tx } from '../catalog.repository.js';
import { storeCuisines, stores } from '../catalog.schema.js';
import { StoreFileService } from './store-file.service.js';

/**
 * نسخ الشريك (item 17): a new store from an existing one in one save: every setting, the cuisines,
 * categories (sub-categories kept under their copied parents), products with their photos (the same
 * paths), discounts and choices, and the store's own codes switched off with new codes; then one new
 * partner account on it. The copy starts hidden. Nothing of the source's history comes along:
 * orders, ratings, money, chats, favourites, partner accounts, home placements.
 */
@Injectable()
export class StoreCopyService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly files: StoreFileService,
    private readonly admin: AdminCatalogService,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
  ) {}

  async copy(meId: number, sourceId: number, input: StoreCopyInput): Promise<StoreCopied> {
    const [source] = await this.db.select().from(stores).where(eq(stores.id, sourceId));
    if (!source) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    if (await this.users.phoneInUse(input.partner.phone)) throw new ApiException(HttpStatus.CONFLICT, 'PHONE_TAKEN', 'This phone already has an account');
    const from = await this.files.snapshot(sourceId);
    const cuisineIds = (await this.db.select({ id: storeCuisines.cuisineId }).from(storeCuisines).where(eq(storeCuisines.storeId, sourceId))).map((c) => c.id);
    const password = generatePassword();
    const passwordHash = await hashPassword(password);

    const { storeId, partnerId, copiedCodes } = await this.db.transaction(async (tx) => {
      const { id: _id, ratingSum: _sum, ratingCount: _count, createdAt: _created, updatedAt: _updated, ...settings } = source;
      const [row] = await tx
        .insert(stores)
        .values({ ...settings, name: input.name, active: false, busyMinutes: null })
        .$returningId();
      const storeId = row!.id;
      const store = { ...from.store, name: input.name, active: false, busyMinutes: null };
      const empty: StoreSnapshot = { store, cuisines: [], categories: [], products: [] };
      await this.files.save(tx, storeId, empty, asNew({ ...from, store }), { zoneId: source.zoneId, cuisineIds });
      const [partner] = await tx
        .insert(users)
        .values({ role: 'partner', phone: input.partner.phone, firstName: input.partner.firstName, lastName: input.partner.lastName ?? '', storeId, passwordHash })
        .$returningId();
      return { storeId, partnerId: partner!.id, copiedCodes: await this.copyCodes(tx, sourceId, storeId) };
    });

    await this.audit.record(meId, 'store.copy', { type: 'store', id: storeId, name: input.name }, { from: sourceId, fromName: source.name, coupons: copiedCodes });
    const account = toStaffAccount((await this.users.findLiveById(partnerId))!, meId);
    return { store: await this.admin.getStore(meId, storeId), partner: { account, password }, coupons: copiedCodes };
  }

  /** The store's own codes, switched off, each with a new unique code; their uses and customer lists stay behind. */
  private async copyCodes(tx: Tx, sourceId: number, storeId: number): Promise<number> {
    const rows = await tx.select().from(coupons).where(eq(coupons.storeId, sourceId));
    for (const c of rows) {
      const { id: _id, createdAt: _created, ...rest } = c;
      let code = '';
      for (let tries = 0; ; tries++) {
        code = copiedCouponCode(c.code, Math.random);
        const [taken] = await tx.select({ id: coupons.id }).from(coupons).where(eq(coupons.codeKey, normalizeCode(code)));
        if (!taken) break;
        if (tries === 20) throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'Could not find a free code; try again');
      }
      await tx.insert(coupons).values({ ...rest, code, codeKey: normalizeCode(code), storeId, active: false });
    }
    return rows.length;
  }
}

/** The source's rows as new rows of the copy: keys that are not numbers, references kept. */
function asNew(s: StoreSnapshot): StoreSnapshot {
  const key = (k: string) => `copy-${k}`;
  return {
    ...s,
    categories: s.categories.map((c) => ({ ...c, key: key(c.key!), parent: c.parent === null ? null : key(c.parent) })),
    products: s.products.map((p) => ({ ...p, key: null, category: key(p.category) })),
  };
}
