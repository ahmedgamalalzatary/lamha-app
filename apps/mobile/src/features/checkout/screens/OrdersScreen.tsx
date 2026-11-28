import {
  canReorder,
  customerStatusLabel,
  formatMoney,
  type MyOrder,
} from "@tawsela/shared";
import { router } from "expo-router";
import { ReceiptText, RotateCcw } from "lucide-react-native";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { PressableScale } from "@/components/PressableScale";
import { Receipt } from "@/components/Receipt";
import { Skeleton } from "@/components/Skeleton";
import { Stamp } from "@/components/Stamp";
import { StoreLogo } from "@/components/StoreLogo";
import { TopBar } from "@/components/TopBar";
import { mediaUrl } from "@/core/api/client";
import { useLocale, useT } from "@/core/i18n";
import { colors, radius, shadows, spacing } from "@/core/theme";
import {
  isLive,
  liveProgress,
  liveWords,
} from "@/features/home/components/LiveOrderStrip";
import { useReorder } from "@/features/orders/hooks/useReorder";
import { orderDate, orderTime } from "@/features/partner/components/parts";
import { useMyOrders } from "../api/checkout";

/**
 * طلباتي (contract §8.8) in lamha's look (L4, c07-orders): "شغالة دلوقتي" holds the orders on their way
 * as small receipts with their stamp and a filling bar; "اللي فات" lists the rest on one white card:
 * logo, store, "ملغي"/"اترفض", the date and time with the items' names, the money, and ↻ (اطلبه تاني)
 * on a finished order of products. Empty: "لسه مطلبتش حاجة" with "اطلب دلوقتي". A row opens the order;
 * the status changes live (CustomerLive).
 */
export function OrdersScreen() {
  const t = useT();
  const orders = useMyOrders();
  const live = orders.data?.filter((o) => isLive(o.status)) ?? [];
  const past = orders.data?.filter((o) => !isLive(o.status)) ?? [];

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <TopBar title={t("tabs.orders")} back={false} />
      {orders.isPending ? (
        <View style={styles.content}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : orders.isError ? (
        <View style={styles.center}>
          <AppText color={colors.danger}>{t("orders.loadFailed")}</AppText>
          <Button
            label={t("common.retry")}
            variant="secondary"
            onPress={() => void orders.refetch()}
          />
        </View>
      ) : orders.data.length === 0 ? (
        <View style={styles.center}>
          <EmptyState
            icon={ReceiptText}
            title={t("orders.empty")}
            message={t("orders.emptyMessage")}
            action={{
              label: t("orders.startOrdering"),
              onPress: () => router.navigate("/customer"),
            }}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={orders.isRefetching}
              onRefresh={() => void orders.refetch()}
            />
          }
        >
          {live.length ? (
            <View style={styles.section}>
              <AppText weight="semibold" size={15} color={colors.ink2}>
                {t("orders.live")}
              </AppText>
              {live.map((o) => (
                <LiveCard key={o.id} order={o} />
              ))}
            </View>
          ) : null}
          {past.length ? (
            <View style={styles.section}>
              <AppText weight="semibold" size={15} color={colors.ink2}>
                {t("orders.past")}
              </AppText>
              <View style={styles.list}>
                {past.map((o, i) => (
                  <PastRow key={o.id} order={o} first={i === 0} />
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/** An order on its way: the store, its status, the money, the stamp and the bar. */
function LiveCard({ order: o }: { order: MyOrder }) {
  const t = useT();
  const locale = useLocale();
  const { stamp } = liveWords(o);
  const progress = liveProgress(o.status);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t("orders.code", { code: o.code })}
      onPress={() => router.push(`/order/${o.id}`)}
      scaleTo={0.98}
    >
      <Receipt style={styles.liveBody}>
        <View style={styles.row}>
          <StoreLogo
            name={o.store.name}
            logo={mediaUrl(o.store.logo)}
            size={42}
          />
          <View style={styles.grow}>
            <AppText weight="semibold" size={15.5} numberOfLines={1}>
              {o.store.name}
            </AppText>
            <AppText size={13} color={colors.ink2}>
              {customerStatusLabel(o.status, o.mode, locale)}
            </AppText>
            <AppText size={13.5} weight="medium">
              {formatMoney(o.total, locale)}
            </AppText>
          </View>
          <Stamp
            key={o.status}
            label={t(stamp)}
            tone={o.status === "pending_review" ? "primary" : "success"}
            size="sm"
            animate
          />
        </View>
        <View style={styles.track}>
          <View
            style={[styles.fill, { width: `${Math.max(3, progress * 100)}%` }]}
          />
        </View>
      </Receipt>
    </PressableScale>
  );
}

/** A finished order: the row opens it; ↻ puts it back in the store's cart. */
function PastRow({ order: o, first }: { order: MyOrder; first: boolean }) {
  const t = useT();
  const locale = useLocale();
  const over = o.status === "cancelled" || o.status === "rejected";
  const what = o.names.length
    ? o.names.join("، ")
    : t("orders.items", { count: o.count });
  return (
    <View style={[styles.pastRow, !first && styles.divider]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("orders.code", { code: o.code })}
        onPress={() => router.push(`/order/${o.id}`)}
        style={styles.pastMain}
      >
        <StoreLogo
          name={o.store.name}
          logo={mediaUrl(o.store.logo)}
          size={42}
        />
        <View style={styles.grow}>
          <View style={styles.nameRow}>
            <AppText
              weight="semibold"
              size={15}
              numberOfLines={1}
              style={styles.shrink}
            >
              {o.store.name}
            </AppText>
            {over ? (
              <View style={styles.badge}>
                <AppText size={11.5} weight="medium" color={colors.danger}>
                  {customerStatusLabel(o.status, o.mode, locale)}
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText size={12.5} color={colors.ink3} numberOfLines={1}>
            {`${orderDate(o.createdAt)} ${orderTime(o.createdAt)} • ${what}`}
          </AppText>
          <AppText size={13.5} weight="medium">
            {formatMoney(o.total, locale)}
          </AppText>
        </View>
      </PressableScale>
      {/* A pharmacy request has no products to put back in a cart. */}
      {canReorder(o.status) && !o.request ? <ReorderButton order={o} /> : null}
    </View>
  );
}

function ReorderButton({ order }: { order: MyOrder }) {
  const t = useT();
  const reorder = useReorder(order);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t("orders.reorderStore", { store: order.store.name })}
      accessibilityState={{ busy: reorder.busy }}
      disabled={reorder.busy}
      onPress={() => void reorder.run()}
      hitSlop={6}
      style={styles.reorder}
    >
      <RotateCcw size={18} color={colors.primary} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  center: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.lg,
  },
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl },
  skeleton: { height: 96, borderRadius: radius.lg },
  section: { gap: spacing.sm },
  liveBody: { paddingTop: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  track: {
    height: 6,
    marginTop: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.primary50,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  list: {
    backgroundColor: colors.sheet,
    borderRadius: 18,
    overflow: "hidden",
    ...shadows.sheet,
  },
  pastRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: 14,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  pastMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  badge: {
    backgroundColor: colors.danger50,
    borderRadius: 4,
    paddingHorizontal: 6,
  },
  reorder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary50,
    alignItems: "center",
    justifyContent: "center",
  },
});
