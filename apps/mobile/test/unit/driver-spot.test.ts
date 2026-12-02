import { DRIVER_LOCATION_HEADER } from '@tawsela/shared';
import { spotHeaders } from '@/features/driver/api/spot';

const mockFix = { granted: true, last: null as { coords: { latitude: number; longitude: number } } | null, current: 'hang' as 'hang' | 'fail' | { latitude: number; longitude: number } };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: async () => ({ granted: mockFix.granted }),
  getLastKnownPositionAsync: async () => mockFix.last,
  getCurrentPositionAsync: async () => {
    if (mockFix.current === 'hang') return new Promise(() => {});
    if (mockFix.current === 'fail') throw new Error('no fix');
    return { coords: mockFix.current };
  },
}));

beforeEach(() => {
  mockFix.granted = true;
  mockFix.last = null;
  mockFix.current = 'hang';
});
afterEach(() => jest.useRealTimers());

describe('the driver’s spot for his offers (store review R6)', () => {
  it('a fix that never comes gives up after 3 seconds, so the offers go without it', async () => {
    jest.useFakeTimers();
    let done = false;
    const answer = spotHeaders().then((h) => {
      done = true;
      return h;
    });
    await jest.advanceTimersByTimeAsync(2_900);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(200);
    await expect(answer).resolves.toBeUndefined();
  });

  it('sends a recent fix, else a new one, as "lat,lng" to four decimals', async () => {
    mockFix.last = { coords: { latitude: 29.320512, longitude: 30.836444 } };
    expect(await spotHeaders()).toEqual({ [DRIVER_LOCATION_HEADER]: '29.3205,30.8364' });
    mockFix.last = null;
    mockFix.current = { latitude: 30.0444, longitude: 31.2357 };
    expect(await spotHeaders()).toEqual({ [DRIVER_LOCATION_HEADER]: '30.0444,31.2357' });
  });

  it('sends nothing without the permission or a fix', async () => {
    mockFix.granted = false;
    expect(await spotHeaders()).toBeUndefined();
    mockFix.granted = true;
    mockFix.current = 'fail';
    expect(await spotHeaders()).toBeUndefined();
  });
});
