import type { Href } from 'expo-router';
import { BotMessageSquare } from 'lucide-react-native';
import { useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { Gate } from '@/core/navigation/area-gate';
import { GuestPrompt } from '@/features/auth/components/GuestPrompt';
import { BotScreen } from '@/features/bot/screens/BotScreen';

/** مساعد وصّل (E3, item 1), from home's floating button; a guest is asked to sign in first. */
export default function Route() {
  const t = useT();
  const guest = useSession((s) => s.status === 'signedOut');
  return (
    <Gate area="browse">
      {guest ? <GuestPrompt title={t('bot.title')} icon={BotMessageSquare} message={t('guest.bot')} back={"/bot" as Href} pushed /> : <BotScreen />}
    </Gate>
  );
}
