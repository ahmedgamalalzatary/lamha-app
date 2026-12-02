import { createHmac, timingSafeEqual } from 'node:crypto';
import { FILE_LINK_PREFIX, fileLinkExpiry, REQUEST_IMAGE_PATTERN, SIGNED_FILE_PATTERN } from '@tawsela/shared';

/**
 * Signed links to private photos (store review S8 a): prescriptions, complaint and support-chat photos.
 * The API signs a stored path only in answers to people allowed to see it, and GET /v1/files/requests
 * serves the file to whoever holds a valid link. The key is derived from the access-token secret and
 * set once at start (UploadsModule), so the plain mapping functions can sign without being injected.
 */
let key: Buffer | null = null;

export function setFileKey(secret: string): void {
  key = createHmac('sha256', secret).update('tawsela private files').digest();
}

const signatureOf = (name: string, exp: number): string => {
  if (!key) throw new Error('The private-files key is not set');
  return createHmac('sha256', key).update(`${name}.${exp}`).digest('hex');
};

/** `b` must be 64 hex characters first: one as long in letters but not in bytes would make timingSafeEqual throw. */
const sameSignature = (a: string, b: string) => /^[0-9a-f]{64}$/.test(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A stored private photo as a signed link; anything else (a catalog image, null) is returned as it is. */
export function signedFile<T extends string | null>(stored: T, now = new Date()): T {
  const match = stored?.match(REQUEST_IMAGE_PATTERN) ? stored.slice('/uploads/requests/'.length) : null;
  if (!match) return stored;
  const exp = fileLinkExpiry(now);
  return `${FILE_LINK_PREFIX}${match}?exp=${exp}&sig=${signatureOf(match, exp)}` as T;
}

export const signedFiles = (stored: string[], now = new Date()): string[] => stored.map((s) => signedFile(s, now));

/** Whether a link's signature is the API's own, and (unless `anyTime`) it has not expired. */
export function linkValid(name: string, exp: number, sig: string, now = new Date(), anyTime = false): boolean {
  if (!/^[\w-]+\.jpg$/.test(name) || !Number.isSafeInteger(exp)) return false;
  if (!anyTime && exp * 1000 <= now.getTime()) return false;
  return sameSignature(signatureOf(name, exp), sig);
}

/**
 * A private photo given back to the API (a request sent again to another pharmacy): its stored path,
 * or the signed link it was shown as, which proves the sender was allowed to see it; an expired link
 * still counts. Null for anything else, a forged link included.
 */
export function storedPathOf(value: string): string | null {
  return storedPath(value);
}

/**
 * For a DTO's @Transform: a signed link becomes its stored path before validation; anything else is
 * left as it is, so a forged link fails REQUEST_IMAGE_PATTERN.
 */
export const toStoredPath = ({ value }: { value: unknown }): unknown => {
  const one = (v: unknown) => (typeof v === 'string' ? (storedPath(v) ?? v) : v);
  return Array.isArray(value) ? value.map(one) : one(value);
};

function storedPath(value: string): string | null {
  if (REQUEST_IMAGE_PATTERN.test(value)) return value;
  const m = value.match(SIGNED_FILE_PATTERN);
  if (!m || !linkValid(m[1]!, Number(m[2]), m[3]!, new Date(), true)) return null;
  return `/uploads/requests/${m[1]}`;
}
