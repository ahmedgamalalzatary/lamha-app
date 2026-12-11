import { useSession } from '@/core/auth/session';
import { Gate } from '@/core/navigation/area-gate';
import { SupportChatScreen } from '@/features/chat/screens/SupportChatScreen';

/**
 * كلّم الدعم (L12 #15), from المساعدة, an order's page (?orderId=&code=) or the team's push. A store
 * opens it too, from "احصل على مساعدة" on an order card.
 */
export default function Route() {
  const store = useSession((s) => s.user?.role === 'partner');
  return (
    <Gate area={store ? 'partner' : 'customer'}>
      <SupportChatScreen />
    </Gate>
  );
}
