import type { SendDetails } from '@tawsela/shared';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { useTheme } from '@/core/theme-mode';

/**
 * "ابعت أي حاجة" on an order (L7 #18): "هيستلم من" and "هيسلم في" with each zone and its details, what
 * is sent and its size, and that the sender pays the rider in cash at pickup.
 */
export function SendPlaces({ send, cash = true }: { send: SendDetails; cash?: boolean }) {
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.wrap}>
      <Place dot={colors.primaryIcon} label={t('send.from')} text={`${send.from.zone}${t('common.comma')}${send.from.text}`} />
      <Place dot={colors.successText} label={t('send.to')} text={`${send.to.zone}${t('common.comma')}${send.to.text}`} />
      <AppText weight="medium">{`${t(`send.whats.${send.what}`)} • ${t(`send.sizes.${send.size}`)}`}</AppText>
      {cash ? (
        <AppText size={13} color={colors.primaryText}>
          {t('send.cashAtPickup')}
        </AppText>
      ) : null}
    </View>
  );
}

function Place({ dot, label, text }: { dot: string; label: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.place}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={styles.grow}>
        <AppText size={12.5} color={colors.ink3}>
          {label}
        </AppText>
        <AppText size={14.5}>{text}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  place: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  grow: { flex: 1 },
});
