import type { INestApplication } from '@nestjs/common';
import { AUTH, type AuthResponse } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, lastCodeTo, mailbox } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

describe('Accounts (e2e, contract §8.1)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  /** Phone + email → emailed code → ticket → personal details. */
  async function signUp(phone: string, email: string, extra: Record<string, unknown> = {}): Promise<AuthResponse> {
    await http().post('/v1/auth/signup/code').send({ phone, email }).expect(201);
    const { body } = await http()
      .post('/v1/auth/code/verify')
      .send({ phone, purpose: 'signup', code: lastCodeTo(email) })
      .expect(201);
    const res = await http()
      .post('/v1/auth/signup')
      .send({ ticket: body.ticket, firstName: 'احمد', lastName: 'الزعتري', password: PASSWORD, ...extra })
      .expect(201);
    return res.body;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    mailbox.length = 0;
  });
  afterAll(async () => {
    await app.close();
  });

  describe('sign-up', () => {
    it('emails a 4-digit code and creates a customer with an invite code', async () => {
      const res = await http().post('/v1/auth/signup/code').send({ phone: '+20 101 234 5678', email: 'Other@Gmail.com' }).expect(201);
      expect(res.body).toEqual({ email: 'other@gmail.com', resendIn: 59 });
      expect(mailbox.at(-1)?.to).toBe('other@gmail.com');
      await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('other@gmail.com') })
        .expect(201);

      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      expect(auth.user).toMatchObject({
        role: 'customer',
        phone: '01554459196',
        email: 'ahmed@gmail.com',
        firstName: 'احمد',
        lastName: 'الزعتري',
        locale: 'ar',
      });
      expect(auth.user.inviteCode).toMatch(/^[A-Z0-9]{6}$/);
      expect(auth.accessToken).toBeTruthy();
      expect(auth.refreshToken).toBeTruthy();
    });

    it('refuses a phone or an email that is already used', async () => {
      await signUp('01554459196', 'ahmed@gmail.com');
      const phone = await http().post('/v1/auth/signup/code').send({ phone: '01554459196', email: 'new@gmail.com' }).expect(409);
      expect(phone.body.code).toBe('PHONE_TAKEN');
      const email = await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'ahmed@gmail.com' }).expect(409);
      expect(email.body.code).toBe('EMAIL_TAKEN');
    });

    it('refuses a partner or driver phone: they never sign up (contract §2)', async () => {
      await insertUser('partner', '01011111111', PASSWORD);
      await insertUser('driver', '01022222222', PASSWORD);
      for (const phone of ['01011111111', '01022222222']) {
        const res = await http().post('/v1/auth/signup/code').send({ phone, email: `${phone}@x.com` }).expect(409);
        expect(res.body.code).toBe('PHONE_TAKEN');
      }
    });

    it('refuses a bad phone, a bad email and unknown fields', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '0123', email: 'a@b.co' }).expect(400);
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'nope' }).expect(400);
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co', role: 'admin' }).expect(400);
    });

    it('waits 59 seconds before another code', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      const res = await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(429);
      expect(res.body.code).toBe('OTP_TOO_SOON');
      expect(res.body.retryIn).toBeGreaterThan(50);
    });

    it('counts wrong codes and locks after 5', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      const right = lastCodeTo('a@b.co');
      const wrong = right === '0000' ? '1111' : '0000';
      const first = await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code: wrong }).expect(400);
      expect(first.body).toMatchObject({ code: 'OTP_WRONG', triesLeft: 4 });
      for (let i = 0; i < 4; i++) await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code: wrong });
      const locked = await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code: right }).expect(429);
      expect(locked.body.code).toBe('OTP_LOCKED');
    });

    it('counts guesses sent at the same moment too: 10 at once use up the 5 tries', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      const right = lastCodeTo('a@b.co');
      const wrong = right === '0000' ? '1111' : '0000';
      const guesses = await Promise.all(
        Array.from({ length: 10 }, () => http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code: wrong })),
      );
      expect(guesses.filter((r) => r.body.code === 'OTP_WRONG')).toHaveLength(5);
      const locked = await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code: right }).expect(429);
      expect(locked.body.code).toBe('OTP_LOCKED');
    });

    it('refuses an expired code', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      // The app stores UTC (core/db); this connection may run in Cairo time.
      await sql('UPDATE otp_codes SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND');
      const res = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('a@b.co') })
        .expect(400);
      expect(res.body.code).toBe('OTP_EXPIRED');
    });

    it('uses a code only once', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      const code = lastCodeTo('a@b.co');
      await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code }).expect(201);
      await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code }).expect(400);
    });

    it('refuses to finish without a valid ticket, or with a short password', async () => {
      await http()
        .post('/v1/auth/signup')
        .send({ ticket: 'forged', firstName: 'a', lastName: 'b', password: PASSWORD })
        .expect(401);
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('a@b.co') });
      await http().post('/v1/auth/signup').send({ ticket: body.ticket, firstName: 'a', lastName: 'b', password: '1234567' }).expect(400);
    });

    it('links the friend whose invite code was typed', async () => {
      const friend = await signUp('01554459196', 'friend@gmail.com');
      const me = await signUp('01012345678', 'me@gmail.com', { inviteCode: friend.user.inviteCode!.toLowerCase() });
      const [row] = await sql<{ invited_by_id: number }[]>('SELECT invited_by_id FROM users WHERE id = ?', [me.user.id]);
      expect(row!.invited_by_id).toBe(friend.user.id);
    });

    it('refuses an invite code nobody has', async () => {
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' }).expect(201);
      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('a@b.co') });
      const res = await http()
        .post('/v1/auth/signup')
        .send({ ticket: body.ticket, firstName: 'a', lastName: 'b', password: PASSWORD, inviteCode: 'ZZZZZZ' })
        .expect(400);
      expect(res.body.code).toBe('INVITE_CODE_INVALID');
    });
  });

  describe('sign-in', () => {
    it('tells the phone step whether the phone has an account, as Tawsilty does', async () => {
      await insertUser('partner', '01000000002', PASSWORD);
      const deleted = await insertUser('customer', '01000000005', PASSWORD, 'd@x.com');
      await sql('UPDATE users SET deleted_at = NOW() WHERE id = ?', [deleted]);
      const ask = (phone: string) => http().post('/v1/auth/phone').send({ phone }).expect(201);
      expect((await ask('+20 100 000 0002')).body).toEqual({ registered: true });
      expect((await ask('01099999999')).body).toEqual({ registered: false });
      expect((await ask('01000000005')).body).toEqual({ registered: false });
      await http().post('/v1/auth/phone').send({ phone: '123' }).expect(400);
    });

    it('signs every role in with phone + password', async () => {
      for (const [role, phone] of [['customer', '01000000001'], ['partner', '01000000002'], ['driver', '01000000003'], ['admin', '01000000004']] as const) {
        await insertUser(role, phone, PASSWORD, role === 'customer' ? `${phone}@x.com` : null);
        const res = await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201);
        expect(res.body.user.role).toBe(role);
      }
    });

    it('gives the same answer for an unknown phone and a wrong password', async () => {
      await insertUser('customer', '01000000001', PASSWORD, 'c@x.com');
      const wrong = await http().post('/v1/auth/login').send({ phone: '01000000001', password: 'wrongpass' }).expect(401);
      const unknown = await http().post('/v1/auth/login').send({ phone: '01099999999', password: PASSWORD }).expect(401);
      expect(wrong.body.code).toBe('BAD_CREDENTIALS');
      expect(unknown.body).toEqual(wrong.body);
    });

    it('refuses a disabled account', async () => {
      const id = await insertUser('driver', '01000000003', PASSWORD);
      await sql('UPDATE users SET disabled_at = NOW() WHERE id = ?', [id]);
      const res = await http().post('/v1/auth/login').send({ phone: '01000000003', password: PASSWORD }).expect(403);
      expect(res.body.code).toBe('ACCOUNT_DISABLED');
    });
  });

  describe('sessions', () => {
    it('rotates the refresh token, and a reused one ends every session', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      const next = await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(201);
      expect(next.body.refreshToken).not.toBe(auth.refreshToken);

      // Past the grace window, a second use of the old token can only be a copy.
      await sql('UPDATE refresh_tokens SET created_at = created_at - INTERVAL 1 MINUTE');
      const reused = await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(401);
      expect(reused.body.code).toBe('SESSION_EXPIRED');
      // The stolen copy took the rotated one down too, and its access token.
      await http().post('/v1/auth/refresh').send({ refreshToken: next.body.refreshToken }).expect(401);
      await http().get('/v1/me').set('Authorization', `Bearer ${next.body.accessToken}`).expect(401);
    });

    it('a token ended by an earlier "end every session" is only refused: it does not end the sessions made since (one account on several computers, owner 2026-12-23)', async () => {
      await insertUser('admin', '01000000001', PASSWORD);
      const login = async () => (await http().post('/v1/auth/login').send({ phone: '01000000001', password: PASSWORD }).expect(201)).body as AuthResponse;
      const a = await login();
      const b = await login();
      const aNext = (await http().post('/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(201)).body as AuthResponse;

      // A copy of a's first token: every session ends, b's too.
      await sql('UPDATE refresh_tokens SET created_at = created_at - INTERVAL 1 MINUTE');
      await http().post('/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
      await http().post('/v1/auth/refresh').send({ refreshToken: b.refreshToken }).expect(401);

      // b signs in again; then a's computer renews with its ended token: refused, and b stays in.
      const bAgain = await login();
      const refused = await http().post('/v1/auth/refresh').send({ refreshToken: aNext.refreshToken }).expect(401);
      expect(refused.body.code).toBe('SESSION_EXPIRED');
      await http().get('/v1/me').set('Authorization', `Bearer ${bAgain.accessToken}`).expect(200);
      await http().post('/v1/auth/refresh').send({ refreshToken: bAgain.refreshToken }).expect(201);
    });

    it(`lets a device whose refresh answer was lost retry within ${AUTH.refreshGraceSeconds} seconds, without ending other sessions (review F08)`, async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      const other = (await http().post('/v1/auth/login').send({ phone: '01554459196', password: PASSWORD }).expect(201)).body as AuthResponse;
      const lost = await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(201);

      // The phone never got `lost` and sends its old token again: a fresh pair replaces the lost one.
      const retry = await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(201);
      expect(retry.body.refreshToken).not.toBe(lost.body.refreshToken);
      // The first token and the lost one are revoked; the other device's and the retry's are live.
      const rows = await sql<{ revoked_at: Date | null }[]>('SELECT revoked_at FROM refresh_tokens ORDER BY id');
      expect(rows.map((r) => r.revoked_at !== null)).toEqual([true, false, true, false]);
      await http().post('/v1/auth/refresh').send({ refreshToken: retry.body.refreshToken }).expect(201);
      // The other device was never touched.
      await http().post('/v1/auth/refresh').send({ refreshToken: other.refreshToken }).expect(201);
    });

    it('lets two renewals with the same token at the same moment both through (two tabs, review F08)', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      for (let round = 0; round < 5; round++) {
        const token = round === 0 ? auth.refreshToken : (await http().post('/v1/auth/login').send({ phone: '01554459196', password: PASSWORD })).body.refreshToken;
        const res = await Promise.all([0, 1].map(() => http().post('/v1/auth/refresh').send({ refreshToken: token })));
        expect(res.map((r) => r.status)).toEqual([201, 201]);
      }
    });

    it('allows no grace once the newer token was used or signed out', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      const next = await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(201);
      await http().post('/v1/auth/logout').send({ refreshToken: next.body.refreshToken }).expect(204);
      await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(401);
    });

    it('gives the dashboard its refresh token only as an HttpOnly cookie, and renews and signs out with it (review F11)', async () => {
      await insertUser('admin', '01000000001', PASSWORD);
      const cookieMode = { 'X-Session': 'cookie' };
      const login = await http().post('/v1/auth/login').set(cookieMode).send({ phone: '01000000001', password: PASSWORD }).expect(201);
      expect(login.body.refreshToken).toBe('');
      expect(login.body.accessToken).toBeTruthy();
      const setCookie = String(login.headers['set-cookie']);
      expect(setCookie).toMatch(/^tawsela_rt=[\w-]+;/);
      expect(setCookie).toMatch(/HttpOnly/);
      expect(setCookie).toMatch(/SameSite=Strict/);
      expect(setCookie).toMatch(/Path=\/v1\/auth/);
      const cookie = setCookie.split(';')[0]!;

      // Renewal reads the cookie (no body) and sets the next one.
      const next = await http().post('/v1/auth/refresh').set(cookieMode).set('Cookie', cookie).send({}).expect(201);
      expect(next.body.refreshToken).toBe('');
      const nextCookie = String(next.headers['set-cookie']).split(';')[0]!;
      expect(nextCookie).not.toBe(cookie);
      await http().get('/v1/me').set('Authorization', `Bearer ${next.body.accessToken}`).expect(200);
      // Without the header the cookie is never read: another site cannot make the browser renew.
      await http().post('/v1/auth/refresh').set('Cookie', nextCookie).send({}).expect(401);

      // Sign-out ends the session and clears the cookie.
      const out = await http().post('/v1/auth/logout').set(cookieMode).set('Cookie', nextCookie).send({}).expect(204);
      expect(String(out.headers['set-cookie'])).toMatch(/^tawsela_rt=;/);
      await http().post('/v1/auth/refresh').set(cookieMode).set('Cookie', nextCookie).send({}).expect(401);
    });

    it('signs out: the refresh token stops working', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      await http().post('/v1/auth/logout').send({ refreshToken: auth.refreshToken }).expect(204);
      await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(401);
    });

    it('needs an access token for /v1/me, and refuses a sign-up ticket as one', async () => {
      await http().get('/v1/me').expect(401);
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' });
      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('a@b.co') });
      await http().get('/v1/me').set('Authorization', `Bearer ${body.ticket}`).expect(401);
    });
  });

  describe('forgot password (customers only)', () => {
    it('emails a code to the account, then sets the new password and ends old sessions', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      const sent = await http().post('/v1/auth/password/code').send({ phone: '01554459196' }).expect(201);
      expect(sent.body).toEqual({ email: 'a***d@gmail.com', resendIn: 59 });

      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01554459196', purpose: 'reset', code: lastCodeTo('ahmed@gmail.com') })
        .expect(201);
      const reset = await http().post('/v1/auth/password/reset').send({ ticket: body.ticket, password: 'newpass99' }).expect(201);
      expect(reset.body.user.phone).toBe('01554459196');

      await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(401);
      await http().post('/v1/auth/login').send({ phone: '01554459196', password: PASSWORD }).expect(401);
      await http().post('/v1/auth/login').send({ phone: '01554459196', password: 'newpass99' }).expect(201);
    });

    it('uses a reset ticket once, and a session from before the reset never comes back', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      await http().post('/v1/auth/password/code').send({ phone: '01554459196' }).expect(201);
      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01554459196', purpose: 'reset', code: lastCodeTo('ahmed@gmail.com') });
      await http().post('/v1/auth/password/reset').send({ ticket: body.ticket, password: 'newpass99' }).expect(201);
      const again = await http().post('/v1/auth/password/reset').send({ ticket: body.ticket, password: 'other999' }).expect(401);
      expect(again.body.code).toBe('TICKET_INVALID');

      // Even if the old token had escaped the sign-out (a refresh racing the reset), it is from before it.
      await sql('UPDATE refresh_tokens SET revoked_at = NULL');
      await http().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken }).expect(401);
      await http().get('/v1/me').set('Authorization', `Bearer ${auth.accessToken}`).expect(401);
    });

    it('does not let a ticket reset a new account that took the number of a deleted one', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      await http().post('/v1/auth/password/code').send({ phone: '01554459196' }).expect(201);
      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01554459196', purpose: 'reset', code: lastCodeTo('ahmed@gmail.com') });
      await http().delete('/v1/me').set('Authorization', `Bearer ${auth.accessToken}`).send({ password: PASSWORD }).expect(204);
      await sql('DELETE FROM otp_codes');
      await signUp('01554459196', 'new@gmail.com');
      await http().post('/v1/auth/password/reset').send({ ticket: body.ticket, password: 'newpass99' }).expect(401);
      await http().post('/v1/auth/login').send({ phone: '01554459196', password: PASSWORD }).expect(201);
    });

    it('drops a reset code once the account email changes: it went to the old address (review F02)', async () => {
      const auth = await signUp('01554459196', 'ahmed@gmail.com');
      await http().post('/v1/auth/password/code').send({ phone: '01554459196' }).expect(201);
      const code = lastCodeTo('ahmed@gmail.com');
      const me = { Authorization: `Bearer ${auth.accessToken}` };
      await http().post('/v1/me/email/code').set(me).send({ email: 'new@gmail.com' }).expect(201);
      await http().post('/v1/me/email').set(me).send({ email: 'new@gmail.com', code: lastCodeTo('new@gmail.com') }).expect(201);
      const res = await http().post('/v1/auth/code/verify').send({ phone: '01554459196', purpose: 'reset', code }).expect(400);
      expect(res.body.code).toBe('OTP_EXPIRED');
    });

    it('tells partners and drivers to ask the admin', async () => {
      await insertUser('partner', '01011111111', PASSWORD);
      const res = await http().post('/v1/auth/password/code').send({ phone: '01011111111' }).expect(403);
      expect(res.body.code).toBe('STAFF_RESET_BY_ADMIN');
      expect(mailbox).toHaveLength(0);
    });

    it('says when no account has the phone', async () => {
      const res = await http().post('/v1/auth/password/code').send({ phone: '01099999999' }).expect(404);
      expect(res.body.code).toBe('PHONE_NOT_FOUND');
    });

    it('does not let a sign-up ticket reset a password', async () => {
      await signUp('01554459196', 'ahmed@gmail.com');
      await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'a@b.co' });
      const { body } = await http()
        .post('/v1/auth/code/verify')
        .send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('a@b.co') });
      await http().post('/v1/auth/password/reset').send({ ticket: body.ticket, password: 'newpass99' }).expect(401);
    });
  });
});
