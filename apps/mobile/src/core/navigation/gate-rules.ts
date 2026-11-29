import type { Me, Role } from '@tawsela/shared';
import type { SessionStatus } from '../auth/session';

/**
 * Which part of the app a route belongs to: the sign-in screens, a role's tabs, the shared account
 * screens, or "browse": the customer's screens a guest may open too (home, store lists, store pages,
 * search, offers, the carts; L8 #17).
 */
export type Area = 'auth' | 'account' | 'browse' | Role;

/**
 * Where a visitor of this area must go instead, if anywhere (contract §2; L8 #17: a guest browses, and
 * signs in for anything that needs an account). 'wait' while the session is read.
 */
export function gate(status: SessionStatus, user: Me | null, area: Area): string | null | 'wait' {
  if (status === 'loading' || status === 'offline') return 'wait';
  if (status === 'signedOut' || !user) return area === 'auth' || area === 'browse' ? null : '/sign-in';
  const home = `/${user.role}`;
  if (area === 'auth') return home;
  if (area === 'account' || area === user.role) return null;
  if (area === 'browse') return user.role === 'customer' ? null : home;
  return home;
}
