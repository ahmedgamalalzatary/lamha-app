import { useSession } from '@/core/auth/session';
import { Gate } from '@/core/navigation/area-gate';
import { OrderChatScreen } from '@/features/order-chat/screens/OrderChatScreen';

/** محادثة المندوب والعميل (B3): from the customer's order page or the driver's, each on its own side. */
export default function Route() {
  const driver = useSession((s) => s.user?.role === 'driver');
  return (
    <Gate area={driver ? 'driver' : 'customer'}>
      <OrderChatScreen side={driver ? 'driver' : 'customer'} />
    </Gate>
  );
}
