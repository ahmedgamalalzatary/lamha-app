import type { Href } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { } from 'react-native';
import { EmptyState } from '@/components/EmptyState';
import { TopBar } from '@/components/TopBar';
import { useT } from '@/core/i18n';
import { createStyles } from '@/core/theme-mode';
import { signInFor } from '../finish';

/**
 * A tab that needs an account, seen by a guest (L8 #17): its title, a line on why, and "سجّل دخول",
 * which comes back here after signing in.
 */
export function GuestPrompt({ title, icon, message, back, pushed = false }: { title: string; icon: LucideIcon; message: string; back: Href; /** A pushed screen, not a tab: it keeps its back button. */ pushed?: boolean }) {
  const styles = useStyles();
  const t = useT();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={title} back={pushed} />
      <EmptyState icon={icon} title={t('guest.title')} message={message} action={{ label: t('guest.signIn'), onPress: () => signInFor(back) }} />
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
}));
