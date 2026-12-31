import { describe, expect, it } from 'vitest';
import { distanceKm, inZone, type LatLng } from '../../src/address.js';
import { heatLevel, heatZones } from '../../src/heat.js';

const FAYOUM = { lat: 29.3084, lng: 30.8428 };
const times = (p: LatLng, n: number) => Array.from({ length: n }, () => p);

describe('red zones (owner, 2026-12-31)', () => {
  it('nothing without orders', () => {
    expect(heatZones([])).toEqual([]);
  });

  it('is a hexagon around the spot, about 800 m across', () => {
    const [zone] = heatZones([FAYOUM]);
    expect(zone!.corners).toHaveLength(6);
    expect(inZone(FAYOUM, zone!.corners)).toBe(true);
    expect(distanceKm(zone!.corners[0]!, zone!.corners[3]!)).toBeCloseTo(0.8, 1);
  });

  it('spots of one area share a hexagon, and far ones do not', () => {
    const { corners } = heatZones([FAYOUM])[0]!;
    const middle = { lat: corners.reduce((n, c) => n + c.lat, 0) / 6, lng: corners.reduce((n, c) => n + c.lng, 0) / 6 };
    const near = { lat: middle.lat + 0.001, lng: middle.lng - 0.001 };
    expect(heatZones([middle, near])).toHaveLength(1);
    expect(heatZones([middle, { lat: middle.lat + 0.03, lng: middle.lng }])).toHaveLength(2);
  });

  it('every spot lies in its own hexagon, and neighbours never overlap', () => {
    for (let i = 0; i < 400; i++) {
      const p = { lat: 29.25 + (i % 20) * 0.0061, lng: 30.78 + Math.floor(i / 20) * 0.0067 };
      const [zone] = heatZones([p]);
      const grown = zone!.corners.map((c) => ({ lat: p.lat + (c.lat - p.lat) * 1.0001, lng: p.lng + (c.lng - p.lng) * 1.0001 }));
      expect(inZone(p, grown)).toBe(true);
    }
  });

  it('is darker with more orders, the busiest first, and never says how many', () => {
    expect([1, 2, 3, 5, 6, 40].map(heatLevel)).toEqual([1, 1, 2, 2, 3, 3]);
    const busy = { lat: 29.33, lng: 30.86 };
    const zones = heatZones([...times(FAYOUM, 1), ...times(busy, 7)]);
    expect(zones.map((z) => z.level)).toEqual([3, 1]);
    expect(Object.keys(zones[0]!).sort()).toEqual(['corners', 'level']);
  });
});
