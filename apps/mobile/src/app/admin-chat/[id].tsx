import { Gate } from '@/core/navigation/area-gate';
import { AdminChatScreen } from '@/features/chat/screens/AdminChatScreen';

/** One customer's support thread (L12 #15), from الدعم or a customer's push. */
export default function Route() {
  return (
    <Gate area="admin">
      <AdminChatScreen />
    </Gate>
  );
}
