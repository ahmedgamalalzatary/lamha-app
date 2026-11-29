// Browsing without an account, the area pick and Google and Apple sign-in (L8 #17).
import type { AuthResponse } from './auth.js';
import type { AddCartLine, CartMode } from './cart.js';

/** GET /v1/zones: the switched-on delivery areas, for "نوصلك فين؟" (no sign-in needed). */
export interface ZoneOption {
  id: number;
  name: string;
}

/**
 * POST /v1/catalog/cart-preview: a guest's cart of one store, kept on the phone and priced by the API
 * as the account's cart would be. Its id is 0 and its lines are numbered 1, 2, … in order.
 */
export interface CartPreviewInput {
  lines: AddCartLine[];
  note?: string;
  mode?: CartMode;
}

/** A guest's cart line as the phone keeps it. */
export type GuestLine = AddCartLine & { note: string };

/** The same item with the same choices and note: adding it again adds to its quantity. */
export function sameGuestLine(a: GuestLine, b: GuestLine): boolean {
  const ids = (v: number[]) => [...v].sort((x, y) => x - y).join(',');
  return a.productId === b.productId && ids(a.optionIds) === ids(b.optionIds) && ids(a.removedIngredientIds) === ids(b.removedIngredientIds) && a.note === b.note;
}

/** Adds a line to a guest's lines: into the same line when there is one, at the end otherwise. */
export function addGuestLine(lines: GuestLine[], line: GuestLine, limit: number): GuestLine[] {
  const at = lines.findIndex((l) => sameGuestLine(l, line));
  if (at < 0) return [...lines, line];
  return lines.map((l, i) => (i === at ? { ...l, quantity: Math.min(limit, l.quantity + line.quantity) } : l));
}

/** Which sign-in buttons show: each needs its keys on the server (hidden until the owner sends them). */
export interface AuthProviders {
  google: boolean;
  apple: boolean;
}

export const SOCIAL_PROVIDERS = ['google', 'apple'] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

/** POST /v1/auth/google and /v1/auth/apple: the provider's ID token; Apple gives the name only once. */
export interface SocialSignInInput {
  token: string;
  firstName?: string;
  lastName?: string;
}

/**
 * Signed in (a linked account, or a customer whose verified email matched), or on to sign-up with the
 * phone: the details known so far and a token that links the new account to the provider.
 */
export type SocialSignInResult =
  | { status: 'signedIn'; auth: AuthResponse }
  | { status: 'signUp'; socialToken: string; email: string | null; firstName: string; lastName: string };
