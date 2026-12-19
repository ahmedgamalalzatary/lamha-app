import { type Href, router } from 'expo-router';
import { ChevronLeft, Puzzle } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { PressableScale } from '@/components/PressableScale';
import { useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useGame, useGameStatus } from '../api/game';

const GAME = '/game' as Href;

/** The line under the title: what today and this week still need. */
function useCardLine(): string | null {
  const t = useT();
  const guest = useSession((s) => s.status === 'signedOut');
  const game = useGame();
  const status = useGameStatus(guest);
  if (guest) return status.data?.enabled ? t('game.cardGuest') : null;
  const g = game.data;
  if (!g?.enabled) return null;
  const left = Math.max(0, g.week.stampsNeeded - g.week.stamps.length);
  if (!g.week.stamps.some((s) => s.day === g.today)) return t('game.cardToday');
  if (g.week.bag) return t('game.cardOpened');
  if (!left && (!g.week.needsOrder || g.week.ordered)) return t('game.cardReady');
  return left ? t('game.cardDone', { left }) : t('game.needOrder');
}

/** وصّلها on home: today's state, tapping opens the game (a guest is asked to sign in there). Hidden while off. */
export function GameCard() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const line = useCardLine();
  if (!line) return null;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`${t('game.title')}${t('common.comma')}${line}`} onPress={() => router.push(GAME)} scaleTo={0.98} style={styles.card}>
      <View style={styles.icon}>
        <Puzzle size={24} color={colors.onColor} />
      </View>
      <View style={styles.text}>
        <AppText weight="bold" size={15.5}>
          {t('game.title')}
        </AppText>
        <AppText color={colors.ink2} size={fontSizes.caption}>
          {line}
        </AppText>
      </View>
      <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
    </PressableScale>
  );
}

/** حسابي's row: the game and its weekly bag. Hidden while off. */
export function GameRow() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const game = useGame();
  if (!game.data?.enabled) return null;
  return (
    <PressableScale accessibilityRole="button" onPress={() => router.push(GAME)} scaleTo={0.98} style={[styles.card, styles.row]}>
      <View style={styles.icon}>
        <Puzzle size={22} color={colors.onColor} />
      </View>
      <View style={styles.text}>
        <AppText weight="bold" size={15.5}>
          {t('game.title')}
        </AppText>
        <AppText color={colors.ink2} size={fontSizes.caption}>
          {t('game.row')}
        </AppText>
      </View>
      <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.primary100,
    backgroundColor: colors.primary50,
  },
  row: { marginHorizontal: 0 },
  icon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
}));
