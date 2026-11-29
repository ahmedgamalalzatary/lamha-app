import { Gate } from '@/core/navigation/area-gate';
import { PartnerReviewsScreen } from '@/features/partner/screens/PartnerReviewsScreen';

/** آراء العملاء (L10 #23), from حسابي: the store's reviews and its replies. */
export default function PartnerReviews() {
  return (
    <Gate area="partner">
      <PartnerReviewsScreen />
    </Gate>
  );
}
