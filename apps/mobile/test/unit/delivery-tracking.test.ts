import { act, renderHook } from '@testing-library/react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, type AppStateStatus } from 'react-native';
import { api } from '@/core/api/client';
import { onTrackedLocations, onTheWay, startTracking, stopTracking, TRACK_TASK, useDeliveryTracking } from '@/features/driver/tracking';

const mockState = { granted: true, started: false };
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  ActivityType: { OtherNavigation: 4 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: mockState.granted })),
  hasStartedLocationUpdatesAsync: jest.fn(async () => mockState.started),
  startLocationUpdatesAsync: jest.fn(async () => {
    mockState.started = true;
  }),
  stopLocationUpdatesAsync: jest.fn(async () => {
    mockState.started = false;
  }),
}));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn(), isTaskDefined: jest.fn(() => true) }));
jest.mock('@/core/api/client', () => ({ api: jest.fn() }));
const mockOrders = { data: undefined as { status: string }[] | undefined };
jest.mock('@/features/driver/api/driver', () => ({ useDriverOrders: () => mockOrders }));
const mockSession = { token: 'access' as string | null, stored: 'access' as string | null };
jest.mock('@/core/auth/session', () => ({
  session: {
    accessToken: () => mockSession.token,
    restore: jest.fn(async () => {
      mockSession.token = mockSession.stored;
    }),
  },
}));

const apiMock = api as jest.MockedFunction<typeof api>;
const fix = (latitude: number, longitude: number, timestamp: number) => ({ coords: { latitude, longitude }, timestamp }) as Location.LocationObject;

beforeEach(() => {
  mockState.granted = true;
  mockState.started = false;
  mockSession.token = 'access';
  mockSession.stored = 'access';
  jest.clearAllMocks();
  apiMock.mockResolvedValue({ tracking: true });
});
afterEach(() => jest.useRealTimers());

describe('live tracking on the driver’s phone (contract §10)', () => {
  it('defines its background task when the app loads, so a phone woken in the background can run it', () => {
    jest.isolateModules(() => {
      require('@/features/driver/tracking');
    });
    expect(TaskManager.defineTask).toHaveBeenCalledWith(TRACK_TASK, expect.any(Function));
  });

  it('starts once, in the background with the notification and the blue pill, on the while-in-use permission', async () => {
    expect(await startTracking('ar')).toBe(true);
    expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
      TRACK_TASK,
      expect.objectContaining({
        timeInterval: 10_000,
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
        foregroundService: expect.objectContaining({ notificationTitle: 'وصّل بيشارك موقعك', notificationBody: 'مع العميل لحد ما توصل الطلب.' }),
      }),
    );
    expect(await startTracking('ar')).toBe(true);
    expect(Location.startLocationUpdatesAsync).toHaveBeenCalledTimes(1);
  });

  it('does not start without the location permission', async () => {
    mockState.granted = false;
    expect(await startTracking('en')).toBe(false);
    expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  it('stops only what was started', async () => {
    await stopTracking();
    expect(Location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
    await startTracking('ar');
    await stopTracking();
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith(TRACK_TASK);
  });

  it('sends the newest fix, then waits 10 seconds standing still; the API’s "nothing on the way" stops it', async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    await startTracking('ar');
    await onTrackedLocations([fix(29.29, 30.82, 1), fix(29.3, 30.84, 2)]);
    expect(apiMock).toHaveBeenCalledWith('/driver/position', { method: 'POST', body: { lat: 29.3, lng: 30.84 } });

    jest.setSystemTime(1_005_000);
    await onTrackedLocations([fix(29.3, 30.84, 3)]);
    expect(apiMock).toHaveBeenCalledTimes(1);

    apiMock.mockResolvedValue({ tracking: false });
    jest.setSystemTime(1_011_000);
    await onTrackedLocations([fix(29.3, 30.84, 4)]);
    expect(apiMock).toHaveBeenCalledTimes(2);
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith(TRACK_TASK);
  });

  it('a failed send is dropped quietly; the next fix tries again', async () => {
    jest.useFakeTimers({ now: 2_000_000 });
    apiMock.mockRejectedValueOnce(new Error('offline'));
    await expect(onTrackedLocations([fix(29.3, 30.84, 1)])).resolves.toBeUndefined();
    jest.setSystemTime(2_010_000);
    await onTrackedLocations([fix(29.3, 30.84, 2)]);
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it('a stop asked while the start is still checking the permission wins: nothing is left running', async () => {
    let allow: (v: { granted: boolean }) => void = () => undefined;
    (Location.getForegroundPermissionsAsync as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => (allow = resolve)));
    const starting = startTracking('ar');
    const stopping = stopTracking();
    // The start is now waiting on the permission.
    await new Promise((resolve) => setImmediate(resolve));
    allow({ granted: true });
    await starting;
    await stopping;
    expect(mockState.started).toBe(false);
  });

  it('woken in the background with no session in memory, it signs in again from the stored one before sending', async () => {
    jest.useFakeTimers({ now: 3_000_000 });
    mockSession.token = null;
    await onTrackedLocations([fix(29.3, 30.84, 1)]);
    const { session } = jest.requireMock('@/core/auth/session') as { session: { restore: jest.Mock } };
    expect(session.restore).toHaveBeenCalled();
    expect(apiMock).toHaveBeenCalledWith('/driver/position', { method: 'POST', body: { lat: 29.3, lng: 30.84 } });
  });

  it('with no stored session either (signed out), it sends nothing and stops', async () => {
    jest.useFakeTimers({ now: 4_000_000 });
    await startTracking('ar');
    mockSession.token = null;
    mockSession.stored = null;
    await onTrackedLocations([fix(29.3, 30.84, 1)]);
    expect(apiMock).not.toHaveBeenCalled();
    expect(mockState.started).toBe(false);
  });

  it('a late "nothing on the way" from the last delivery does not stop the next one', async () => {
    jest.useFakeTimers({ now: 5_000_000 });
    await startTracking('ar');
    let answer: (v: { tracking: boolean }) => void = () => undefined;
    apiMock.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    // Delivery A's last fix is on its way when he takes delivery B out.
    const sending = onTrackedLocations([fix(29.3, 30.84, 1)]);
    await startTracking('ar');
    answer({ tracking: false });
    await sending;
    expect(mockState.started).toBe(true);
    expect(Location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  it('starts once the permission is given, when the app comes back with an order on the way', async () => {
    let onChange: (state: AppStateStatus) => void = () => undefined;
    const listen = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      onChange = handler as (state: AppStateStatus) => void;
      return { remove: jest.fn() };
    });
    mockState.granted = false;
    mockOrders.data = [{ status: 'out_for_delivery' }];
    const hook = await renderHook(() => useDeliveryTracking());
    await act(async () => undefined);
    expect(mockState.started).toBe(false);
    mockState.granted = true;
    await act(async () => onChange('active'));
    await act(async () => undefined);
    expect(mockState.started).toBe(true);
    hook.unmount();
    mockOrders.data = undefined;
    listen.mockRestore();
  });

  it('tracks while one of his orders is out for delivery', () => {
    expect(onTheWay([{ status: 'preparing' }, { status: 'out_for_delivery' }])).toBe(true);
    expect(onTheWay([{ status: 'ready' }])).toBe(false);
    expect(onTheWay([])).toBe(false);
  });
});
