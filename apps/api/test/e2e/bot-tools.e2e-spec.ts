import type { INestApplication } from '@nestjs/common';
import { BOT_STREAM_TYPE } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AiCompletion, AiToolCall } from '../../src/modules/bot/ai-provider.js';
import { botModel, createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const FAYOUM = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];
const ADDRESS = {
  type: 'apartment',
  building: 'مبنى 2',
  apartment: 'شقه 2',
  floor: '3',
  street: 'شارع 2',
  landmark: 'temp',
  phone: '01554459196',
  isDefault: false,
  lat: 29.3205,
  lng: 30.8364,
};

let n = 0;
const call = (name: string, args: unknown = {}): AiToolCall => ({ id: `call_${++n}`, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const tools = (...calls: AiToolCall[]): AiCompletion => ({ content: null, toolCalls: calls, finishReason: 'tool_calls' });
const answer = (args: Record<string, unknown>) => tools(call('answer', args));

type Auth = { Authorization: string };

describe('مساعد وصّل: the store, offers, favourites and orders tools (e2e, item 1)', () => {
  let app: INestApplication<App>;
  let admin: Auth;
  let customer: Auth;
  let address: number;
  let fayoum: number;
  let pizzaPlace: number;
  let margherita: number;
  let gizaPizza: number;
  let requests = 0;

  const http = () => request(app.getHttpServer());
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const ask = (text = 'سؤال', where: object = { addressId: address }) => http().post('/v1/me/bot').set(customer).send({ messages: [{ role: 'user', text }], ...where });
  /** What the tool calls of the first turn returned to the model, in order. */
  const toolResults = () =>
    (botModel.requests[1]!.messages.filter((m) => m.role === 'tool') as { content: string }[]).map((m) => JSON.parse(m.content) as Record<string, any>);

  async function placeOrder(): Promise<number> {
    const { cart } = (await http().post('/v1/me/cart/lines').set(customer).send({ productId: margherita, quantity: 2, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    const where = { addressId: address };
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send({ cartId: cart.id, ...where }).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    return (await http().post('/v1/me/orders').set(customer).send({ ...where, cartId: bill.cartId, slot: null, expectedTotal: bill.total, requestId }).expect(201)).body.order.id;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    botModel.reset();
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    const giza = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الجيزة', '[]')")).insertId;
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;

    pizzaPlace = await insertStore({ name: 'بيتزا الفيوم', opensAt: '00:00', closesAt: '00:00' });
    const pizzas = await insertCategory(pizzaPlace, 'بيتزا');
    margherita = await insertProduct(pizzaPlace, pizzas, 'بيتزا مارجريتا', 120);
    await insertProduct(pizzaPlace, await insertCategory(pizzaPlace, 'مشروبات', 1), 'بيبسي', 20);
    await sql('UPDATE products SET old_price = 150 WHERE id = ?', [margherita]);
    gizaPizza = await insertStore({ name: 'بيتزا الجيزة' });
    const gizaProduct = await insertProduct(gizaPizza, await insertCategory(gizaPizza, 'بيتزا'), 'بيتزا خضار', 100);
    await sql('UPDATE products SET old_price = 130 WHERE id = ?', [gizaProduct]);
    await sql('UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82 WHERE id = ?', [fayoum, pizzaPlace]);
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [giza, gizaPizza]);
  });
  afterAll(async () => {
    await app.close();
  });

  it("offers every tool to the model, and the instructions name them", async () => {
    botModel.script.push(answer({ reply: 'أهلاً' }));
    await ask().expect(201);
    expect(botModel.requests[0]!.tools).toEqual(['search', 'store', 'offers', 'favorites', 'my_orders', 'order_status', 'answer']);
    const system = (botModel.requests[0]!.messages[0] as { content: string }).content;
    for (const name of ['store', 'offers', 'favorites', 'my_orders', 'order_status']) expect(system).toContain(`- ${name}:`);
  });

  it("opens a store's menu, hours, fees and the codes this customer can use there; its dishes become cards", async () => {
    const vip = (
      await http()
        .post('/v1/admin/coupons')
        .set(admin)
        .send({ code: 'VIP', title: 'لعملائنا', kind: 'amount', value: 20, maxDiscount: null, minOrder: 100, startsAt: null, endsAt: null, perCustomer: 1, totalLimit: null, paidBy: 'app', active: true, audience: 'listed', storeId: null })
        .expect(201)
    ).body;
    await http().post(`/v1/admin/coupons/${vip.id}/customers`).set(admin).send({ text: '01554459196' }).expect(201);
    botModel.script.push(tools(call('store', { id: pizzaPlace })), answer({ reply: 'جرب المارجريتا.', stores: [pizzaPlace], products: [margherita] }));

    const res = await ask().expect(201);

    const [store] = toolResults();
    expect(store).toMatchObject({ id: pizzaPlace, name: 'بيتزا الفيوم', isOpen: true, hours: { opensAt: '00:00', closesAt: '00:00' } });
    expect(store!.menu).toEqual([
      { category: 'بيتزا', dishes: [expect.objectContaining({ id: margherita, name: 'بيتزا مارجريتا', price: 120, oldPrice: 150, available: true })] },
      { category: 'مشروبات', dishes: [expect.objectContaining({ name: 'بيبسي', price: 20 })] },
    ]);
    expect(store!.codes).toEqual([{ code: 'VIP', title: 'لعملائنا', kind: 'amount', value: 20, maxDiscount: null, minOrder: 100, endsAt: null }]);
    expect(res.body.stores.map((s: { id: number }) => s.id)).toEqual([pizzaPlace]);
    expect(res.body.stores[0]).not.toHaveProperty('categories');
    expect(res.body.products.map((p: { id: number }) => p.id)).toEqual([margherita]);
  });

  it('gives a dish priced 0 with a required choice its starting price, and never makes it a card at 0', async () => {
    const pizzas = (await sql<{ id: number }[]>("SELECT id FROM store_categories WHERE store_id = ? AND name = 'بيتزا'", [pizzaPlace]))[0]!.id;
    const sized = (
      await http()
        .post(`/v1/admin/stores/${pizzaPlace}/products`)
        .set(admin)
        .send({
          categoryId: pizzas,
          name: 'بيتزا بالحجم',
          price: 10,
          ingredients: [],
          optionGroups: [
            { title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'S', priceDelta: 100 }, { name: 'L', priceDelta: 190 }] },
            { title: 'إضافات', required: false, maxChoices: 1, options: [{ name: 'جبنة', priceDelta: 20 }] },
          ],
        })
        .expect(201)
    ).body.id as number;
    // The form takes no 0; a store file (stores.import) can bring one, priced by its size only.
    await sql('UPDATE products SET price = 0 WHERE id = ?', [sized]);
    botModel.script.push(tools(call('store', { id: pizzaPlace })), answer({ reply: 'جرب البيتزا بالحجم.', stores: [pizzaPlace], products: [sized, margherita] }));

    const res = await ask().expect(201);

    const dishes = toolResults()[0]!.menu[0].dishes as Record<string, unknown>[];
    expect(dishes.find((d) => d.id === sized)).toMatchObject({ price: 100, priceFrom: true });
    expect(dishes.find((d) => d.id === margherita)).not.toHaveProperty('priceFrom');
    expect(res.body.products.map((p: { id: number }) => p.id)).toEqual([margherita]);
  });

  it("refuses a store that doesn't deliver to the customer's address, and an unknown one", async () => {
    botModel.script.push(tools(call('store', { id: gizaPizza }), call('store', { id: 9999 }), call('store', {})), answer({ reply: 'تمام', stores: [gizaPizza] }));
    const res = await ask().expect(201);
    expect(toolResults().map((r) => r.error)).toEqual([
      "This store doesn't deliver to the customer's address. Use search to find ones that do.",
      'No store has this id. Use ids from search, offers or favorites.',
      'id is required: a store id from search, offers or favorites.',
    ]);
    expect(res.body.stores).toEqual([]);
  });

  it("lists the stores with offers that deliver to the customer, with each offer's details", async () => {
    botModel.script.push(tools(call('offers', { kind: 'discounts' })), answer({ reply: 'فيه خصم', stores: [pizzaPlace] }));
    const res = await ask('فيه عروض؟').expect(201);
    expect(toolResults()[0]).toEqual([expect.objectContaining({ id: pizzaPlace, name: 'بيتزا الفيوم', offers: { discountUpTo: 30, freeDeliveryFrom: null, code: null } })]);
    expect(res.body.stores.map((s: { id: number }) => s.id)).toEqual([pizzaPlace]);
  });

  it("reads the customer's favourite stores that deliver to them", async () => {
    const me = (await sql<{ id: number }[]>("SELECT id FROM users WHERE phone = '01554459196'"))[0]!.id;
    await sql('INSERT INTO favorite_stores (user_id, store_id) VALUES (?, ?), (?, ?)', [me, pizzaPlace, me, gizaPizza]);
    botModel.script.push(tools(call('favorites')), answer({ reply: 'المفضلة', stores: [pizzaPlace] }));
    await ask().expect(201);
    expect(toolResults()[0]!.map((s: { name: string }) => s.name)).toEqual(['بيتزا الفيوم']);
  });

  it("reads the customer's recent orders, newest first", async () => {
    const id = await placeOrder();
    botModel.script.push(tools(call('my_orders')), answer({ reply: 'طلبك الأخير' }));
    await ask('طلبت إيه آخر مرة؟').expect(201);
    expect(toolResults()[0]).toEqual([
      expect.objectContaining({ id, store: { id: pizzaPlace, name: 'بيتزا الفيوم' }, status: 'pending_review', statusText: 'قيد المراجعة', items: ['بيتزا مارجريتا'] }),
    ]);
  });

  it("answers where the active order is: its status, items, captain and arrival time in Cairo; never another customer's", async () => {
    const id = await placeOrder();
    await sql("UPDATE orders SET status = 'preparing' WHERE id = ?", [id]);
    await insertUser('customer', '01100000001', PASSWORD);
    const steps: unknown[] = [];
    botModel.script.push(tools(call('order_status'), call('order_status', { id: id + 100 })), answer({ reply: 'طلبك بيتجهز' }));

    const res = await ask('فين طلبي؟').set('Accept', BOT_STREAM_TYPE).buffer(true).parse((r, done) => {
      let text = '';
      r.on('data', (chunk: Buffer) => (text += chunk.toString()));
      r.on('end', () => done(null, text));
    });
    for (const line of (res.body as string).trim().split('\n')) steps.push(JSON.parse(line));

    const [mine, other] = toolResults();
    expect(mine).toMatchObject({ id, status: 'preparing', statusText: 'قيد التجهيز', store: { id: pizzaPlace, name: 'بيتزا الفيوم' }, items: [{ name: 'بيتزا مارجريتا', quantity: 2 }], captain: null });
    expect(mine!.arrivesAt).toMatch(/^\d{2}:\d{2}$/);
    expect(mine!.minutesLeft).toBeGreaterThan(0);
    expect(other).toEqual({ error: 'You have no order with this id.' });
    expect(steps.slice(0, 2)).toEqual([
      { type: 'progress', step: 'order' },
      { type: 'progress', step: 'order' },
    ]);
  });

  it('says so when the customer has no order on its way', async () => {
    botModel.script.push(tools(call('order_status')), answer({ reply: 'مفيش' }));
    await ask('فين طلبي؟').expect(201);
    expect(toolResults()[0]).toEqual({ active: false, hint: 'The customer has no order on its way. my_orders lists past orders.' });
  });
});
