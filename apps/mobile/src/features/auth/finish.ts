import type { AuthResponse } from '@tawsela/shared';
import { type Href, router } from 'expo-router';
import { create } from 'zustand';
import { toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { translate } from '@/core/i18n';
import { localePreference } from '@/core/i18n/locale';
import { useOnboarding } from '@/core/onboarding';
import { serverCartApi } from '@/features/cart/api/cart';
import { mergeGuestCarts } from '@/features/cart/api/guest-cart';
import { homeOf } from './api/auth';

/**
 * Where a guest goes back to after signing in (L8 #17): checkout from their cart, or the screen that
 * needed an account. Kept in memory only.
 */
export const useAuthReturn = create<{ to: Href | null }>(() => ({ to: null }));

/** A guest who needs an account here: sign in, then come back to `to`. */
export function signInFor(to: Href) {
  useAuthReturn.setState({ to });
  router.push('/sign-in');
}

/**
 * Every sign-in ends here: the session starts; a customer's guest carts join the account's (L8 #17),
 * then they go back to where they were, or, a new account with no area yet, to "نوصلك فين؟".
 */
export async function finishSignIn(res: AuthResponse, opts: { newAccount?: boolean } = {}): Promise<void> {
  await session.signIn(res);
  if (res.user.role !== 'customer') {
    router.replace(homeOf(res.user.role));
    return;
  }
  const skipped = await mergeGuestCarts(serverCartApi.add, serverCartApi.edit);
  if (skipped > 0) toast.show(translate('guest.cartSkipped', localePreference.current(), { count: skipped }));
  const to = useAuthReturn.getState().to;
  useAuthReturn.setState({ to: null });
  if (to) router.replace(to);
  else if (opts.newAccount && !useOnboarding.getState().zone) router.replace('/area');
  else router.replace(homeOf(res.user.role));
}
