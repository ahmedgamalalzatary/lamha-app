import { type BeforeApplicationShutdown, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  ADMIN_MAP_EVENTS,
  type AdminDriverSpotEvent,
  type DriverPositionInput,
  type DriverPositionResult,
  type DriverSpot,
  type DriverSpotEvent,
  keepSpot,
  ORDER_SOCKET_EVENTS,
  saveDue,
} from '@tawsela/shared';
import { and, eq } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { drivers } from '../drivers/drivers.schema.js';
import { OrdersGateway } from './orders.gateway.js';
import { orders } from './orders.schema.js';

/**
 * His latest spot in memory: `at` when it was kept, `dirty` until saved, `lastSave` the last save (or his
 * first spot). Times in ms. `saving` while a write is on its way; `over` once nothing of his is on the
 * way: hidden from every map and kept only until it is saved.
 */
interface Entry {
  lat: number;
  lng: number;
  at: number;
  dirty: boolean;
  lastSave: number;
  saving?: Promise<void>;
  over?: boolean;
}

const codeOf = (id: number) => String(100000 + id);

/** How often the saves due are looked for. */
const SWEEP_MS = 30_000;
/** A saved spot this old leaves memory; the order's map then waits for a new one. */
const FORGET_MS = 60 * 60_000;

/**
 * Live tracking (owner, 2026-12-14; contract §8.8, §10): the delivery man's phone sends where he is
 * while he has an order out for delivery; his customer hears it live. The spot is kept in memory
 * only and never logged. His last known spot is saved on `drivers` for the admins: after 2 minutes
 * quiet, at most every 5 minutes while he moves, when a delivery ends, at the shift's end and on shutdown.
 */
@Injectable()
export class TrackingService implements OnModuleInit, OnModuleDestroy, BeforeApplicationShutdown {
  private readonly logger = new Logger(TrackingService.name);
  private readonly spots = new Map<number, Entry>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly live: OrdersGateway,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sweep(Date.now()).catch((err: unknown) => this.logger.warn(`Tracking sweep failed: ${String(err)}`)), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** Before the database closes (DbModule ends its pool on application shutdown). */
  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await Promise.all([...this.spots.keys()].map((id) => this.save(id)));
  }

  /** POST /v1/driver/position: told to his customers when he has an order on the way; otherwise his last spot is saved and the app stops. */
  async report(driverId: number, input: DriverPositionInput): Promise<DriverPositionResult> {
    const onTheWay = await this.db
      .select({ id: orders.id, customerId: orders.customerId })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'out_for_delivery'), eq(orders.mode, 'delivery')));
    if (!onTheWay.length) {
      await this.ended(driverId);
      return { tracking: false };
    }
    const now = Date.now();
    const was = this.spots.get(driverId);
    if (!keepSpot(was?.at, now)) return { tracking: true };
    // The same entry is updated, so a write on its way stays known.
    if (was) Object.assign(was, { lat: input.lat, lng: input.lng, at: now, dirty: true, over: false });
    else this.spots.set(driverId, { lat: input.lat, lng: input.lng, at: now, dirty: true, lastSave: now });
    const at = new Date(now).toISOString();
    for (const o of onTheWay) {
      const event: DriverSpotEvent = { orderId: o.id, lat: input.lat, lng: input.lng, at };
      this.live.toCustomer(o.customerId, ORDER_SOCKET_EVENTS.driverSpot, event);
    }
    // The admins' live map moves his pin (§11).
    const pin: AdminDriverSpotEvent = { driverId, lat: input.lat, lng: input.lng, at, orders: onTheWay.map((o) => ({ id: o.id, code: codeOf(o.id) })) };
    this.live.toAdmins('drivers.map', ADMIN_MAP_EVENTS.spot, pin);
    return { tracking: true };
  }

  /** His latest spot in memory, or null. */
  spotOf(driverId: number): DriverSpot | null {
    const e = this.spots.get(driverId);
    return e && !e.over ? { lat: e.lat, lng: e.lng, at: new Date(e.at).toISOString() } : null;
  }

  /**
   * Writes his last known spot if it changed since the last save. A write already on its way is waited
   * for first; a failed write leaves it unsaved, for the next try.
   */
  async save(driverId: number, now = Date.now()): Promise<void> {
    const e = this.spots.get(driverId);
    if (!e) return;
    if (e.saving) await e.saving.catch(() => undefined);
    if (!e.dirty) return;
    e.dirty = false;
    e.lastSave = now;
    const saving = this.write(driverId, e).catch((err: unknown) => {
      e.dirty = true;
      throw err;
    });
    e.saving = saving;
    try {
      await saving;
    } finally {
      if (e.saving === saving) e.saving = undefined;
    }
  }

  private async write(driverId: number, spot: { lat: number; lng: number; at: number }): Promise<void> {
    const { lat, lng } = spot;
    const at = new Date(spot.at);
    await this.db
      .insert(drivers)
      .values({ userId: driverId, lastLat: lat, lastLng: lng, lastSeenAt: at })
      .onDuplicateKeyUpdate({ set: { lastLat: lat, lastLng: lng, lastSeenAt: at } });
  }

  /**
   * A delivery of his ended (delivered or cancelled): his last spot is saved and, once nothing of his
   * is on the way, hidden at once, so his next trip's map never starts from an old spot. It leaves
   * memory once saved; a failed save is tried again by the sweep.
   */
  async ended(driverId: number): Promise<void> {
    let failed: { err: unknown } | undefined;
    await this.save(driverId).catch((err: unknown) => (failed = { err }));
    const [still] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'out_for_delivery'), eq(orders.mode, 'delivery')))
      .limit(1);
    const e = this.spots.get(driverId);
    if (!still && e) {
      if (!e.dirty && !e.saving) this.spots.delete(driverId);
      else e.over = true;
    }
    if (failed) throw failed.err;
  }

  /** Saves what is due (`now` in ms) and forgets spots saved long ago, or whose trip is over. Runs every 30 seconds. */
  async sweep(now: number): Promise<void> {
    for (const [id, e] of this.spots) {
      if (e.saving) continue;
      if (saveDue(e, now)) await this.save(id, now).catch((err: unknown) => this.logger.warn(`Driver ${id} last spot not saved: ${String(err)}`));
      else if (!e.dirty && (e.over || now - e.at >= FORGET_MS)) this.spots.delete(id);
    }
  }

  /** Tests only: a clean start. */
  forgetAll(): void {
    this.spots.clear();
  }
}
