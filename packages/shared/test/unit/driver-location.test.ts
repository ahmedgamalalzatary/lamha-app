import { describe, expect, it } from 'vitest';
import { driverSpotHeader, nearestFirst, parseDriverSpot, pickupKm } from '../../src/driver-location.js';

describe('the driver’s spot header', () => {
  it('reads "lat,lng" and refuses anything else', () => {
    expect(parseDriverSpot('30.0444,31.2357')).toEqual({ lat: 30.0444, lng: 31.2357 });
    expect(parseDriverSpot(' 29.3,30.84 ')).toEqual({ lat: 29.3, lng: 30.84 });
    for (const bad of [undefined, '', '30.0444', '30,abc', '91,31', '30,181', '-91,0', '30,31,32', 'NaN,1', 'Infinity,1', '1e2,3']) {
      expect(parseDriverSpot(bad)).toBeNull();
    }
  });

  it('writes the spot to four decimals (about 11 m), enough for distances', () => {
    expect(driverSpotHeader({ lat: 30.044420123, lng: 31.235712345 })).toBe('30.0444,31.2357');
    expect(parseDriverSpot(driverSpotHeader({ lat: -12.5, lng: 0 }))).toEqual({ lat: -12.5, lng: 0 });
  });
});

describe('pickupKm', () => {
  it('is the straight-line distance from him to the pickup, to one decimal', () => {
    // Fayoum's centre to about 2 km north.
    expect(pickupKm({ lat: 29.3084, lng: 30.8428 }, { lat: 29.3264, lng: 30.8428 })).toBe(2);
  });

  it('is null without his spot or the pickup’s', () => {
    expect(pickupKm(null, { lat: 29.3, lng: 30.8 })).toBeNull();
    expect(pickupKm({ lat: 29.3, lng: 30.8 }, null)).toBeNull();
  });
});

describe('nearestFirst', () => {
  it('puts the nearest pickups first and the unknown ones last, keeping the oldest first among equals', () => {
    const offers = [
      { id: 1, pickupKm: null },
      { id: 2, pickupKm: 3.5 },
      { id: 3, pickupKm: 0.8 },
      { id: 4, pickupKm: null },
      { id: 5, pickupKm: 3.5 },
    ];
    expect(nearestFirst(offers).map((o) => o.id)).toEqual([3, 2, 5, 1, 4]);
    // The list given is left as it was.
    expect(offers.map((o) => o.id)).toEqual([1, 2, 3, 4, 5]);
  });
});
