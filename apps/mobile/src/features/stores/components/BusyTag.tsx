import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { colors, radius } from '@/core/theme';

/** "زحمة" (L10 #21) beside a busy store's delivery time, which already counts the partner's extra minutes. */
export function BusyTag() {
  const t = useT();
  return (
    <View style={styles.tag}>
      <AppText weight="semibold" size={11.5} color={colors.onMarkerSoft}>
        {t('stores.busy')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { backgroundColor: colors.markerSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
});
