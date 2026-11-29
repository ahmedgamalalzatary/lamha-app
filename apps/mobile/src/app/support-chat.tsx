import { Gate } from '@/core/navigation/area-gate';
import { SupportChatScreen } from '@/features/chat/screens/SupportChatScreen';

/** كلّم الدعم (L12 #15), from المساعدة, an order's page (?orderId=&code=) or the team's push. */
export default function Route() {
  return (
    <Gate area="customer">
      <SupportChatScreen />
    </Gate>
  );
}
