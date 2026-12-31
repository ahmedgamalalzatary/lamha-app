import { type DriverShiftState, formatMoney } from '@tawsela/shared';
import { CalendarClock, Flame, Headset, LocateFixed, Power, RotateCw, Satellite, TimerReset } from 'lucide-react-native';
import { type Href, router } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';
import type MapView from 'react-native-maps';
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
import { useDriverEarnings, useDriverOffers, useDriverShift, useHeat, useShiftAction } from '../api/driver';
import { phoneSpot } from '../api/spot';
import { DriverMap, flyTo } from '../components/DriverMap';
import { LocationGate, useLocationOn } from '../components/LocationGate';
import { PauseCard } from '../components/PauseCard';
import { cairoTime, OfferCard, useNow } from '../components/parts';

/**
 * الشغل (contract §10, lamha r01): with the location off only "يرجى تفعيل الموقع" (LocationGate); then
 * lamha's status card (a dot, "لا يعمل" / "متاح، بندوّرلك على طلب" / "عندك عرض مشوار" / "إيقاف مؤقت",
 * and "النوبة لحد … • النهارده: … • N مشوار" from أرباحي), the shift card ("نوبة عمل محجوزة" with the
 * black "بدء نوبة العمل", or "بندوّرلك على مشوار قريب" with مد النوبة), and the offers as cards.
 * [Owner, 2026-12-31] Over a map with the red zones, in place of the plain page of 2026-11-29: the status
 * and round buttons on top, the map's own buttons at its side, and the cards in a panel that folds away.
 */
export function DriverHomeScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const location = useLocationOn();
  const shift = useDriverShift();
  const offers = useDriverOffers();
  const t = useT();
  const { height } = useWindowDimensions();
  const map = useRef<MapView>(null);
  const [zones, setZones] = useState(true);
  const [satellite, setSatellite] = useState(false);
  const [folded, setFolded] = useState(false);
  /** How tall the panel is, for the map under it. */
  const [panel, setPanel] = useState(0);
  const heat = useHeat(zones && location.on === true);
  const reload = () => {
    void shift.refetch();
    void offers.refetch();
    if (zones) void heat.refetch();
  };
  // Where he is is read only while he works: on shift and not paused (store review S8 d).
  const working = location.on === true && shift.data?.status === 'on' && !shift.data.blockedUntil;
  const toHim = useCallback(() => void phoneSpot().then((spot) => spot && flyTo(map, spot)), []);
  useEffect(() => {
    if (working) toHim();
  }, [working, toHim]);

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
  const busy = shift.isRefetching || offers.isRefetching;
  return (
    <View style={styles.screen}>
      <DriverMap ref={map} zones={zones ? (heat.data ?? []) : []} satellite={satellite} me={working} under={panel} />
      <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.over}>
        <View pointerEvents="box-none" style={styles.bar}>
          <MapButton label={t('driver.reload')} onPress={reload}>
            <RotateCw size={22} color={busy ? colors.ink3 : colors.ink} />
          </MapButton>
          {shift.data ? <StatusCard state={shift.data} offers={list.length} /> : <View style={styles.grow} />}
          <MapButton label={t('driver.help')} onPress={() => router.push('/driver-help' as Href)}>
            <Headset size={22} color={colors.ink} />
          </MapButton>
        </View>
        {zones && heat.data?.length === 0 ? (
          <View style={styles.chip}>
            <AppText size={12.5} color={colors.ink2}>
              {t('driver.redZonesNone')}
            </AppText>
          </View>
        ) : null}
        <View pointerEvents="box-none" style={styles.side}>
          <MapButton label={t('driver.redZones')} on={zones} onPress={() => setZones((v) => !v)}>
            <Flame size={22} color={zones ? colors.danger : colors.ink3} fill={zones ? colors.danger : 'transparent'} />
          </MapButton>
          <MapButton label={t('driver.satellite')} on={satellite} onPress={() => setSatellite((v) => !v)}>
            <Satellite size={22} color={satellite ? colors.primaryIcon : colors.ink} />
          </MapButton>
          {working ? (
            <MapButton label={t('driver.myLocation')} onPress={toHim}>
              <LocateFixed size={22} color={colors.ink} />
            </MapButton>
          ) : null}
        </View>
        <View onLayout={(e) => setPanel(e.nativeEvent.layout.height)} style={[styles.panel, { maxHeight: height * 0.5 }]}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t(folded ? 'driver.cardUnfold' : 'driver.cardFold')}
            accessibilityState={{ expanded: !folded }}
            onPress={() => setFolded((v) => !v)}
            style={styles.handle}
          >
            <View style={styles.handleBar} />
          </PressableScale>
          {folded ? null : shift.isPending ? (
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
              style={styles.cards}
              contentContainerStyle={styles.list}
              refreshControl={<PullToRefresh refreshing={busy} onRefresh={reload} />}
              ListHeaderComponent={
                <View style={styles.top}>
                  {shift.data.blockedUntil ? <PauseCard key={shift.data.blockedUntil} until={shift.data.blockedUntil} onEnd={reload} /> : null}
                  <ShiftCard state={shift.data} />
                </View>
              }
              ListEmptyComponent={
                <View style={styles.none}>
                  <AppText weight="semibold" color={colors.ink2}>
                    {t('driver.noOffers')}
                  </AppText>
                  {on ? null : (
                    <AppText size={13} color={colors.ink3}>
                      {t('driver.offShiftNote')}
                    </AppText>
                  )}
                </View>
              }
              renderItem={({ item }) => <OfferCard offer={item} />}
            />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

/** A round white button over the map; with `on` it is a switch. */
function MapButton({ label, on, onPress, children }: { label: string; on?: boolean; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <PressableScale
      accessibilityRole={on === undefined ? 'button' : 'switch'}
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { checked: on }}
      onPress={onPress}
      style={styles.round}
    >
      {children}
    </PressableScale>
  );
}

/** lamha's status card, between the round buttons on the map: the dot, the state in words, and the shift's end with today's money. */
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
        {/* Owner, 2026-12-31; none before his first answer, or from an older API. */}
        {state.acceptance?.rate != null ? (
          <AppText size={12.5} color={colors.ink3}>
            {t('driver.acceptance', { rate: state.acceptance.rate })}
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
  over: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.sheet, alignItems: 'center', justifyContent: 'center', ...shadows.lift },
  chip: { alignSelf: 'center', backgroundColor: colors.sheet, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6, ...shadows.sheet },
  side: { flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end', gap: spacing.sm, padding: spacing.md },
  panel: { backgroundColor: colors.paper, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, ...shadows.lift },
  handle: { alignSelf: 'stretch', height: 28, alignItems: 'center', justifyContent: 'center' },
  handleBar: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line },
  cards: { flexGrow: 0 },
  none: { alignItems: 'center', gap: 2, paddingVertical: spacing.sm },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.md },
  top: { gap: spacing.md },
  skeleton: { height: 180, borderRadius: radius.card },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  status: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.sheet, borderRadius: radius.lg, padding: spacing.md, ...shadows.lift },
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
  centred: { textAlign: 'center' },
  grow: { flex: 1 },
}));
