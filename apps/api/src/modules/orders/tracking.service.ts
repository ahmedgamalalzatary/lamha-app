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

/** His latest spot in memory: `at` when it was kept, `dirty` until saved, `lastSave` the last save (or his first spot). Times in ms. */
interface Entry {
  lat: number;
  lng: number;
  at: number;
  dirty: boolean;
  lastSave: number;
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
    this.spots.set(driverId, { lat: input.lat, lng: input.lng, at: now, dirty: true, lastSave: was?.lastSave ?? now });
    const at = new Date(now).toISOString();
    for (const o of onTheWay) {
      const event: DriverSpotEvent = { orderId: o.id, lat: input.lat, lng: input.lng, at };
      this.live.toCustomer(o.customerId, ORDER_SOCKET_EVENTS.driverSpot, event);
    }
    // The admins' live map moves his pin (§11).
    const pin: AdminDriverSpotEvent = { driverId, lat: input.lat, lng: input.lng, at, orders: onTheWay.map((o) => ({ id: o.id, code: codeOf(o.id) })) };
    this.live.toAdmins(ADMIN_MAP_EVENTS.spot, pin);
    return { tracking: true };
  }

  /** His latest spot in memory, or null. */
  spotOf(driverId: number): DriverSpot | null {
    const e = this.spots.get(driverId);
    return e ? { lat: e.lat, lng: e.lng, at: new Date(e.at).toISOString() } : null;
  }

  /** Writes his last known spot if it changed since the last save. */
  async save(driverId: number, now = Date.now()): Promise<void> {
    const e = this.spots.get(driverId);
    if (!e?.dirty) return;
    e.dirty = false;
    e.lastSave = now;
    try {
      await this.db
        .insert(drivers)
        .values({ userId: driverId, lastLat: e.lat, lastLng: e.lng, lastSeenAt: new Date(e.at) })
        .onDuplicateKeyUpdate({ set: { lastLat: e.lat, lastLng: e.lng, lastSeenAt: new Date(e.at) } });
    } catch (err) {
      e.dirty = true;
      throw err;
    }
  }

  /**
   * A delivery of his ended (delivered or cancelled): his last spot is saved and, once nothing of his
   * is on the way, forgotten, so his next trip's map never starts from an old spot.
   */
  async ended(driverId: number): Promise<void> {
    await this.save(driverId);
    const [still] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'out_for_delivery'), eq(orders.mode, 'delivery')))
      .limit(1);
    if (!still) this.spots.delete(driverId);
  }

  /** Saves what is due (`now` in ms) and forgets spots saved long ago. Runs every 30 seconds. */
  async sweep(now: number): Promise<void> {
    for (const [id, e] of this.spots) {
      if (saveDue(e, now)) await this.save(id, now);
      else if (!e.dirty && now - e.at >= FORGET_MS) this.spots.delete(id);
    }
  }

  /** Tests only: a clean start. */
  forgetAll(): void {
    this.spots.clear();
  }
}
