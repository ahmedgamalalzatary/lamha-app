import type { Href } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { EmptyState } from '@/components/EmptyState';
import { TopBar } from '@/components/TopBar';
import { useT } from '@/core/i18n';
import { colors } from '@/core/theme';
import { signInFor } from '../finish';

/**
 * A tab that needs an account, seen by a guest (L8 #17): its title, a line on why, and "سجّل دخول",
 * which comes back here after signing in.
 */
export function GuestPrompt({ title, icon, message, back }: { title: string; icon: LucideIcon; message: string; back: Href }) {
  const t = useT();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={title} back={false} />
      <EmptyState icon={icon} title={t('guest.title')} message={message} action={{ label: t('guest.signIn'), onPress: () => signInFor(back) }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
});
