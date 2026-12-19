import { type CatalogStore, type Product, SEARCH_MAX_LENGTH, SEARCH_SCOPES, type SearchScope } from '@tawsela/shared';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { AiToolDefinition } from './ai-provider.js';
import type { BotPicks, BotToolResult, BotTools } from './bot-chat.js';

/** At most this many stores, and dishes per store, go back to the model from one search. */
const SEARCH_STORES = 8;
const SEARCH_PRODUCTS = 5;
const DESCRIPTION_MAX = 200;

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
];

const short = (text: string | null) => (text && text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX)}…` : text);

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

const productRow = (p: Product) => ({
  id: p.id,
  name: p.name,
  price: p.price,
  ...(p.oldPrice !== null ? { oldPrice: p.oldPrice } : {}),
  description: short(p.description),
  available: p.active,
});

/**
 * مساعد وصّل's tools for one signed-in customer and where they want delivery: read-only, scoped to
 * the stores that deliver there. Everything a tool returns is kept, so a card is only ever made from
 * a store or dish the bot was really shown.
 */
export class WassalBotTools implements BotTools {
  readonly definitions = definitions;
  private readonly stores = new Map<number, CatalogStore>();
  private readonly products = new Map<number, Product>();

  constructor(
    private readonly catalog: CatalogService,
    private readonly userId: number,
    private readonly where: { addressId?: number; zoneId?: number },
  ) {}

  progress(name: string, args: Record<string, unknown>) {
    if (name === 'search' && typeof args.query === 'string' && args.query.trim()) return { step: 'search' as const, query: args.query.trim().slice(0, 80) };
    return null;
  }

  async run(name: string, args: Record<string, unknown>): Promise<BotToolResult> {
    if (name === 'search') return this.search(args);
    // Models invent tools; naming the real ones lets them correct themselves.
    return { ok: false, error: `Unknown tool: ${name}. The only tools are ${definitions.map((d) => d.function.name).join(', ')} and answer.` };
  }

  /** The cards for the picks, in the bot's order; an id it was never shown is dropped. */
  cards(picks: BotPicks): { stores: CatalogStore[]; products: Product[] } {
    return {
      stores: picks.stores.flatMap((id) => this.stores.get(id) ?? []),
      products: picks.products.flatMap((id) => this.products.get(id) ?? []),
    };
  }

  private async search(args: Record<string, unknown>): Promise<BotToolResult> {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) return { ok: false, error: 'query is required: one or two words.' };
    if (query.length > SEARCH_MAX_LENGTH) return { ok: false, error: `query is longer than ${SEARCH_MAX_LENGTH} characters.` };
    const scope = SEARCH_SCOPES.includes(args.scope as SearchScope) ? (args.scope as SearchScope) : 'all';
    const found = await this.catalog.search(this.userId, query, scope, this.where, { log: false });
    const rows = found.slice(0, SEARCH_STORES).map(({ store, products }) => {
      this.stores.set(store.id, store);
      const shown = products.slice(0, SEARCH_PRODUCTS);
      for (const p of shown) this.products.set(p.id, p);
      return { ...storeRow(store), dishes: shown.map(productRow) };
    });
    return { ok: true, data: rows.length ? rows : { found: 0, hint: 'Nothing matched. Try another word or spelling, or a wider word (for example "أكل" or "حلويات").' } };
  }
}
