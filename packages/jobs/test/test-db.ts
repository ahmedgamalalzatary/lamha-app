/** This package's test database: the root .env.test's server, its own database name. */
export function jobsTestUrl(name = 'tawsela_jobs_test'): string {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${name}`;
  return url.toString();
}
