import { type DriverAction, type DriverOrderDetails, formatMoney } from '@tawsela/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Headset, MapPin, MessageCircle, MessageSquareText, Phone, Store } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PressableScale } from '@/components/PressableScale';
import { OrderChatLink } from '@/features/order-chat/components/OrderChatLink';
import { CollectedSheet } from '../components/CollectedSheet';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { LineChoices, LineImage } from '@/features/partner/components/parts';
import { SendPlaces } from '@/features/send/components/SendPlaces';
import { useDriverOrder, useDriverStep, useGiveBack } from '../api/driver';
import { useRefusalSaid } from '../components/parts';

const mapLink = (p: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
/** 01xxxxxxxxx → 201xxxxxxxxx for wa.me. */
const whatsapp = (phone: string) => `https://wa.me/2${phone.replace(/\D/g, '')}`;

/** How far the trip is: 0 to the store, 1 at the store, 2 on the way, 3 delivered (lamha's four bars). */
const stageOf = (o: DriverOrderDetails) => (o.status === 'delivered' ? 3 : o.status === 'out_for_delivery' ? 2 : o.atStore ? 1 : 0);

/**
 * "تفاصيل الطلب #485804" (contract §10) in lamha's look (r01b's trip card, L9): the four stage bars,
 * "روح استلم من" the store with "عرض الموقع", "وصّل لـ" the customer with call, SMS and WhatsApp and
 * their address, المنتجات folded with the count and items total ([Client] the product photo),
 * "ادفع نقداً للبائع" in pen, "حصّل من العميل" with the cash, then the step button: وصلت المحل →
 * خارج للتوصيل (once the store marked it ready) → سلّمت الطلب. A finished order opened from سجل
 * الطلبات shows the same cards without the button. The store card shows
 * its written address, or its zone without one.
 */
export function DriverOrderScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useDriverOrder(Number(id));
  const step = useDriverStep();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={order.data ? t('driver.orderTitle', { code: order.data.code }) : ''} />
      {order.isPending ? (
        <View style={styles.content}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : order.isError ? (
        <View style={styles.content}>
          <AppText color={colors.dangerText}>{errorMessage(order.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void order.refetch()} />
        </View>
      ) : (
        <Details
          order={order.data}
          busy={step.isPending}
          onStep={(action, collected) =>
            step.mutate(
              { id: order.data.id, action, collected },
              {
                onSuccess: (o) => {
                  if (o.status === 'delivered') router.back();
                },
                onError: (e) => toast.show(errorMessage(e), 'error'),
              },
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

function Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.card}>{children}</View>;
}

function ShowLocation({ at }: { at: { lat: number; lng: number } | null }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  if (!at) return null;
  return (
    <PressableScale accessibilityRole="link" accessibilityLabel={t('driver.showLocation')} onPress={() => void Linking.openURL(mapLink(at))} style={styles.row}>
      <MapPin size={16} color={colors.primaryIcon} />
      <AppText weight="medium" size={13.5} color={colors.primaryText}>
        {t('driver.showLocation')}
      </AppText>
    </PressableScale>
  );
}

function RoundButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={onPress} style={styles.round}>
      {children}
    </PressableScale>
  );
}

function Details({ order: o, busy, onStep }: { order: DriverOrderDetails; busy: boolean; onStep: (action: DriverAction, collected?: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const money = (n: number) => formatMoney(n, locale);
  const Chevron = open ? ChevronUp : ChevronDown;
  const stage = stageOf(o);
  const stopped = o.status === 'cancelled' || o.status === 'rejected';

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        {stopped ? null : (
          <View accessible accessibilityLabel={t('driver.stages')} style={styles.stages}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={[styles.stage, { backgroundColor: stage >= i ? colors.primary : colors.line }]} />
            ))}
          </View>
        )}

        <Card>
          <AppText size={13} color={colors.ink3}>
            {t('driver.pickupFrom')}
          </AppText>
          <View style={styles.row}>
            <StoreLogo name={o.store.name} size={40} />
            <View style={styles.grow}>
              <AppText weight="bold" size={fontSizes.sectionTitle}>
                {o.store.name}
              </AppText>
              {/* The address the admin wrote, or the store's zone until there is one. */}
              <AppText size={14} color={colors.ink2}>
                {o.store.address || o.store.area || '—'}
              </AppText>
            </View>
          </View>
          <ShowLocation at={o.store.location} />
        </Card>

        <Card>
          <AppText size={13} color={colors.ink3}>
            {t('driver.deliverToName')}
          </AppText>
          <View style={styles.row}>
            <AppText weight="bold" size={fontSizes.sectionTitle} style={styles.grow}>
              {o.customer.name}
            </AppText>
            <RoundButton label={t('driver.call')} onPress={() => void Linking.openURL(`tel:${o.customer.phone}`)}>
              <Phone size={20} color={colors.primaryIcon} />
            </RoundButton>
            <RoundButton label={t('driver.sms')} onPress={() => void Linking.openURL(`sms:${o.customer.phone}`)}>
              <MessageSquareText size={20} color={colors.primaryIcon} />
            </RoundButton>
            <RoundButton label={t('driver.whatsapp')} onPress={() => void Linking.openURL(whatsapp(o.customer.phone))}>
              <MessageCircle size={20} color={colors.successText} />
            </RoundButton>
          </View>
          <AppText size={14} color={colors.ink2}>
            {o.customer.address ?? o.area ?? '—'}
          </AppText>
          <ShowLocation at={o.customer.location} />
          {o.note.trim() ? <AppText color={colors.dangerText}>{o.note}</AppText> : null}
          {o.send ? <SendPlaces send={o.send} /> : null}
          {/* B3: the in-app chat with the customer, beside the phone's own ways above. */}
          <OrderChatLink orderId={o.id} unread={o.chatUnread} label={t('orderChat.openDriver')} />
        </Card>

        <Card>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('driver.products')}
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen((v) => !v)}
            style={styles.row}
          >
            <AppText weight="semibold" size={fontSizes.listTitle} style={styles.grow}>
              {t('driver.products')}
            </AppText>
            <View style={styles.end}>
              <AppText weight="medium" size={13.5} color={colors.ink2}>
                {t('driver.productsCount', { count: o.count })}
              </AppText>
              <AppText weight="semibold">{money(o.itemsTotal)}</AppText>
            </View>
            <Chevron size={20} color={colors.ink3} />
          </PressableScale>
          {open
            ? o.lines.map((line, i) => (
                <View key={i} style={[styles.row, styles.line]}>
                  <LineImage line={line} />
                  <View style={styles.grow}>
                    <AppText weight="semibold">{`${line.quantity}× ${line.name}`}</AppText>
                    <LineChoices line={line} />
                  </View>
                  <AppText color={colors.ink2}>{money(line.unitPrice * line.quantity)}</AppText>
                </View>
              ))
            : null}
        </Card>

        {o.storeFromDriver > 0 ? (
          <View style={styles.payStore}>
            <AppText weight="semibold" color={colors.primaryText} style={styles.grow}>
              {t('driver.payStore')}
            </AppText>
            <AppText weight="bold" color={colors.primaryText}>
              {money(o.storeFromDriver)}
            </AppText>
          </View>
        ) : null}

        <Card>
          <AppText size={13} color={colors.ink3}>
            {t('driver.collectCash')}
          </AppText>
          {/* `total` is already the cash he collects, wallet and points taken off (cashDue in the API). */}
          <AppText weight="bold" size={32}>
            {o.total <= 0 ? t('driver.prepaid') : money(o.total)}
          </AppText>
          {/* [Derived] He collects that much less; the app owes it to him [Owner, 2026-11-26]. */}
          {o.walletPaid > 0 ? <Line label={t('wallet.paid')} amount={money(o.walletPaid)} /> : null}
          {o.pointsPaid > 0 ? <Line label={t('points.paid')} amount={money(o.pointsPaid)} /> : null}
          {/* The customer's tip (L3 #8): inside the cash above, and all his. */}
          {o.tip > 0 ? <Line label={t('driver.tip')} amount={money(o.tip)} color={colors.successText} /> : null}
          {/* Owner 2026-12-22: what he earns for this delivery; an older API leaves it out. */}
          {o.earning !== undefined ? <Line label={t('driver.earning')} amount={money(o.earning)} color={colors.successText} /> : null}
        </Card>

        {/* B1: the live chat with the team, this order attached to the next message. */}
        <Button
          label={t('chat.orderLink')}
          variant="ghost"
          icon={Headset}
          onPress={() => router.push({ pathname: '/support-chat', params: { orderId: String(o.id), code: o.code } })}
        />
        {o.canGiveBack ? <GiveBack orderId={o.id} /> : null}
      </ScrollView>
      <StepButton order={o} busy={busy} onStep={onStep} />
    </>
  );
}

function Line({ label, amount, color }: { label: string; amount: string; color?: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <AppText color={color ?? colors.ink2} style={styles.grow}>
        {label}
      </AppText>
      <AppText weight="semibold" color={color ?? colors.ink2}>
        {amount}
      </AppText>
    </View>
  );
}

/** "مش هقدر أوصّله" (owner, 2026-12-31): an order he took goes back to the others, until he leaves with it. */
function GiveBack({ orderId }: { orderId: number }) {
  const t = useT();
  const giveBack = useGiveBack();
  const said = useRefusalSaid();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button label={t('driver.giveBack')} variant="ghost" loading={giveBack.isPending} onPress={() => setAsking(true)} />
      <ConfirmDialog
        visible={asking}
        title={t('driver.giveBack')}
        message={t('driver.giveBackBody')}
        confirmLabel={t('driver.giveBackConfirm')}
        onConfirm={() => {
          setAsking(false);
          giveBack
            .mutateAsync(orderId)
            .then((r) => {
              router.back();
              said(r);
            })
            .catch((e: unknown) => toast.show(errorMessage(e), 'error'));
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}

/** The next step: وصلت المحل → خارج للتوصيل (ready or not: B4) → سلّمت الطلب. */
function StepButton({ order: o, busy, onStep }: { order: DriverOrderDetails; busy: boolean; onStep: (action: DriverAction, collected?: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  // A cash delivery asks what he took first (owner, 2026-12-20).
  const [asking, setAsking] = useState(false);
  if (o.status === 'out_for_delivery') {
    return (
      <View style={styles.footer}>
        <Button label={t('driver.delivered')} size="lg" icon={Check} loading={busy} onPress={() => (o.asksCollected ? setAsking(true) : onStep('delivered'))} style={styles.done} />
        <CollectedSheet visible={asking} due={o.total} busy={busy} onClose={() => setAsking(false)} onDelivered={(collected) => onStep('delivered', collected)} />
      </View>
    );
  }
  if (o.status !== 'preparing' && o.status !== 'ready') return null;
  if (!o.atStore) {
    return (
      <View style={styles.footer}>
        <Button label={t('driver.arrived')} size="lg" icon={Store} loading={busy} onPress={() => onStep('arrived')} />
      </View>
    );
  }
  return (
    <View style={styles.footer}>
      {o.status === 'preparing' ? (
        <AppText color={colors.ink2} style={styles.center}>
          {t('driver.waitReady')}
        </AppText>
      ) : null}
      <Button label={t('driver.out')} size="lg" loading={busy} onPress={() => onStep('out')} />
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 320, borderRadius: radius.card },
  stages: { flexDirection: 'row', gap: 6 },
  stage: { flex: 1, height: 6, borderRadius: 3 },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 2, padding: spacing.lg, gap: spacing.sm, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  end: { alignItems: 'flex-end' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.sm },
  payStore: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.primary50, borderRadius: radius.md, padding: spacing.md },
  grow: { flex: 1 },
  footer: { padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.sheet, borderTopWidth: 1, borderTopColor: colors.line },
  done: { backgroundColor: colors.success },
  center: { textAlign: 'center' },
}));
