import { type DriverShiftState, formatMoney } from '@tawsela/shared';
import { Ban, CalendarClock, Power, TimerReset } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDriverEarnings, useDriverOffers, useDriverShift, useShiftAction } from '../api/driver';
import { LocationGate, useLocationOn } from '../components/LocationGate';
import { NoOrdersNow } from '../components/NoOrdersNow';
import { cairoTime, OfferCard, useNow } from '../components/parts';

/**
 * الشغل (contract §10, lamha r01): with the location off only "يرجى تفعيل الموقع" (LocationGate); then
 * lamha's status card (a dot, "لا يعمل" / "متاح، بندوّرلك على طلب" / "عندك عرض مشوار" / "إيقاف مؤقت",
 * and "النوبة لحد … • النهارده: … • N مشوار" from أرباحي), the shift card ("نوبة عمل محجوزة" with the
 * black "بدء نوبة العمل", or "بندوّرلك على مشوار قريب" with مد النوبة), and the offers as cards.
 * [Owner, 2026-11-29] No map behind the cards: the order screen links to the map.
 */
export function DriverHomeScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const location = useLocationOn();
  const shift = useDriverShift();
  const offers = useDriverOffers();
  const t = useT();
  const reload = () => {
    void shift.refetch();
    void offers.refetch();
  };

  if (location.on === null) {
    return (
      <SafeAreaView edges={['top']} style={styles.screen}>
        <View style={styles.list}>
          <Skeleton style={styles.skeleton} />
        </View>
      </SafeAreaView>
    );
  }
  if (!location.on) {
    return (
      <SafeAreaView edges={['top']} style={styles.screen}>
        <LocationGate check={location.check} missing={location.missing} />
      </SafeAreaView>
    );
  }

  const on = shift.data?.status === 'on';
  const blocked = !!shift.data?.blockedUntil;
  const list = on && !blocked ? (offers.data ?? []) : [];
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      {shift.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : shift.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(shift.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void shift.refetch()} />
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={shift.isRefetching || offers.isRefetching} onRefresh={reload} />}
          ListHeaderComponent={
            <View style={styles.top}>
              <StatusCard state={shift.data} offers={list.length} />
              {shift.data.blockedUntil ? (
                <View accessibilityRole="alert" style={styles.blocked}>
                  <Ban size={20} color={colors.onColor} />
                  <AppText size={13.5} color={colors.onColor} style={styles.grow}>
                    {t('driver.blocked', { time: cairoTime(shift.data.blockedUntil) })}
                  </AppText>
                </View>
              ) : null}
              <ShiftCard state={shift.data} />
            </View>
          }
          ListEmptyComponent={<NoOrdersNow busy={shift.isRefetching || offers.isRefetching} onReload={reload} note={on ? undefined : t('driver.offShiftNote')} />}
          renderItem={({ item }) => <OfferCard offer={item} />}
        />
      )}
    </SafeAreaView>
  );
}

/** lamha's top status card: the dot, the state in words, and the shift's end with today's money. */
function StatusCard({ state, offers }: { state: DriverShiftState; offers: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const earnings = useDriverEarnings();
  const on = state.status === 'on';
  const blocked = !!state.blockedUntil;
  const word = blocked ? t('driver.statusBlocked') : !on ? t('driver.notWorking') : offers > 0 ? t('driver.statusOffer') : t('driver.working');
  const dot = blocked ? colors.danger : on ? colors.success : colors.ink3;
  const today = earnings.data ? t('driver.today', { amount: formatMoney(earnings.data.total, locale), count: earnings.data.trips }) : '';
  const line = [on && state.endsAt ? t('driver.endsAt', { time: cairoTime(state.endsAt) }) : null, today || null].filter(Boolean).join(' • ');
  return (
    <View style={styles.status}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={styles.grow}>
        <AppText accessibilityRole="header" accessibilityLabel={`${t('driver.status')}: ${word}`} weight="semibold" size={15}>
          {word}
        </AppText>
        {line ? (
          <AppText size={12.5} color={colors.ink3} numberOfLines={1}>
            {line}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

/** "نوبة عمل محجوزة" before it; during it "بندوّرلك على مشوار قريب" with مد النوبة and إنهاء النوبة. */
function ShiftCard({ state }: { state: DriverShiftState }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const act = useShiftAction();
  const now = useNow(true, 30_000);
  const [ending, setEnding] = useState(false);
  const run = (action: 'start' | 'extend' | 'end') => act.mutate(action, { onError: (e) => toast.show(errorMessage(e), 'error') });

  if (state.status === 'on' && state.endsAt) {
    const left = Math.max(0, Math.ceil((Date.parse(state.endsAt) - now) / 60_000));
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.pulse}>
            <View style={styles.pulseDot} />
          </View>
          <View style={styles.grow}>
            <AppText weight="semibold" size={15}>
              {t('driver.currentShift')}
            </AppText>
            <AppText size={12.5} color={colors.ink3}>
              {state.shift
                ? t('driver.shiftLeft', { from: cairoTime(state.shift.startsAt), to: cairoTime(state.endsAt), count: left })
                : t('driver.endsAt', { time: cairoTime(state.endsAt) })}
            </AppText>
          </View>
        </View>
        {state.extensionsLeft > 0 ? (
          <View style={styles.extend}>
            <Button
              label={t('driver.extend', { minutes: state.extendMinutes })}
              variant="secondary"
              size="sm"
              icon={TimerReset}
              loading={act.isPending && act.variables === 'extend'}
              onPress={() => run('extend')}
            />
            <AppText size={fontSizes.caption} color={colors.ink3}>
              {t('driver.extensionsLeft', { count: state.extensionsLeft })}
            </AppText>
          </View>
        ) : null}
        <PressableScale accessibilityRole="button" accessibilityLabel={t('driver.end')} onPress={() => setEnding(true)} style={styles.endButton}>
          <Power size={16} color={colors.dangerText} />
          <AppText weight="semibold" size={13.5} color={colors.dangerText}>
            {t('driver.end')}
          </AppText>
        </PressableScale>
        <ConfirmDialog
          visible={ending}
          title={t('driver.end')}
          message={t('driver.endBody')}
          confirmLabel={t('driver.end')}
          onConfirm={() => {
            setEnding(false);
            run('end');
          }}
          onCancel={() => setEnding(false)}
        />
      </View>
    );
  }

  if (!state.shift) {
    return (
      <View style={styles.card}>
        <AppText weight="bold" size={fontSizes.sectionTitle}>
          {t('driver.reservedShift')}
        </AppText>
        <AppText color={colors.ink2}>{t('driver.noShift')}</AppText>
      </View>
    );
  }

  const starts = Date.parse(state.shift.startsAt);
  const minutes = Math.round((starts - now) / 60_000);
  const when =
    minutes > 0
      ? minutes >= 120
        ? t('driver.startsInHours', { count: Math.floor(minutes / 60) })
        : t('driver.startsIn', { count: minutes })
      : t('driver.startedAgo', { count: -minutes });
  const late = !state.canStart && state.startTo !== null && now > Date.parse(state.startTo);

  return (
    <View style={styles.card}>
      <AppText weight="bold" size={fontSizes.sectionTitle}>
        {t('driver.reservedShift')}
      </AppText>
      <View style={styles.inner}>
        <AppText weight="semibold" color={colors.successText}>
          {when}
        </AppText>
        <View style={styles.row}>
          <CalendarClock size={16} color={colors.ink3} />
          <AppText weight="semibold">{t('driver.range', { from: cairoTime(state.shift.startsAt), to: cairoTime(state.shift.endsAt) })}</AppText>
        </View>
      </View>
      <Button
        label={t('driver.start')}
        variant="ink"
        size="lg"
        icon={Power}
        disabled={!state.canStart}
        loading={act.isPending && act.variables === 'start'}
        onPress={() => run('start')}
      />
      {!state.canStart ? (
        <AppText size={fontSizes.caption} color={late ? colors.dangerText : colors.ink3} style={styles.centred}>
          {late ? t('driver.startLate') : state.startFrom ? t('driver.startOpens', { time: cairoTime(state.startFrom) }) : ''}
        </AppText>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  list: { padding: spacing.md, gap: spacing.md, flexGrow: 1 },
  top: { gap: spacing.md },
  skeleton: { height: 180, borderRadius: radius.card },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.sheet, borderRadius: radius.lg, padding: spacing.md, ...shadows.lift },
  dot: { width: 12, height: 12, borderRadius: 6 },
  card: { backgroundColor: colors.sheet, borderRadius: radius.sheet, padding: 20, gap: spacing.md, ...shadows.lift },
  inner: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pulse: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.success50, alignItems: 'center', justifyContent: 'center' },
  pulseDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.success },
  extend: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  endButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.danger50,
  },
  blocked: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.danger, borderRadius: radius.lg, padding: spacing.md, ...shadows.lift },
  centred: { textAlign: 'center' },
  grow: { flex: 1 },
}));
