// How long Wassal keeps each kind of data [Owner, 2026-12-02; store review S8 b]. The privacy policy and
// the delete-account page state these; the API's retention sweep keeps to them.

export const RETENTION_DAYS = {
  /** Order records (items, amounts, the delivery address and phone written on them), for tax and accounting. */
  orders: 5 * 365,
  /** Prescription photos, after the order; complaint photos, after the complaint. */
  requestPhotos: 90,
  /** Support chats, complaints and suggestions. */
  support: 2 * 365,
  /** Crash reports (CRASH_REPORT_KEEP_DAYS). */
  crashReports: 90,
  /** Search words, never linked to an account. */
  searches: 30,
  /** Sign-in code records (phone, email, when sent and used), for "my code did not arrive"; the code itself goes when it expires [Owner, 2026-12-20]. */
  signInCodes: 30,
  /** Who sent requests in each minute, hour and day (account number, or a guest's hashed address), and the per-second counts; the per-minute, hour and day totals stay [Owner, 2026-12-20]. */
  traffic: 30,
} as const;

/** A private photo uploaded but never attached to an order, a complaint or a chat goes after this long. */
export const ORPHAN_UPLOAD_HOURS = 24;
