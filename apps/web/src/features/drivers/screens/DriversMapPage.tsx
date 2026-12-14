'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ADMIN_MAP_EVENTS, type AdminDriverPin, type AdminDriverSpotEvent, type LatLng } from '@tawsela/shared';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api, apiOrigin } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { renewAndReconnect } from '@/core/api/live-reconnect';
import { type GoogleMap, type GoogleMaps, loadGoogleMaps, type MapsOverlay } from '@/components/google-maps';
import { LoadState, Pill } from '@/components/ui';
import { DRIVERS_MAP_KEY, useDriversMap } from '../api/drivers';

/** Fayoum city: where the map opens with nobody on it. */
const FAYOUM: LatLng = { lat: 29.3084, lng: 30.8428 };
const ORANGE = '#D04702';
const GREY = '#9E9E9E';

/** The page's fixed note (owner, 2026-12-14, contract §11): what "last known" means. */
const NOTE = 'آخر موقع معروف هو المكان اللي وقف فيه تتبع آخر توصيلة للمندوب، مش مكانه دلوقتي. التطبيق بيبعت موقع المندوب أثناء التوصيل بس، مش طول الشيفت.';

const WHEN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const when = (iso: string) => WHEN.format(new Date(iso));

/** Each spot kept moves that driver's live pin at once (the admins' room, §11); the list itself is read every 30 s. */
function useDriversMapLive(): void {
  const queries = useQueryClient();
  useEffect(() => {
    const socket = io(apiOrigin, { transports: ['websocket'], auth: (cb) => cb({ token: api.session()?.accessToken ?? '' }) });
    let cancelRetry: (() => void) | undefined;
    socket.on('ready', () => void queries.invalidateQueries({ queryKey: DRIVERS_MAP_KEY }));
    socket.on(ADMIN_MAP_EVENTS.spot, ({ driverId, lat, lng, at, orders }: AdminDriverSpotEvent) => {
      queries.setQueryData<AdminDriverPin[]>(DRIVERS_MAP_KEY, (pins) => pins?.map((p) => (p.id === driverId ? { ...p, live: { lat, lng, at, orders } } : p)));
    });
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return;
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => api.request('/admin/drivers/map'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
    };
  }, [queries]);
}

/** Google's map with a pin per driver: orange and live while on a delivery, grey at his last known spot. */
function PinsMap({ pins, apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? '' }: { pins: AdminDriverPin[]; apiKey?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ maps: GoogleMaps; map: GoogleMap } | null>(null);
  const [failed, setFailed] = useState(false);
  const framed = useRef(false);

  useEffect(() => {
    if (!apiKey) return;
    let gone = false;
    loadGoogleMaps(apiKey).then(
      (maps) => {
        if (gone || !box.current) return;
        const map = new maps.Map(box.current, { center: FAYOUM, zoom: 13, clickableIcons: false, streetViewControl: false, mapTypeControl: false, gestureHandling: 'greedy' });
        setReady({ maps, map });
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [apiKey]);

  useEffect(() => {
    if (!ready) return;
    const { maps, map } = ready;
    const drawn: MapsOverlay[] = [];
    const bounds = new maps.LatLngBounds();
    let any = false;
    for (const p of pins) {
      const spot = p.live ?? p.last;
      if (!spot) continue;
      any = true;
      bounds.extend(spot);
      const live = p.live !== null;
      const title = live ? `${p.name} • ${p.live!.orders.map((o) => `#${o.code}`).join('، ')}` : `${p.name} • آخر ظهور ${when(p.last!.at)}`;
      drawn.push(
        new maps.Marker({
          map,
          position: { lat: spot.lat, lng: spot.lng },
          title,
          label: { text: p.name.slice(0, 1), color: '#FFFFFF', fontWeight: '700' },
          zIndex: live ? 2 : 1,
          icon: { path: 0, scale: 13, fillColor: live ? ORANGE : GREY, fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3 },
        }),
      );
    }
    // Framed once, when the first pins come; later moves leave the admin's own zoom alone.
    if (any && !framed.current) {
      framed.current = true;
      map.fitBounds(bounds, 80);
    }
    return () => drawn.forEach((o) => o.setMap(null));
  }, [ready, pins]);

  if (!apiKey || failed) {
    return <p className="rounded-xl bg-tw-surface p-6 text-sm text-tw-ink-2">الخريطة مش متاحة دلوقتي.</p>;
  }
  return <div ref={box} role="application" aria-label="خريطة المندوبين" className="h-[560px] w-full overflow-hidden rounded-xl bg-tw-surface" />;
}

/**
 * المندوبين › الخريطة (live tracking, contract §11, owner 2026-12-14) [Open: name and layout ours]: every
 * delivery man on Google's map, live while on a delivery, else grey at his last known spot; the list
 * beside it says where each one is, and the fixed note says what "last known" means.
 */
export function DriversMapPage() {
  const pins = useDriversMap();
  useDriversMapLive();
  if (pins.isPending || pins.isError) {
    return <LoadState error={pins.isError ? errorMessage(pins.error) : undefined} onRetry={() => void pins.refetch()} />;
  }
  const list = [...pins.data].sort((a, b) => Number(b.live !== null) - Number(a.live !== null) || Number(b.last !== null) - Number(a.last !== null));
  const liveCount = list.filter((p) => p.live).length;

  return (
    <div className="flex flex-col gap-4">
      <p role="note" className="rounded-xl border border-tw-line bg-tw-surface p-4 text-sm leading-7 text-tw-ink-2">
        {NOTE}
      </p>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <PinsMap pins={list} />
        <section aria-label="المندوبين على الخريطة" className="flex max-h-[560px] flex-col gap-2 overflow-y-auto">
          <p className="text-sm font-semibold text-tw-ink-2">{`في توصيلة دلوقتي: ${liveCount} من ${list.length}`}</p>
          {list.length === 0 ? <p className="text-sm text-tw-ink-2">مفيش مندوبين.</p> : null}
          {list.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-tw-surface px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{p.name}</p>
                <p className="text-xs text-tw-ink-2" dir="ltr">
                  {p.phone}
                </p>
              </div>
              {p.live ? (
                <Pill tone="ok">{`في توصيلة ${p.live.orders.map((o) => `#${o.code}`).join('، ')}`}</Pill>
              ) : p.last ? (
                <Pill tone="muted">{`آخر ظهور ${when(p.last.at)}`}</Pill>
              ) : (
                <Pill tone="muted">لا يوجد موقع</Pill>
              )}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
