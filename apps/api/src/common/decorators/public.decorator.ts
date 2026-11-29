import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Marks a route that needs no sign-in. Every other route needs a valid access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const GUEST_OK = 'guestOk';

/**
 * A route a guest may read too (L8 #17): without a token it runs with no account; a token that is
 * sent must still be good, so the app renews an old one instead of browsing as a guest by mistake.
 */
export const GuestAllowed = () => SetMetadata(GUEST_OK, true);
