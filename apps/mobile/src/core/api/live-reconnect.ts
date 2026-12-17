/** The first wait is random in this range, doubled after each failed try, never over the cap. */
const SPREAD_MIN_MS = 2_000;
const SPREAD_MAX_MS = 30_000;
const CAP_MS = 60_000;

/**
 * A random wait of 2 to 30 seconds (load test v5, problem 3): after a deploy or an outage every open
 * app comes back at once, and that many renewals together timed out. Spread out, they fit.
 */
const spreadMs = () => SPREAD_MIN_MS + Math.floor(Math.random() * (SPREAD_MAX_MS - SPREAD_MIN_MS));

/**
 * socket.io's own reconnecting (a dropped connection: a deploy, an outage, the phone's network): each
 * phone starts from its own random wait, spread again on every try (±50%), at most a minute.
 */
export const liveSocketOptions = () => ({ reconnectionDelay: spreadMs(), reconnectionDelayMax: CAP_MS, randomizationFactor: 0.5 });

/**
 * A live socket the server dropped (an expired token): socket.io does not reconnect by itself after
 * "io server disconnect". One API call renews the token, then the socket connects again with it. A
 * failed call (no network) is tried again after a longer wait, so live updates come back once the
 * phone is online. Returns the cancel for the screen's cleanup.
 */
export function renewAndReconnect(connect: () => void, probe: () => Promise<unknown>): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const attempt = (wait: number) => {
    timer = setTimeout(() => {
      probe()
        .then(() => {
          if (!stopped) connect();
        })
        .catch(() => {
          if (!stopped) attempt(Math.min(wait * 2, CAP_MS));
        });
    }, wait);
  };
  attempt(spreadMs());
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
