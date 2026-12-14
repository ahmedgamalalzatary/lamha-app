/**
 * Loads Google's Maps JavaScript API once per page (owner, 2026-12-04: the dashboard's map is Google's;
 * OpenStreetMap's public tiles refused it). No package: the script tag Google documents, with the key
 * restricted to the dashboard's site in Google Cloud. Only the few parts MapView uses are typed here.
 */

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

interface MapsEvent {
  latLng: { lat(): number; lng(): number } | null;
}

interface Listener {
  remove(): void;
}

interface Overlay {
  setMap(map: GoogleMap | null): void;
}

export interface LatLngBounds {
  extend(point: LatLngLiteral): void;
}

export interface GoogleMap {
  addListener(name: 'click', handler: (e: MapsEvent) => void): Listener;
  /** Frames the points (the drivers' live map, §11). */
  fitBounds(bounds: LatLngBounds, padding?: number): void;
}

export interface GoogleMaps {
  Map: new (box: HTMLElement, options: Record<string, unknown>) => GoogleMap;
  Polygon: new (options: Record<string, unknown>) => Overlay;
  Circle: new (options: Record<string, unknown>) => Overlay;
  Marker: new (options: Record<string, unknown>) => Overlay;
  LatLngBounds: new () => LatLngBounds;
}

export type { Overlay as MapsOverlay, MapsEvent };

const CALLBACK = '__wassalMapsReady';
let loading: Promise<GoogleMaps> | null = null;

/** The script's address: the Arabic map, Egypt's borders and names. */
export function mapsScriptUrl(key: string, callback: string): string {
  const query = new URLSearchParams({ key, language: 'ar', region: 'EG', loading: 'async', callback });
  return `https://maps.googleapis.com/maps/api/js?${query}`;
}

/** The API once it is ready; every map on the page shares the one script. */
export function loadGoogleMaps(key: string): Promise<GoogleMaps> {
  const present = document.querySelector('script[data-google-maps]');
  if (loading && present) return loading;
  loading = new Promise<GoogleMaps>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown> & { google?: { maps: GoogleMaps } };
    w[CALLBACK] = () => (w.google ? resolve(w.google.maps) : reject(new Error('Google Maps did not load')));
    const script = document.createElement('script');
    script.src = mapsScriptUrl(key, CALLBACK);
    script.async = true;
    script.dataset.googleMaps = '';
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('Google Maps did not load'));
    };
    document.head.appendChild(script);
  });
  return loading;
}
