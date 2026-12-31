import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

/**
 * react-native-maps on web (metro.config.js): a plain box, so screens that hold a map still render in
 * the screenshot build. The app shows its no-map stand-in there anyway (map-available.ts).
 */
export type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

export default function MapView({ children, ...rest }: ViewProps & { children?: ReactNode }) {
  return <View {...rest}>{children}</View>;
}

export function Marker() {
  return null;
}

export function Polygon() {
  return null;
}

export function Polyline() {
  return null;
}

export const PROVIDER_GOOGLE = 'google';
