import { liveSocketOptions, renewAndReconnect } from '@/core/api/live-reconnect';

let random: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  // The shortest spread wait (2 s) unless a test says otherwise.
  random = jest.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  random.mockRestore();
  jest.useRealTimers();
});

/** Lets the promise callbacks the timers started run. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('renewAndReconnect (a socket the server dropped)', () => {
  it('renews the token through one call, then connects again', async () => {
    const connect = jest.fn();
    const probe = jest.fn(async () => undefined);
    renewAndReconnect(connect, probe);
    expect(probe).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2_000);
    await settle();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('waits a random 2 to 30 seconds first, so phones dropped together do not all come back at once (load test v5, problem 3)', async () => {
    random.mockReturnValue(0.999999);
    const probe = jest.fn(async () => undefined);
    renewAndReconnect(jest.fn(), probe);
    jest.advanceTimersByTime(29_000);
    await settle();
    expect(probe).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_000);
    await settle();
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('keeps trying, waiting longer each time up to a minute, while the call fails', async () => {
    const connect = jest.fn();
    const probe = jest.fn().mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    renewAndReconnect(connect, probe);
    jest.advanceTimersByTime(2_000);
    await settle();
    expect(probe).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(3_999);
    await settle();
    expect(probe).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await settle();
    expect(probe).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(8_000);
    await settle();
    expect(probe).toHaveBeenCalledTimes(3);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('stops when cancelled (the screen left, or the account signed out)', async () => {
    const connect = jest.fn();
    const probe = jest.fn().mockRejectedValue(new Error('offline'));
    const cancel = renewAndReconnect(connect, probe);
    jest.advanceTimersByTime(2_000);
    await settle();
    cancel();
    jest.advanceTimersByTime(120_000);
    await settle();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(connect).not.toHaveBeenCalled();
  });
});

describe('liveSocketOptions (socket.io coming back by itself after a deploy or an outage)', () => {
  it('each phone starts from its own random 2 to 30 second wait, spread again on every try, at most a minute', () => {
    random.mockReturnValue(0);
    expect(liveSocketOptions()).toEqual({ reconnectionDelay: 2_000, reconnectionDelayMax: 60_000, randomizationFactor: 0.5 });
    random.mockReturnValue(0.5);
    expect(liveSocketOptions().reconnectionDelay).toBe(16_000);
  });
});
