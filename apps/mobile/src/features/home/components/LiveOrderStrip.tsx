import { awayKm, type CustomerOrder, etaMinutes, type OrderStatus, spotStale } from '@tawsela/shared';
import { type Href, router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { PressableScale } from '@/components/PressableScale';
import { Receipt } from '@/components/Receipt';
import { Stamp } from '@/components/Stamp';
import { StoreLogo } from '@/components/StoreLogo';
import { mediaUrl } from '@/core/api/client';
import { type TranslationKey, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useMyOrders } from '@/features/checkout/api/checkout';
import { useMyOrder } from '@/features/orders/api/orders';
import { useTick } from '@/features/orders/hooks/useTick';

/** The statuses of an order still on its way, in order: the bar fills one step at a time. */
export const LIVE_STEPS = ['pending_review', 'preparing', 'ready', 'out_for_delivery'] as const satisfies readonly OrderStatus[];
/** A priced pharmacy request waiting for the customer's OK is live too, on the first step (L7 #19). */
type LiveStatus = (typeof LIVE_STEPS)[number] | 'awaiting_approval';

export const isLive = (s: OrderStatus): s is LiveStatus => s === 'awaiting_approval' || (LIVE_STEPS as readonly OrderStatus[]).includes(s);

/** The newest order still on its way, if any (the list comes newest first). */
export const liveOrder = (orders: CustomerOrder[] | undefined): CustomerOrder | undefined => orders?.find((o) => isLive(o.status));

/** How far along it is, 0–1: a quarter for each step reached. */
export const liveProgress = (status: OrderStatus): number =>
  isLive(status) ? (LIVE_STEPS.indexOf(status === 'awaiting_approval' ? 'pending_review' : status) + 1) / LIVE_STEPS.length : 1;

/** The title and stamp words of an order on its way (also طلباتي's live rows and the order, L4). */
export function liveWords(o: Pick<CustomerOrder, 'status' | 'mode'>): { title: TranslationKey; stamp: TranslationKey } {
  const status = o.status as LiveStatus;
  if (status === 'ready' && o.mode === 'pickup') return { title: 'live.title.readyPickup', stamp: 'live.stamp.ready' };
  return { title: `live.title.${status}`, stamp: `live.stamp.${status}` };
}

/**
 * The order on its way, pinned on home (L1 #3, lamha's receipt stub): the store, "طلب #506898", where it
 * is now with its stamp, and a bar that fills as it moves. Tapping it opens the order.
 */
export function LiveOrderStrip() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const orders = useMyOrders();
  const order = liveOrder(orders.data);
  if (!order) return null;
  const { title, stamp } = liveWords(order);
  const progress = liveProgress(order.status);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${t('live.order', { code: order.code, store: order.store.name })}${t('common.comma')}${t(title)}`}
      onPress={() => router.push(`/order/${order.id}` as Href)}
      scaleTo={0.98}
      style={styles.wrap}
    >
      <Receipt style={styles.body}>
        <View style={styles.row}>
          <StoreLogo name={order.store.name} logo={mediaUrl(order.store.logo)} size={40} />
          <View style={styles.text}>
            <AppText size={fontSizes.caption} color={colors.ink3} numberOfLines={1}>
              {t('live.order', { code: order.code, store: order.store.name })}
            </AppText>
            <AppText weight="semibold" size={15} numberOfLines={order.status === 'out_for_delivery' ? 2 : 1}>
              {order.status === 'out_for_delivery' ? <OnTheWayLine id={order.id} fallback={t(title)} /> : t(title)}
            </AppText>
          </View>
          <Stamp key={order.status} label={t(stamp)} tone={order.status === 'pending_review' || order.status === 'awaiting_approval' ? 'primary' : 'success'} size="sm" animate />
        </View>
        <View style={styles.footer}>
          <AppText weight="medium" size={13} color={colors.primaryText}>
            {t('live.track')}
          </AppText>
          <DirectionalIcon icon={ChevronLeft} size={16} color={colors.primaryIcon} />
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t('live.progress')}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          style={styles.track}
        >
          <View style={[styles.fill, { width: `${Math.max(3, progress * 100)}%` }]} />
        </View>
      </Receipt>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  wrap: { marginHorizontal: spacing.lg },
  body: { paddingTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: spacing.md },
  track: { height: 6, marginTop: spacing.md, borderRadius: radius.pill, backgroundColor: colors.primary50, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
}));

/**
 * Live tracking (§8.8): while it is out for delivery, "<name> في الطريق • حوالي 11 دقيقة" from his latest
 * spot (straight line at 20 km/h); the status title while there is no fresh spot.
 */
function OnTheWayLine({ id, fallback }: { id: number; fallback: string }) {
  const t = useT();
  const details = useMyOrder(id);
  const tracking = details.data?.tracking;
  const name = details.data?.driver?.name;
  // Looked at again every 15 s: with no new spot the time goes once his spot is stale.
  const now = useTick();
  const km = tracking?.spot && !spotStale(tracking.spot.at, new Date(now)) ? awayKm(tracking.spot, tracking.home) : null;
  return <>{km !== null && name ? t('tracking.homeLine', { name, count: etaMinutes(km) }) : fallback}</>;
}
