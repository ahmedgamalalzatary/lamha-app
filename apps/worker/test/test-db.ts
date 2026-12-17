/**
 * The worker's own test database: the root .env.test's server, named after its database
 * (tawsela_test → tawsela_worker_test), so the worker's e2e never touches the API's database.
 * Idempotent: a URL already pointing at the worker's test database maps to itself.
 */
export function workerTestDbName(): string {
  const base = process.env.DATABASE_URL?.match(/\/(\w+)_test(\?|$)/)?.[1];
  if (!base) throw new Error(".env.test's DATABASE_URL must name a database ending in _test");
  const name = base.endsWith('_worker') ? base : `${base}_worker`;
  return `${name}_test`;
}

export function workerTestUrl(): string {
  const name = workerTestDbName();
  return process.env.DATABASE_URL!.replace(/\/(\w+)_test(\?|$)/, `/${name}$2`);
}
