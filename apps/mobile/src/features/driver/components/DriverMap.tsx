import type { HeatLevel, HeatZone, LatLng } from '@tawsela/shared';
import type { RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Polygon } from 'react-native-maps';
import { AppText } from '@/components/AppText';
import { useT } from '@/core/i18n';
import { createStyles, useTheme } from '@/core/theme-mode';
import { mapAvailable, mapLook, mapProvider } from '@/features/addresses/map-available';

/** الفيوم, until his own spot is known. */
const FAYOUM = { latitude: 29.3084, longitude: 30.8428, latitudeDelta: 0.06, longitudeDelta: 0.06 };
/** The owner's picture: the same red, darker with more orders. It must read on a light, a dark and a photo map. */
const RED: Record<HeatLevel, string> = { 1: 'rgba(229, 72, 77, 0.28)', 2: 'rgba(229, 72, 77, 0.45)', 3: 'rgba(229, 72, 77, 0.65)' };

export const flyTo = (map: RefObject<MapView | null>, p: LatLng) =>
  map.current?.animateToRegion({ latitude: p.lat, longitude: p.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 });

/**
 * The map behind الشغل with the red zones (owner, 2026-12-31). `me` shows his own dot, only while he works.
 * `under` is how much of its bottom the panel covers, so the map's middle and Google's name stay in sight.
 */
export function DriverMap({ ref, zones, satellite, me, under }: { ref: RefObject<MapView | null>; zones: HeatZone[]; satellite: boolean; me: boolean; under: number }) {
  const theme = useTheme();
  const styles = useStyles();
  const t = useT();
  if (!mapAvailable()) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.standIn]}>
        <AppText color={theme.colors.ink3}>{t('map.noMap')}</AppText>
      </View>
    );
  }
  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      provider={mapProvider()}
      {...mapLook(theme)}
      initialRegion={FAYOUM}
      mapType={satellite ? 'hybrid' : 'standard'}
      mapPadding={{ top: 0, right: 0, left: 0, bottom: under }}
      showsUserLocation={me}
      showsMyLocationButton={false}
      toolbarEnabled={false}
    >
      {zones.map((zone) => {
        const at = zone.corners[0]!;
        return (
          <Polygon
            // A new level draws a new shape: Android keeps the first colour of one it has.
            key={`${at.lat},${at.lng}:${zone.level}`}
            testID="red-zone"
            coordinates={zone.corners.map((c) => ({ latitude: c.lat, longitude: c.lng }))}
            fillColor={RED[zone.level]}
            strokeColor="transparent"
            strokeWidth={0}
          />
        );
      })}
    </MapView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  standIn: { alignItems: 'center', paddingTop: 180, backgroundColor: colors.paper },
}));
