import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { CHAT_PARTY_KEYS, CHAT_SOCKET_EVENTS, type ChatParty, normalizePermissions, ORDER_SOCKET_EVENTS, type OrderStatus, type PartnerOrderStatusEvent, PERMISSION_KEYS, type PermissionKey } from '@tawsela/shared';
import type { Server, Socket } from 'socket.io';
import type { AccessPayload } from '../auth/auth.service.js';
import { type UserRow } from '@tawsela/db';
import { UsersRepository } from '../users/users.repository.js';

const storeRoom = (storeId: number) => `store:${storeId}`;
/** Every delivery man: offers gone. A new offer goes to the rooms of those working (toEachDriver). */
const DRIVERS_ROOM = 'drivers';
const driverRoom = (userId: number) => `driver:${userId}`;
const customerRoom = (userId: number) => `customer:${userId}`;
/** Every admin: the support inbox (L12 #15). */
const ADMINS_ROOM = 'admins';
/** The admins with this permission (A1): an admin event goes only to those allowed to see it. */
const permissionRoom = (key: PermissionKey) => `can:${key}`;
/** How often every open connection's account is checked again. */
const RECHECK_MS = 60_000;

/** Who a connection was let in as, kept on the socket for the recheck. */
interface Admitted {
  userId: number;
  version: number;
  rooms: string[];
}

/**
 * Live orders (contract §12 S3). A partner's phone or /partner tab joins its own store's room, so a
 * store hears only its own orders, and its own room (its support chat, L12). A delivery man joins the drivers' room (offers gone) and his own (new
 * offers, his orders). A customer joins their own (their orders' status, §8.8, and their support chat, L12). An admin
 * joins the admins' room (the support inbox). Anyone else is disconnected.
 * "ready" tells the client it is listening. The client sends a fresh token when it reconnects.
 * Every minute each open connection's account is checked again: disabled, signed out everywhere,
 * deleted, moved to another store or (an admin) given other permissions, it is dropped (the client
 * then asks again with its token and joins the rooms it has now).
 */
@WebSocketGateway()
export class OrdersGateway implements OnGatewayConnection, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrdersGateway.name);
  @WebSocketServer() private readonly server?: Server;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** A pass still running: the next one is skipped rather than piled on (load test F9). */
  private rechecking = false;

  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersRepository,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.recheck().catch((err: unknown) => this.logger.warn(`Live recheck failed: ${String(err)}`)), RECHECK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async handleConnection(client: Socket): Promise<void> {
    const admitted = await this.admit(client).catch((err: unknown) => {
      this.logger.warn(`Live connection check failed: ${String(err)}`);
      return null;
    });
    if (!admitted) {
      client.disconnect(true);
      return;
    }
    client.data = admitted;
    await client.join(admitted.rooms);
    client.emit('ready');
  }

  /**
   * Drops every connection whose account no longer hears the rooms it joined. Every connected account
   * is read in one query (load test F9: one by one, thousands of apps took thousands of queries).
   */
  async recheck(): Promise<void> {
    if (this.rechecking) return;
    this.rechecking = true;
    try {
      await this.recheckAll();
    } finally {
      this.rechecking = false;
    }
  }

  private async recheckAll(): Promise<void> {
    const sockets = this.server ? await this.server.fetchSockets() : [];
    const ids = [...new Set(sockets.flatMap((s) => ((s.data as Admitted | undefined) ? [(s.data as Admitted).userId] : [])))];
    const byUser = new Map<number, UserRow>(ids.length ? (await this.users.findLiveByIds(ids)).map((r) => [r.id, r]) : []);
    const staff = [...byUser.values()].filter((r) => r.role === 'admin' && !r.isOwner).map((r) => r.id);
    const keys = await this.users.permissionsOfMany(staff);
    for (const socket of sockets) {
      const was = socket.data as Admitted | undefined;
      if (!was) continue;
      const row = byUser.get(was.userId);
      const now = row && !row.disabledAt && row.sessionVersion === was.version ? roomsFor(row, keys.get(row.id) ?? []) : [];
      if (now.join() !== was.rooms.join()) socket.disconnect(true);
    }
  }

  /** Sends an event to every partner of the store who is connected now. */
  toStore(storeId: number, event: string, payload: unknown): void {
    this.server?.to(storeRoom(storeId)).emit(event, payload);
  }

  /** Sends an event to every delivery man connected now. */
  toDrivers(event: string, payload: unknown): void {
    this.server?.to(DRIVERS_ROOM).emit(event, payload);
  }

  /** Sends an event to these delivery men. No one: nothing is sent (an empty room list means everyone). */
  toEachDriver(userIds: number[], event: string, payload: unknown): void {
    if (userIds.length) this.server?.to(userIds.map(driverRoom)).emit(event, payload);
  }

  toDriver(userId: number, event: string, payload: unknown): void {
    this.server?.to(driverRoom(userId)).emit(event, payload);
  }

  /**
   * An order's status or captain changed: its store and its customer hear { id, status? }, and the store
   * also the status it left. `order` is the row as it was before the change.
   */
  orderChanged(order: { storeId: number; customerId: number; status: OrderStatus }, payload: { id: number; status?: OrderStatus }): void {
    const toStore: PartnerOrderStatusEvent = payload.status ? { ...payload, from: order.status } : payload;
    this.toStore(order.storeId, ORDER_SOCKET_EVENTS.status, toStore);
    this.server?.to(customerRoom(order.customerId)).emit(ORDER_SOCKET_EVENTS.status, payload);
  }

  /** Sends an event to one customer's connected phones (live tracking, §8.8). */
  toCustomer(customerId: number, event: string, payload: unknown): void {
    this.server?.to(customerRoom(customerId)).emit(event, payload);
  }

  /** The support chat of a customer, a store's partner or (B1) a driver changed (L12 #15): their phone refreshes the thread. */
  toCustomerChat(userId: number): void {
    this.server?.to([customerRoom(userId), driverRoom(userId)]).emit(CHAT_SOCKET_EVENTS.customer, {});
  }

  /** Sends an event to every admin connected now who has this permission (the drivers' live map, §11). */
  toAdmins(key: PermissionKey, event: string, payload: unknown): void {
    this.server?.to(permissionRoom(key)).emit(event, payload);
  }

  /** A support chat changed: the inbox of every admin who may read its side (B1) refreshes it. */
  toAdminsChat(chatId: number, party: ChatParty): void {
    this.toAdmins(CHAT_PARTY_KEYS[party].read, CHAT_SOCKET_EVENTS.admin, { chatId });
  }

  /** Checked like every HTTP call (AccessTokenGuard): a live, enabled account on its current session. */
  private async admit(client: Socket): Promise<Admitted | null> {
    const token: unknown = client.handshake.auth?.token;
    if (typeof token !== 'string' || !token) return null;
    const payload = await this.jwt.verifyAsync<AccessPayload>(token).catch(() => undefined);
    if (payload?.typ !== 'access') return null;
    const row = await this.users.findLiveById(payload.sub);
    if (!row || row.disabledAt || row.sessionVersion !== payload.ver) return null;
    const rooms = roomsFor(row, row.role === 'admin' && !row.isOwner ? await this.users.permissionsOf(row.id) : []);
    return rooms.length ? { userId: row.id, version: row.sessionVersion, rooms } : null;
  }
}

/** The rooms an account hears; `keys`: an admin's stored permissions (the owner has every one). */
function roomsFor(row: UserRow, keys: string[]): string[] {
  // A partner hears its store's orders, once it has one, and always its own support chat.
  if (row.role === 'partner') return row.storeId ? [storeRoom(row.storeId), customerRoom(row.id)] : [customerRoom(row.id)];
  if (row.role === 'driver') return [DRIVERS_ROOM, driverRoom(row.id)];
  if (row.role === 'customer') return [customerRoom(row.id)];
  if (row.role === 'admin') return [ADMINS_ROOM, ...normalizePermissions(row.isOwner ? PERMISSION_KEYS : keys).map(permissionRoom)];
  return [];
}
