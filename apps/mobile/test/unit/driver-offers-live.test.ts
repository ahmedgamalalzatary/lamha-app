import { QueryClient, QueryObserver } from '@tanstack/react-query';
import type { DriverOffer, DriverOfferEvent, DriverShiftState } from '@tawsela/shared';
import { offerArrived, offerGone } from '@/features/driver/api/offers-live';
import { offersPollMs, offersRead } from '@/features/driver/api/offers-poll';

const mockFix = { at: null as { latitude: number; longitude: number } | null, reads: 0, wait: undefined as Promise<void> | undefined };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: async () => ({ granted: true }),
  getLastKnownPositionAsync: async () => {
    mockFix.reads++;
    await mockFix.wait;
    return mockFix.at && { coords: mockFix.at };
  },
  getCurrentPositionAsync: async () => {
    throw new Error('no fix');
  },
}));

const ME = 7;
const key = (what: string) => ['driver', ME, what];
const offer = (id: number, km: number | null = null) => ({ id, code: String(100000 + id), pickupKm: km }) as DriverOffer;
const event = (id: number, pickup: DriverOfferEvent['pickup'] = null): DriverOfferEvent => ({ id, offer: offer(id), pickup });
const working = { status: 'on', blockedUntil: null } as DriverShiftState;

let queries: QueryClient;
/** What the phone asked the API for, by query. */
let asked: string[];
let stops: (() => void)[];
let answer: () => Promise<DriverOffer[]>;

/** The screens open on his phone: each list is on screen, so a refresh of it is a real request. */
function open(shift: DriverShiftState, offers: DriverOffer[]) {
  queries.setQueryData(key('shift'), shift);
  queries.setQueryData(key('offers'), offers);
  queries.setQueryData(key('orders'), []);
  for (const what of ['shift', 'offers', 'orders']) {
    const observer = new QueryObserver(queries, {
      queryKey: key(what),
      queryFn: async (): Promise<unknown> => {
        asked.push(what);
        return what === 'offers' ? answer() : queries.getQueryData(key(what));
      },
      staleTime: Infinity,
    });
    stops.push(observer.subscribe(() => undefined));
  }
}
const ids = () => queries.getQueryData<DriverOffer[]>(key('offers'))!.map((o) => o.id);

beforeEach(() => {
  queries = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  asked = [];
  stops = [];
  answer = async () => [];
  mockFix.at = null;
  mockFix.reads = 0;
  mockFix.wait = undefined;
});
afterEach(() => {
  stops.forEach((stop) => stop());
  jest.useRealTimers();
});

describe('live offers without reading the lists again (load test 11)', () => {
  it('a new offer goes on his list from the event itself: nothing is asked of the API', async () => {
    open(working, [offer(1)]);
    await offerArrived(queries, ME, event(2));
    expect(ids()).toEqual([1, 2]);
    expect(asked).toEqual([]);
  });

  it('with his spot it says how far the store is, the nearest first', async () => {
    mockFix.at = { latitude: 29.3205, longitude: 30.8364 };
    open(working, [offer(1, 2.8)]);
    await offerArrived(queries, ME, event(2, { lat: 29.321, lng: 30.837 }));
    expect(ids()).toEqual([2, 1]);
    expect(queries.getQueryData<DriverOffer[]>(key('offers'))![0]!.pickupKm).toBe(0.1);
    expect(asked).toEqual([]);
  });

  it('an offer told twice is on the list once', async () => {
    open(working, [offer(1)]);
    await offerArrived(queries, ME, event(1));
    expect(ids()).toEqual([1]);
  });

  it('an offer that is gone leaves the list, and nothing is asked', () => {
    open(working, [offer(1), offer(2)]);
    offerGone(queries, ME, 1);
    expect(ids()).toEqual([2]);
    expect(asked).toEqual([]);
  });

  it('gone while the phone was finding his spot: it never shows', async () => {
    let found = () => {};
    mockFix.wait = new Promise((resolve) => (found = resolve));
    open(working, []);
    const arriving = offerArrived(queries, ME, event(3));
    offerGone(queries, ME, 3);
    found();
    await arriving;
    expect(ids()).toEqual([]);
  });

  it('offered again after it was gone: it shows', async () => {
    open(working, []);
    offerGone(queries, ME, 3);
    await offerArrived(queries, ME, event(3));
    expect(ids()).toEqual([3]);
  });

  it('gone while the list is being read: read again, so the older answer cannot bring it back', async () => {
    open(working, [offer(1)]);
    let reply = (_: DriverOffer[]) => {};
    answer = () => new Promise((resolve) => (reply = resolve));
    void queries.refetchQueries({ queryKey: key('offers') });
    expect(asked).toEqual(['offers']);
    const old = reply;
    answer = async () => [];
    offerGone(queries, ME, 1);
    old([offer(1)]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked).toEqual(['offers', 'offers']);
    expect(ids()).toEqual([]);
  });

  it('the server says he works but his phone does not know yet (the admin started his shift): everything is read, his spot is not', async () => {
    open({ ...working, status: 'off' }, []);
    await offerArrived(queries, ME, event(2));
    expect(asked.sort()).toEqual(['offers', 'orders', 'shift']);
    expect(mockFix.reads).toBe(0);
  });

  it('an older server sends only the id: the offers alone are read again', async () => {
    open(working, []);
    await offerArrived(queries, ME, { id: 2 });
    expect(asked).toEqual(['offers']);
  });
});

describe('the 30 second fallback read of the offers', () => {
  it('counts from the last real read, so live changes to the list do not put it off', () => {
    jest.useFakeTimers();
    offersRead();
    expect(offersPollMs()).toBe(30_000);
    jest.advanceTimersByTime(20_000);
    expect(offersPollMs()).toBe(10_000);
    jest.advanceTimersByTime(60_000);
    expect(offersPollMs()).toBe(1_000);
  });
});
