'use client';

import type { LatLng } from '@tawsela/shared';
import { useEffect, useRef, useState } from 'react';
import { type GoogleMap, type GoogleMaps, type MapsOverlay, loadGoogleMaps } from './google-maps';

/** Fayoum city, Tawsilty's area: where an empty map opens. */
const FAYOUM: LatLng = { lat: 29.3084, lng: 30.8428 };
const ORANGE = '#B44A0E';

type Props = {
  /** Read out to screen readers: "حدود المنطقة", "موقع المتجر". */
  label: string;
  /** Outline mode: each click adds a corner. */
  outline?: LatLng[];
  onOutline?: (points: LatLng[]) => void;
  /** Pin mode: a click moves the pin. */
  pin?: LatLng | null;
  onPin?: (point: LatLng) => void;
  /** The Maps JavaScript API key; the dashboard's build sets NEXT_PUBLIC_GOOGLE_MAPS_KEY. */
  apiKey?: string;
};

/** Redraws the outline's corners and shape, or the pin; returns what it drew, to clear next time. */
function draw(maps: GoogleMaps, map: GoogleMap, outline: LatLng[] | undefined, pin: LatLng | null | undefined): MapsOverlay[] {
  const drawn: MapsOverlay[] = [];
  const dot = (p: LatLng) =>
    drawn.push(new maps.Marker({ map, position: p, clickable: false, icon: { path: 0, scale: 6, fillColor: ORANGE, fillOpacity: 1, strokeColor: ORANGE, strokeWeight: 2 } }));
  if (outline?.length) {
    drawn.push(new maps.Polygon({ map, paths: outline, clickable: false, strokeColor: ORANGE, strokeWeight: 3, fillColor: ORANGE, fillOpacity: 0.2 }));
    outline.forEach(dot);
  }
  if (pin) dot(pin);
  return drawn;
}

/**
 * A map the admin clicks on: Google's map (owner, 2026-12-04), the same as the apps'. [Open] Tawsilty's
 * admin map is not captured.
 */
export function MapView({ label, outline, onOutline, pin, onPin, apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? '' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ maps: GoogleMaps; map: GoogleMap } | null>(null);
  const [failed, setFailed] = useState(false);
  // The latest props, for the click handler made once.
  const latest = useRef({ outline, onOutline, pin, onPin });
  useEffect(() => {
    latest.current = { outline, onOutline, pin, onPin };
  });

  useEffect(() => {
    if (!apiKey) return;
    let gone = false;
    let listener: { remove(): void } | undefined;
    loadGoogleMaps(apiKey).then(
      (maps) => {
        if (gone || !box.current) return;
        const start = latest.current.pin ?? latest.current.outline?.[0] ?? FAYOUM;
        const map = new maps.Map(box.current, { center: start, zoom: 13, clickableIcons: false, streetViewControl: false, mapTypeControl: false, gestureHandling: 'greedy' });
        listener = map.addListener('click', (e) => {
          if (!e.latLng) return;
          const point = { lat: Number(e.latLng.lat().toFixed(6)), lng: Number(e.latLng.lng().toFixed(6)) };
          const now = latest.current;
          if (now.onOutline) now.onOutline([...(now.outline ?? []), point]);
          else now.onPin?.(point);
        });
        setReady({ maps, map });
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
      listener?.remove();
    };
  }, [apiKey]);

  useEffect(() => {
    if (!ready) return;
    const drawn = draw(ready.maps, ready.map, outline, pin);
    return () => drawn.forEach((o) => o.setMap(null));
  }, [ready, outline, pin]);

  const problem = !apiKey ? 'الخريطة غير متاحة: مفتاح خرائط جوجل غير مضبوط' : failed ? 'الخريطة لم تُحمّل. تأكد من الاتصال وأعد فتح الصفحة' : null;
  return (
    <div role="application" aria-label={label} className="relative h-80 w-full overflow-hidden rounded-xl border border-tw-line">
      {problem ? <p className="flex h-full items-center justify-center p-4 text-center text-sm text-tw-ink-2">{problem}</p> : <div ref={box} className="h-full w-full" />}
    </div>
  );
}
