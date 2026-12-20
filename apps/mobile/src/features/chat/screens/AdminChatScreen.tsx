import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useEffect } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { chatApi, INBOX_KEY, useAdminThread, useChatStatus, useReply } from '../api/chat';
import { Composer, MessageList } from '../components/ChatParts';

/**
 * One customer's thread in the admin app (L12 #15): the messages live, the answer box (words and up to 3
 * photos, like the dashboard: owner, 2026-12-20), and
 * "اقفل المحادثة" / "افتح تاني" in the top bar. Opening it marks the customer's messages read.
 */
export function AdminChatScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const client = useQueryClient();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const thread = useAdminThread(id);
  const reply = useReply(id);
  const status = useChatStatus(id);
  const chat = thread.data?.pages[0]?.chat;
  const messages = thread.data?.pages.flatMap((p) => p.messages) ?? [];

  const unread = chat?.unread ?? 0;
  useEffect(() => {
    if (unread > 0) void chatApi.adminRead(id).then(() => client.invalidateQueries({ queryKey: INBOX_KEY }), () => undefined);
  }, [unread, id, client]);

  const closed = chat?.status === 'closed';
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar
        title={chat?.customer.store ? t('inbox.store', { store: chat.customer.store }) : chat?.customer.name}
        subtitle={chat?.customer.store ? `${chat.customer.name} · ${chat.customer.phone}` : chat?.customer.phone}
        actions={
          chat ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t(closed ? 'inbox.reopen' : 'inbox.close')}
              disabled={status.isPending}
              onPress={() => status.mutate(closed ? 'open' : 'closed', { onError: (e) => toast.show(errorMessage(e), 'error') })}
              style={styles.action}
            >
              <AppText size={14} weight="semibold" color={colors.primaryTextStrong}>
                {t(closed ? 'inbox.reopen' : 'inbox.close')}
              </AppText>
            </PressableScale>
          ) : null
        }
      />
      <KeyboardAvoidingView style={styles.grow} behavior="padding">
        {thread.isPending ? (
          <View style={styles.loading}>
            <Skeleton style={styles.skeleton} />
          </View>
        ) : thread.isError ? (
          <View style={styles.center}>
            <AppText color={colors.dangerText}>{errorMessage(thread.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void thread.refetch()} />
          </View>
        ) : (
          <MessageList
            messages={messages}
            me="admin"
            onOlder={() => thread.hasNextPage && !thread.isFetchingNextPage && void thread.fetchNextPage()}
            loadingOlder={thread.isFetchingNextPage}
            footer={
              closed ? (
                <View style={styles.closed}>
                  <Lock size={14} color={colors.ink2} />
                  <AppText size={13} color={colors.ink2}>
                    {t('inbox.closedNote')}
                  </AppText>
                </View>
              ) : null
            }
          />
        )}
        <Composer photos sending={reply.isPending} onSend={(answer) => reply.mutateAsync(answer, { onError: (e) => toast.show(errorMessage(e), 'error') })} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  loading: { flex: 1, padding: spacing.lg, justifyContent: 'flex-end' },
  skeleton: { height: 56, width: '70%', borderRadius: radius.lg },
  action: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.primary50 },
  closed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.sheet,
  },
}));
