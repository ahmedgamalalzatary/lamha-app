import { formatAmount, type StorePage } from "@tawsela/shared";
import { type Href, router } from "expo-router";
import { Bike, type LucideIcon, Tag, Ticket } from "lucide-react-native";
import type { ReactNode } from "react";
import {
  View,
  useWindowDimensions,
} from "react-native";
import { AppText } from "@/components/AppText";
import { SideScroll } from "@/components/SideScroll";
import { PressableScale } from "@/components/PressableScale";
import { toast } from "@/components/Toast";
import { useLocale, useT } from "@/core/i18n";
import { fontSizes, radius, sizes, spacing } from "@/core/theme";
import { createStyles, useTheme } from "@/core/theme-mode";
import { discountText, voucherText } from "@/features/offers/offer-text";

/**
 * The offer cards under a store's info row (contract §8.4, restaurant-store-top-info-offer-cards,
 * market-store-top-free-delivery-offers), side by side: the voucher (عرض القسائم opens قسائمي), the
 * free delivery, and the product discounts (عرض المنتجات opens them as one grid).
 */
export function OfferCards({
  store,
  onVouchers,
}: {
  store: StorePage;
  onVouchers: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const { width } = useWindowDimensions();
  const free = store.offers.freeDeliveryFrom;
  const voucher = store.vouchers[0];
  const cards: { key: string; node: ReactNode }[] = [];
  if (voucher) {
    cards.push({
      key: "voucher",
      node: (
        <Card
          icon={Ticket}
          tint={colors.violet}
          tile={colors.violet50}
          title={voucherText(t, voucher, locale)}
          note={t("offers.vouchersAvailable")}
          action={t("offers.viewVouchers")}
          onPress={onVouchers}
        />
      ),
    });
  }
  if (free !== null) {
    const amount = formatAmount(free, locale);
    const note =
      free > 0
        ? t("offers.freeFromNote", { amount })
        : t("offers.freeAlwaysNote");
    cards.push({
      key: "free",
      node: (
        <Card
          icon={Bike}
          tint={colors.successText}
          tile={colors.success50}
          title={
            free > 0 ? t("offers.freeFrom", { amount }) : t("offers.freeAlways")
          }
          note={note}
          action={t("offers.moreInfo")}
          // [Open] Tawsilty's "المزيد من المعلومات" sheet is not captured; the rule is the whole story.
          onPress={() => toast.show(note, "hint")}
        />
      ),
    });
  }
  if (store.offers.discount) {
    cards.push({
      key: "discount",
      node: (
        <Card
          icon={Tag}
          tint={colors.dangerText}
          tile={colors.danger50}
          title={discountText(t, store.offers.discount, locale)}
          action={t("offers.viewProducts")}
          onPress={() =>
            router.push(`/store/${store.id}/products?offers=1` as Href)
          }
        />
      ),
    });
  }
  if (!cards.length) return null;
  // One card spans the page; more scroll sideways, the next one peeking in.
  const cardWidth = cards.length === 1 ? width - spacing.lg * 2 : width * 0.68;
  return (
    <SideScroll
      showsHorizontalScrollIndicator={false}
      style={styles.strip}
      contentContainerStyle={styles.row}
    >
      {cards.map((card) => (
        <View key={card.key} style={{ width: cardWidth }}>
          {card.node}
        </View>
      ))}
    </SideScroll>
  );
}

function Card({
  icon: Icon,
  tint,
  tile,
  title,
  note,
  action,
  onPress,
}: {
  icon: LucideIcon;
  tint: string;
  tile: string;
  title: string;
  note?: string;
  action: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={[styles.tile, { backgroundColor: tile }]}>
          <Icon size={18} color={tint} />
        </View>
        <View style={styles.text}>
          <AppText weight="bold" size={fontSizes.body}>
            {title}
          </AppText>
          {note ? (
            <AppText color={colors.ink3} size={fontSizes.caption}>
              {note}
            </AppText>
          ) : null}
        </View>
      </View>
      {/* A ticket's cut-outs at the dashed line (owner's reference, image 49). */}
      <View style={styles.tear}>
        <View style={[styles.notchClip, styles.notchClipStart]}>
          <View style={[styles.notch, styles.notchStart]} />
        </View>
        <View style={styles.dash} />
        <View style={[styles.notchClip, styles.notchClipEnd]}>
          <View style={[styles.notch, styles.notchEnd]} />
        </View>
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={action}
        onPress={onPress}
        hitSlop={8}
        style={styles.action}
      >
        <AppText
          weight="semibold"
          size={fontSizes.caption}
          style={styles.underline}
        >
          {action}
        </AppText>
      </PressableScale>
    </View>
  );
}

const NOTCH = 22;

const useStyles = createStyles(({ colors }) => ({
  // White like the store's top (owner's reference, image 49).
  strip: { backgroundColor: colors.sheet },
  row: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  card: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.ticketLine,
    borderRadius: radius.lg,
    backgroundColor: colors.sheet,
  },
  top: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    alignItems: "center",
  },
  tile: {
    width: sizes.icon,
    height: sizes.icon,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2, alignItems: "flex-start" },
  tear: { height: NOTCH, justifyContent: "center" },
  dash: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.ticketLine,
    marginHorizontal: NOTCH / 2 + spacing.sm,
  },
  // The cut-outs: a half-width box over the card's edge (covering its border there) holding a circle of
  // the page's colour centred on that edge, so only the inner half shows and no border line crosses it.
  notchClip: {
    position: "absolute",
    top: 0,
    width: NOTCH / 2 + 1,
    height: NOTCH,
    overflow: "hidden",
  },
  notchClipStart: { left: -1 },
  notchClipEnd: { right: -1 },
  notch: {
    position: "absolute",
    top: 0,
    width: NOTCH,
    height: NOTCH,
    borderRadius: NOTCH / 2,
    borderWidth: 1,
    borderColor: colors.ticketLine,
    backgroundColor: colors.sheet,
  },
  notchStart: { left: -NOTCH / 2 },
  notchEnd: { right: -NOTCH / 2 },
  action: {
    paddingHorizontal: spacing.md,
    paddingTop: 2,
    paddingBottom: spacing.sm,
    alignItems: "flex-start",
  },
  underline: { textDecorationLine: "underline" },
}));
