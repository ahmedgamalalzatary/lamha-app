// Private photos (store review S8 a): prescriptions, complaint photos and support-chat photos. They are
// saved under /uploads/requests/, which nobody may open directly. The API hands each one out only to
// people allowed to see it (the customer, that order's pharmacy, admins), as a signed link that works
// for an hour or two: FILE_LINK_PREFIX + name + "?exp=<unix seconds>&sig=<hex>".

/** Where a private photo is stored, as POST /v1/me/uploads gives it back. */
export const REQUEST_IMAGE_PATTERN = /^\/uploads\/requests\/[\w-]+\.jpg$/;

/** The API route that serves a private photo to whoever holds a signed link. */
export const FILE_LINK_PREFIX = '/v1/files/requests/';

/** A signed link to a private photo, as the API sends it out. */
export const SIGNED_FILE_PATTERN = /^\/v1\/files\/requests\/([\w-]+\.jpg)\?exp=(\d{1,12})&sig=([0-9a-f]{64})$/;

/** A private photo given back to the API: its stored path, or the signed link it was shown as. */
export const isRequestImage = (value: string): boolean => REQUEST_IMAGE_PATTERN.test(value) || SIGNED_FILE_PATTERN.test(value);

/** A signed link lasts until the end of the next hour, so the same link holds for an hour or two. */
export const FILE_LINK_HOURS = 1;

/** When a link made at `now` expires (unix seconds): the next whole hour after an hour from now. */
export function fileLinkExpiry(now: Date): number {
  const hour = 3600;
  return Math.ceil((Math.floor(now.getTime() / 1000) + FILE_LINK_HOURS * hour) / hour) * hour;
}
