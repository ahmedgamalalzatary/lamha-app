import type { AdminChat, ChatStatus } from '@tawsela/shared';
import { router } from 'expo-router';
import { MessagesSquare } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Segmented } from '@/components/Segmented';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { cairoTime } from '@/features/driver/components/parts';
import { useInbox } from '../api/chat';

/**
 * The admin app's الدعم (L12 #15): the customers' threads, open or closed, the latest first, each with
 * its last message and the customer's unread count; live through the admins' socket (useAdminLive).
 * Built from lamha's parts, like الحسابات (L11).
 */
export function AdminInboxScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const [status, setStatus] = useState<ChatStatus>('open');
  const inbox = useInbox(status);
  const rows = inbox.data?.pages.flat() ?? [];
  const waiting = rows.filter((c) => c.unread > 0).length;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('inbox.title')} subtitle={inbox.data && status === 'open' ? t('inbox.waiting', { count: waiting }) : undefined} back={false} />
      <View style={styles.head}>
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'open', label: t('inbox.open') },
            { value: 'closed', label: t('inbox.closed') },
          ]}
        />
      </View>
      {inbox.isPending ? (
        <View style={styles.list}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : inbox.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(inbox.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void inbox.refetch()} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(c) => String(c.id)}
          contentContainerStyle={[styles.list, rows.length === 0 && styles.grow]}
          onEndReached={() => inbox.hasNextPage && !inbox.isFetching && void inbox.fetchNextPage()}
          onEndReachedThreshold={0.4}
          refreshControl={<PullToRefresh refreshing={inbox.isRefetching} onRefresh={() => void inbox.refetch()} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <EmptyState icon={MessagesSquare} title={t(status === 'open' ? 'inbox.emptyOpen' : 'inbox.emptyClosed')} />
            </View>
          }
          renderItem={({ item }) => <ChatRow chat={item} />}
        />
      )}
    </SafeAreaView>
  );
}

function ChatRow({ chat }: { chat: AdminChat }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const last = chat.last.text || (chat.last.photos ? t('inbox.photo') : '');
  const preview = chat.last.from === 'admin' ? t('inbox.you', { text: last }) : last;
  // A store writes as its partner; the team knows it by the store's name. B1: a driver is marked.
  const name = chat.customer.store
    ? t('inbox.store', { store: chat.customer.store })
    : chat.party === 'driver'
      ? t('inbox.driver', { name: chat.customer.name })
      : chat.customer.name;
  return (
    <PressableScale
      testID={`chat-${name}`}
      accessibilityRole="button"
      accessibilityLabel={chat.unread ? `${name}${t('common.comma')}${t('help.unread', { count: chat.unread })}` : name}
      onPress={() => router.push({ pathname: '/admin-chat/[id]', params: { id: String(chat.id) } })}
      scaleTo={0.98}
      style={styles.card}
    >
      <StoreLogo name={chat.customer.store ?? chat.customer.name} logo={null} size={48} />
      <View style={styles.text}>
        <View style={styles.row}>
          <AppText weight={chat.unread ? 'bold' : 'semibold'} size={16} numberOfLines={1} style={styles.shrink}>
            {name}
          </AppText>
          <AppText size={12} color={colors.ink3} style={styles.time}>
            {cairoTime(chat.last.at)}
          </AppText>
        </View>
        <View style={styles.row}>
          <AppText size={14} color={chat.unread ? colors.ink : colors.ink2} numberOfLines={1} style={styles.shrink}>
            {preview}
          </AppText>
          {chat.unread ? (
            <View style={styles.badge}>
              <AppText size={12} weight="bold" color={colors.onColor}>
                {chat.unread}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  head: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  grow: { flexGrow: 1 },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  skeleton: { height: 76, borderRadius: radius.lg + 4 },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg + 4, backgroundColor: colors.sheet, ...shadows.sheet },
  text: { flex: 1, minWidth: 0, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flex: 1 },
  time: { flexShrink: 0 },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
}));
