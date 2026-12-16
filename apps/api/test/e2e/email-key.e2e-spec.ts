import type { INestApplication } from '@nestjs/common';
import type { AuthResponse } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, fakeSocialToken, lastCodeTo, mailbox } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

/**
 * One account per real inbox (item 18's abuse guard): Gmail ignores dots and "+tags", and
 * googlemail.com is gmail.com, so those spellings are the same email for sign-up and email change.
 */
describe('One account per real email inbox (e2e, item 18)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  async function signUp(phone: string, email: string): Promise<AuthResponse> {
    await http().post('/v1/auth/signup/code').send({ phone, email }).expect(201);
    const { body } = await http().post('/v1/auth/code/verify').send({ phone, purpose: 'signup', code: lastCodeTo(email.toLowerCase()) }).expect(201);
    return (await http().post('/v1/auth/signup').send({ ticket: body.ticket, firstName: 'احمد', lastName: 'علي', password: PASSWORD }).expect(201)).body;
  }

  const keyOf = async (id: number) => (await sql<{ email_key: string | null }[]>('SELECT email_key FROM users WHERE id = ?', [id]))[0]!.email_key;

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

  it('keeps the inbox key on sign-up, and refuses another spelling of the same Gmail inbox', async () => {
    const auth = await signUp('01554459196', 'Ahmed.Ali@gmail.com');
    expect(auth.user.email).toBe('ahmed.ali@gmail.com');
    expect(await keyOf(auth.user.id)).toBe('ahmedali@gmail.com');

    for (const email of ['ahmedali@gmail.com', 'a.h.m.e.d.a.l.i+promo@gmail.com', 'AhmedAli+2@googlemail.com']) {
      const res = await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email }).expect(409);
      expect(res.body.code).toBe('EMAIL_TAKEN');
    }
  });

  it('refuses at the last step too, when the other spelling signed up after the code was sent', async () => {
    await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'ahmed+x@gmail.com' }).expect(201);
    const { body } = await http().post('/v1/auth/code/verify').send({ phone: '01012345678', purpose: 'signup', code: lastCodeTo('ahmed+x@gmail.com') }).expect(201);
    await signUp('01554459196', 'ahmed@gmail.com');
    const res = await http().post('/v1/auth/signup').send({ ticket: body.ticket, firstName: 'احمد', lastName: 'علي', password: PASSWORD }).expect(409);
    expect(res.body.code).toBe('EMAIL_TAKEN');
  });

  it('leaves other providers alone: dots and +tags there are different inboxes', async () => {
    await signUp('01554459196', 'ahmed.ali@yahoo.com');
    await signUp('01012345678', 'ahmedali@yahoo.com');
    const third = await signUp('01112345678', 'ahmed.ali+shop@yahoo.com');
    expect(await keyOf(third.user.id)).toBe('ahmed.ali+shop@yahoo.com');
  });

  it('refuses an email change to another spelling of a taken inbox, allows one to its own, and keeps the key in step', async () => {
    await signUp('01554459196', 'mona@gmail.com');
    const auth = await signUp('01012345678', 'ahmed@gmail.com');
    const me = { Authorization: `Bearer ${auth.accessToken}` };

    const taken = await http().post('/v1/me/email/code').set(me).send({ email: 'm.o.n.a+1@googlemail.com' }).expect(409);
    expect(taken.body.code).toBe('EMAIL_TAKEN');

    await http().post('/v1/me/email/code').set(me).send({ email: 'a.hmed@gmail.com' }).expect(201);
    await http().post('/v1/me/email').set(me).send({ email: 'a.hmed@gmail.com', code: lastCodeTo('a.hmed@gmail.com') }).expect(201);
    expect(await keyOf(auth.user.id)).toBe('ahmed@gmail.com');

    await sql('DELETE FROM otp_codes'); // past the 59-second wait for the next code
    await http().post('/v1/me/email/code').set(me).send({ email: 'ahmed@yahoo.com' }).expect(201);
    await http().post('/v1/me/email').set(me).send({ email: 'ahmed@yahoo.com', code: lastCodeTo('ahmed@yahoo.com') }).expect(201);
    expect(await keyOf(auth.user.id)).toBe('ahmed@yahoo.com');
    await signUp('01112345678', 'a.h.m.e.d@gmail.com');
  });

  it('frees the inbox when the account is deleted', async () => {
    const auth = await signUp('01554459196', 'ahmed@gmail.com');
    await http().delete('/v1/me').set({ Authorization: `Bearer ${auth.accessToken}` }).send({ password: PASSWORD }).expect(204);
    expect(await keyOf(auth.user.id)).toBeNull();
    await signUp('01012345678', 'a.hmed@gmail.com');
  });

  it('links a Google sign-in whose verified email is another spelling of a customer\'s inbox', async () => {
    const auth = await signUp('01554459196', 'mona.ali@gmail.com');
    const token = fakeSocialToken({ provider: 'google', sub: 'g-9', email: 'monaali@gmail.com', verified: true, name: ['منى', 'علي'] });
    const res = (await http().post('/v1/auth/google').send({ token }).expect(200)).body;
    expect(res).toMatchObject({ status: 'signedIn', auth: { user: { id: auth.user.id } } });
  });

  it('counts accounts the test helper inserts too (the key comes from the same rule)', async () => {
    await insertUser('customer', '01554459196', PASSWORD, 'sara.x@gmail.com');
    const res = await http().post('/v1/auth/signup/code').send({ phone: '01012345678', email: 'sarax@gmail.com' }).expect(409);
    expect(res.body.code).toBe('EMAIL_TAKEN');
  });
});
