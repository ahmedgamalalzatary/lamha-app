import { Gate } from '@/core/navigation/area-gate';
import { PartnerReportsScreen } from '@/features/partner/screens/PartnerReportsScreen';

/** التقارير (D4, demo #22), from حسابي: the store's orders, statement, top items and busy hours. */
export default function PartnerReports() {
  return (
    <Gate area="partner">
      <PartnerReportsScreen />
    </Gate>
  );
}
