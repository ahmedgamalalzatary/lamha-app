import DateTimePicker from '@react-native-community/datetimepicker';
import { type DriverHistoryOrder, formatMoney, orderStatusLabel } from '@tawsela/shared';
import { router } from 'expo-router';
import { CalendarDays, ReceiptText, Search } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDriverHistory } from '../api/driver';

const CAIRO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
/** "Wednesday, 18 November 2026": the card's date, in English as in the photo. */
const CARD_DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const cardDate = (iso: string) => {
  const p = Object.fromEntries(CARD_DATE.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
};

/** "YYYY-MM-DD" of the phone's own calendar day, as the picker gives it. */
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

type Field = 'from' | 'to';

/**
 * سجل الطلبات (حسابي › سجل الطلبات, Tawsilty's driver-order-history-date-range-earnings-complaint.jpg in
 * lamha's look, r02): the two date pills, the outlined pen "بحث", a white card per order (code, status
 * pill, store, "الإجمالي N منتج", the red "تقديم شكوى", the date and the earning in green) and the
 * bottom panel with اجمالي الأرباح and عدد الطلبات المكتملة. Both dates start on today and an empty
 * range reads "مفيش طلبات في الفترة دي"; a card opens the order.
 */
export function DriverHistoryScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const today = CAIRO_DAY.format(new Date());
  const [draft, setDraft] = useState({ from: today, to: today });
  const [range, setRange] = useState(draft);
  const [editing, setEditing] = useState<Field | null>(null);
  const history = useDriverHistory(range.from, range.to);

  const pick = (field: Field, date: Date) => setDraft((d) => ({ ...d, [field]: dayOf(date) }));
  // The same dates again: read them again, as the same range would not change the query.
  const search = () => (draft.from === range.from && draft.to === range.to ? void history.refetch() : setRange(draft));

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('driver.historyTitle')} />

      <View style={styles.dates}>
        <DateBox label={t('driver.historyFrom')} day={draft.from} onPress={() => setEditing('from')} />
        <DateBox label={t('driver.historyTo')} day={draft.to} onPress={() => setEditing('to')} />
      </View>
      <PressableScale accessibilityRole="button" accessibilityLabel={t('driver.historySearch')} onPress={search} style={styles.search}>
        <Search size={20} color={colors.primaryIcon} />
        <AppText weight="semibold" size={fontSizes.listTitle} color={colors.primaryText}>
          {t('driver.historySearch')}
        </AppText>
      </PressableScale>

      {history.isPending ? (
        <View style={styles.list}>
          {[0, 1].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : history.isError ? (
        <View style={styles.list}>
          <AppText color={colors.dangerText}>{errorMessage(history.error)}</AppText>
          <Button label={t('common.retry')} variant="soft" onPress={() => void history.refetch()} />
        </View>
      ) : history.data.orders.length === 0 ? (
        <EmptyState icon={ReceiptText} title={t('driver.historyEmpty')} />
      ) : (
        <FlatList
          data={history.data.orders}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={history.isRefetching} onRefresh={() => void history.refetch()} />}
          renderItem={({ item }) => <Card order={item} />}
        />
      )}

      {history.data ? <Totals earnings={history.data.earnings} delivered={history.data.delivered} /> : null}

      {editing && Platform.OS === 'android' ? (
        <DateTimePicker
          value={dateOf(draft[editing])}
          mode="date"
          maximumDate={new Date()}
          onValueChange={(_, date) => {
            setEditing(null);
            pick(editing, date);
          }}
          onDismiss={() => setEditing(null)}
        />
      ) : null}
      {Platform.OS !== 'android' ? (
        <BottomSheet visible={editing !== null} title={editing === 'to' ? t('driver.historyTo') : t('driver.historyFrom')} onClose={() => setEditing(null)}>
          {editing ? (
            <View style={styles.sheet}>
              <DateTimePicker
                testID="history-date"
                value={dateOf(draft[editing])}
                mode="date"
                display="inline"
                maximumDate={new Date()}
                onValueChange={(_, date) => pick(editing, date)}
              />
              <Button label={t('common.confirm')} onPress={() => setEditing(null)} />
            </View>
          ) : null}
        </BottomSheet>
      ) : null}
    </SafeAreaView>
  );
}

function DateBox({ label, day, onPress }: { label: string; day: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`${label} ${day}`} onPress={onPress} scaleTo={0.98} style={styles.dateBox}>
      <AppText size={fontSizes.body + 1} color={colors.ink} style={styles.grow}>
        {day}
      </AppText>
      <CalendarDays size={22} color={colors.ink3} />
    </PressableScale>
  );
}

function Card({ order: o }: { order: DriverHistoryOrder }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const delivered = o.status === 'delivered';
  const tone = delivered ? colors.successText : colors.dangerText;
  // Opening the order and تقديم شكوى are side by side, never one inside the other: a screen
  // reader can't reach a button inside another. The status pill sits above تقديم شكوى, as in the photo.
  return (
    <View style={[styles.card, !delivered && styles.cardStopped]}>
      <View style={styles.cardMain}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('driver.orderTitle', { code: o.code })}
          onPress={() => router.push(`/driver-order/${o.id}`)}
          scaleTo={0.99}
          style={[styles.grow, styles.facts]}
        >
          <AppText weight="bold" size={fontSizes.listTitle + 2}>
            {t('driver.historyOrder', { code: o.code })}
          </AppText>
          <AppText>{o.store.name}</AppText>
          <AppText size={13.5} color={colors.ink3}>
            {t('driver.historyCount', { count: o.count })}
          </AppText>
        </PressableScale>
        <View style={styles.cardSide}>
          <View style={[styles.pill, { borderColor: tone }]}>
            <AppText weight="semibold" size={12.5} color={tone}>
              {orderStatusLabel(o.status, locale)}
            </AppText>
          </View>
          <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('driver.historyComplain', { code: o.code })}
          onPress={() => router.push({ pathname: '/driver-support/[type]', params: { type: 'complaint', orderId: String(o.id), code: o.code } })}
          style={styles.complain}
        >
            <AppText weight="semibold" size={13} color={colors.dangerText}>
              {t('support.complain')}
            </AppText>
          </PressableScale>
        </View>
      </View>
      <View style={styles.cardBottom}>
        <AppText size={13.5} color={colors.ink2} style={styles.grow}>
          {cardDate(o.createdAt)}
        </AppText>
        {o.earning !== null ? (
          <AppText weight="bold" color={colors.successText}>
            {`+ ${formatMoney(o.earning, locale)}`}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

function Totals({ earnings, delivered }: { earnings: number; delivered: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  return (
    <SafeAreaView edges={['bottom']} style={styles.totals}>
      <View accessible style={styles.totalRow}>
        <AppText weight="bold" size={fontSizes.listTitle} color={colors.primaryText}>
          {t('driver.historyEarnings')}
        </AppText>
        <AppText weight="bold" size={fontSizes.listTitle}>
          {formatMoney(earnings, locale)}
        </AppText>
      </View>
      <View accessible style={styles.totalRow}>
        <AppText weight="bold" size={fontSizes.listTitle} color={colors.primaryText}>
          {t('driver.historyDelivered')}
        </AppText>
        <AppText weight="bold" size={fontSizes.listTitle}>
          {String(delivered)}
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  dates: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  dateBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    height: 50,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.xxl + spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    height: 46,
    borderWidth: 1.5,
    borderColor: colors.primaryIcon,
    borderRadius: radius.pill,
  },
  list: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  skeleton: { height: 150, borderRadius: radius.card },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 2, padding: spacing.lg, gap: spacing.md, ...shadows.sheet },
  cardStopped: { borderTopWidth: 4, borderTopColor: colors.danger50 },
  cardMain: { flexDirection: 'row', gap: spacing.md },
  cardSide: { alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  facts: { gap: 4 },
  complain: { backgroundColor: colors.sheet, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, ...shadows.sheet },
  cardBottom: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  totals: { backgroundColor: colors.sheet, borderTopStartRadius: radius.sheet, borderTopEndRadius: radius.sheet, paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.xs, ...shadows.lift },
  totalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.md, paddingBottom: spacing.sm },
  sheet: { gap: spacing.lg, paddingBottom: spacing.md },
}));
