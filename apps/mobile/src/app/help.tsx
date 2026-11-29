import { Gate } from '@/core/navigation/area-gate';
import { HelpScreen } from '@/features/chat/screens/HelpScreen';

/** المساعدة (L12 #15, demo c17), from حسابي. */
export default function Route() {
  return (
    <Gate area="customer">
      <HelpScreen />
    </Gate>
  );
}
