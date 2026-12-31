import { type DriverOffer, formatMoney, type SkipResult } from '@tawsela/shared';
import { router } from 'expo-router';
import { Banknote, MapPin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { Perforation } from '@/components/Receipt';
import { StoreLogo } from '@/components/StoreLogo';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { SendPlaces } from '@/features/send/components/SendPlaces';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useAcceptOffer, useSkipOffer } from '../api/driver';

/** "8:30 PM" in Cairo time, as the slot list and the store's details read (Latin digits, §7). */
export const cairoTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });

/** The time now, moving every `everyMs` while `on` (a countdown on screen); still otherwise. */
export function useNow(on: boolean, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [on, everyMs]);
  return now;
}

/** Says the warning or the pause a refusal brought (§10); push brings it too. */
export function useRefusalSaid() {
  const t = useT();
  return (r: SkipResult) => {
    if (r.outcome === 'warn') toast.show(t('driver.skipWarning', { count: r.skipsInRow }), 'error');
    if (r.outcome === 'block' && r.blockedUntil) toast.show(t('driver.blocked', { time: cairoTime(r.blockedUntil) }), 'error');
  };
}

/**
 * قبول and تخطي, from the popup or a card. Accepting opens the order; a skip may bring the warning
 * or the block (§10), shown at once (push comes with Phase 16). The answer is followed through
 * the promise: the card that was tapped leaves the list as it refreshes, before per-call callbacks
 * would run.
 */
export function useAnswerOffer() {
  const said = useRefusalSaid();
  const accept = useAcceptOffer();
  const skip = useSkipOffer();
  const failed = (e: unknown) => toast.show(errorMessage(e), 'error');
  return {
    busy: accept.isPending || skip.isPending,
    accept: (id: number) =>
      void accept
        .mutateAsync(id)
        .then(() => router.push(`/driver-order/${id}`))
        .catch(failed),
    skip: (id: number) =>
      void skip
        .mutateAsync(id)
        .then(said)
        .catch(failed),
  };
}

/**
 * The places and money of an offer, in lamha's offer card (r01b): the items and the fee in grey, the
 * store (its letter logo) and where it goes (the pen pin), or both places of "ابعت أي حاجة"; then
 * "ادفع نقداً للبائع" in pen, "هتحصّل كاش … من العميل" on the soft yellow (or "الطلب مدفوع، مفيش
 * تحصيل" in green), and the customer's note. [Owner, 2026-11-29] His earning is not shown before he
 * accepts.
 */
export function OfferFacts({ offer }: { offer: DriverOffer }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const money = (n: number) => formatMoney(n, locale);
  const meta = [
    offer.distanceKm !== null ? t('driver.distance', { km: offer.distanceKm.toFixed(1) }) : null,
    t('driver.offerMeta', { count: offer.count, items: money(offer.itemsTotal), fee: money(offer.deliveryFee) }),
  ]
    .filter(Boolean)
    .join(' • ');
  return (
    <View style={styles.facts}>
      <AppText size={13} color={colors.ink3}>
        {meta}
      </AppText>
      <Perforation style={styles.perf} />
      <View style={styles.stops}>
        {/* "ابعت أي حاجة" (L7 #18): the places and the item; he collects the cash at pickup. */}
        {offer.send ? (
          <SendPlaces send={offer.send} />
        ) : (
          <>
            <View style={styles.row}>
              <StoreLogo name={offer.store.name} size={34} />
              <View style={styles.grow}>
                <AppText weight="semibold" size={15}>
                  {offer.store.name}
                </AppText>
                {offer.store.address || offer.store.area ? (
                  <AppText size={12.5} color={colors.ink3}>
                    {offer.store.address || offer.store.area}
                  </AppText>
                ) : null}
                {/* From his location (owner, 2026-12-02): how far the store is from him now. */}
                {offer.pickupKm !== null && offer.pickupKm !== undefined ? (
                  <AppText size={12.5} weight="semibold" color={colors.primaryText}>
                    {t('driver.fromYou', { km: offer.pickupKm.toFixed(1) })}
                  </AppText>
                ) : null}
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.pin}>
                <MapPin size={18} color={colors.onColor} />
              </View>
              <View style={styles.grow}>
                <AppText size={12.5} color={colors.ink3}>
                  {t('driver.deliverTo')}
                </AppText>
                <AppText weight="semibold" size={15}>
                  {offer.area ?? '—'}
                </AppText>
              </View>
            </View>
          </>
        )}
      </View>
      {offer.storeFromDriver > 0 ? (
        <View style={[styles.box, styles.payStore]}>
          <AppText weight="semibold" size={14} color={colors.primaryText} style={styles.grow}>
            {t('driver.payStore')}
          </AppText>
          <AppText weight="semibold" size={14} color={colors.primaryText}>
            {money(offer.storeFromDriver)}
          </AppText>
        </View>
      ) : null}
      {offer.total > 0 ? (
        <View style={[styles.box, styles.collect]}>
          <Banknote size={18} color={colors.ink} />
          <AppText size={13.5} style={styles.grow}>
            {t('driver.collect', { amount: money(offer.total) })}
          </AppText>
        </View>
      ) : (
        <View style={[styles.box, styles.paid]}>
          <AppText size={13.5} color={colors.successText}>
            {t('driver.paidNoCollect')}
          </AppText>
        </View>
      )}
      {/* For "اطلب دليفري" the note is the job: what to pick up and where (§8.12). */}
      {offer.note.trim() ? (
        <View>
          <AppText weight="semibold">{t('partner.customerNote')}</AppText>
          <AppText color={colors.dangerText}>{offer.note}</AppText>
        </View>
      ) : null}
    </View>
  );
}

/** lamha's pair: an outlined تخطّي and the wider pen "اقبل المشوار". */
export function OfferButtons({ offer, busy, onAccept, onSkip }: { offer: DriverOffer; busy: boolean; onAccept: () => void; onSkip: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.buttons}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${t('driver.skip')} #${offer.code}`}
        disabled={busy}
        onPress={onSkip}
        style={[styles.button, styles.skip]}
      >
        <AppText weight="medium" size={16}>
          {t('driver.skip')}
        </AppText>
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${t('driver.accept')} #${offer.code}`}
        disabled={busy}
        onPress={onAccept}
        style={[styles.button, styles.accept]}
      >
        <AppText weight="medium" size={16} color={colors.onColor}>
          {t('driver.accept')}
        </AppText>
      </PressableScale>
    </View>
  );
}

/** An offer on الشغل: lamha's white offer card with "مشوار جديد #code" on top. */
export function OfferCard({ offer }: { offer: DriverOffer }) {
  const styles = useStyles();
  const t = useT();
  const answer = useAnswerOffer();
  return (
    <View accessibilityLabel={t('driver.offerTitle', { code: offer.code })} style={styles.card}>
      <AppText weight="bold" size={fontSizes.listTitle + 1}>
        {t('driver.offerTitle', { code: offer.code })}
      </AppText>
      <OfferFacts offer={offer} />
      <OfferButtons offer={offer} busy={answer.busy} onAccept={() => answer.accept(offer.id)} onSkip={() => answer.skip(offer.id)} />
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  facts: { gap: spacing.md },
  perf: { marginVertical: 0 },
  stops: { gap: spacing.md },
  pin: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  box: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, padding: 10 },
  payStore: { backgroundColor: colors.primary50 },
  collect: { backgroundColor: colors.markerSoft },
  paid: { backgroundColor: colors.success50 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  button: { alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: radius.lg },
  accept: { flex: 2, backgroundColor: colors.primary },
  skip: { flex: 1, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  card: { backgroundColor: colors.sheet, borderRadius: radius.sheet, padding: 20, gap: spacing.md, ...shadows.lift },
}));
