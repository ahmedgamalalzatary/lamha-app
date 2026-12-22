import { useQueryClient } from '@tanstack/react-query';
import { type ChatMessage, type Locale, ORDER_CHAT_QUICK, type OrderChatMessage, type OrderChatQuick, type OrderChatSender, quickText } from '@tawsela/shared';
import { useLocalSearchParams } from 'expo-router';
import { Lock, MessageCircle } from 'lucide-react-native';
import { useEffect } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { Composer, MessageList } from '@/features/chat/components/ChatParts';
import { ORDER_CHAT_KEY, orderChatApi, useOrderChat, useSendOrderChat } from '../api/order-chat';

/** The driver's ready messages; the customer writes his own (each side reads them in its language). */
const DRIVER_QUICK: readonly OrderChatQuick[] = ORDER_CHAT_QUICK;

/**
 * The thread drawn like the support chat: the viewer's messages on the start side, the other side's on
 * the end side; a ready message reads in the viewer's language.
 */
const asBubble = (m: OrderChatMessage, side: OrderChatSender, locale: Locale): ChatMessage => ({
  id: m.id,
  from: m.from === side ? 'customer' : 'admin',
  auto: false,
  text: [m.quick ? quickText(m.quick, locale) : '', m.text].filter(Boolean).join('\n'),
  photos: m.photos,
  order: null,
  createdAt: m.createdAt,
});

/**
 * محادثة المندوب والعميل (B3, owner 2026-12-20): the customer and the order's driver write to each other,
 * words, up to 3 photos, and the driver's ready messages, from his accept until the order ends; then
 * read-only. Opening it marks the other side's messages read. Both sides use this screen.
 */
export function OrderChatScreen({ side }: { side: OrderChatSender }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const client = useQueryClient();
  const orderId = Number(useLocalSearchParams<{ id: string }>().id);
  const chat = useOrderChat(side, orderId);
  const send = useSendOrderChat(side, orderId);
  const first = chat.data?.pages[0];
  const messages = (chat.data?.pages.flatMap((p) => p.messages) ?? []).map((m) => asBubble(m, side, locale));
  const quick = side === 'driver' ? DRIVER_QUICK : [];
  const labels = quick.map((q) => quickText(q, locale));

  // Seen: the other side's messages are read once the page shows them (and again as new ones arrive live).
  const unread = first?.unread ?? 0;
  useEffect(() => {
    if (unread > 0) void orderChatApi.read(side, orderId).then(() => client.invalidateQueries({ queryKey: [...ORDER_CHAT_KEY, orderId] }), () => undefined);
  }, [unread, side, orderId, client]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t(side === 'driver' ? 'orderChat.titleDriver' : 'orderChat.titleCustomer')} subtitle={t('orderChat.subtitle', { code: String(100000 + orderId) })} />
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
            footer={first?.open === false ? <ClosedNote /> : null}
            empty={
              <View style={styles.center}>
                <EmptyState
                  icon={MessageCircle}
                  title={t(first?.open === false ? 'orderChat.closedEmpty' : 'orderChat.emptyTitle')}
                  message={first?.open === false ? undefined : t(side === 'driver' ? 'orderChat.emptyDriver' : 'orderChat.emptyCustomer')}
                />
              </View>
            }
          />
        )}
        {first?.open ? (
          <Composer
            quick={labels}
            photos
            sending={send.isPending}
            onSend={({ text, photos }) => {
              // A ready message goes as its key, so the other side reads it in its own language.
              const ready = photos.length === 0 ? quick[labels.indexOf(text)] : undefined;
              return send.mutateAsync(ready ? { text: '', photos: [], quick: ready } : { text, photos }, { onError: (e) => toast.show(errorMessage(e), 'error') });
            }}
          />
        ) : null}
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
        {t('orderChat.closed')}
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
