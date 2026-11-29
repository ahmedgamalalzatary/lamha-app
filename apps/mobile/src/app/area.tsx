import { Gate } from '@/core/navigation/area-gate';
import { AreaScreen } from '@/features/auth/screens/AreaScreen';

/** "نوصلك فين؟" (L8 #17): a guest before browsing, or a new account with no area yet. */
export default function Area() {
  return (
    <Gate area="browse">
      <AreaScreen />
    </Gate>
  );
}
