import { type Href, router } from 'expo-router';
import { BotMessageSquare } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/PressableScale';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/** Home's floating button to مساعد وصّل (E3; owner 2026-12-15: home only), over the cart bar when there is one. */
export function BotButton({ overCartBar }: { overCartBar: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  return (
    <View pointerEvents="box-none" style={[styles.wrap, overCartBar && styles.overBar]}>
      <PressableScale testID="bot-button" accessibilityRole="button" accessibilityLabel={t('bot.open')} onPress={() => router.push('/bot' as Href)} scaleTo={0.92} style={styles.button}>
        <BotMessageSquare size={26} color={colors.onColor} />
      </PressableScale>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  wrap: { position: 'absolute', end: spacing.lg, bottom: spacing.lg },
  /** The cart bar is 60 high, spacing.md over the bottom. */
  overBar: { bottom: spacing.md + 60 + spacing.md },
  button: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...shadows.lift },
}));
