import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { radius } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/** "زحمة" (L10 #21) beside a busy store's delivery time, which already counts the partner's extra minutes. */
export function BusyTag() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.tag}>
      <AppText weight="semibold" size={11.5} color={colors.onMarkerSoft}>
        {t('stores.busy')}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  tag: { backgroundColor: colors.markerSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
}));
