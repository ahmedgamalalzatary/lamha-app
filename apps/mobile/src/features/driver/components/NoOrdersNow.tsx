import { Bike, RotateCw } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { useT } from '@/core/i18n';
import { fontSizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/**
 * "مفيش طلبات دلوقتي" with "حدّث" on الطلبات الحالية, in lamha's empty-state look
 * (the pale pen tile, the title, a grey line).
 */
export function NoOrdersNow({ onReload, busy }: { onReload: () => void; busy: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.box}>
      <View style={styles.tile}>
        <Bike size={28} color={colors.primaryIcon} />
      </View>
      <AppText weight="semibold" size={fontSizes.listTitle + 1} style={styles.centred}>
        {t('driver.noOffers')}
      </AppText>
      <Button label={t('driver.reload')} variant="outline" size="sm" icon={RotateCw} loading={busy} onPress={onReload} style={styles.reload} />
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  box: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: spacing.xxl },
  tile: { width: 64, height: 64, borderRadius: 24, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  centred: { textAlign: 'center' },
  reload: { marginTop: spacing.md },
}));
