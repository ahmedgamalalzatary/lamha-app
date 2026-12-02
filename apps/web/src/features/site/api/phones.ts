import type { SupportPhone } from '@tawsela/shared';

/** NEXT_PUBLIC_API_URL from the root .env, as the dashboard's client. */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

/**
 * تواصل معنا: the numbers the admin keeps (الإعدادات › أرقام التواصل), read on the server at each
 * visit (GET /v1/support/phones is open to anyone), so the page never needs the browser to call the API.
 */
export async function supportPhones(): Promise<SupportPhone[]> {
  const res = await fetch(`${API_URL}/support/phones`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`support phones: ${res.status}`);
  return (await res.json()) as SupportPhone[];
}
