import { type Href, Redirect } from 'expo-router';
import { useSession } from '@/core/auth/session';
import { useOnboarding, useOnboardingReady } from '@/core/onboarding';

/**
 * The first screen (contract §8.1): a signed-in account goes to its own tabs (§2). Signed out, the
 * intro slides the first time; after them a guest browses the customer's home (L8 #17).
 */
export default function Index() {
  const { status, user } = useSession();
  const ready = useOnboardingReady();
  const introSeen = useOnboarding((s) => s.introSeen);
  if (status === 'loading' || status === 'offline' || !ready) return null;
  return <Redirect href={(user ? `/${user.role}` : introSeen ? '/customer' : '/welcome') as Href} />;
}
