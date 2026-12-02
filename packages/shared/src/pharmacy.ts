// Pharmacy requests (contract §8.11): a prescription or a product photo, or a written request, sent to
// one pharmacy. The pharmacy prices it and the customer approves the price before it is prepared (L7 #19).

/** "روشتة طبية" and "صورة المنتج": the two cards of "سهلنا الطلب عليك". */
export const PHARMACY_REQUEST_KINDS = ['prescription', 'product'] as const;
export type PharmacyRequestKind = (typeof PHARMACY_REQUEST_KINDS)[number];

/** "اكتب طلبك" [Derived: Tawsilty's limit is not captured]. */
export const PHARMACY_REQUEST_TEXT_LIMIT = 500;

/** What the customer sends: a photo, a text, or both. */
export interface PharmacyRequest {
  kind: PharmacyRequestKind;
  image: string | null;
  text: string;
}

/** A request on a placed order: priced by the pharmacy, then approved by the customer (L7 #19). */
export interface OrderRequest extends PharmacyRequest {
  /** False until the pharmacy sets the price: "سيتم إعلامك بسعر الطلب من قبل الصيدلية". */
  priced: boolean;
  /** While it waits for the customer's OK: the time it is cancelled without one. */
  approveBy: string | null;
}

/** The customer has this long from the pharmacy's price to approve it (owner, 2026-11-28). */
export const APPROVAL_MINUTES = 30;

export const approveBy = (pricedAt: Date) => new Date(pricedAt.getTime() + APPROVAL_MINUTES * 60_000);

export const approvalExpired = (pricedAt: Date, now: Date) => now.getTime() >= approveBy(pricedAt).getTime();

/** "باقي <n> دقيقة": whole minutes left, rounded up while any time is left. */
export function minutesLeft(until: string, now: Date): number {
  return Math.max(0, Math.ceil((new Date(until).getTime() - now.getTime()) / 60_000));
}

/**
 * A prescription is its photo (store review S8 f): words alone are not one, so a "روشتة طبية" request
 * needs the photo. "صورة المنتج" may still go as text alone.
 */
export const prescriptionPhotoMissing = (request: Pick<PharmacyRequest, 'kind' | 'image'>): boolean => request.kind === 'prescription' && request.image === null;

/** "يرجى رفع صورة او كتابة طلبك" until there is a photo or some text; a prescription needs its photo. */
export function requestComplete(request: Pick<PharmacyRequest, 'kind' | 'image' | 'text'>): boolean {
  if (prescriptionPhotoMissing(request)) return false;
  return request.image !== null || request.text.trim().length > 0;
}

/**
 * "قبول" of a prescription (S8 f): the pharmacy confirms it checked the prescription is valid and covers
 * what it is pricing, or the API answers 422 PRESCRIPTION_CHECK.
 */
export const prescriptionCheckNeeded = (kind: PharmacyRequestKind | null, checked: boolean | undefined): boolean => kind === 'prescription' && checked !== true;

/** The most a pharmacy may price a request at [Derived]: matches the API's check. */
export const REQUEST_PRICE_MAX = 100_000;

/**
 * The items price a pharmacy types on "قبول" (§8.11): Latin or Arabic digits, "." or "٫" for the
 * decimals, at most two of them. Null while it is not a price above 0.
 */
export function parseRequestPrice(typed: string): number | null {
  const text = typed.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[٫,]/g, '.');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const price = Number(text);
  return price > 0 && price <= REQUEST_PRICE_MAX ? price : null;
}
