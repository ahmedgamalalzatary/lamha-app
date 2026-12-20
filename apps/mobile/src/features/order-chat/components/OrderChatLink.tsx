import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, MessagesSquare } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { isRTL, useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/** The way into an order's chat (B3) on the customer's and the driver's order pages, with what is unread. */
export function OrderChatLink({ orderId, unread, label }: { orderId: number; unread: number; label: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const Chevron = isRTL(useLocale()) ? ChevronLeft : ChevronRight;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `${label}، ${t('orderChat.unread', { count: unread })}` : label}
      onPress={() => router.push(`/order-chat/${orderId}`)}
      style={styles.link}
    >
      <MessagesSquare size={20} color={colors.primaryIcon} />
      <AppText weight="semibold" size={15} color={colors.primaryText} style={styles.grow}>
        {label}
      </AppText>
      {unread > 0 ? (
        <View style={styles.badge}>
          <AppText size={12} weight="bold" color={colors.onColor}>
            {unread}
          </AppText>
        </View>
      ) : null}
      <Chevron size={18} color={colors.primaryIcon} />
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.lg,
    backgroundColor: colors.paper,
  },
  grow: { flex: 1 },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
}));
