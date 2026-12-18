import { formatClock, formatMoney, type StorePage } from '@tawsela/shared';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { useLocale, useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { hoursLine } from '../store-info';

/**
 * ⓘ on the store cover (L2 #5, the lamha demo's info sheet): the area, then المواعيد, التوصيل, الدفع, the
 * minimum order and pickup, as label and value rows over dotted leaders.
 */
export function InfoSheet({ store, visible, onClose }: { store: StorePage; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const hours = hoursLine(store);
  const rows: [string, string][] = [
    [
      t('store.infoHours'),
      hours.kind === 'allDay'
        ? t('store.allDay')
        : hours.kind === 'openUntil'
          ? t('store.openUntil', { time: formatClock(hours.time, locale) })
          : hours.kind === 'opensAt'
            ? t('store.opensAtInfo', { time: formatClock(hours.time, locale) })
            : t('store.closedSwitch'),
    ],
    [t('store.infoDelivery'), t(store.deliveredBy === 'platform' ? 'store.byPlatform' : 'store.byStore')],
    [t('store.infoPay'), t('store.cashOnDelivery')],
    ...(store.minimumOrder > 0 ? [[t('store.infoMinimum'), formatMoney(store.minimumOrder, locale)] as [string, string]] : []),
    ...(store.pickupAllowed ? [[t('store.infoPickup'), t('store.pickupYes')] as [string, string]] : []),
  ];
  return (
    <BottomSheet visible={visible} title={store.name} description={store.area ? t('store.areaCity', { area: store.area }) : t('store.city')} onClose={onClose}>
      <View style={styles.list}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <AppText color={colors.ink3} style={styles.label}>
              {label}
            </AppText>
            <AppText style={styles.value}>{value}</AppText>
          </View>
        ))}
      </View>
    </BottomSheet>
  );
}

const useStyles = createStyles(({ colors }) => ({
  list: { gap: spacing.md, paddingBottom: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.leader, borderStyle: 'dotted' },
  label: { width: 88 },
  value: { flex: 1 },
}));
