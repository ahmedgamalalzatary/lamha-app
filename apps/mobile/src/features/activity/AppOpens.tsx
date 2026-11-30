import { cairoDay } from '@tawsela/shared';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api } from '@/core/api/client';
import { useSession } from '@/core/auth/session';

/** "account:day" already told, so coming back to the front again the same day sends nothing. */
let told: string | null = null;

/** For the tests: start as a fresh launch. */
export const forgetAppOpens = () => {
  told = null;
};

function tell(userId: number) {
  const key = `${userId}:${cairoDay(new Date())}`;
  if (told === key) return;
  told = key;
  // Only the reports read it: a failure is forgotten and the next opening tries again.
  void api<void>('/me/app-open', { method: 'POST' }).catch(() => {
    if (told === key) told = null;
  });
}

/**
 * D1: tells the API the customer opened the app today (Cairo), on launch and on coming back to the
 * front; once a day per account. The customer reports (D11, D14) count these days.
 */
export function AppOpens() {
  const customer = useSession((s) => (s.user?.role === 'customer' ? s.user.id : undefined));
  useEffect(() => {
    if (customer === undefined) return;
    tell(customer);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') tell(customer);
    });
    return () => sub.remove();
  }, [customer]);
  return null;
}
