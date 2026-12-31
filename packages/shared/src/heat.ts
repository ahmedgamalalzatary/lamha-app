// المناطق الزحمة (owner, 2026-12-31): where the last hour's orders come from, as hexagons on the
// delivery man's map.
import type { LatLng } from './address.js';

/** The orders of this long count. */
export const HEAT_MINUTES = 60;
/** From a hexagon's middle to its corner. */
const RADIUS_M = 400;
/** Metres in a degree of latitude; a degree of longitude is shorter by the cosine, taken at الفيوم for the whole map. */
const DEGREE_M = 111_320;
const DEGREE_LNG_M = DEGREE_M * Math.cos((29.3 * Math.PI) / 180);

/** 1 is some orders, 3 the most: drawn darker. */
export type HeatLevel = 1 | 2 | 3;

/** GET /v1/driver/heat: never how many orders, nor whose. */
export interface HeatZone {
  corners: LatLng[];
  level: HeatLevel;
}

export const heatLevel = (orders: number): HeatLevel => (orders >= 6 ? 3 : orders >= 3 ? 2 : 1);

/** The hexagon (column, row) of a flat-topped honeycomb a spot lies in. */
function cellOf(p: LatLng): { q: number; r: number } {
  const x = (p.lng * DEGREE_LNG_M) / RADIUS_M;
  const y = (p.lat * DEGREE_M) / RADIUS_M;
  const q = (2 / 3) * x;
  const r = y / Math.sqrt(3) - x / 3;
  const s = -q - r;
  let [rq, rr] = [Math.round(q), Math.round(r)];
  const rs = Math.round(s);
  const [dq, dr, ds] = [Math.abs(rq - q), Math.abs(rr - r), Math.abs(rs - s)];
  // The three roundings must add up to 0: the one that moved most gives way.
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}

function cornersOf({ q, r }: { q: number; r: number }): LatLng[] {
  const x = 1.5 * q;
  const y = Math.sqrt(3) * (r + q / 2);
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i;
    return { lat: ((y + Math.sin(angle)) * RADIUS_M) / DEGREE_M, lng: ((x + Math.cos(angle)) * RADIUS_M) / DEGREE_LNG_M };
  });
}

/** One hexagon for each area with orders, the busiest first; `spots` has one entry an order. */
export function heatZones(spots: readonly LatLng[]): HeatZone[] {
  const cells = new Map<string, { q: number; r: number; orders: number }>();
  for (const spot of spots) {
    const cell = cellOf(spot);
    const key = `${cell.q},${cell.r}`;
    const seen = cells.get(key);
    if (seen) seen.orders++;
    else cells.set(key, { ...cell, orders: 1 });
  }
  return [...cells.values()].sort((a, b) => b.orders - a.orders).map((c) => ({ corners: cornersOf(c), level: heatLevel(c.orders) }));
}
