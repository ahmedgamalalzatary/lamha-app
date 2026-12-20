import type { UsersRepository } from '../../modules/users/users.repository.js';

/**
 * The store of the account AccessTokenGuard just read, kept for this one request only (capacity
 * review #2), so the partner guards need not read the account again. Keyed by the request object
 * itself, so nothing a client sends can set it, and it goes with the request.
 */
const verified = new WeakMap<object, number | null>();

/** AccessTokenGuard: the live account it read has this store (null: none). */
export const keepVerifiedStore = (req: object, storeId: number | null): void => void verified.set(req, storeId);

/** The partner's store for this request: the one the sign-in check read, or the account read now. */
export async function partnerStoreId(req: object, userId: number, users: UsersRepository): Promise<number | null> {
  if (verified.has(req)) return verified.get(req)!;
  return (await users.findLiveById(userId))?.storeId ?? null;
}
