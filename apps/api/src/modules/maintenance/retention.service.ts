import { readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ADMIN_ALERT_KEEP_DAYS, CRASH_REPORT_KEEP_DAYS, ORPHAN_UPLOAD_HOURS, REQUEST_IMAGE_PATTERN, RETENTION_DAYS, UPLOADS_DIR } from '@tawsela/shared';
import { and, inArray, isNotNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { sweepStagedImages } from '../catalog/store-file/staged-images.js';
import { otpCodes, refreshTokens, searchLogs, supportChats, supportMessages, crashReports, adminAlerts, driverDocuments, orderMessages, orders, tickets, trafficPeople, trafficSeconds } from '@tawsela/db';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/**
 * A sign-in code's record (phone, email, when sent and used) is kept 30 days, so support can still trace a "my code
 * did not arrive" case [Owner, 2026-12-20; was a day]. The code itself is blanked as soon as it expires.
 */
const OTP_KEEP_MS = RETENTION_DAYS.signInCodes * DAY;
/** Crash reports (they name the account and the phone) go 90 days after they arrive [Owner, 2026-11-30]. */
const CRASH_KEEP_MS = CRASH_REPORT_KEEP_DAYS * DAY;
/** An order that ended: no more pricing or delivery needs its prescription photo. */
const ENDED = ['delivered', 'cancelled', 'rejected'] as const;

const ago = (now: number, ms: number) => new Date(now - ms);
const PRIVATE_DIR = () => path.resolve(UPLOADS_DIR, 'requests');

/** Deletes a private photo's file; a path of another shape, or a file already gone, is left alone. */
async function removePrivate(stored: string | null | undefined): Promise<void> {
  if (!stored || !REQUEST_IMAGE_PATTERN.test(stored)) return;
  await unlink(path.resolve(PRIVATE_DIR(), stored.slice('/uploads/requests/'.length))).catch(() => undefined);
}

/**
 * Removes what has served its purpose (review F15): emailed codes, which hold a phone and an email,
 * lose the code when they expire and go 30 days later, and refresh tokens once past their own expiry. A revoked token stays
 * until then, so a stolen copy still sets off the reuse alarm. And keeps each kind of data no longer
 * than the privacy policy says (store review S8 b, RETENTION_DAYS).
 */
@Injectable()
export class RetentionService {
  private readonly log = new Logger(RetentionService.name);

  constructor(@InjectDb() private readonly db: Db) {}

  @Cron(CronExpression.EVERY_HOUR)
  async sweep(): Promise<void> {
    const now = Date.now();
    await this.db.update(otpCodes).set({ codeHash: '' }).where(and(lt(otpCodes.expiresAt, new Date(now)), ne(otpCodes.codeHash, '')));
    const [codes] = await this.db.delete(otpCodes).where(lt(otpCodes.expiresAt, ago(now, OTP_KEEP_MS)));
    const [tokens] = await this.db.delete(refreshTokens).where(lt(refreshTokens.expiresAt, new Date(now)));
    await this.db.delete(searchLogs).where(lt(searchLogs.createdAt, ago(now, RETENTION_DAYS.searches * DAY)));
    await this.db.delete(crashReports).where(lt(crashReports.receivedAt, ago(now, CRASH_KEEP_MS)));
    // The admin bell (A2) keeps a month; read marks go with their alerts.
    await this.db.delete(adminAlerts).where(lt(adminAlerts.createdAt, ago(now, ADMIN_ALERT_KEEP_DAYS * DAY)));
    // الزيارات: who sent requests, and the per-second counts, go after 30 days; the minute, hour and day totals stay.
    await this.db.delete(trafficPeople).where(lt(trafficPeople.at, ago(now, RETENTION_DAYS.traffic * DAY)));
    await this.db.delete(trafficSeconds).where(lt(trafficSeconds.at, ago(now, RETENTION_DAYS.traffic * DAY)));
    await this.requestPhotos(now);
    await this.support(now);
    await this.oldOrders(now);
    await this.orphans(now);
    await sweepStagedImages(now);
    if (codes.affectedRows || tokens.affectedRows) {
      this.log.log(`Removed ${codes.affectedRows} expired codes and ${tokens.affectedRows} expired sessions`);
    }
  }

  /** Prescription photos 90 days after an order that ended; complaint photos 90 days after the complaint. */
  private async requestPhotos(now: number): Promise<void> {
    const before = ago(now, RETENTION_DAYS.requestPhotos * DAY);
    const done = await this.db
      .select({ id: orders.id, image: orders.requestImage })
      .from(orders)
      .where(and(isNotNull(orders.requestImage), inArray(orders.status, [...ENDED]), lt(orders.createdAt, before)));
    if (done.length) {
      await this.db.update(orders).set({ requestImage: null }).where(inArray(orders.id, done.map((o) => o.id)));
      await this.removeUnused(done.map((o) => o.image));
    }
    const old = await this.db
      .select({ id: tickets.id, photos: tickets.photos })
      .from(tickets)
      .where(and(lt(tickets.createdAt, before), sql`json_length(${tickets.photos}) > 0`));
    if (old.length) {
      await this.db.update(tickets).set({ photos: [] }).where(inArray(tickets.id, old.map((t) => t.id)));
      await this.removeUnused(old.flatMap((t) => t.photos));
    }
  }

  /** Support chats, complaints and suggestions: 2 years. */
  private async support(now: number): Promise<void> {
    const before = ago(now, RETENTION_DAYS.support * DAY);
    await this.db.delete(tickets).where(lt(tickets.createdAt, before));
    const old = await this.db.select({ id: supportMessages.id, photos: supportMessages.photos }).from(supportMessages).where(lt(supportMessages.createdAt, before));
    if (old.length) {
      await this.db.delete(supportMessages).where(inArray(supportMessages.id, old.map((m) => m.id)));
      await this.removeUnused(old.flatMap((m) => m.photos));
      // A chat that stays counts no more unread than the messages left from the other side.
      const left = (sender: 'admin' | 'customer') =>
        sql`(select count(*) from ${supportMessages} where ${supportMessages.chatId} = ${supportChats.id} and ${supportMessages.sender} = ${sender})`;
      await this.db
        .update(supportChats)
        .set({ customerUnread: sql`least(${supportChats.customerUnread}, ${left('admin')})`, adminUnread: sql`least(${supportChats.adminUnread}, ${left('customer')})` })
        .where(sql`${supportChats.customerUnread} > ${left('admin')} or ${supportChats.adminUnread} > ${left('customer')}`);
    }
    // A chat with nothing left in it goes too.
    await this.db
      .delete(supportChats)
      .where(
        and(
          lt(supportChats.lastMessageAt, before),
          notExists(this.db.select({ one: sql`1` }).from(supportMessages).where(sql`${supportMessages.chatId} = ${supportChats.id}`)),
        ),
      );
  }

  /** Order records after 5 years: the address, phone, note and request words go; the amounts stay. */
  private async oldOrders(now: number): Promise<void> {
    const before = ago(now, RETENTION_DAYS.orders * DAY);
    const old = await this.db.select({ image: orders.requestImage }).from(orders).where(and(lt(orders.createdAt, before), isNotNull(orders.requestImage)));
    await this.db
      .update(orders)
      .set({ addressText: null, phone: null, lat: null, lng: null, note: '', requestText: null, requestImage: null, sendFromText: null, sendToText: null })
      .where(
        and(
          lt(orders.createdAt, before),
          or(
            isNotNull(orders.addressText),
            isNotNull(orders.phone),
            isNotNull(orders.lat),
            ne(orders.note, ''),
            isNotNull(orders.requestText),
            isNotNull(orders.requestImage),
            isNotNull(orders.sendFromText),
            isNotNull(orders.sendToText),
          ),
        ),
      );
    await this.removeUnused(old.map((o) => o.image));
  }

  /**
   * Deletes the files of photos taken off their records, unless another record still has them: a
   * request sent again to another pharmacy keeps the first one's photo.
   */
  private async removeUnused(stored: (string | null)[]): Promise<void> {
    const paths = [...new Set(stored.filter((p): p is string => !!p && REQUEST_IMAGE_PATTERN.test(p)))];
    if (!paths.length) return;
    const used = await this.usedPhotos();
    for (const p of paths) if (!used.has(p)) await removePrivate(p);
  }

  /** Every private photo an order, a complaint, a support or order chat message, or a driver document still has. */
  private async usedPhotos(): Promise<Set<string>> {
    const used = new Set<string>();
    for (const r of await this.db.select({ image: orders.requestImage }).from(orders).where(isNotNull(orders.requestImage))) used.add(r.image!);
    for (const r of await this.db.select({ photos: tickets.photos }).from(tickets).where(sql`json_length(${tickets.photos}) > 0`)) r.photos.forEach((p) => used.add(p));
    for (const r of await this.db.select({ photos: supportMessages.photos }).from(supportMessages).where(sql`json_length(${supportMessages.photos}) > 0`)) {
      r.photos.forEach((p) => used.add(p));
    }
    // B3's driver–customer chat and item 14's documents keep their photos in the same private folder.
    for (const r of await this.db.select({ photos: orderMessages.photos }).from(orderMessages).where(sql`json_length(${orderMessages.photos}) > 0`)) {
      r.photos.forEach((p) => used.add(p));
    }
    for (const r of await this.db.select({ path: driverDocuments.path }).from(driverDocuments)) used.add(r.path);
    return used;
  }

  /**
   * Private photos uploaded but never attached to an order, a complaint or a chat (S8 a): gone after a
   * day, by then the customer has sent them or left.
   */
  private async orphans(now: number): Promise<void> {
    const names = await readdir(PRIVATE_DIR()).catch(() => [] as string[]);
    if (!names.length) return;
    const used = await this.usedPhotos();
    for (const name of names) {
      const stored = `/uploads/requests/${name}`;
      if (used.has(stored) || !REQUEST_IMAGE_PATTERN.test(stored)) continue;
      const info = await stat(path.join(PRIVATE_DIR(), name)).catch(() => null);
      if (info?.isFile() && info.mtimeMs < now - ORPHAN_UPLOAD_HOURS * HOUR) await removePrivate(stored);
    }
  }
}
