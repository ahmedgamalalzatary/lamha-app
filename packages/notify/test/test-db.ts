/** This package's test database: the root .env.test's server, its own database name. */
export function notifyTestUrl(): string {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = '/tawsela_notify_test';
  return url.toString();
}
