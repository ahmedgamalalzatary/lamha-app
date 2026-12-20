import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { customerOrderChanged } from '@/features/orders/api/orders';

const ME = 9;
let queries: QueryClient;
/** What was read from the API again. */
let asked: string[];
let stops: (() => void)[];

function show(key: readonly unknown[]) {
  queries.setQueryData(key, {}, { updatedAt: Date.now() - 10_000 });
  const observer = new QueryObserver(queries, { queryKey: key, queryFn: async () => (asked.push(key.slice(1).join(' ')), {}), staleTime: Infinity });
  stops.push(observer.subscribe(() => undefined));
}
const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  queries = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  asked = [];
  stops = [];
  show(['orders', ME]);
  show(['orders', ME, 3]);
  show(['orders', ME, 4]);
});
afterEach(() => stops.forEach((stop) => stop()));

describe("the customer's orders, live (capacity review #6)", () => {
  it('a change to one order reads طلباتي and that order again, not the other open one', async () => {
    customerOrderChanged(queries, ME, 3);
    await settle();
    expect(asked.sort()).toEqual([`${ME}`, `${ME} 3`]);
  });

  it('an order with no open details reads only طلباتي', async () => {
    customerOrderChanged(queries, ME, 8);
    await settle();
    expect(asked).toEqual([`${ME}`]);
  });
});
