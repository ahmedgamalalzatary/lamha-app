import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/**
 * A delivery fee of 0: Tawsilty's green "مجاني" pill. A free delivery (§8.10) shows the usual fee
 * struck through beside it; a store whose own fee is 0 has none to strike.
 */
export function FreeFee({ size = 14 }: { size?: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.pill}>
      <AppText weight="bold" size={size} color={colors.successText}>
        {t('stores.free')}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  pill: { backgroundColor: colors.success50, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
}));
