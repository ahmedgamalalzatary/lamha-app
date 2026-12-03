import { sql } from '../utils/db.js';

/**
 * Load test F6 (2026-12-03): the reports read every order and every status change. On a copy of the
 * load test's data (447k orders, 2.1M changes) these indexes took a 30-day report from 0.6–0.9 s to
 * about 0.2 s. On an empty test table MySQL's pick says nothing, so this checks they can be used.
 */
describe('report indexes (e2e, load test F6)', () => {
  const keys = async (q: string) => (await sql<{ table: string; possible_keys: string | null }[]>(`EXPLAIN ${q}`)).map((r) => `${r.table}:${r.possible_keys ?? ''}`).join(' ');

  it('a period of orders reads them by day', async () => {
    expect(await keys("SELECT id FROM orders WHERE created_at >= '2026-11-01' AND created_at < '2026-12-01'")).toContain('orders_created_idx');
  });

  it('when an order reached a status is read from its own changes', async () => {
    expect(await keys("SELECT at FROM order_events WHERE order_id = 1 AND status = 'ready'")).toContain('order_events_order_status_idx');
  });

  it('the orders delivered in a period are found from the changes by status and day', async () => {
    expect(await keys("SELECT order_id FROM order_events WHERE status = 'delivered' AND at >= '2026-11-01' AND at < '2026-12-01'")).toContain('order_events_status_at_idx');
  });

  it('whether an admin assigned an order is read from its own audit rows', async () => {
    expect(await keys("SELECT 1 FROM audit_log WHERE target_type = 'order' AND target_id = 1 AND action = 'order.assign'")).toContain('audit_log_target_idx');
  });
});
