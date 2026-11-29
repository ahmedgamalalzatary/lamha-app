import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, fakeSocialToken, lastCodeTo, mailbox } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

/**
 * Google and Apple sign-in (L8 #17). The provider's token check is faked in the test app (as the mailer
 * is): `fakeSocialToken` makes a token the fake accepts.
 */
describe('Google and Apple sign-in (e2e, L8 #17)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  /** The phone sign-up, carrying the provider's link. */
  async function signUp(phone: string, email: string, socialToken: string) {
    await http().post('/v1/auth/signup/code').send({ phone, email }).expect(201);
    const { body } = await http().post('/v1/auth/code/verify').send({ phone, purpose: 'signup', code: lastCodeTo(email) }).expect(201);
    return http().post('/v1/auth/signup').send({ ticket: body.ticket, firstName: 'منى', lastName: 'علي', password: PASSWORD, socialToken });
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    mailbox.length = 0;
  });

  it('says which buttons show: each needs its keys on the server', async () => {
    expect((await http().get('/v1/auth/providers').expect(200)).body).toEqual({ google: true, apple: true });
  });

  it('a new Google account goes on to the phone sign-up, which links it; the next Google sign-in signs straight in', async () => {
    const token = fakeSocialToken({ provider: 'google', sub: 'g-1', email: 'mona@gmail.com', verified: true, name: ['منى', 'علي'] });
    const first = (await http().post('/v1/auth/google').send({ token }).expect(200)).body;
    expect(first).toMatchObject({ status: 'signUp', email: 'mona@gmail.com', firstName: 'منى', lastName: 'علي' });
    expect(typeof first.socialToken).toBe('string');

    const res = await signUp('01554459196', 'mona@gmail.com', first.socialToken);
    expect(res.status).toBe(201);
    const created = res.body;
    const [row] = await sql<{ google_sub: string | null }[]>('SELECT google_sub FROM users WHERE id = ?', [created.user.id]);
    expect(row!.google_sub).toBe('g-1');

    const again = (await http().post('/v1/auth/google').send({ token }).expect(200)).body;
    expect(again).toMatchObject({ status: 'signedIn', auth: { user: { id: created.user.id, role: 'customer' } } });
    expect(typeof again.auth.accessToken).toBe('string');
  });

  it("a customer whose verified email matches is linked and signed in; an unverified one is not", async () => {
    const id = await insertUser('customer', '01554459196', PASSWORD, 'mona@gmail.com');
    const unverified = fakeSocialToken({ provider: 'google', sub: 'g-2', email: 'mona@gmail.com', verified: false, name: ['منى', 'علي'] });
    expect((await http().post('/v1/auth/google').send({ token: unverified }).expect(200)).body.status).toBe('signUp');

    const verified = fakeSocialToken({ provider: 'google', sub: 'g-2', email: 'mona@gmail.com', verified: true, name: ['منى', 'علي'] });
    expect((await http().post('/v1/auth/google').send({ token: verified }).expect(200)).body).toMatchObject({ status: 'signedIn', auth: { user: { id } } });
    expect((await sql<{ google_sub: string }[]>('SELECT google_sub FROM users WHERE id = ?', [id]))[0]!.google_sub).toBe('g-2');
  });

  it('Apple gives the name only once: the app sends it, and it is carried to the sign-up', async () => {
    const token = fakeSocialToken({ provider: 'apple', sub: 'a-1', email: 'x7@privaterelay.appleid.com', verified: true, name: null });
    const body = (await http().post('/v1/auth/apple').send({ token, firstName: 'كريم', lastName: 'سعيد' }).expect(200)).body;
    expect(body).toMatchObject({ status: 'signUp', email: 'x7@privaterelay.appleid.com', firstName: 'كريم', lastName: 'سعيد' });
    const res = await signUp('01011111111', 'karim@gmail.com', body.socialToken);
    expect(res.status).toBe(201);
    const created = res.body;
    expect((await sql<{ apple_sub: string }[]>('SELECT apple_sub FROM users WHERE id = ?', [created.user.id]))[0]!.apple_sub).toBe('a-1');
    // A Google token is no Apple token.
    await http().post('/v1/auth/google').send({ token }).expect(401).expect(({ body: b }) => expect(b.code).toBe('SOCIAL_TOKEN_INVALID'));
  });

  it('refuses a bad token, a staff email, a disabled account and a link already taken', async () => {
    await http().post('/v1/auth/google').send({ token: 'nonsense' }).expect(401).expect(({ body }) => expect(body.code).toBe('SOCIAL_TOKEN_INVALID'));
    await http().post('/v1/auth/google').send({}).expect(400);

    await insertUser('partner', '01000000002', PASSWORD, 'shop@gmail.com');
    const staff = fakeSocialToken({ provider: 'google', sub: 'g-3', email: 'shop@gmail.com', verified: true, name: ['محل', 'ما'] });
    await http().post('/v1/auth/google').send({ token: staff }).expect(409).expect(({ body }) => expect(body.code).toBe('EMAIL_TAKEN'));

    const linked = await insertUser('customer', '01554459196', PASSWORD, 'mona@gmail.com');
    await sql("UPDATE users SET google_sub = 'g-4', disabled_at = NOW() WHERE id = ?", [linked]);
    const disabled = fakeSocialToken({ provider: 'google', sub: 'g-4', email: 'other@gmail.com', verified: true, name: ['منى', 'علي'] });
    await http().post('/v1/auth/google').send({ token: disabled }).expect(403).expect(({ body }) => expect(body.code).toBe('ACCOUNT_DISABLED'));

    // A sign-up whose provider account got linked meanwhile.
    const late = fakeSocialToken({ provider: 'google', sub: 'g-5', email: 'late@gmail.com', verified: true, name: ['لا', 'حد'] });
    const { socialToken } = (await http().post('/v1/auth/google').send({ token: late }).expect(200)).body;
    await sql("UPDATE users SET google_sub = 'g-5', disabled_at = NULL WHERE id = ?", [linked]);
    expect((await signUp('01011111111', 'late@gmail.com', socialToken)).body).toMatchObject({ statusCode: 409, code: 'SOCIAL_TAKEN' });
    expect((await signUp('01022222222', 'late2@gmail.com', 'nonsense')).body).toMatchObject({ statusCode: 401, code: 'TICKET_INVALID' });
  });
});
