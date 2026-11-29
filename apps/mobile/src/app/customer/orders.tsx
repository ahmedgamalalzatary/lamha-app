import { ClipboardList } from 'lucide-react-native';
import { useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { GuestPrompt } from '@/features/auth/components/GuestPrompt';
import { OrdersScreen } from '@/features/checkout/screens/OrdersScreen';

/** طلباتي; a guest is asked to sign in (L8 #17). */
export default function Orders() {
  const t = useT();
  const guest = useSession((s) => s.status === 'signedOut');
  return guest ? <GuestPrompt title={t('tabs.orders')} icon={ClipboardList} message={t('guest.orders')} back="/customer/orders" /> : <OrdersScreen />;
}
