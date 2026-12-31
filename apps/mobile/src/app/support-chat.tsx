import { useSession } from '@/core/auth/session';
import { Gate } from '@/core/navigation/area-gate';
import { SupportChatScreen } from '@/features/chat/screens/SupportChatScreen';

/**
 * كلّم الدعم (L12 #15), from المساعدة, an order's page (?orderId=&code=) or the team's push. A store
 * opens it too, from "احصل على مساعدة" on an order card, and a driver (B1) from his help center (?text=) or his order.
 */
export default function Route() {
  const role = useSession((s) => s.user?.role);
  return (
    <Gate area={role === 'partner' ? 'partner' : role === 'driver' ? 'driver' : 'customer'}>
      <SupportChatScreen />
    </Gate>
  );
}
