import { formatMoney, type PartnerAction, parseRequestPrice, STORE_REJECT_REASONS } from '@tawsela/shared';
import { useState } from 'react';
import { X } from 'lucide-react-native';
import { Modal, Platform, ScrollView, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { NO_REASON, ReasonForm, reasonBody, reasonReady, type ReasonValue } from '@/components/ReasonForm';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { type PartnerRejectWhy, usePartnerOrder, usePartnerOrders, usePartnerStep } from '../api/partner';
import { usePrintNewOrders } from '../auto-print';
import { usePartnerLive } from '../hooks/live';
import { useNewOrderRing } from '../hooks/ring-loop';
import { LineChoices, LineImage } from './parts';
import { PriceField, priceReady, RequestDetails } from './RequestParts';

/** Mounted once in the partner area: the live connection, the ring, the automatic print and the new-order popup over every tab. */
export function PartnerLive() {
  usePartnerLive();
  const waiting = usePartnerOrders('pending_review');
  const sound = useSession((s) => s.user?.notificationSound ?? true);
  useNewOrderRing((waiting.data?.length ?? 0) > 0, sound);
  usePrintNewOrders(waiting.data);
  return <NewOrderPopup />;
}

/**
 * The popup as soon as an order arrives (partner/partner-home-new-orders-accept-reject-popup.png):
 * "طلب رقم # 506898", the question, ملاحظات العميل in red, "المنتجات 1" in orange, each product with
 * its round photo, name, orange price and an outlined "1 عناصر" pill, then a green قبول and a red
 * رفض. [Client] It also shows how the customer pays. A new order prints by usePrintNewOrders; the ring
 * is useNewOrderRing's, and goes on after "later". It shows the oldest new order; the back button leaves it for later.
 * An iPhone has no back button, so there a ✕ does the same [Derived]. A pharmacy request shows its
 * photo and text instead of products, and قبول waits for its price (§8.11).
 */
function NewOrderPopup() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const pending = usePartnerOrders('pending_review');
  const [later, setLater] = useState<ReadonlySet<number>>(new Set());
  const next = pending.data?.findLast((o) => !later.has(o.id));
  const order = usePartnerOrder(next?.id);
  const step = usePartnerStep();
  const [typed, setTyped] = useState<{ id: number; text: string; checked: boolean }>({ id: 0, text: '', checked: false });
  // D1: "رفض" first asks why, for this order only.
  const [rejecting, setRejecting] = useState<{ id: number; why: ReasonValue } | null>(null);
  if (!next || !order.data || order.data.status !== 'pending_review') return null;
  const o = order.data;
  const mine = typed.id === o.id ? typed : { id: o.id, text: '', checked: false };
  const needsPrice = o.request !== null && !o.request.priced;
  const price = needsPrice ? parseRequestPrice(mine.text) : null;
  const blocked = needsPrice && !priceReady(price, o.request!.kind, mine.checked);
  const answer = (action: PartnerAction, why?: PartnerRejectWhy) =>
    step.mutate(
      { id: o.id, action, price: action === 'accept' && price !== null ? price : undefined, prescriptionChecked: action === 'accept' && mine.checked ? true : undefined, why },
      { onSuccess: () => step.reset() },
    );
  const why = rejecting?.id === o.id ? rejecting.why : null;
  const leave = () => setLater((s) => new Set(s).add(o.id));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={leave}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          {Platform.OS === 'ios' ? (
            <PressableScale accessibilityRole="button" accessibilityLabel={t('partner.later')} onPress={leave} scaleTo={0.9} style={styles.close}>
              <X size={22} color={colors.ink2} />
            </PressableScale>
          ) : null}
          <ScrollView contentContainerStyle={styles.content}>
            <AppText accessibilityRole="header" size={fontSizes.sectionTitle + 1}>
              {t('partner.popupTitle', { code: o.code })}
            </AppText>
            <AppText size={fontSizes.sectionTitle - 1}>{t('partner.popupQuestion')}</AppText>
            {o.note.trim() ? (
              <View style={styles.note}>
                <AppText weight="bold" size={fontSizes.sectionTitle}>
                  {t('partner.customerNote')}
                </AppText>
                <AppText weight="semibold" size={fontSizes.sectionTitle - 1} color={colors.dangerText}>
                  {o.note}
                </AppText>
              </View>
            ) : null}
            {o.request ? (
              <>
                <RequestDetails request={o.request} />
                {needsPrice ? (
                  <PriceField
                    value={mine.text}
                    onChange={(text) => setTyped({ ...mine, text })}
                    kind={o.request.kind}
                    checked={mine.checked}
                    onChecked={(checked) => setTyped({ ...mine, checked })}
                  />
                ) : null}
              </>
            ) : (
              <AppText weight="bold" size={fontSizes.sectionTitle} color={colors.primaryText}>
                {t('partner.productsCount', { count: o.lines.length })}
              </AppText>
            )}
            {o.lines.map((line, i) => (
              <View key={i} style={styles.line}>
                <LineImage line={line} />
                <View style={styles.grow}>
                  <AppText size={fontSizes.listTitle + 1}>{line.name}</AppText>
                  <LineChoices line={line} />
                  <AppText weight="semibold" size={fontSizes.listTitle + 1} color={colors.primaryText}>
                    {formatMoney(line.unitPrice, locale)}
                  </AppText>
                </View>
                <View style={styles.pieces}>
                  <AppText weight="semibold" color={colors.primaryText}>
                    {t('partner.pieces', { count: line.quantity })}
                  </AppText>
                </View>
              </View>
            ))}
            <View style={styles.pay}>
              <AppText color={colors.ink2}>{t('partner.paymentMethod')}</AppText>
              <AppText weight="semibold" style={styles.grow}>
                {t('checkout.cash')}
              </AppText>
              <AppText weight="bold">{formatMoney(o.total, locale)}</AppText>
            </View>
            {why ? (
              <>
                <AppText weight="bold" size={fontSizes.sectionTitle}>
                  {t('cancel.rejectTitle')}
                </AppText>
                <ReasonForm reasons={STORE_REJECT_REASONS} value={why} onChange={(v) => setRejecting({ id: o.id, why: v })} />
              </>
            ) : null}
            {step.error ? (
              <AppText accessibilityRole="alert" color={colors.dangerText}>
                {errorMessage(step.error)}
              </AppText>
            ) : null}
          </ScrollView>
          {why ? (
            <View style={styles.buttons}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('cancel.rejectConfirm')}
                accessibilityState={{ disabled: step.isPending || !reasonReady(STORE_REJECT_REASONS, why) }}
                disabled={step.isPending || !reasonReady(STORE_REJECT_REASONS, why)}
                onPress={() => answer('reject', reasonBody<NonNullable<PartnerRejectWhy['reason']>>(why))}
                style={[styles.button, { backgroundColor: reasonReady(STORE_REJECT_REASONS, why) ? colors.danger : colors.disabledFill }]}
              >
                <AppText weight="semibold" size={17} color={colors.onColor}>
                  {t('cancel.rejectConfirm')}
                </AppText>
              </PressableScale>
              <PressableScale accessibilityRole="button" accessibilityLabel={t('common.back')} disabled={step.isPending} onPress={() => setRejecting(null)} style={styles.button}>
                <AppText weight="semibold" size={17} color={colors.ink2}>
                  {t('common.back')}
                </AppText>
              </PressableScale>
            </View>
          ) : (
          <View style={styles.buttons}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('partner.accept')}
              accessibilityState={{ disabled: step.isPending || blocked }}
              disabled={step.isPending || blocked}
              onPress={() => answer('accept')}
              style={[styles.button, { backgroundColor: blocked ? colors.disabledFill : colors.success }]}
            >
              <AppText weight="semibold" size={17} color={colors.onColor}>
                {t('partner.accept')}
              </AppText>
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('partner.reject')}
              disabled={step.isPending}
              onPress={() => setRejecting({ id: o.id, why: NO_REASON })}
              style={[styles.button, { backgroundColor: colors.danger }]}
            >
              <AppText weight="semibold" size={17} color={colors.onColor}>
                {t('partner.reject')}
              </AppText>
            </PressableScale>
          </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', padding: spacing.lg },
  // lamha's sheet card (L10); the content stays Tawsilty's popup.
  card: { backgroundColor: colors.sheet, borderRadius: radius.sheet, maxHeight: '85%', paddingBottom: spacing.xl, ...shadows.lift },
  close: { position: 'absolute', top: spacing.sm, end: spacing.sm, zIndex: 1, width: sizes.icon, height: sizes.icon, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.xl, gap: spacing.lg },
  note: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  pieces: { borderWidth: 1, borderColor: colors.ink2, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  pay: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.paper, borderRadius: radius.md, padding: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.xl },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 52, borderRadius: radius.pill },
}));
