import { useQuery } from '@tanstack/react-query';
import { cairoDay, formatMoney, presetPeriod, REPORT_PRESET_LABELS, type StoreReport } from '@tawsela/shared';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Segmented } from '@/components/Segmented';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { api } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/** The periods the phone offers; the dashboard has the full picker with two dates (D0). */
const PERIODS = ['today', 'yesterday', 'last7', 'last30', 'thisMonth'] as const;
type Period = (typeof PERIODS)[number];

/** "13:00", Latin digits (contract §7). */
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

function useStoreReport(period: Period) {
  const userId = useSession((s) => s.user?.id);
  const days = presetPeriod(period, cairoDay(new Date()));
  return useQuery({
    queryKey: ['partner', userId, 'reports', days.from, days.to],
    queryFn: () => api<StoreReport>(`/reports/store?from=${days.from}&to=${days.to}`),
    enabled: userId !== undefined,
  });
}

/** A figure: its name and its value, read out together. */
function Figure({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.figure}>
      <AppText size={12.5} color={colors.ink3}>
        {label}
      </AppText>
      <AppText weight="bold" size={18}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * التقارير (D4, demo #22), from حسابي: the store's orders in the period, the statement (sales, the
 * app's commission, its net, the cash its couriers handed over, and its rewards and penalties from
 * D5), the most ordered items and the
 * busy hours. [Open] Tawsilty's partner reports are not captured: the layout is ours.
 */
export function PartnerReportsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const [period, setPeriod] = useState<Period>('last30');
  const report = useStoreReport(period);
  const r = report.data;
  const money = (n: number) => formatMoney(n, locale);
  const busy = r ? r.hours.map((n, h) => ({ h, n })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 5) : [];

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('partner.reports')} subtitle={r?.store.name} />
      <View style={styles.periods}>
        <Segmented value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p, label: REPORT_PRESET_LABELS[p] }))} />
      </View>
      {report.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : report.isError ? (
        <View style={styles.list}>
          <AppText color={colors.dangerText}>{errorMessage(report.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void report.refetch()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<PullToRefresh refreshing={report.isRefetching} onRefresh={() => void report.refetch()} />}>
          <View style={styles.card}>
            <AppText weight="semibold" size={15}>
              {t('reports.placed', { count: r!.counts.placed })}
            </AppText>
            <View style={styles.grid}>
              <Figure label={t('reports.delivered')} value={String(r!.counts.delivered)} />
              <Figure label={t('reports.rejected')} value={String(r!.counts.rejected)} />
              <Figure label={t('reports.cancelled')} value={String(r!.counts.cancelled)} />
            </View>
          </View>
          <View style={styles.card}>
            <AppText weight="semibold" size={15}>
              {t('reports.statement')}
            </AppText>
            <View style={styles.grid}>
              <Figure label={t('reports.sales')} value={money(r!.statement.sales)} />
              <Figure label={t('reports.commission')} value={money(r!.statement.commission)} />
              <Figure label={t('reports.net')} value={money(r!.statement.net)} />
              <Figure label={t('reports.fromCouriers')} value={money(r!.statement.fromCouriers)} />
              <Figure label={t('reports.rewards')} value={money(r!.statement.rewards)} />
              <Figure label={t('reports.penalties')} value={money(r!.statement.penalties)} />
              <Figure label={t('reports.final')} value={money(r!.statement.final)} />
            </View>
            {/* D5: the rewards and penalties the app added in the period. */}
            {r!.records.map((x) => {
              const reward = x.kind === 'reward';
              const kind = `${t(reward ? 'record.reward' : 'record.penalty')}: ${x.regulation}`;
              const amount = `${reward ? '+' : '-'} ${money(x.amount)}`;
              return (
                <View key={x.id} accessible accessibilityLabel={[kind, x.reason, amount].join(t('common.comma'))} style={styles.row}>
                  <View style={styles.grow}>
                    <AppText weight="semibold">{x.reason}</AppText>
                    <AppText size={12.5} color={colors.ink3}>
                      {kind}
                    </AppText>
                  </View>
                  <AppText weight="bold" color={reward ? colors.successText : colors.dangerText}>
                    {amount}
                  </AppText>
                </View>
              );
            })}
          </View>
          <View style={styles.card}>
            <AppText weight="semibold" size={15}>
              {t('reports.topItems')}
            </AppText>
            {r!.topItems.length ? (
              r!.topItems.map((item) => (
                <View key={item.name} accessible accessibilityLabel={`${item.name}: ${item.quantity}، ${money(item.sales)}`} style={styles.row}>
                  <AppText style={styles.grow}>{item.name}</AppText>
                  <AppText weight="semibold">{item.quantity}</AppText>
                  <AppText color={colors.ink3}>{money(item.sales)}</AppText>
                </View>
              ))
            ) : (
              <AppText color={colors.ink3}>{t('reports.noneDelivered')}</AppText>
            )}
          </View>
          {busy.length ? (
            <View style={styles.card}>
              <AppText weight="semibold" size={15}>
                {t('reports.busyHours')}
              </AppText>
              {busy.map(({ h, n }) => (
                <View key={h} accessible accessibilityLabel={`${hourLabel(h)}: ${t('reports.orders', { count: n })}`} style={styles.row}>
                  <AppText style={styles.grow}>{hourLabel(h)}</AppText>
                  <AppText weight="semibold">{t('reports.orders', { count: n })}</AppText>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  periods: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  list: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 220, borderRadius: radius.card },
  card: { backgroundColor: colors.sheet, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md, ...shadows.card },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  figure: { minWidth: '45%', flexGrow: 1, gap: 2, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.paper },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
}));
