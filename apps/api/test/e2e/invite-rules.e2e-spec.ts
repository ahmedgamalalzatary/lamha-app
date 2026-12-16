import type { INestApplication } from '@nestjs/common';
import type { AuthResponse, InviteOverview, MyPoints, Wallet } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, lastCodeTo } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/**
 * Item 18: the admin picks when each side is paid, a fixed or percent reward, wallet money or points,
 * the least order that uses the credit, and the app texts. Each invite keeps the rules of its sign-up.
 */
describe('invite rules (e2e, item 18)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let partner: Auth;
  let shawarma: number;
  let requests = 0;

  const bearer = (auth: AuthResponse): Auth => ({ Authorization: `Bearer ${auth.accessToken}` });
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  async function signUp(phone: string, email: string, firstName: string, inviteCode?: string): Promise<AuthResponse> {
    await http().post('/v1/auth/signup/code').send({ phone, email }).expect(201);
    const { body } = await http().post('/v1/auth/code/verify').send({ phone, purpose: 'signup', code: lastCodeTo(email) }).expect(201);
    return (await http().post('/v1/auth/signup').send({ ticket: body.ticket, firstName, lastName: 'علي', password: PASSWORD, inviteCode }).expect(201)).body;
  }
  const overview = async (auth: Auth): Promise<InviteOverview> => (await http().get('/v1/me/invite').set(auth).expect(200)).body;
  const wallet = async (auth: Auth): Promise<Wallet> => (await http().get('/v1/me/wallet').set(auth).expect(200)).body;
  const points = async (auth: Auth): Promise<MyPoints> => (await http().get('/v1/me/points').set(auth).expect(200)).body;
  const settings = (change: Record<string, unknown>) => http().patch('/v1/admin/settings/invites').set(admin).send(change);

  /** A pickup of `quantity` × 85, placed (with the wallet when asked) and returned. */
  async function order(auth: Auth, { quantity = 2, useWallet = false } = {}) {
    const { cart } = (await http().post('/v1/me/cart/lines').set(auth).send({ productId: shawarma, quantity, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    await http().patch('/v1/me/cart').set(auth).send({ cartId: cart.id, mode: 'pickup' }).expect(200);
    const quote = (await http().post('/v1/me/checkout/quote').set(auth).send({ cartId: cart.id }).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    const expectedWalletPaid = useWallet ? Math.min(quote.walletBalance, quote.total) : 0;
    const placed = await http().post('/v1/me/orders').set(auth).send({ cartId: quote.cartId, slot: null, expectedTotal: quote.total, expectedWalletPaid, requestId }).expect(201);
    return { quote, order: placed.body.order };
  }
  async function deliver(id: number) {
    for (const action of ['accept', 'ready', 'collected']) await http().post(`/v1/partner/orders/${id}/${action}`).set(partner).expect(200);
  }
  /** Mona invites Karim. */
  async function pair() {
    const mona = await signUp('01011111111', 'a@gmail.com', 'منى');
    const karim = bearer(await signUp('01022222222', 'b@gmail.com', 'كريم', mona.user.inviteCode!));
    return { inviter: bearer(mona), friend: karim };
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    const store = await insertStore({ name: 'شاورما الساقية', pickupAllowed: true });
    shawarma = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
  });
  afterAll(async () => {
    await app.close();
  });

  it('keeps the new rules and texts, refuses a percent with both paid at sign-up, and shows them on the home card', async () => {
    const got = (await http().get('/v1/admin/settings/invites').set(admin).expect(200)).body;
    expect(got).toMatchObject({
      timing: 'friend_signup_inviter_first',
      rewardForm: 'wallet',
      rewardKind: 'fixed',
      rewardPercent: 10,
      friendMinOrder: 0,
      rewardMinOrder: 0,
      texts: { title: '', subtitle: '', share: '' },
    });
    expect((await settings({ timing: 'both_signup', rewardKind: 'percent' }).expect(400)).body.message).toMatch(/rewardKind/);
    await settings({ timing: 'nth_delivered' }).expect(400);
    await settings({ texts: { title: 'x'.repeat(301), subtitle: '', share: '' } }).expect(400);
    const texts = { title: 'ادعي صاحبك واكسب 300 جنيه', subtitle: '', share: 'نزّل وصّل بالكود {code}' };
    const saved = (await settings({ rewardKind: 'percent', rewardPercent: 12.5, rewardForm: 'points', texts }).expect(200)).body;
    expect(saved).toMatchObject({ rewardKind: 'percent', rewardPercent: 12.5, rewardForm: 'points', texts });
    const me = bearer(await signUp('01011111111', 'a@gmail.com', 'منى'));
    expect((await http().get('/v1/catalog/home').set(me).expect(200)).body.invite).toEqual({
      reward: 300,
      friendReward: 25,
      timing: 'friend_signup_inviter_first',
      rewardForm: 'points',
      rewardKind: 'percent',
      rewardPercent: 12.5,
      texts,
    });
    expect((await overview(me)).settings.texts).toEqual(texts);
  });

  it('both at sign-up: the friend and the inviter are paid at once; the first order adds nothing', async () => {
    await settings({ timing: 'both_signup' }).expect(200);
    const { inviter, friend } = await pair();
    expect((await wallet(friend)).balance).toBe(25);
    expect(await overview(inviter)).toMatchObject({ earned: 300, available: 300, friends: [{ name: 'كريم', status: 'rewarded', reward: 300, rewardPoints: 0 }] });
    await deliver((await order(friend)).order.id);
    expect((await overview(inviter)).earned).toBe(300);
    expect((await wallet(inviter)).balance).toBe(300);
  });

  it('both after the first order: nothing at sign-up, both paid at the delivery; going back takes both back', async () => {
    await settings({ timing: 'both_first' }).expect(200);
    const { inviter, friend } = await pair();
    expect((await wallet(friend)).balance).toBe(0);
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'waiting' });

    const { order: first } = await order(friend);
    await deliver(first.id);
    expect((await wallet(friend)).entries[0]).toMatchObject({ kind: 'add', reason: 'invite_welcome', amount: 25 });
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'rewarded', reward: 300 });

    await http().post(`/v1/admin/orders/${first.id}/status`).set(admin).send({ status: 'preparing', note: 'رجوع' }).expect(200);
    expect((await wallet(friend)).balance).toBe(0);
    expect((await wallet(inviter)).balance).toBe(0);
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'waiting', reward: 0 });
  });

  it('both after the first order: a first order after the days gives the friend nothing either', async () => {
    await settings({ timing: 'both_first' }).expect(200);
    const { inviter, friend } = await pair();
    await sql("UPDATE invites SET created_at = NOW() - INTERVAL 31 DAY WHERE friend_id = (SELECT id FROM users WHERE phone = '01022222222')");
    await deliver((await order(friend)).order.id);
    expect((await wallet(friend)).balance).toBe(0);
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'missed', reward: 0 });
  });

  it('a percent reward is of the first order\'s items, within the month\'s cap', async () => {
    await settings({ rewardKind: 'percent', rewardPercent: 10, monthlyCap: 1000 }).expect(200);
    const { inviter, friend } = await pair();
    await deliver((await order(friend, { quantity: 3 })).order.id);
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'rewarded', reward: 25.5 });
    expect((await wallet(inviter)).entries[0]).toMatchObject({ reason: 'invite_reward', amount: 25.5 });
  });

  it('a reward as points: whole points at the point value, no wallet money; going back takes them back', async () => {
    await settings({ rewardForm: 'points' }).expect(200);
    const { inviter, friend } = await pair();
    const { order: first } = await order(friend);
    await deliver(first.id);
    const mine = await points(inviter);
    expect(mine.balance).toBe(3000);
    expect(mine.entries[0]).toMatchObject({ kind: 'add', reason: 'invite_reward', points: 3000, note: 'مكافأة دعوة كريم' });
    expect((await wallet(inviter)).balance).toBe(0);
    expect(await overview(inviter)).toMatchObject({ earned: 300, available: 0, leftThisMonth: 700, friends: [{ status: 'rewarded', reward: 300, rewardPoints: 3000 }] });

    await http().post(`/v1/admin/orders/${first.id}/status`).set(admin).send({ status: 'preparing', note: 'رجوع' }).expect(200);
    expect((await points(inviter)).balance).toBe(0);
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'waiting', reward: 0, rewardPoints: 0 });
  });

  it('points already spent: going back is refused with nothing changed', async () => {
    await settings({ rewardForm: 'points' }).expect(200);
    const { inviter, friend } = await pair();
    const { order: first } = await order(friend);
    await deliver(first.id);
    await sql("UPDATE users SET points_balance = 10 WHERE phone = '01011111111'");
    const res = await http().post(`/v1/admin/orders/${first.id}/status`).set(admin).send({ status: 'preparing', note: 'رجوع' }).expect(409);
    expect(res.body.code).toBe('INVITE_REWARD_SPENT');
    expect((await overview(inviter)).friends[0]).toMatchObject({ status: 'rewarded' });
  });

  it('each invite keeps the rules of its sign-up: a later change applies to new friends only', async () => {
    const mona = await signUp('01011111111', 'a@gmail.com', 'منى');
    const inviter = bearer(mona);
    const karim = bearer(await signUp('01022222222', 'b@gmail.com', 'كريم', mona.user.inviteCode!));
    await settings({ reward: 50, rewardPerOrder: 10, friendReward: 5, timing: 'both_first' }).expect(200);
    const sara = bearer(await signUp('01033333333', 'c@gmail.com', 'سارة', mona.user.inviteCode!));
    expect((await wallet(karim)).balance).toBe(25);
    expect((await wallet(sara)).balance).toBe(0);

    await deliver((await order(karim)).order.id);
    await deliver((await order(sara)).order.id);
    const friends = (await overview(inviter)).friends;
    expect(friends.map((f) => [f.name, f.reward])).toEqual([
      ['سارة', 50],
      ['كريم', 300],
    ]);
    expect((await wallet(sara)).balance).toBe(5);
    const [credit] = await sql<{ per_order: string }[]>("SELECT per_order FROM invite_credits WHERE kind = 'reward' AND amount = 300");
    expect(Number(credit!.per_order)).toBe(30);
  });

  it('a minimum order: the credit pays only orders whose items reach it', async () => {
    await settings({ friendMinOrder: 200 }).expect(200);
    const { friend } = await pair();
    const small = await order(friend, { quantity: 2, useWallet: true });
    expect(small.quote.walletBalance).toBe(0);
    expect(small.order).toMatchObject({ walletPaid: 0, invitePaid: 0 });
    const big = await order(friend, { quantity: 3, useWallet: true });
    expect(big.quote.walletBalance).toBe(25);
    expect(big.order).toMatchObject({ walletPaid: 25, invitePaid: 25 });
  });

  it('a per-order limit of 0 means the whole reward can pay one order (the image: 0 = all in one order)', async () => {
    await settings({ rewardPerOrder: 0 }).expect(200);
    const { inviter, friend } = await pair();
    await deliver((await order(friend)).order.id);
    const big = await order(inviter, { quantity: 4, useWallet: true });
    expect(big.order).toMatchObject({ walletPaid: 300, invitePaid: 300 });
  });

  it('records the change in the audit log', async () => {
    await settings({ timing: 'both_first', rewardForm: 'points' }).expect(200);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'settings.invites', details: { timing: 'both_first', rewardForm: 'points' } });
  });
});
