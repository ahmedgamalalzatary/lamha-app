import type { NEW_ORDER_RING, NEW_ORDER_SOUND, PushChannel } from '@tawsela/shared';

/**
 * One push, as Expo's API takes it. `data.path` is where tapping it goes in the app; `data.ring` marks a
 * store's new order, which the app rings for once even when its live connection heard it first.
 */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { path: string | null; ring?: true };
  /** null when the account turned "صوت الإشعار" off (L5 #20); a store's new order plays its own tone. */
  sound: 'default' | typeof NEW_ORDER_SOUND | typeof NEW_ORDER_RING | null;
  /** The Android channels the app creates (high importance, so they show on top); "silent" has no sound. */
  channelId: PushChannel;
  /** A store's new order: delivered at once, even to a phone asleep (Android's Doze). */
  priority?: 'high';
  /** Android: a push with the same tag takes the place of the one showing. No collapseId: Google limits how often those are delivered. */
  tag?: string;
  /** Seconds a phone that is offline may still get it. */
  ttl?: number;
}

/** Expo's answer for one message: "error" with DeviceNotRegistered means the app was removed or signed out. */
export interface PushTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** The slice of a logger this package needs. */
export interface PushLog {
  warn(message: string): void;
}

export interface ExpoPushOptions {
  /** The Expo project's push access token, when push security is on. */
  accessToken?: string;
  /** True in tests: nothing is sent, every message gets an "ok" ticket. */
  testing?: boolean;
  log?: PushLog;
}

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo takes up to 100 messages per request… */
const CHUNK = 100;
/** …and 600 a second per project: a pause between requests keeps one campaign under 500. */
const PAUSE_MS = 200;

/**
 * Sends pushes through Expo's push HTTP API, no SDK (contract §15.1 #7). EXPO_ACCESS_TOKEN is used
 * when set (push security on in the Expo project). Nothing is sent while testing: the dashboard's
 * and the app's test servers never reach Expo.
 */
export class ExpoPush {
  private readonly token: string | undefined;
  private readonly testing: boolean;
  private readonly log: PushLog;

  constructor(options: ExpoPushOptions = {}) {
    this.token = options.accessToken;
    this.testing = options.testing ?? false;
    this.log = options.log ?? console;
  }

  /** One ticket per message, in order. A failed request gives error tickets, never throws. */
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    if (this.testing || messages.length === 0) return messages.map(() => ({ status: 'ok' }));
    const tickets: PushTicket[] = [];
    for (let i = 0; i < messages.length; i += CHUNK) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      const chunk = messages.slice(i, i + CHUNK);
      try {
        const res = await fetch(EXPO_URL, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
          },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: PushTicket[] };
        if (!res.ok || !Array.isArray(json.data)) throw new Error(`Expo push answered ${res.status}`);
        tickets.push(...json.data);
      } catch (err) {
        this.log.warn(`Push not sent: ${String(err)}`);
        tickets.push(...chunk.map((): PushTicket => ({ status: 'error' })));
      }
    }
    return tickets;
  }
}
