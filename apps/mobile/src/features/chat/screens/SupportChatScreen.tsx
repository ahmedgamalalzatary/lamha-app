import { useQueryClient } from '@tanstack/react-query';
import { DRIVER_SUPPORT_QUICK, STORE_SUPPORT_QUICK, SUPPORT_QUICK } from '@tawsela/shared';
import { useLocalSearchParams } from 'expo-router';
import { Lock, MessageCircle } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { CHAT_KEY, chatApi, useMyChat, useSendChat } from '../api/chat';
import { Composer, MessageList } from '../components/ChatParts';

/**
 * كلّم الدعم (L12 #15, lamha's chat sheet as a page): the customer's one thread with the Wassal team,
 * live. The ready messages, photos (up to 3) and, from an order's page, that order attached to the next
 * message. A store has the same chat, from an order card, with its own ready messages; so does a driver (B1), from his help center (a topic's words ready in the box) or his order. Opening it marks the team's answers read. A closed thread says so; writing opens it again.
 */
export function SupportChatScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const client = useQueryClient();
  const role = useSession((s) => s.user?.role);
  const params = useLocalSearchParams<{ orderId?: string; code?: string; text?: string }>();
  const fromOrder = params.orderId && params.code ? { id: Number(params.orderId), code: params.code } : null;
  const [attached, setAttached] = useState(fromOrder);
  const chat = useMyChat();
  const send = useSendChat();
  const first = chat.data?.pages[0];
  const messages = chat.data?.pages.flatMap((p) => p.messages) ?? [];

  // Seen: the team's answers are read once the page shows them (and again when a new one arrives live).
  const unread = first?.unread ?? 0;
  useEffect(() => {
    if (unread > 0) void chatApi.read().then(() => client.invalidateQueries({ queryKey: CHAT_KEY }), () => undefined);
  }, [unread, client]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t('chat.title')} subtitle={t('chat.subtitle')} />
      <KeyboardAvoidingView style={styles.grow} behavior="padding">
        {chat.isPending ? (
          <View style={styles.loading}>
            <Skeleton style={styles.skeletonEnd} />
            <Skeleton style={styles.skeletonStart} />
          </View>
        ) : chat.isError ? (
          <View style={styles.center}>
            <AppText color={colors.dangerText}>{errorMessage(chat.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void chat.refetch()} />
          </View>
        ) : (
          <MessageList
            messages={messages}
            me="customer"
            onOlder={() => chat.hasNextPage && !chat.isFetchingNextPage && void chat.fetchNextPage()}
            loadingOlder={chat.isFetchingNextPage}
            footer={first?.status === 'closed' ? <ClosedNote /> : null}
            empty={
              <View style={styles.center}>
                <EmptyState icon={MessageCircle} title={t('chat.emptyTitle')} message={t('chat.emptyBody')} />
              </View>
            }
          />
        )}
        <Composer
          quick={(role === 'partner' ? STORE_SUPPORT_QUICK : role === 'driver' ? DRIVER_SUPPORT_QUICK : SUPPORT_QUICK)[locale]}
          photos
          initialText={params.text}
          sending={send.isPending}
          attached={attached ? { code: attached.code, onRemove: () => setAttached(null) } : null}
          onSend={({ text, photos }) =>
            send.mutateAsync(
              { text, photos, orderId: attached?.id },
              {
                onSuccess: () => setAttached(null),
                onError: (e) => toast.show(errorMessage(e), 'error'),
              },
            )
          }
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ClosedNote() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.closed}>
      <Lock size={14} color={colors.ink2} />
      <AppText size={13} color={colors.ink2} style={styles.shrink}>
        {t('chat.closed')}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  loading: { flex: 1, padding: spacing.lg, gap: spacing.md, justifyContent: 'flex-end' },
  skeletonEnd: { height: 56, width: '70%', alignSelf: 'flex-end', borderRadius: radius.lg },
  skeletonStart: { height: 44, width: '55%', alignSelf: 'flex-start', borderRadius: radius.lg },
  closed: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.sheet,
  },
}));
