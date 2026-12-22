import { cashDue, formatMoney, type OrderStatus, orderStatusLabel, type PartnerAction, type PartnerOrderDetails, parseRequestPrice, STORE_REJECT_REASONS } from '@tawsela/shared';
import { useLocalSearchParams } from 'expo-router';
import { Check, IdCard, MapPin, NotebookText, Phone, Printer } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Marked } from '@/components/Marked';
import { PressableScale } from '@/components/PressableScale';
import { Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { NO_REASON, ReasonForm, reasonBody, reasonReady, type ReasonValue } from '@/components/ReasonForm';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { type PartnerRejectWhy, usePartnerOrder, usePartnerStep, usePartnerStore } from '../api/partner';
import { LineChoices, LineImage, orderDate, useWhen } from '../components/parts';
import { PriceField, priceReady, RequestDetails } from '../components/RequestParts';
import { printOrder, usePrinting } from '../print';

/** Accepted, so there is something to make: طباعة shows. */
const PRINTABLE: readonly OrderStatus[] = ['preparing', 'ready', 'out_for_delivery', 'delivered'];

/**
 * The store's order details (contract §9, partner/partner-order-details-preparing-receive-from-driver.png
 * and partner-order-details-delivered-driver-info.png) in lamha's parts (L10): the top bar with the date,
 * white cards for the customer, where and when, the note and the products, the money as a receipt, the
 * delivery man, then "استلم من المندوب" and the step button. Tawsilty's words (lamha has no twin). No
 * service fee (owner, 2026-11-25). طباعة shows once the order is accepted (owner, 2026-12-21).
 */
export function PartnerOrderScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = usePartnerOrder(Number(id));
  const step = usePartnerStep();

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={order.data ? t('partner.orderTitle', { code: order.data.code }) : ''} subtitle={order.data ? orderDate(order.data.createdAt) : undefined} actions={order.data && PRINTABLE.includes(order.data.status) ? <PrintButton order={order.data} /> : undefined} />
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
          error={step.error ? errorMessage(step.error) : undefined}
          onStep={(action, price, why, prescriptionChecked) => step.mutate({ id: order.data.id, action, price, why, prescriptionChecked })}
        />
      )}
    </SafeAreaView>
  );
}

/** طباعة: the order in the phone's own print window. */
function PrintButton({ order }: { order: PartnerOrderDetails }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const store = usePartnerStore().data?.name;
  const printing = usePrinting();
  const waits = printing || store === undefined;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t('partner.print')}
      accessibilityState={{ disabled: waits }}
      disabled={waits}
      onPress={() => void printOrder(order, store ?? '', locale).catch(() => toast.show(t('partner.printFailed'), 'error'))}
      style={styles.print}
    >
      <Printer size={18} color={colors.primaryIcon} />
      <AppText weight="semibold" size={15} color={colors.primaryText}>
        {t('partner.print')}
      </AppText>
    </PressableScale>
  );
}

function Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.card}>{children}</View>;
}

/** A card's title with its icon on the far side, as in the photos. */
function CardHead({ title, icon }: { title: string; icon?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <AppText weight="semibold" size={fontSizes.listTitle + 1} style={styles.grow}>
        {title}
      </AppText>
      {icon}
    </View>
  );
}

function Details({
  order: o,
  busy,
  error,
  onStep,
}: {
  order: PartnerOrderDetails;
  busy: boolean;
  error?: string;
  onStep: (action: PartnerAction, price?: number, why?: PartnerRejectWhy, prescriptionChecked?: boolean) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const [priceText, setPriceText] = useState('');
  // S8 f: the pharmacy's "راجعت الروشتة" before pricing a prescription.
  const [checked, setChecked] = useState(false);
  // D1: "رفض" first asks why; "رجوع" goes back without sending.
  const [why, setWhy] = useState<ReasonValue | null>(null);
  const reject = why ? (
    <Card>
      <AppText weight="bold" size={fontSizes.listTitle + 1}>
        {t('cancel.rejectTitle')}
      </AppText>
      <ReasonForm reasons={STORE_REJECT_REASONS} value={why} onChange={setWhy} />
      <View style={styles.answer}>
        <Button
          label={t('cancel.rejectConfirm')}
          variant="danger"
          loading={busy}
          disabled={!reasonReady(STORE_REJECT_REASONS, why)}
          onPress={() => onStep('reject', undefined, reasonBody<NonNullable<PartnerRejectWhy['reason']>>(why))}
          style={styles.grow}
        />
        <Button label={t('common.back')} variant="ghost" disabled={busy} onPress={() => setWhy(null)} style={styles.grow} />
      </View>
    </Card>
  ) : null;
  const needsPrice = o.status === 'pending_review' && o.request !== null && !o.request.priced;
  const price = needsPrice ? parseRequestPrice(priceText) : null;
  const blocked = needsPrice && !priceReady(price, o.request!.kind, checked);
  const locale = useLocale();
  const when = useWhen();
  const money = (n: number) => formatMoney(n, locale);
  const delivered = o.status === 'delivered';
  const stopped = o.status === 'rejected' || o.status === 'cancelled';
  const collects = o.mode === 'delivery' && o.deliveredBy === 'platform' && o.payoutOption !== 'nothing';
  const due = cashDue(o);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={[styles.pill, delivered ? styles.pillOk : stopped ? styles.pillBad : null]}>
        {delivered ? <Check size={16} color={colors.successText} /> : null}
        <AppText weight="semibold" color={delivered ? colors.successText : stopped ? colors.dangerText : colors.primaryTextStrong}>
          {orderStatusLabel(o.status, locale)}
        </AppText>
      </View>

      <Card>
        <AppText weight="bold" size={fontSizes.listTitle + 3}>
          {o.customer.name}
        </AppText>
        <View style={styles.row}>
          <AppText weight="medium" size={fontSizes.listTitle + 1} style={styles.grow}>
            {o.customer.phone}
          </AppText>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('partner.call')}
            onPress={() => void Linking.openURL(`tel:${o.customer.phone}`)}
            style={styles.call}
          >
            <Phone size={17} color={colors.successText} />
            <AppText weight="semibold" size={15} color={colors.successText}>
              {t('partner.call')}
            </AppText>
          </PressableScale>
        </View>
      </Card>

      <Card>
        {o.mode === 'delivery' ? (
          <>
            <CardHead title={t('partner.deliverTo')} icon={<MapPin size={22} color={colors.primaryIcon} />} />
            <AppText color={colors.ink2}>{o.addressText}</AppText>
          </>
        ) : (
          <CardHead title={t('cart.pickup')} />
        )}
        <View style={[styles.row, styles.split]}>
          <AppText weight="semibold" style={styles.grow}>
            {t(o.mode === 'delivery' ? 'partner.deliveryTime' : 'partner.pickupTime')}
          </AppText>
          <AppText weight="semibold">{when(o.scheduledFor)}</AppText>
        </View>
      </Card>

      {o.note.trim() ? (
        <Card>
          <CardHead title={t('partner.customerNote')} icon={<NotebookText size={22} color={colors.primaryIcon} />} />
          <AppText weight="semibold" size={fontSizes.listTitle} color={colors.dangerText}>
            {o.note}
          </AppText>
        </Card>
      ) : null}

      {o.request ? (
        <Card>
          <RequestDetails request={o.request} />
          {o.request.priced ? null : <AppText color={colors.dangerText}>{t('pharmacy.priceLater')}</AppText>}
        </Card>
      ) : (
        <Card>
          <View style={styles.row}>
            <AppText weight="semibold" size={fontSizes.listTitle + 1} style={styles.grow}>
              {t('partner.products')}
            </AppText>
            <AppText color={colors.primaryText}>{t('orders.items', { count: o.lines.length })}</AppText>
          </View>
          {o.lines.map((line, i) => (
            <View key={i} style={styles.row}>
              {/* Owner 2026-12-22: the product's photo, so the store knows it at a glance. */}
              <LineImage line={line} />
              <View style={styles.grow}>
                <AppText size={fontSizes.listTitle}>{t('partner.line', { quantity: line.quantity, name: line.name })}</AppText>
                <LineChoices line={line} />
              </View>
              <AppText color={colors.ink2}>{money(line.unitPrice * line.quantity)}</AppText>
            </View>
          ))}
        </Card>
      )}

      <Receipt>
        <ReceiptRow label={t('partner.itemsTotal')} amount={o.itemsTotal} />
        <ReceiptRow label={t('partner.deliveryFee')} amount={o.deliveryFee} />
        <ReceiptRow label={t('partner.paymentFee')} amount={0} tone="muted" />
        {/* A discount shows in red (§9): here what the wallet paid; المجموع is what the customer still pays. */}
        {o.couponDiscount > 0 ? <ReceiptRow label={t('checkout.couponDiscount')} value={`-${money(o.couponDiscount)}`} tone="danger" /> : null}
        {o.walletPaid - o.invitePaid > 0 ? <ReceiptRow label={t('wallet.paid')} value={`-${money(o.walletPaid - o.invitePaid)}`} tone="danger" /> : null}
        {o.invitePaid > 0 ? <ReceiptRow label={t('wallet.invitePaid')} value={`-${money(o.invitePaid)}`} tone="danger" /> : null}
        {o.pointsPaid > 0 ? <ReceiptRow label={t('points.paid')} value={`-${money(o.pointsPaid)}`} tone="danger" /> : null}
        <Perforation />
        <ReceiptRow
          label={
            <Marked>
              <AppText weight="bold" size={17}>
                {t('partner.total')}
              </AppText>
            </Marked>
          }
          value={
            <AppText weight="bold" size={17}>
              {money(due)}
            </AppText>
          }
        />
        <ReceiptRow label={t('partner.paymentMethod')} value={t(due === 0 ? 'wallet.paidInFull' : 'checkout.cash')} bold />
      </Receipt>

      {o.driver ? (
        <Card>
          <CardHead title={t('partner.driver')} icon={<IdCard size={22} color={colors.primaryIcon} />} />
          <AppText weight="medium" size={fontSizes.listTitle}>
            {o.driver.name}
          </AppText>
          {/* Owner 2026-12-22: his phone, to call him; an older API leaves it out. */}
          {o.driver.phone ? (
            <View style={styles.row}>
              <AppText weight="medium" size={fontSizes.listTitle + 1} style={styles.grow}>
                {o.driver.phone}
              </AppText>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('partner.callDriver')}
                onPress={() => void Linking.openURL(`tel:${o.driver!.phone}`)}
                style={styles.call}
              >
                <Phone size={17} color={colors.successText} />
                <AppText weight="semibold" size={15} color={colors.successText}>
                  {t('partner.call')}
                </AppText>
              </PressableScale>
            </View>
          ) : null}
        </Card>
      ) : null}

      {collects ? (
        <View style={styles.collect}>
          <AppText weight="semibold" size={fontSizes.listTitle + 1} color={colors.primaryTextStrong} style={styles.grow}>
            {t('partner.collect')}
          </AppText>
          <AppText weight="bold" size={fontSizes.listTitle + 3} color={colors.primaryTextStrong}>
            {money(o.storeFromDriver)}
          </AppText>
        </View>
      ) : null}

      {error ? (
        <AppText accessibilityRole="alert" color={colors.dangerText}>
          {error}
        </AppText>
      ) : null}

      {needsPrice ? (
        <Card>
          <PriceField value={priceText} onChange={setPriceText} kind={o.request!.kind} checked={checked} onChecked={setChecked} />
        </Card>
      ) : null}

      {reject ? (
        reject
      ) : o.status === 'pending_review' ? (
        <View style={styles.answer}>
          <Button
            label={t('partner.accept')}
            loading={busy}
            disabled={blocked}
            onPress={() => onStep('accept', price ?? undefined, undefined, checked || undefined)}
            style={[styles.grow, blocked ? null : { backgroundColor: colors.success }]}
          />
          <Button label={t('partner.reject')} variant="danger" disabled={busy} onPress={() => setWhy(NO_REASON)} style={styles.grow} />
        </View>
      ) : o.status === 'awaiting_approval' ? (
        <>
          <AppText accessibilityRole="text" weight="semibold" color={colors.ink2} size={fontSizes.listTitle} style={styles.centred}>
            {t('partner.awaitingApproval')}
          </AppText>
          <Button label={t('partner.reject')} variant="danger" loading={busy} onPress={() => setWhy(NO_REASON)} />
        </>
      ) : o.status === 'preparing' ? (
        <>
          <AppText color={colors.ink2} size={fontSizes.body} style={styles.centred}>
            {t('partner.readyNote')}
          </AppText>
          <Button label={t('partner.ready')} size="lg" loading={busy} onPress={() => onStep('ready')} />
        </>
      ) : o.status === 'ready' && o.mode === 'pickup' ? (
        <Button label={t('partner.collected')} size="lg" loading={busy} onPress={() => onStep('collected')} />
      ) : o.mode === 'delivery' && o.deliveredBy === 'store' && o.status === 'ready' ? (
        <Button label={t('partner.out')} size="lg" loading={busy} onPress={() => onStep('out')} />
      ) : o.mode === 'delivery' && o.deliveredBy === 'store' && o.status === 'out_for_delivery' ? (
        <Button label={t('partner.delivered')} size="lg" loading={busy} onPress={() => onStep('delivered')} />
      ) : null}
    </ScrollView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  skeleton: { height: 400, borderRadius: radius.card },
  grow: { flex: 1 },
  print: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, height: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.primary50 },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.primary50,
  },
  pillOk: { backgroundColor: colors.success50 },
  pillBad: { backgroundColor: colors.danger50 },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 4, padding: spacing.lg, gap: spacing.sm, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  split: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.md, marginTop: spacing.xs },
  call: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.successText,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    height: 40,
  },
  collect: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary50,
    borderWidth: 1,
    borderColor: colors.primary100,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  centred: { textAlign: 'center' },
  answer: { flexDirection: 'row', gap: spacing.md },
}));
