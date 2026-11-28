import {
  canReorder,
  cashDue,
  type CustomerOrderDetails,
  customerStatusLabel,
  customerSteps,
  formatMoney,
} from "@tawsela/shared";
import { router, useLocalSearchParams } from "expo-router";
import {
  Check,
  CircleCheck,
  IdCard,
  MapPin,
  RotateCcw,
  Star,
} from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Marked } from "@/components/Marked";
import { Leader, Perforation, Receipt, ReceiptRow } from "@/components/Receipt";
import { Skeleton } from "@/components/Skeleton";
import { Stamp } from "@/components/Stamp";
import { StoreLogo } from "@/components/StoreLogo";
import { TopBar } from "@/components/TopBar";
import { mediaUrl } from "@/core/api/client";
import { errorMessage } from "@/core/api/error-message";
import { type TranslationKey, useLocale, useT } from "@/core/i18n";
import { colors, radius, shadows, spacing } from "@/core/theme";
import { liveWords } from "@/features/home/components/LiveOrderStrip";
import {
  LineChoices,
  orderDate,
  orderTime,
  useWhen,
} from "@/features/partner/components/parts";
import { RequestDetails } from "@/features/partner/components/RequestParts";
import { useMyOrder } from "../api/orders";
import { ProblemSheet } from "../components/ProblemSheet";
import { useReorder } from "../hooks/useReorder";

/**
 * "تفاصيل الطلب" (contract §8.8) in lamha's look (L4, c19). Delivered: the plain page — "تم التوصيل",
 * the store with the date, time and number, عنوان التوصيل, معلومات المندوب, the lines and totals, then
 * "اطلبه تاني", "في مشكلة؟" and "قيّم الطلب" (or the stars given). Any other status: a receipt with where
 * the order is (title and stamp) and its stamped steps, the delivery man once one has it, then the bill
 * on a second receipt. No service fee (owner, 2026-11-25); no live map (§15.2).
 */
export function CustomerOrderScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useMyOrder(Number(id));

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[
        styles.screen,
        order.data?.status === "delivered" && styles.white,
      ]}
    >
      <TopBar
        title={t("orders.detailsTitle")}
        tone={order.data?.status === "delivered" ? "clear" : "paper"}
      />
      {order.isPending ? (
        <View style={styles.content}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : order.isError ? (
        <View style={styles.content}>
          <AppText color={colors.danger}>{errorMessage(order.error)}</AppText>
          <Button
            label={t("common.retry")}
            variant="secondary"
            onPress={() => void order.refetch()}
          />
        </View>
      ) : order.data.status === "delivered" ? (
        <Delivered order={order.data} />
      ) : (
        <Running order={order.data} />
      )}
    </SafeAreaView>
  );
}

/** A titled block of the delivered page, under a rule, with its icon on the far side. */
function Block({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <AppText weight="bold" size={17} style={styles.grow}>
          {title}
        </AppText>
        {icon}
      </View>
      {children}
    </View>
  );
}

function Row({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <View style={styles.row}>
      <AppText
        size={strong ? 17 : 15}
        weight={strong ? "bold" : "regular"}
        color={muted ? colors.ink2 : colors.ink}
        style={styles.grow}
      >
        {label}
      </AppText>
      <AppText
        size={strong ? 17 : 15}
        weight={strong || muted ? "bold" : "semibold"}
        color={strong || muted ? colors.ink : colors.ink3}
      >
        {value}
      </AppText>
    </View>
  );
}

/** The delivered order's plain page (c19-order). */
function Delivered({ order: o }: { order: CustomerOrderDetails }) {
  const t = useT();
  const locale = useLocale();
  const when = useWhen();
  const money = (n: number) => formatMoney(n, locale);
  const [problem, setProblem] = useState(false);
  // A new key on each opening: the sheet starts empty.
  const [round, setRound] = useState(0);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.okPill}>
        <CircleCheck size={18} color={colors.success} />
        <AppText weight="semibold" color={colors.success}>
          {customerStatusLabel(o.status, o.mode, locale)}
        </AppText>
      </View>

      <View style={styles.row}>
        <StoreLogo
          name={o.store.name}
          logo={mediaUrl(o.store.logo)}
          size={64}
        />
        <View style={styles.grow}>
          <AppText weight="bold" size={20}>
            {o.store.name}
          </AppText>
          <AppText
            size={13.5}
            color={colors.ink3}
          >{`${orderDate(o.createdAt)} • ${orderTime(o.createdAt)}`}</AppText>
          <AppText size={13.5} color={colors.ink3}>
            {t("orders.number", { code: o.code })}
          </AppText>
        </View>
      </View>

      <Block
        title={o.mode === "delivery" ? t("orders.address") : t("cart.pickup")}
        icon={<MapPin size={20} color={colors.primary} />}
      >
        <AppText size={14.5} color={colors.ink2}>
          {o.mode === "delivery" ? o.addressText : o.store.name}
        </AppText>
      </Block>

      {o.driver ? (
        <Block
          title={t("orders.driverInfo")}
          icon={<IdCard size={20} color={colors.primary} />}
        >
          <View>
            <AppText size={12.5} color={colors.ink3}>
              {t("orders.driverName")}
            </AppText>
            <AppText weight="semibold" size={16}>
              {o.driver.name}
            </AppText>
          </View>
        </Block>
      ) : null}

      <Block title={t("orders.detailsTitle")}>
        {o.request ? <RequestDetails request={o.request} /> : null}
        {o.lines.map((line) => (
          <View key={line.id} style={styles.lineRow}>
            <View style={styles.grow}>
              <AppText size={15}>
                {t("partner.line", {
                  quantity: line.quantity,
                  name: line.name,
                })}
              </AppText>
              <LineChoices line={line} />
            </View>
            <AppText color={colors.ink3}>
              {money(line.unitPrice * line.quantity)}
            </AppText>
          </View>
        ))}
        <View style={styles.rule} />
        <Row label={t("orders.subtotal")} value={money(o.itemsTotal)} />
        {o.mode === "delivery" ? (
          <Row label={t("orders.deliveryFee")} value={money(o.deliveryFee)} />
        ) : null}
        {o.couponDiscount > 0 ? (
          <Row
            label={t("checkout.couponDiscount")}
            value={`-${money(o.couponDiscount)}`}
          />
        ) : null}
        {o.walletPaid - o.invitePaid > 0 ? (
          <Row
            label={t("wallet.paid")}
            value={`-${money(o.walletPaid - o.invitePaid)}`}
          />
        ) : null}
        {o.invitePaid > 0 ? (
          <Row
            label={t("wallet.invitePaid")}
            value={`-${money(o.invitePaid)}`}
          />
        ) : null}
        {o.pointsPaid > 0 ? (
          <Row
            label={`${t("points.paid")} (${t("points.count", { count: o.pointsSpent })})`}
            value={`-${money(o.pointsPaid)}`}
          />
        ) : null}
        {o.tip > 0 ? (
          <Row label={t("checkout.tipLine")} value={money(o.tip)} />
        ) : null}
        <View style={styles.rule} />
        <Row label={t("orders.total")} value={money(cashDue(o))} strong />
        <Row
          label={t("orders.paymentMethod")}
          value={t(cashDue(o) === 0 ? "wallet.paidInFull" : "checkout.cash")}
          muted
        />
        <Row
          label={t(
            o.mode === "delivery" ? "orders.deliveryTime" : "orders.pickupTime",
          )}
          value={when(o.scheduledFor)}
          muted
        />
      </Block>

      <View style={styles.actions}>
        <View style={styles.pair}>
          {canReorder(o.status) && !o.request ? <Reorder order={o} /> : null}
          <Button
            label={t("orders.help")}
            variant="outline"
            onPress={() => {
              setRound((r) => r + 1);
              setProblem(true);
            }}
            style={styles.grow}
          />
        </View>
        {o.rating ? (
          <View
            accessible
            accessibilityLabel={t("rating.yours", { count: o.rating.stars })}
            style={styles.rated}
          >
            <AppText weight="semibold" style={styles.grow}>
              {t("rating.yoursTitle")}
            </AppText>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                size={20}
                color={n <= o.rating!.stars ? colors.star : colors.starEmpty}
                fill={n <= o.rating!.stars ? colors.star : "transparent"}
              />
            ))}
          </View>
        ) : (
          <Button
            label={t("rating.rate")}
            onPress={() =>
              router.push({
                pathname: "/rate/[id]",
                params: { id: String(o.id) },
              })
            }
          />
        )}
      </View>
      <ProblemSheet
        key={round}
        order={o}
        visible={problem}
        onClose={() => setProblem(false)}
      />
    </ScrollView>
  );
}

/** An order on its way, or one that ended without delivery: where it is, then its bill. */
function Running({ order: o }: { order: CustomerOrderDetails }) {
  const t = useT();
  const locale = useLocale();
  const when = useWhen();
  const [problem, setProblem] = useState(false);
  // A new key on each opening: the sheet starts empty.
  const [round, setRound] = useState(0);
  const over = o.status === "cancelled" || o.status === "rejected";
  const steps = customerSteps(o.status, o.mode);
  const words = over ? null : liveWords(o);
  const stamp: TranslationKey = over
    ? o.status === "rejected"
      ? "orders.stamp.rejected"
      : "orders.stamp.cancelled"
    : words!.stamp;
  const due = cashDue(o);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Receipt top>
        <View style={styles.statusHead}>
          <View style={styles.grow}>
            <AppText size={13} color={colors.ink3}>
              {t("live.order", { code: o.code, store: o.store.name })}
            </AppText>
            <AppText weight="bold" size={20}>
              {words
                ? t(words.title)
                : customerStatusLabel(o.status, o.mode, locale)}
            </AppText>
          </View>
          <Stamp
            key={o.status}
            label={t(stamp)}
            tone={
              over
                ? "danger"
                : o.status === "pending_review"
                  ? "primary"
                  : "success"
            }
            animate
          />
        </View>
        {steps ? (
          <View style={styles.steps}>
            {steps.map((s) => (
              <View
                key={s.status}
                accessibilityLabel={customerStatusLabel(
                  s.status,
                  o.mode,
                  locale,
                )}
                accessibilityState={{ selected: s.state === "current" }}
                style={styles.row}
              >
                <View
                  style={[
                    styles.dot,
                    s.state === "done"
                      ? styles.dotDone
                      : s.state === "current"
                        ? styles.dotCurrent
                        : null,
                  ]}
                >
                  {s.state === "done" ? (
                    <Check size={14} color={colors.sheet} strokeWidth={3} />
                  ) : s.state === "current" ? (
                    <View style={styles.dotCore} />
                  ) : null}
                </View>
                <AppText
                  size={14.5}
                  weight={s.state === "current" ? "semibold" : "regular"}
                  color={s.state === "next" ? colors.ink3 : colors.ink}
                >
                  {customerStatusLabel(s.status, o.mode, locale)}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Receipt>

      {o.driver ? (
        <View style={styles.card}>
          <IdCard size={22} color={colors.primary} />
          <View style={styles.grow}>
            <AppText size={12.5} color={colors.ink3}>
              {t("orders.driverInfo")}
            </AppText>
            <AppText weight="semibold" size={15}>
              {o.driver.name}
            </AppText>
          </View>
        </View>
      ) : null}

      <Receipt>
        <View style={styles.row}>
          <StoreLogo
            name={o.store.name}
            logo={mediaUrl(o.store.logo)}
            size={36}
          />
          <View style={styles.grow}>
            <AppText weight="semibold" size={15}>
              {t("orders.bill")}
            </AppText>
            <AppText size={12.5} color={colors.ink3}>
              {o.mode === "delivery" ? o.addressText : t("cart.pickup")}
            </AppText>
          </View>
        </View>
        <Perforation />
        {o.request ? <RequestDetails request={o.request} /> : null}
        {o.request && !o.request.priced ? (
          <AppText color={colors.danger}>{t("pharmacy.priceLater")}</AppText>
        ) : null}
        {o.lines.map((line) => (
          <View key={line.id} style={styles.billLine}>
            <View style={styles.leaderRow}>
              <AppText size={14.5}>
                {t("partner.line", {
                  quantity: line.quantity,
                  name: line.name,
                })}
              </AppText>
              <Leader />
              <AppText size={14.5}>
                {formatMoney(line.unitPrice * line.quantity, locale)}
              </AppText>
            </View>
            <LineChoices line={line} />
          </View>
        ))}
        <Perforation />
        <ReceiptRow label={t("orders.subtotal")} amount={o.itemsTotal} />
        {o.mode === "delivery" ? (
          <ReceiptRow label={t("orders.deliveryFee")} amount={o.deliveryFee} />
        ) : null}
        {o.couponDiscount > 0 ? (
          <ReceiptRow
            label={t("checkout.couponDiscount")}
            amount={-o.couponDiscount}
            tone="success"
          />
        ) : null}
        {o.walletPaid - o.invitePaid > 0 ? (
          <ReceiptRow
            label={t("wallet.paid")}
            amount={-(o.walletPaid - o.invitePaid)}
            tone="success"
          />
        ) : null}
        {o.invitePaid > 0 ? (
          <ReceiptRow
            label={t("wallet.invitePaid")}
            amount={-o.invitePaid}
            tone="success"
          />
        ) : null}
        {o.pointsPaid > 0 ? (
          <ReceiptRow
            label={t("points.paid")}
            amount={-o.pointsPaid}
            tone="success"
          />
        ) : null}
        {o.tip > 0 ? (
          <ReceiptRow label={t("checkout.tipLine")} amount={o.tip} />
        ) : null}
        <View style={styles.leaderRow}>
          <Marked>
            <AppText weight="bold" size={17}>
              {t("orders.grandTotal")}
            </AppText>
          </Marked>
          <Leader />
          <AppText weight="bold" size={17}>
            {formatMoney(due, locale)}
          </AppText>
        </View>
        <AppText size={12.5} color={colors.ink3}>
          {[
            t("orders.payLine", {
              method: t(due === 0 ? "wallet.paidInFull" : "checkout.cash"),
            }),
            o.scheduledFor
              ? t("orders.scheduledLine", { when: when(o.scheduledFor) })
              : null,
          ]
            .filter(Boolean)
            .join(" • ")}
        </AppText>
      </Receipt>

      <View style={styles.pair}>
        {canReorder(o.status) && !o.request ? <Reorder order={o} /> : null}
        <Button
          label={t("orders.help")}
          variant="outline"
          onPress={() => {
            setRound((r) => r + 1);
            setProblem(true);
          }}
          style={styles.grow}
        />
      </View>
      <ProblemSheet
        key={round}
        order={o}
        visible={problem}
        onClose={() => setProblem(false)}
      />
    </ScrollView>
  );
}

function Reorder({ order }: { order: CustomerOrderDetails }) {
  const t = useT();
  const reorder = useReorder(order);
  return (
    <Button
      label={t("orders.reorder")}
      variant="secondary"
      icon={RotateCcw}
      loading={reorder.busy}
      onPress={() => void reorder.run()}
      style={styles.grow}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  white: { backgroundColor: colors.sheet },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  page: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  skeleton: { height: 400, borderRadius: radius.md },
  okPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.success50,
  },
  block: {
    gap: spacing.sm,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  grow: { flex: 1 },
  lineRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  rule: { height: 1, backgroundColor: colors.line, marginVertical: spacing.xs },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  pair: { flexDirection: "row", gap: spacing.sm },
  rated: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.paper,
  },
  statusHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  steps: { gap: 10, marginTop: spacing.lg },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: "dotted",
    borderColor: colors.leader,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: {
    backgroundColor: colors.success,
    borderColor: colors.success,
    borderStyle: "solid",
  },
  dotCurrent: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    borderStyle: "solid",
  },
  dotCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.sheet,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 18,
    backgroundColor: colors.sheet,
    ...shadows.sheet,
  },
  billLine: { gap: 2, marginBottom: 6 },
  leaderRow: { flexDirection: "row", alignItems: "baseline" },
});
