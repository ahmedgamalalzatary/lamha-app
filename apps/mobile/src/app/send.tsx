import { Gate } from '@/core/navigation/area-gate';
import { SendScreen } from '@/features/send/screens/SendScreen';

/** "ابعت أي حاجة" (L7 #18), from the "اطلب دليفري" tile and search's "ابعت طيار يجيبها". */
export default function Send() {
  return (
    <Gate area="customer">
      <SendScreen />
    </Gate>
  );
}
