import { mkdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { UPLOADS_DIR } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import type { App } from 'supertest/types.js';
import { RetentionService } from '../../src/modules/maintenance/retention.service.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

/** The hourly sweep (review F15): expired codes (they hold a phone and an email) lose the code, then go after 30 days; expired sessions go. */
describe('retention sweep (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await app.close();
  });

  it('keeps a sign-in code record 30 days with the code blanked once it expires; deletes refresh tokens past their expiry', async () => {
    const id = await insertUser('customer', '01554459196', 'secret123', 'ahmed@gmail.com');
    const code = (phone: string, expires: string) =>
      sql(`INSERT INTO otp_codes (phone, email, purpose, code_hash, expires_at, created_at) VALUES (?, 'a@b.co', 'signup', ?, ${expires}, UTC_TIMESTAMP())`, [
        phone,
        'x'.repeat(64),
      ]);
    await code('01000000001', 'UTC_TIMESTAMP() - INTERVAL 31 DAY');
    await code('01000000002', 'UTC_TIMESTAMP() - INTERVAL 2 DAY');
    await code('01000000003', 'UTC_TIMESTAMP() - INTERVAL 1 HOUR');
    await code('01000000004', 'UTC_TIMESTAMP() + INTERVAL 5 MINUTE');
    const token = (hash: string, expires: string, revoked: string) =>
      sql(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at, revoked_at, created_at) VALUES (?, ?, ${expires}, ${revoked}, UTC_TIMESTAMP())`, [
        id,
        hash.repeat(64),
      ]);
    await token('a', 'UTC_TIMESTAMP() - INTERVAL 1 MINUTE', 'NULL');
    // Revoked but not expired: kept, so a stolen copy still sets off the alarm.
    await token('b', 'UTC_TIMESTAMP() + INTERVAL 10 DAY', 'UTC_TIMESTAMP()');
    await token('c', 'UTC_TIMESTAMP() + INTERVAL 10 DAY', 'NULL');

    await app.get(RetentionService).sweep();

    // Kept for "my code did not arrive" questions (who, which email, when); the code itself only while it can still be used.
    const codes = await sql<{ phone: string; code_hash: string }[]>('SELECT phone, code_hash FROM otp_codes ORDER BY phone');
    expect(codes).toEqual([
      { phone: '01000000002', code_hash: '' },
      { phone: '01000000003', code_hash: '' },
      { phone: '01000000004', code_hash: 'x'.repeat(64) },
    ]);
    const hashes = await sql<{ token_hash: string }[]>('SELECT token_hash FROM refresh_tokens ORDER BY token_hash');
    expect(hashes.map((r) => r.token_hash[0])).toEqual(['b', 'c']);
  });

  it('keeps data only as long as the privacy policy says (store review S8 a, b)', async () => {
    const customer = await insertUser('customer', '01554459196', 'secret123');
    const store = await insertStore({ name: 'صيدلية علاجي' });
    const dir = path.resolve(UPLOADS_DIR, 'requests');
    await mkdir(dir, { recursive: true });
    /** A private photo on disk, last changed this many hours ago. */
    const photo = async (name: string, hoursAgo = 0) => {
      const file = path.join(dir, `${name}.jpg`);
      await writeFile(file, 'jpg');
      const at = new Date(Date.now() - hoursAgo * 3600_000);
      await utimes(file, at, at);
      return `/uploads/requests/${name}.jpg`;
    };
    const exists = (stored: string) => stat(path.resolve(UPLOADS_DIR, stored.slice('/uploads/'.length))).then(() => true, () => false);
    const order = async (daysAgo: number, image: string | null, status = 'delivered') =>
      (await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, lat, lng, note, items_total, delivery_fee, total, payout_option,
           app_percent, app_share, store_gets, store_from_driver, request_kind, request_image, request_text, created_at)
         VALUES (?, ?, UUID(), ?, 'delivery', 'شارع 2', '01554459196', 29.3, 30.8, 'رن الجرس', 0, 30, 30, 'app_share', 10, 0, 0, 0, 'prescription', ?, 'بنادول',
           UTC_TIMESTAMP() - INTERVAL ? DAY)`,
        [customer, store, status, image, daysAgo],
      )).insertId;

    // A prescription photo goes 90 days after the order; a newer one, and one on a running order, stay.
    const oldPhoto = await photo('old-rx', 100 * 24);
    const oldOrder = await order(100, oldPhoto);
    const newPhoto = await photo('new-rx', 10 * 24);
    await order(10, newPhoto);
    // A photo never attached to anything goes after a day; one uploaded an hour ago may still be sent.
    const orphan = await photo('orphan', 48);
    const fresh = await photo('fresh', 1);
    // Complaint photos go after 90 days; complaints, suggestions and chats after 2 years.
    const ticketPhoto = await photo('ticket', 100 * 24);
    await sql("INSERT INTO tickets (customer_id, type, text, photos, created_at) VALUES (?, 'complaint', 'ناقص', ?, UTC_TIMESTAMP() - INTERVAL 100 DAY)", [customer, JSON.stringify([ticketPhoto])]);
    await sql("INSERT INTO tickets (customer_id, type, text, photos, created_at) VALUES (?, 'suggestion', 'زمان', '[]', UTC_TIMESTAMP() - INTERVAL 3 YEAR)", [customer]);
    const chatPhoto = await photo('chat', 3 * 365 * 24);
    const chat = (await sql<ResultSetHeader>("INSERT INTO support_chats (customer_id, last_message_at) VALUES (?, UTC_TIMESTAMP() - INTERVAL 3 YEAR)", [customer])).insertId;
    await sql("INSERT INTO support_messages (chat_id, sender, text, photos, created_at) VALUES (?, 'customer', 'فين طلبي', ?, UTC_TIMESTAMP() - INTERVAL 3 YEAR)", [chat, JSON.stringify([chatPhoto])]);
    // Order records: 5 years, then the address, phone, note and request words go; the money stays.
    const ancient = await order(6 * 365, null);

    await app.get(RetentionService).sweep();

    expect(await exists(oldPhoto)).toBe(false);
    expect(await sql('SELECT request_image FROM orders WHERE id = ?', [oldOrder])).toEqual([{ request_image: null }]);
    expect(await exists(newPhoto)).toBe(true);
    expect(await exists(orphan)).toBe(false);
    expect(await exists(fresh)).toBe(true);
    expect(await exists(ticketPhoto)).toBe(false);
    expect(await sql('SELECT type, photos FROM tickets')).toEqual([{ type: 'complaint', photos: [] }]);
    expect(await exists(chatPhoto)).toBe(false);
    expect(await sql('SELECT id FROM support_messages')).toEqual([]);
    expect(await sql('SELECT id FROM support_chats')).toEqual([]);
    expect(await sql('SELECT address_text, phone, lat, lng, note, request_text, total FROM orders WHERE id = ?', [ancient])).toEqual([
      { address_text: null, phone: null, lat: null, lng: null, note: '', request_text: null, total: '30.00' },
    ]);
  });

  it('keeps a photo another order still uses, erases courier addresses, and fixes unread counts (review fixes)', async () => {
    const customer = await insertUser('customer', '01554459196', 'secret123');
    const store = await insertStore({ name: 'صيدلية علاجي' });
    const dir = path.resolve(UPLOADS_DIR, 'requests');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'shared-rx.jpg'), 'jpg');
    const shared = '/uploads/requests/shared-rx.jpg';
    const order = async (daysAgo: number, image: string | null, extra = { from: null as string | null, to: null as string | null }) =>
      (await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total, payout_option,
           app_percent, app_share, store_gets, store_from_driver, request_kind, request_image, send_from_text, send_to_text, created_at)
         VALUES (?, ?, UUID(), 'delivered', 'delivery', NULL, NULL, '', 0, 30, 30, 'app_share', 10, 0, 0, 0, 'prescription', ?, ?, ?, UTC_TIMESTAMP() - INTERVAL ? DAY)`,
        [customer, store, image, extra.from, extra.to, daysAgo],
      )).insertId;
    // Sent again to another pharmacy: the newer order keeps the same photo.
    const first = await order(100, shared);
    await order(10, shared);
    const send = await order(6 * 365, null, { from: 'عمارة 4 الدور التاني', to: 'شارع الجيش' });
    // A chat that survives the 2 years, with one unread admin message older than that.
    const chat = (await sql<ResultSetHeader>('INSERT INTO support_chats (customer_id, last_message_at, customer_unread, admin_unread) VALUES (?, UTC_TIMESTAMP(), 2, 0)', [customer])).insertId;
    await sql("INSERT INTO support_messages (chat_id, sender, text, photos, created_at) VALUES (?, 'admin', 'قديمة', '[]', UTC_TIMESTAMP() - INTERVAL 3 YEAR)", [chat]);
    await sql("INSERT INTO support_messages (chat_id, sender, text, photos, created_at) VALUES (?, 'admin', 'جديدة', '[]', UTC_TIMESTAMP())", [chat]);

    await app.get(RetentionService).sweep();

    expect(await sql('SELECT request_image FROM orders WHERE id = ?', [first])).toEqual([{ request_image: null }]);
    expect(await stat(path.join(dir, 'shared-rx.jpg')).then(() => true, () => false)).toBe(true);
    expect(await sql('SELECT send_from_text, send_to_text FROM orders WHERE id = ?', [send])).toEqual([{ send_from_text: null, send_to_text: null }]);
    expect(await sql('SELECT customer_unread, admin_unread FROM support_chats WHERE id = ?', [chat])).toEqual([{ customer_unread: 1, admin_unread: 0 }]);
  });

  it('keeps private photos still in use by an order chat or a driver document; a true orphan goes after a day', async () => {
    const customer = await insertUser('customer', '01554459196', 'secret123');
    const driver = await insertUser('driver', '01011111111', 'secret123');
    const store = await insertStore({ name: 'شاورما' });
    const dir = path.resolve(UPLOADS_DIR, 'requests');
    await mkdir(dir, { recursive: true });
    const old = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    for (const name of ['chat-photo.jpg', 'driver-id.jpg', 'orphan.jpg']) {
      await writeFile(path.join(dir, name), 'jpg');
      await utimes(path.join(dir, name), old, old);
    }
    const order = (await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', '', 50, 30, 80, 'app_share', 10, 5, 45, 45)`,
      [customer, store],
    )).insertId;
    await sql("INSERT INTO order_messages (order_id, sender, sender_id, photos, created_at) VALUES (?, 'customer', ?, '[\"/uploads/requests/chat-photo.jpg\"]', UTC_TIMESTAMP())", [order, customer]);
    await sql("INSERT INTO driver_documents (driver_id, kind, path) VALUES (?, 'id_front', '/uploads/requests/driver-id.jpg')", [driver]);

    await app.get(RetentionService).sweep();

    const exists = (name: string) => stat(path.join(dir, name)).then(() => true, () => false);
    expect(await exists('chat-photo.jpg')).toBe(true);
    expect(await exists('driver-id.jpg')).toBe(true);
    expect(await exists('orphan.jpg')).toBe(false);
  });

  it("drops the photos of a store file that was never saved after a day, not a newer try's", async () => {
    const dir = path.resolve(UPLOADS_DIR, 'imports', '987654');
    await mkdir(dir, { recursive: true });
    for (const name of ['old.jpg', 'new.jpg']) await writeFile(path.join(dir, name), 'jpg');
    const old = new Date(Date.now() - 25 * 3600_000);
    await utimes(path.join(dir, 'old.jpg'), old, old);
    await app.get(RetentionService).sweep();
    const exists = (name: string) => stat(path.join(dir, name)).then(() => true, () => false);
    expect([await exists('old.jpg'), await exists('new.jpg')]).toEqual([false, true]);
    await rm(dir, { recursive: true });
  });
});
