import type { DriverOffer } from '@tawsela/shared';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Vibration, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDriverOffers, useDriverShift, useIgnoreOffer } from '../api/driver';
import { useIgnoredOffers } from '../hooks/ignored';
import { useDriverLive } from '../hooks/live';
import { useDeliveryTracking } from '../tracking';
import { OfferButtons, OfferFacts, useAnswerOffer, useNow, useRefusalSaid } from './parts';

/** A ring for an offer: vibration only for now; the sound comes with notifications (Phase 16). */
const RING = [0, 500, 250, 500];

/** Mounted once in the driver area: the live connection, live tracking while an order is on the way (§10), and the offer popup over every tab. */
export function DriverLive() {
  useDriverLive();
  useDeliveryTracking();
  return <OfferPopup />;
}

/**
 * A new order pops up for every working delivery man at once [Owner, 2026-11-25]; the first to
 * accept takes it. It counts down the offer time (60 s); when nobody took it, it rings and shows
 * again; a whole countdown with no answer is a refusal (owner, 2026-12-31, useIgnoredOffers). Closing it
 * (back button) leaves it on الرئيسية until the next round. In lamha's offer card (r01b) at the bottom, with the countdown ring.
 */
function OfferPopup() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const shift = useDriverShift();
  const offers = useDriverOffers();
  const answer = useAnswerOffer();
  const list = offers.data ?? [];
  const now = useNow(list.length > 0);
  const seconds = shift.data?.offerSeconds ?? 60;
  const [closed, setClosed] = useState<ReadonlyMap<number, number>>(new Map());

  const roundOf = (o: DriverOffer) => Math.max(0, Math.floor((now - Date.parse(o.offeredAt)) / (seconds * 1000)));
  const offer = list.find((o) => closed.get(o.id) !== roundOf(o));
  const round = offer ? roundOf(offer) : -1;
  const shown = offer ? `${offer.id}:${round}` : null;
  const ignore = useIgnoreOffer();
  const said = useRefusalSaid();
  // A request that failed is dropped: the offer comes back and may count then.
  const seen = useIgnoredOffers({ offer, round, seconds, open: list, onIgnored: (id) => void ignore.mutateAsync(id).then(said, () => undefined) });

  // Rings when an offer shows, and again each time it comes back.
  useEffect(() => {
    if (shown) Vibration.vibrate(RING);
  }, [shown]);

  if (!offer) return null;
  const left = Math.ceil(seconds - ((now - Date.parse(offer.offeredAt)) / 1000 - round * seconds));
  const close = () => {
    seen.closed(offer.id);
    setClosed((m) => new Map(m).set(offer.id, round));
  };

  const shownLeft = Math.max(1, left);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.head}>
            <View style={styles.grow}>
              <AppText accessibilityRole="header" weight="bold" size={fontSizes.sectionTitle + 1}>
                {t('driver.offerTitle', { code: offer.code })}
              </AppText>
              <AppText size={12.5} color={colors.ink2}>
                {t('driver.offerEnds', { seconds: shownLeft })}
              </AppText>
            </View>
            <Countdown left={shownLeft} of={seconds} />
          </View>
          <OfferFacts offer={offer} />
          <OfferButtons
            offer={offer}
            busy={answer.busy}
            onAccept={() => {
              seen.dropped(offer.id);
              answer.accept(offer.id);
            }}
            onSkip={() => {
              close();
              seen.dropped(offer.id);
              answer.skip(offer.id);
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const R = 16;
const ROUND = 2 * Math.PI * R;

/** lamha's countdown ring: the pen arc shrinks as the offer's seconds run out. */
function Countdown({ left, of }: { left: number; of: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.ring} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={56} height={56} viewBox="0 0 36 36" style={StyleSheet.absoluteFill}>
        <Circle cx={18} cy={18} r={R} fill="none" stroke={colors.line} strokeWidth={3} />
        <Circle
          cx={18}
          cy={18}
          r={R}
          fill="none"
          stroke={colors.primaryIcon}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={ROUND}
          strokeDashoffset={ROUND * (1 - Math.min(1, left / of))}
          transform="rotate(-90 18 18)"
        />
      </Svg>
      <AppText weight="bold" size={17}>
        {left}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end', padding: spacing.md },
  card: { backgroundColor: colors.sheet, borderRadius: radius.sheet, padding: 20, gap: spacing.md, ...shadows.lift },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  grow: { flex: 1 },
  ring: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
}));
