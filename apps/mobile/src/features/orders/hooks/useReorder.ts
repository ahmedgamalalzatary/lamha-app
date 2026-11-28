import { router } from 'expo-router';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { session } from '@/core/auth/session';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { useCart } from '@/features/cart/api/cart';
import { ordersApi } from '../api/orders';

/**
 * "اطلبه تاني" [Client: only inside طلباتي]: the order goes back in its store's cart, beside any other
 * store's cart (contract §8.6), and that cart opens. Lines gone from the menu are left out with a
 * note [Derived]. Used by the order's details and by the ↻ on طلباتي's past rows (L4).
 */
export function useReorder(order: { id: number; store: { id: number } }) {
  const t = useT();
  const { run } = useCart(order.store.id);
  return useSubmit(async () => {
    const generation = session.generation();
    try {
      let skipped = 0;
      await run(async () => {
        const result = await ordersApi.reorder(order.id);
        skipped = result.skipped;
        return result;
      });
      if (session.generation() !== generation) return;
      if (skipped > 0) toast.show(t('orders.skipped', { count: skipped }), 'error');
      router.push(`/cart/${order.store.id}`);
    } catch (e) {
      if (session.generation() === generation) toast.show(errorMessage(e), 'error');
    }
  });
}
