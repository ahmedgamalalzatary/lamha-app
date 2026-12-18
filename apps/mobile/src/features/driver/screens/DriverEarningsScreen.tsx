import { type DriverEarnings, type EarningsTrip, formatMoney } from '@tawsela/shared';
import { ReceiptText } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Marked } from '@/components/Marked';
import { PressableScale } from '@/components/PressableScale';
import { Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { type TranslationKey, useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDriverEarnings } from '../api/driver';
import { cairoTime } from '../components/parts';

/** 0 (Sunday) to 6 of a "YYYY-MM-DD" day. */
const weekdayOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/**
 * أرباحي (L9 #26, lamha r03): كشف النهارده as a receipt (his trips' fees, the tips "بتوصلك كاملة من
 * غير خصم", and "ليك النهارده" highlighted), الأسبوع ده as a bar per day (tap one to read its total),
 * and مشاوير النهارده. [Owner, 2026-11-28] No bonus row and no cash pay-in card; lamha's rating line
 * is left out (riders are not rated).
 */
export function DriverEarningsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const user = useSession((s) => s.user);
  const earnings = useDriverEarnings();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar back={false} title={t('earnings.title')} subtitle={user ? `${user.firstName} ${user.lastName}`.trim() : undefined} />
      {earnings.isPending ? (
        <View style={styles.content}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : earnings.isError ? (
        <View style={styles.content}>
          <AppText color={colors.dangerText}>{errorMessage(earnings.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void earnings.refetch()} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<PullToRefresh refreshing={earnings.isRefetching} onRefresh={() => void earnings.refetch()} />}
        >
          <Statement data={earnings.data} />
          <Week data={earnings.data} />
          <AppText accessibilityRole="header" weight="semibold" size={fontSizes.listTitle - 1} style={styles.heading}>
            {t('earnings.list')}
          </AppText>
          {earnings.data.list.length === 0 ? (
            <EmptyState icon={ReceiptText} title={t('earnings.empty')} />
          ) : (
            <View style={styles.list}>
              {earnings.data.list.map((trip, i) => (
                <TripRow key={trip.id} trip={trip} first={i === 0} />
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Statement({ data }: { data: DriverEarnings }) {
  const t = useT();
  const locale = useLocale();
  const total = formatMoney(data.total, locale);
  return (
    <Receipt>
      <AppText weight="semibold" size={fontSizes.listTitle - 1}>
        {t('earnings.statement')}
      </AppText>
      <ReceiptRow label={t('earnings.trips', { count: data.trips })} amount={data.fees} />
      <ReceiptRow label={t('earnings.tips')} amount={data.tips} tone="success" note={t('earnings.tipsNote')} />
      <Perforation />
      <View accessible accessibilityLabel={`${t('earnings.total')} ${total}`}>
        <ReceiptRow
          label={
            <Marked>
              <AppText weight="bold">{t('earnings.total')}</AppText>
            </Marked>
          }
          amount={data.total}
          bold
        />
      </View>
    </Receipt>
  );
}

function Week({ data }: { data: DriverEarnings }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const last = data.week.length - 1;
  const [picked, setPicked] = useState(last);
  const shown = data.week[Math.min(picked, last)];
  const max = Math.max(1, ...data.week.map((d) => d.total));
  const name = (i: number) => (i === last ? t('earnings.today') : t(`earnings.day${weekdayOf(data.week[i]!.day)}` as TranslationKey));
  if (!shown) return null;
  const amount = formatMoney(shown.total, locale);
  return (
    <View style={styles.card}>
      <AppText weight="semibold" size={fontSizes.listTitle - 1}>
        {t('earnings.week')}
      </AppText>
      <View accessible accessibilityLabel={`${t('earnings.week')}: ${amount} ${name(picked)}`} style={styles.weekTotal}>
        <AppText weight="bold" size={24}>
          {amount}
        </AppText>
        <AppText size={13} color={colors.ink3}>
          {name(picked)}
        </AppText>
      </View>
      <View style={styles.bars}>
        {data.week.map((d, i) => {
          const on = i === picked;
          return (
            <PressableScale
              key={d.day}
              accessibilityRole="button"
              accessibilityLabel={`${name(i)}: ${formatMoney(d.total, locale)}`}
              accessibilityState={{ selected: on }}
              onPress={() => setPicked(i)}
              scaleTo={0.96}
              style={styles.barSlot}
            >
              <View style={[styles.bar, { height: `${Math.max(4, (d.total / max) * 100)}%`, backgroundColor: on ? colors.success : colors.success50 }]} />
            </PressableScale>
          );
        })}
      </View>
      <View style={styles.names}>
        {data.week.map((d, i) => (
          <AppText key={d.day} size={10.5} weight={i === picked ? 'semibold' : 'regular'} color={i === picked ? colors.ink : colors.ink3} numberOfLines={1} style={styles.name}>
            {name(i)}
          </AppText>
        ))}
      </View>
    </View>
  );
}

function TripRow({ trip, first }: { trip: EarningsTrip; first: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const where = trip.area ? `${trip.store} ← ${trip.area}` : trip.store;
  const meta = [`#${trip.code}`, cairoTime(trip.deliveredAt), trip.km !== null ? t('earnings.km', { km: trip.km }) : null].filter(Boolean).join(' • ');
  const fee = formatMoney(trip.fee, locale);
  const tip = trip.tip > 0 ? t('earnings.tip', { amount: trip.tip }) : null;
  return (
    <View accessible accessibilityLabel={[where, meta, fee, tip].filter(Boolean).join(t('common.comma'))} style={[styles.trip, !first && styles.tripRule]}>
      <View style={styles.grow}>
        <AppText weight="medium">{where}</AppText>
        <AppText size={fontSizes.caption} color={colors.ink3}>
          {meta}
        </AppText>
      </View>
      <View style={styles.end}>
        <AppText weight="semibold">{fee}</AppText>
        {tip ? (
          <AppText size={12} color={colors.successText}>
            {tip}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  skeleton: { height: 220, borderRadius: radius.card },
  heading: { marginTop: spacing.sm },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 2, padding: spacing.lg, ...shadows.sheet },
  weekTotal: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: spacing.sm },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, height: 112, marginTop: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { borderTopStartRadius: 4, borderTopEndRadius: 4 },
  names: { flexDirection: 'row', gap: spacing.sm, marginTop: 6 },
  name: { flex: 1, textAlign: 'center' },
  list: { backgroundColor: colors.sheet, borderRadius: radius.lg + 2, overflow: 'hidden', ...shadows.sheet },
  trip: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: 14 },
  tripRule: { borderTopWidth: 1, borderTopColor: colors.line },
  grow: { flex: 1, minWidth: 0 },
  end: { alignItems: 'flex-end' },
}));
