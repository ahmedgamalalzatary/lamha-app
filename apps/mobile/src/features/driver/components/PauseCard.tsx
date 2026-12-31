import { Pause } from 'lucide-react-native';
import { useEffect } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useNow } from './parts';

const two = (n: number) => String(n).padStart(2, '0');

/**
 * The pause for refusing orders in a row, as in the owner's picture (2026-12-31): what happened, why, and
 * the time left counting down. When it ends `onEnd` reads everything again, so orders come back at once.
 */
export function PauseCard({ until, onEnd }: { until: string; onEnd: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const now = useNow(true);
  const left = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  const over = left === 0;
  useEffect(() => {
    if (over) onEnd();
    // Once, as the time runs out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  return (
    <View accessibilityRole="alert" style={styles.card}>
      <View style={styles.row}>
        <View style={styles.icon}>
          <Pause size={26} color={colors.primaryText} fill={colors.primaryText} />
        </View>
        <View style={styles.grow}>
          <AppText weight="bold" size={fontSizes.sectionTitle}>
            {t('driver.pausedTitle')}
          </AppText>
          <AppText size={14} color={colors.ink2}>
            {t('driver.pausedWhy')}
          </AppText>
        </View>
      </View>
      <View style={styles.left}>
        <AppText weight="bold" size={fontSizes.listTitle + 1} color={colors.primaryText}>
          {t('driver.pausedLeft', { time: `${two(Math.floor(left / 60))}:${two(left % 60)}` })}
        </AppText>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  card: { backgroundColor: colors.sheet, borderRadius: radius.sheet, padding: 20, gap: spacing.lg, ...shadows.lift },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, gap: 2 },
  left: { alignItems: 'center', backgroundColor: colors.primary50, borderRadius: radius.lg, padding: spacing.md },
}));
