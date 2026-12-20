import { HttpStatus, Injectable } from '@nestjs/common';
import { type AdminPopup, type AppPopup, POPUP_PROBLEM_TEXT, type PopupInput, popupLive, popupProblem } from '@tawsela/shared';
import { popups, type PopupRow, products, stores } from '@tawsela/db';
import { desc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';

const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);

/** Keeps only what the tap uses: a store pop-up keeps no product or link, and so on. */
function tidy(p: PopupInput): PopupInput {
  return {
    ...p,
    title: p.title.trim(),
    storeId: p.target === 'store' ? p.storeId : null,
    productId: p.target === 'product' ? p.productId : null,
    url: p.target === 'link' ? (p.url?.trim() ?? null) : null,
    startsOn: p.startsOn || null,
    endsOn: p.endsOn || null,
    dailyFrom: p.dailyFrom || null,
    dailyTo: p.dailyTo || null,
    zoneIds: [...new Set(p.zoneIds)],
  };
}

const inputOf = (r: PopupRow): PopupInput => ({
  title: r.title,
  image: r.image,
  target: r.target,
  storeId: r.storeId,
  productId: r.productId,
  url: r.url,
  frequency: r.frequency,
  active: r.active,
  startsOn: r.startsOn,
  endsOn: r.endsOn,
  dailyFrom: r.dailyFrom,
  dailyTo: r.dailyTo,
  zoneIds: r.zoneIds,
});

/** الإعلانات المنبثقة [Owner, 2026-12-20]: the admin's pop-ups, and the ones a customer sees now. */
@Injectable()
export class PopupsService {
  constructor(@InjectDb() private readonly db: Db) {}

  private rows() {
    return this.db
      .select({ popup: popups, storeName: stores.name, productName: products.name, productStoreId: products.storeId })
      .from(popups)
      .leftJoin(stores, eq(stores.id, popups.storeId))
      .leftJoin(products, eq(products.id, popups.productId));
  }

  async list(): Promise<AdminPopup[]> {
    const rows = await this.rows().orderBy(desc(popups.id));
    return rows.map((r) => ({ id: r.popup.id, ...inputOf(r.popup), storeName: r.storeName, productName: r.productName, createdAt: r.popup.createdAt.toISOString() }));
  }

  async get(id: number): Promise<AdminPopup> {
    const found = (await this.list()).find((p) => p.id === id);
    if (!found) throw notFound('pop-up');
    return found;
  }

  async create(input: PopupInput): Promise<AdminPopup> {
    const values = await this.checked(input);
    const [res] = await this.db.insert(popups).values(values);
    return this.get(res.insertId);
  }

  async update(id: number, change: Partial<PopupInput>): Promise<AdminPopup> {
    const { id: _id, storeName: _store, productName: _product, createdAt: _created, ...before } = await this.get(id);
    const values = await this.checked({ ...before, ...change });
    await this.db.update(popups).set(values).where(eq(popups.id, id));
    return this.get(id);
  }

  async remove(id: number): Promise<AdminPopup> {
    const gone = await this.get(id);
    await this.db.delete(popups).where(eq(popups.id, id));
    return gone;
  }

  /** The pop-ups running now for a customer in `zoneId`, newest first; a hidden store or product hides its own. */
  async live(zoneId: number | undefined, now = new Date()): Promise<AppPopup[]> {
    const rows = await this.db
      .select({ popup: popups, storeActive: stores.active, productActive: products.active, productStoreId: products.storeId })
      .from(popups)
      .leftJoin(stores, eq(stores.id, popups.storeId))
      .leftJoin(products, eq(products.id, popups.productId))
      .where(eq(popups.active, true))
      .orderBy(desc(popups.id));
    return rows
      .filter((r) => popupLive(r.popup, now, zoneId))
      .filter((r) => (r.popup.target === 'store' ? r.storeActive === true : r.popup.target === 'product' ? r.productActive === true : true))
      .map(({ popup: p, productStoreId }) => ({
        id: p.id,
        image: p.image,
        target: p.target,
        storeId: p.target === 'product' ? productStoreId : p.storeId,
        productId: p.productId,
        url: p.url,
        frequency: p.frequency,
      }));
  }

  /** 400 POPUP_INVALID for a wrong form, 400 POPUP_TARGET for a store or product that is not there. */
  private async checked(input: PopupInput): Promise<PopupInput> {
    const p = tidy(input);
    const problem = popupProblem(p);
    if (problem) throw new ApiException(HttpStatus.BAD_REQUEST, 'POPUP_INVALID', POPUP_PROBLEM_TEXT[problem]);
    if (p.storeId !== null && !(await this.db.select({ id: stores.id }).from(stores).where(eq(stores.id, p.storeId))).length) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'POPUP_TARGET', 'No store has this id');
    }
    if (p.productId !== null && !(await this.db.select({ id: products.id }).from(products).where(eq(products.id, p.productId))).length) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'POPUP_TARGET', 'No product has this id');
    }
    return p;
  }
}
