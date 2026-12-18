import { type CustomerOrderDetails, minutesLeft } from '@tawsela/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ReceiptRow } from '@/components/Receipt';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { ordersApi, ordersKey } from '../api/orders';

/** The minutes left, read again every 15 seconds. */
function useMinutesLeft(until: string): number {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return minutesLeft(until, now);
}

/**
 * The pharmacy priced the request (L7 #19): its price, the delivery and the total, the minutes left of
 * the 30, then "موافق" (it goes to be prepared) and "مش موافق" (it is cancelled).
 */
export function RequestApproval({ order: o }: { order: CustomerOrderDetails }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const client = useQueryClient();
  const userId = useSession((s) => s.user?.id);
  const left = useMinutesLeft(o.request?.approveBy ?? new Date().toISOString());
  const answer = useSubmit(async (yes: boolean) => {
    try {
      const updated = yes ? await ordersApi.approve(o.id) : await ordersApi.decline(o.id);
      client.setQueryData([...ordersKey, userId, o.id], updated);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
    void client.invalidateQueries({ queryKey: [...ordersKey, userId] });
  });
  return (
    <View style={styles.card}>
      <AppText weight="semibold" size={15}>
        {t('approval.ask')}
      </AppText>
      <ReceiptRow label={t('approval.price')} amount={o.itemsTotal} />
      <ReceiptRow label={t('orders.deliveryFee')} amount={o.deliveryFee} />
      <ReceiptRow label={t('orders.grandTotal')} amount={o.total} bold />
      <AppText size={13} color={colors.dangerText}>
        {t('approval.left', { count: left })}
      </AppText>
      <View style={styles.pair}>
        <Button label={t('approval.yes')} loading={answer.busy} onPress={() => void answer.run(true)} style={styles.grow} />
        <Button label={t('approval.no')} variant="outline" disabled={answer.busy} onPress={() => void answer.run(false)} style={styles.grow} />
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  card: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.card, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.primary100, ...shadows.sheet },
  pair: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  grow: { flex: 1 },
}));
