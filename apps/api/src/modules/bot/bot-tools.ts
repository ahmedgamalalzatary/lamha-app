import {
  type BotProgress,
  type CatalogStore,
  OFFER_KINDS,
  type OfferKind,
  orderStatusLabel,
  type Product,
  SEARCH_MAX_LENGTH,
  SEARCH_SCOPES,
  type SearchScope,
  type StorePage,
  type Voucher,
} from '@tawsela/shared';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { FavoritesRepository } from '../favorites/favorites.repository.js';
import type { OrdersService } from '../orders/orders.service.js';
import type { AiToolDefinition } from './ai-provider.js';
import type { BotPicks, BotToolResult, BotTools } from './bot-chat.js';

/** At most this many stores, dishes per store, menu dishes and orders go back to the model from one call. */
const SEARCH_STORES = 8;
const SEARCH_PRODUCTS = 5;
const MENU_DISHES = 60;
const OFFER_STORES = 10;
const MY_ORDERS = 5;
const DESCRIPTION_MAX = 200;

const noArgs = { type: 'object' as const, properties: {}, additionalProperties: false };

const definitions: AiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search',
      description:
        'Search the stores that deliver to the customer, by a word in a store name or a dish name. Returns each matching store (id, name, kind, isOpen, opensAt, deliveryMinutes, deliveryFee, minimumOrder, rating) with its matching dishes (id, name, price, oldPrice when discounted, description, available).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'One or two words, usually Arabic, for example "بيتزا" or "كشري".' },
          scope: { type: 'string', enum: [...SEARCH_SCOPES], description: '"restaurants", "others" (pharmacies, markets and other stores) or "all" (the default).' },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'store',
      description:
        "Open one store that delivers to the customer: whether it is open, its hours (Cairo), delivery fee and time, minimum order, its offers, the discount codes this customer can use there (code, kind amount or percent, value, maxDiscount, minOrder, endsAt), and its menu by category with each dish's id, name, price, oldPrice, description and available.",
      parameters: { type: 'object', properties: { id: { type: 'integer', description: 'A store id from search, offers or favorites.' } }, required: ['id'], additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'offers',
      description:
        'The stores that deliver to the customer and have an offer now: discountUpTo (the biggest saving on a dish, EGP), freeDeliveryFrom (free delivery from this items total; 0 means always free) and code (a discount code with its terms).',
      parameters: {
        type: 'object',
        properties: { kind: { type: 'string', enum: ['all', ...OFFER_KINDS], description: '"discounts", "coupons" (codes), "delivery" (free delivery) or "all" (the default).' } },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: { name: 'favorites', description: "The customer's favourite stores (the heart on a store page) that deliver to them, as search returns stores.", parameters: noArgs },
  },
  {
    type: 'function',
    function: {
      name: 'my_orders',
      description: "The customer's latest orders, newest first: id, code, store, status and statusText, total (EGP), placedAt (Cairo date and time) and the items' names. Use it for \"what did I order last time\" or to suggest ordering again.",
      parameters: noArgs,
    },
  },
  {
    type: 'function',
    function: {
      name: 'order_status',
      description:
        "Where an order is: status and statusText, store, items with quantities, total, the captain's name once one takes it, and arrivesAt (Cairo HH:MM), minutesLeft and late while it is on its way. Without an id: the customer's newest order that is not over yet.",
      parameters: { type: 'object', properties: { id: { type: 'integer', description: 'An order id from my_orders. Leave it out for the order on its way.' } }, additionalProperties: false },
    },
  },
];

const CAIRO_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const CAIRO_DATE_TIME = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const short = (text: string | null) => (text && text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX)}…` : text);

/** A positive whole id from the model's arguments, which sometimes quote numbers. */
function idOf(value: unknown): number | null {
  const id = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return Number.isInteger(id) && (id as number) > 0 ? (id as number) : null;
}

const storeRow = (s: CatalogStore) => ({
  id: s.id,
  name: s.name,
  kind: s.vertical,
  isOpen: s.isOpen,
  opensAt: s.opensAt,
  busy: s.busy,
  deliveryMinutes: s.deliveryMinutes,
  deliveryFee: s.deliveryFee,
  minimumOrder: s.minimumOrder,
  rating: s.rating,
});

/** The least a dish costs: its price plus the cheapest option of each required choice (a pizza priced 0 by size). */
const startingPrice = (p: Product) =>
  p.price + p.optionGroups.filter((g) => g.required && g.options.length).reduce((sum, g) => sum + Math.min(...g.options.map((o) => o.priceDelta)), 0);

const productRow = (p: Product) => ({
  id: p.id,
  name: p.name,
  // "From" when a required choice adds to it, so the bot never quotes 0 for a pizza priced by size.
  ...(startingPrice(p) > p.price ? { price: startingPrice(p), priceFrom: true } : { price: p.price }),
  ...(p.oldPrice !== null ? { oldPrice: p.oldPrice } : {}),
  description: short(p.description),
  available: p.active,
});

const codeRow = (v: Voucher) => ({ code: v.code, title: v.title, kind: v.kind, value: v.value, maxDiscount: v.maxDiscount, minOrder: v.minOrder, endsAt: v.endsAt });

const offersRow = (s: CatalogStore) => ({
  discountUpTo: s.offers.discount?.upTo ?? null,
  freeDeliveryFrom: s.offers.freeDeliveryFrom,
  code: s.offers.voucher ? codeRow(s.offers.voucher) : null,
});

/** A store page as a card: the list's shape, without the menu and the page's own parts. */
function cardOf(page: StorePage): CatalogStore {
  const { categories: _categories, vouchers: _vouchers, hours: _hours, area: _area, ...store } = page;
  return store;
}

export interface BotToolsDeps {
  catalog: CatalogService;
  favorites: FavoritesRepository;
  orders: OrdersService;
}

/**
 * مساعد وصّل's tools for one signed-in customer and where they want delivery: read-only, scoped to
 * the stores that deliver there and to the customer's own orders. Every store and dish a tool returns
 * is kept, so a card is only ever made from one the bot was really shown.
 */
export class WassalBotTools implements BotTools {
  readonly definitions = definitions;
  private readonly stores = new Map<number, CatalogStore>();
  private readonly products = new Map<number, Product>();

  constructor(
    private readonly deps: BotToolsDeps,
    private readonly userId: number,
    /** The chosen address (for fees) and its zone; neither: every store, as the lists show a guest. */
    private readonly where: { addressId?: number; zoneId?: number },
  ) {}

  progress(name: string, args: Record<string, unknown>): BotProgress | null {
    if (name === 'search') return typeof args.query === 'string' && args.query.trim() ? { step: 'search', query: args.query.trim().slice(0, 80) } : null;
    if (name === 'store') {
      const id = idOf(args.id);
      return id === null ? null : { step: 'store', name: this.stores.get(id)?.name ?? null };
    }
    if (name === 'offers') return { step: 'offers' };
    if (name === 'favorites') return { step: 'favorites' };
    if (name === 'my_orders') return { step: 'orders' };
    if (name === 'order_status') return { step: 'order' };
    return null;
  }

  run(name: string, args: Record<string, unknown>): Promise<BotToolResult> {
    switch (name) {
      case 'search':
        return this.search(args);
      case 'store':
        return this.store(args);
      case 'offers':
        return this.offers(args);
      case 'favorites':
        return this.favorites();
      case 'my_orders':
        return this.myOrders();
      case 'order_status':
        return this.orderStatus(args);
      default:
        // Models invent tools; naming the real ones lets them correct themselves.
        return Promise.resolve({ ok: false, error: `Unknown tool: ${name}. The only tools are ${definitions.map((d) => d.function.name).join(', ')} and answer.` });
    }
  }

  /** The cards for the picks, in the bot's order; an id it was never shown is dropped. */
  cards(picks: BotPicks): { stores: CatalogStore[]; products: Product[] } {
    return {
      stores: picks.stores.flatMap((id) => this.stores.get(id) ?? []),
      // A card shows the dish's own price: one priced 0 (by its choices) would read "0 ج.م".
      products: picks.products.flatMap((id) => this.products.get(id) ?? []).filter((p) => p.price > 0),
    };
  }

  private seeStores(stores: CatalogStore[]) {
    for (const s of stores) this.stores.set(s.id, s);
  }

  private async search(args: Record<string, unknown>): Promise<BotToolResult> {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) return { ok: false, error: 'query is required: one or two words.' };
    if (query.length > SEARCH_MAX_LENGTH) return { ok: false, error: `query is longer than ${SEARCH_MAX_LENGTH} characters.` };
    const scope = SEARCH_SCOPES.includes(args.scope as SearchScope) ? (args.scope as SearchScope) : 'all';
    const found = await this.deps.catalog.search(this.userId, query, scope, this.where, { log: false });
    const rows = found.slice(0, SEARCH_STORES).map(({ store, products }) => {
      this.seeStores([store]);
      const shown = products.slice(0, SEARCH_PRODUCTS);
      for (const p of shown) this.products.set(p.id, p);
      return { ...storeRow(store), dishes: shown.map(productRow) };
    });
    return { ok: true, data: rows.length ? rows : { found: 0, hint: 'Nothing matched. Try another word or spelling, or a wider word (for example "أكل" or "حلويات").' } };
  }

  private async store(args: Record<string, unknown>): Promise<BotToolResult> {
    const id = idOf(args.id);
    if (id === null) return { ok: false, error: 'id is required: a store id from search, offers or favorites.' };
    // The store lists' own rule: only a visible store of the customer's zone.
    const [listed] = await this.deps.catalog.storesByIds([id], this.where.zoneId);
    if (!listed) {
      const exists = this.where.zoneId !== undefined && (await this.deps.catalog.storesByIds([id])).length > 0;
      return {
        ok: false,
        error: exists ? "This store doesn't deliver to the customer's address. Use search to find ones that do." : 'No store has this id. Use ids from search, offers or favorites.',
      };
    }
    const page = await this.deps.catalog.store(id, this.userId, this.where.addressId);
    this.seeStores([cardOf(page)]);
    let left = MENU_DISHES;
    const menu = page.categories.flatMap((c) => {
      const dishes = c.products.slice(0, Math.max(0, left));
      left -= dishes.length;
      for (const p of dishes) this.products.set(p.id, p);
      return dishes.length ? [{ category: c.name, dishes: dishes.map(productRow) }] : [];
    });
    return {
      ok: true,
      data: {
        ...storeRow(page),
        hours: page.hours,
        area: page.area,
        offers: offersRow(page),
        codes: page.vouchers.map(codeRow),
        menu,
        ...(page.categories.reduce((n, c) => n + c.products.length, 0) > MENU_DISHES ? { note: `Only the first ${MENU_DISHES} dishes are shown; use search for a dish by name.` } : {}),
      },
    };
  }

  private async offers(args: Record<string, unknown>): Promise<BotToolResult> {
    const kinds: OfferKind[] = OFFER_KINDS.includes(args.kind as OfferKind) ? [args.kind as OfferKind] : [...OFFER_KINDS];
    const lists = await Promise.all(kinds.map((kind) => this.deps.catalog.offerStores(this.userId, { kind, scope: 'all', ...this.where })));
    const byId = new Map<number, CatalogStore>();
    for (const s of lists.flat()) byId.set(s.id, s);
    const stores = [...byId.values()].slice(0, OFFER_STORES);
    this.seeStores(stores);
    return { ok: true, data: stores.length ? stores.map((s) => ({ ...storeRow(s), offers: offersRow(s) })) : { found: 0, hint: 'No store that delivers to the customer has this kind of offer now.' } };
  }

  private async favorites(): Promise<BotToolResult> {
    const stores = await this.deps.catalog.storesByIds(await this.deps.favorites.storeIdsOf(this.userId), this.where.zoneId);
    this.seeStores(stores);
    return { ok: true, data: stores.length ? stores.map(storeRow) : { found: 0, hint: 'The customer has no favourite store that delivers to them.' } };
  }

  private async myOrders(): Promise<BotToolResult> {
    const mine = (await this.deps.orders.mine(this.userId)).slice(0, MY_ORDERS);
    if (!mine.length) return { ok: true, data: { found: 0, hint: 'The customer has not ordered yet.' } };
    return {
      ok: true,
      data: mine.map((o) => ({
        id: o.id,
        code: o.code,
        store: { id: o.store.id, name: o.store.name },
        status: o.status,
        statusText: orderStatusLabel(o.status),
        total: o.total,
        placedAt: CAIRO_DATE_TIME.format(new Date(o.createdAt)),
        items: o.names.slice(0, 5),
      })),
    };
  }

  private async orderStatus(args: Record<string, unknown>): Promise<BotToolResult> {
    const id = args.id === undefined || args.id === null ? undefined : idOf(args.id);
    if (id === null) return { ok: false, error: 'id must be an order id from my_orders, or left out.' };
    const order = await this.deps.orders.forBot(this.userId, id);
    if (!order) {
      return id === undefined
        ? { ok: true, data: { active: false, hint: 'The customer has no order on its way. my_orders lists past orders.' } }
        : { ok: false, error: 'You have no order with this id.' };
    }
    const eta = order.eta ? new Date(order.eta) : null;
    return {
      ok: true,
      data: {
        id: order.id,
        code: order.code,
        status: order.status,
        statusText: orderStatusLabel(order.status),
        mode: order.mode,
        store: { id: order.store.id, name: order.store.name },
        items: order.lines.map((l) => ({ name: l.name, quantity: l.quantity })),
        total: order.total,
        captain: order.driver?.name ?? null,
        placedAt: CAIRO_DATE_TIME.format(new Date(order.createdAt)),
        ...(order.scheduledFor ? { scheduledFor: CAIRO_DATE_TIME.format(new Date(order.scheduledFor)) } : {}),
        arrivesAt: eta ? CAIRO_TIME.format(eta) : null,
        minutesLeft: eta ? Math.max(0, Math.round((eta.getTime() - Date.now()) / 60_000)) : null,
        late: order.late,
      },
    };
  }
}
