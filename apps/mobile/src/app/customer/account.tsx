import { UserRound } from 'lucide-react-native';
import { useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { AccountScreen } from '@/features/account/screens/AccountScreen';
import { GuestPrompt } from '@/features/auth/components/GuestPrompt';

/** حسابي; a guest is asked to sign in (L8 #17). */
export default function Account() {
  const t = useT();
  const guest = useSession((s) => s.status === 'signedOut');
  return guest ? <GuestPrompt title={t('tabs.account')} icon={UserRound} message={t('guest.account')} back="/customer/account" /> : <AccountScreen />;
}
