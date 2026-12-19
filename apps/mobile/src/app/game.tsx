import type { Href } from 'expo-router';
import { Puzzle } from 'lucide-react-native';
import { useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { Gate } from '@/core/navigation/area-gate';
import { GuestPrompt } from '@/features/auth/components/GuestPrompt';
import { GameScreen } from '@/features/game/screens/GameScreen';

/** وصّلها (item 3), from home's card and حسابي; a guest is asked to sign in first. */
export default function Route() {
  const t = useT();
  const guest = useSession((s) => s.status === 'signedOut');
  return (
    <Gate area="browse">
      {guest ? <GuestPrompt title={t('game.title')} icon={Puzzle} message={t('guest.game')} back={'/game' as Href} pushed /> : <GameScreen />}
    </Gate>
  );
}
