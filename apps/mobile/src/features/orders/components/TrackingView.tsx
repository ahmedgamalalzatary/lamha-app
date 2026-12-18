import { awayKm, type CustomerOrderDetails, etaMinutes, type LatLng, spotStale, staleMinutes } from '@tawsela/shared';
import { LocateFixed, MapPin, Motorbike } from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import MapView, { type MapMarkerProps, Marker, Polyline } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BackButton } from '@/components/BackButton';
import { PressableScale } from '@/components/PressableScale';
import { StoreLogo } from '@/components/StoreLogo';
import { mediaUrl } from '@/core/api/client';
import { type TranslationKey, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { mapAvailable, mapLook, mapProvider } from '@/features/addresses/map-available';
import { orderTime } from '@/features/partner/components/parts';
import { useTick } from '../hooks/useTick';

/** The five steps of the bar under the title (the owner's reference video): the fourth is "في الطريق". */
const BAR: TranslationKey[] = ['tracking.step.sent', 'tracking.step.preparing', 'tracking.step.picked', 'tracking.step.onTheWay', 'tracking.step.delivered'];
const ON_THE_WAY = 3;
const EDGES = { top: 120, right: 60, bottom: 60, left: 60 };

const toCoord = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

/**
 * A map marker drawn from a view. The map takes a picture of the view and shows that; it keeps redrawing
 * for the first second, so the icon or logo is in the picture, then stops (redrawing all the time costs
 * battery). A new key (the rider going grey) draws it again.
 */
function ViewMarker(props: MapMarkerProps) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setDrawn(true), 1500);
    return () => clearTimeout(id);
  }, []);
  return <Marker {...props} tracksViewChanges={!drawn} />;
}

/**
 * Live tracking (contract §8.8, owner 2026-12-14; look from the owner's reference video, in lamha's
 * colours): the map on top with the store, the home and the delivery man (a dashed straight line from
 * him to the home: no road route), and a sheet over it with "● مباشر", how far he is, "حوالي … دقيقة"
 * (straight line at 20 km/h), the five-step bar, then the order as before (`children`). His spot comes
 * live over the socket (useCustomerLive); older than a minute it greys and says how old it is.
 */
export function TrackingView({ order: o, children }: { order: CustomerOrderDetails; children: ReactNode }) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const now = useTick();
  const map = useRef<MapView>(null);
  const tracking = o.tracking!;
  const { spot, home, store } = tracking;
  const stale = spot ? spotStale(spot.at, new Date(now)) : false;
  const km = awayKm(spot, home);
  const minutes = km === null || stale ? null : etaMinutes(km);
  const mapHeight = Math.round(height * 0.5);
  const points = [spot, home, store].filter((p): p is LatLng => p !== null).map(toCoord);
  const name = o.driver?.name ?? '';

  // The map frames all three points: at first, when his first spot comes, and on "رجّع الخريطة"; not on every move.
  const latest = useRef(points);
  useEffect(() => {
    latest.current = points;
  });
  const fit = (animated: boolean) => {
    if (latest.current.length) map.current?.fitToCoordinates(latest.current, { edgePadding: EDGES, animated });
  };
  const hasSpot = spot !== null;
  useEffect(() => {
    if (hasSpot && latest.current.length) map.current?.fitToCoordinates(latest.current, { edgePadding: EDGES, animated: true });
  }, [hasSpot]);

  const line = !spot ? t('tracking.waiting') : stale ? t('tracking.stale', { count: staleMinutes(spot.at, new Date(now)) }) : km !== null ? t('tracking.away', { name, km }) : name;

  return (
    <View style={styles.screen}>
      <View style={[styles.map, { height: mapHeight + radius.sheet }]}>
        {mapAvailable() ? (
          <MapView ref={map} provider={mapProvider()} {...mapLook(theme)} style={StyleSheet.absoluteFill} onMapReady={() => fit(false)} toolbarEnabled={false} showsCompass={false}>
            {store ? (
              <ViewMarker coordinate={toCoord(store)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel={o.store.name}>
                <View style={styles.storePin}>
                  <StoreLogo name={o.store.name} logo={mediaUrl(o.store.logo)} size={30} />
                </View>
              </ViewMarker>
            ) : null}
            {home ? (
              <ViewMarker coordinate={toCoord(home)} anchor={{ x: 0.5, y: 1 }} accessibilityLabel={t('tracking.home')}>
                <MapPin size={34} color={colors.onColor} fill={colors.dangerText} strokeWidth={1.5} />
              </ViewMarker>
            ) : null}
            {spot && home ? <Polyline coordinates={[toCoord(spot), toCoord(home)]} strokeColor={colors.primaryIcon} strokeWidth={3} lineDashPattern={[8, 8]} /> : null}
            {spot ? (
              <ViewMarker key={stale ? 'stale' : 'live'} coordinate={toCoord(spot)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel={name}>
                <View style={[styles.rider, stale && styles.riderStale]}>
                  <Motorbike size={22} color={colors.onColor} />
                </View>
              </ViewMarker>
            ) : null}
          </MapView>
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.noMap]}>
            <Motorbike size={48} color={colors.primary400} />
          </View>
        )}
      </View>

      <View style={[styles.floatRow, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
        <BackButton variant="round" />
        <View style={styles.pill}>
          <AppText weight="bold" size={14}>
            {t('tracking.orderPill', { code: o.code })}
          </AppText>
        </View>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('tracking.recenter')} onPress={() => fit(true)} style={styles.round}>
          <LocateFixed size={20} color={colors.ink} />
        </PressableScale>
      </View>

      {/* The sheet stays under the map and scrolls inside, so the map above it takes every touch (drag, pinch). */}
      <View style={[styles.sheet, { top: mapHeight }]}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}>
          <View style={styles.head}>
            <View style={styles.grow}>
              <View style={[styles.liveChip, stale && styles.liveChipStale]}>
                <View style={[styles.liveDot, stale && styles.liveDotStale]} />
                <AppText weight="semibold" size={12.5} color={stale ? colors.ink3 : colors.successTextStrong}>
                  {t('tracking.live')}
                </AppText>
              </View>
              <AppText accessibilityRole="header" weight="bold" size={21}>
                {t('live.title.out_for_delivery')}
              </AppText>
              <AppText size={13.5} color={colors.ink2}>
                {line}
              </AppText>
            </View>
            {minutes !== null ? (
              <View style={styles.eta} accessible accessibilityLabel={t('tracking.eta', { count: minutes })}>
                <AppText weight="bold" size={26} style={styles.etaNumber}>
                  {minutes}
                </AppText>
                <AppText size={12} color={colors.ink3}>
                  {t('tracking.minutes', { count: minutes })}
                </AppText>
                <AppText size={11.5} color={colors.ink3} style={styles.etaArrive}>
                  {t('tracking.arrive', { time: orderTime(new Date(now + minutes * 60_000).toISOString()) })}
                </AppText>
              </View>
            ) : null}
          </View>

          <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel={t('live.progress')} accessibilityValue={{ min: 0, max: BAR.length, now: ON_THE_WAY + 1 }}>
            {BAR.map((key, i) => (
              <View key={key} style={styles.barStep}>
                <View style={[styles.segment, i < ON_THE_WAY ? styles.segmentDone : i === ON_THE_WAY ? styles.segmentNow : null]} />
                <AppText size={11} weight={i === ON_THE_WAY ? 'bold' : 'regular'} color={i <= ON_THE_WAY ? colors.ink : colors.ink3} numberOfLines={1}>
                  {t(key)}
                </AppText>
              </View>
            ))}
          </View>

          <View style={styles.rest}>{children}</View>
        </ScrollView>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  map: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.paper },
  noMap: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary50 },
  floatRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.sheet, alignItems: 'center', justifyContent: 'center', ...shadows.sheet },
  pill: { paddingHorizontal: spacing.lg, height: 40, borderRadius: radius.pill, backgroundColor: colors.sheet, justifyContent: 'center', ...shadows.sheet },
  storePin: { padding: 3, borderRadius: 22, backgroundColor: colors.sheet, borderWidth: 2, borderColor: colors.primaryIcon },
  rider: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.onColor, alignItems: 'center', justifyContent: 'center' },
  riderStale: { backgroundColor: colors.lineStrong },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.paper,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    overflow: 'hidden',
    ...shadows.lift,
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  grow: { flex: 1, gap: 4 },
  liveChip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.success50 },
  liveChipStale: { backgroundColor: colors.locked },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  liveDotStale: { backgroundColor: colors.lineStrong },
  eta: { minWidth: 92, alignItems: 'center', paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.sheet, ...shadows.sheet },
  etaNumber: { lineHeight: 32 },
  etaArrive: { marginTop: 2 },
  bar: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  barStep: { flex: 1, gap: 6 },
  segment: { height: 5, borderRadius: 3, backgroundColor: colors.line },
  segmentDone: { backgroundColor: colors.success },
  segmentNow: { backgroundColor: colors.primary },
  rest: { padding: spacing.lg, gap: spacing.lg },
}));
