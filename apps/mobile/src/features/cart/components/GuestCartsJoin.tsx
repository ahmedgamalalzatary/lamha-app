import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from '@/components/Toast';
import { session, useSession } from '@/core/auth/session';
import { translate } from '@/core/i18n';
import { localePreference } from '@/core/i18n/locale';
import { serverCartApi } from '../api/cart';
import { hasGuestCarts, mergeGuestCarts } from '../api/guest-cart';

/**
 * Guest carts the sign-in could not join for now (no network, the server busy: L8 #17) join the
 * account's the next time a signed-in customer opens the app.
 */
export function GuestCartsJoin() {
  const client = useQueryClient();
  const customerId = useSession((s) => (s.user?.role === 'customer' ? s.user.id : undefined));

  useEffect(() => {
    if (customerId === undefined || !hasGuestCarts()) return;
    const generation = session.generation();
    void mergeGuestCarts(serverCartApi.add, serverCartApi.edit)
      .then((skipped) => {
        if (session.generation() !== generation) return;
        if (skipped > 0) toast.show(translate('guest.cartSkipped', localePreference.current(), { count: skipped }));
        void client.invalidateQueries({ queryKey: ['carts', customerId] });
        void client.invalidateQueries({ queryKey: ['cart', customerId] });
      })
      .catch(() => undefined);
  }, [customerId, client]);

  return null;
}
