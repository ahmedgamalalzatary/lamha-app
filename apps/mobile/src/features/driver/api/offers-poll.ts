const POLL_MS = 30_000;

let readAt = 0;

/** Called as the offers are read from the API. */
export const offersRead = (): void => {
  readAt = Date.now();
};

/**
 * Until the next fallback read of the offers: 30 seconds after the last real one. React Query starts
 * its timer again whenever the list changes, so with a plain 30 seconds the live offers of a busy
 * evening would put the fallback off for ever.
 */
export const offersPollMs = (): number => Math.max(1_000, POLL_MS - (Date.now() - readAt));
