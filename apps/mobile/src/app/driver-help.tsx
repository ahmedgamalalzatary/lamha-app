import { Gate } from '@/core/navigation/area-gate';
import { DriverHelpScreen } from '@/features/driver/screens/DriverHelpScreen';

/** مركز المساعدة (owner, 2026-12-31), from حسابي and the map's help button. */
export default function Route() {
  return (
    <Gate area="driver">
      <DriverHelpScreen />
    </Gate>
  );
}
