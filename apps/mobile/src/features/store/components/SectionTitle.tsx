import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { fontSizes, spacing } from '@/core/theme';

/** A menu section's heading (contract §8.4, lamha): 18pt semibold. `bar` is kept for callers; lamha has none. */
export function SectionTitle({ title }: { title: string; bar?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText accessibilityRole="header" weight="semibold" size={fontSizes.sectionTitle}>
        {title}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xs },
});
