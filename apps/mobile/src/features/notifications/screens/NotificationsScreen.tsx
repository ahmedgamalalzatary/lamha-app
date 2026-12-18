import type { AppNotification, NoticeKind } from '@tawsela/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Award, Bell, type LucideIcon, Megaphone, ReceiptText, TriangleAlert, Wallet } from 'lucide-react-native';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { type Colors, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useAgo } from '@/features/partner/components/parts';
import { notificationsApi, notificationsKey, useNotifications } from '../api/notifications';

/** lamha's tile per kind: orders on pen, offers on the soft marker, a delivery man's warnings on void. */
function look(kind: NoticeKind, colors: Colors): { icon: LucideIcon; bg: string; fg: string } {
  if (kind === 'offer' || kind === 'campaign') return { icon: Megaphone, bg: colors.markerSoft, fg: colors.ink };
  if (kind === 'skip_warning' || kind === 'skip_block' || kind === 'driver_fine' || kind === 'store_penalty') return { icon: TriangleAlert, bg: colors.danger50, fg: colors.dangerText };
  // D5: a reward to a courier or a store.
  if (kind === 'driver_reward' || kind === 'store_reward') return { icon: Award, bg: colors.success50, fg: colors.successText };
  if (kind === 'driver_settled') return { icon: Wallet, bg: colors.primary50, fg: colors.primaryIcon };
  if (kind.startsWith('order_') || kind === 'new_order') return { icon: ReceiptText, bg: colors.primary50, fg: colors.primaryIcon };
  return { icon: Bell, bg: colors.primary50, fg: colors.primaryIcon };
}

/**
 * الإشعارات (contract §8.14) in lamha's look (L5, c11): the top bar, then one white card of rows, each
 * with its kind's tile, the title, the text and how long ago; an unread one is tinted with a pen dot.
 * Empty: "مفيش إشعارات". Opening the screen marks them read [Derived].
 */
export function NotificationsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const queries = useQueryClient();
  const list = useNotifications();
  const unread = list.data?.unread ?? 0;

  useEffect(() => {
    if (unread === 0) return;
    // Shown once as unread, then read: the bell's count goes.
    const timer = setTimeout(() => {
      void notificationsApi
        .read()
        .then(() => queries.invalidateQueries({ queryKey: notificationsKey }))
        .catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [unread, queries]);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('notifications.title')} />
      {list.isPending ? (
        <View style={styles.content}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : list.isError ? (
        <View style={styles.content}>
          <AppText color={colors.dangerText}>{errorMessage(list.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void list.refetch()} />
        </View>
      ) : list.data.items.length === 0 ? (
        <View style={styles.empty}>
          <EmptyState icon={Bell} title={t('notifications.empty')} message={t('notifications.emptyMessage')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} refreshControl={<PullToRefresh refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}>
          <View style={styles.card}>
            {list.data.items.map((n, i) => (
              <Row key={n.id} item={n} first={i === 0} />
            ))}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Row({ item: n, first }: { item: AppNotification; first: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const ago = useAgo();
  const path = n.path;
  const { icon: Icon, bg, fg } = look(n.kind, colors);
  return (
    <PressableScale
      accessibilityRole={path ? 'button' : undefined}
      accessibilityLabel={`${n.read ? '' : `${t('notifications.unread')} `}${n.title}`}
      disabled={!path}
      onPress={() => path && router.push(path as never)}
      scaleTo={0.99}
      style={[styles.row, !first && styles.rule, !n.read && styles.unread]}
    >
      <View style={[styles.tile, { backgroundColor: bg }]}>
        <Icon size={20} color={fg} />
      </View>
      <View style={styles.grow}>
        <View style={styles.titleRow}>
          <AppText weight="semibold" size={15} style={styles.shrink}>
            {n.title}
          </AppText>
          {n.read ? null : <View style={styles.dot} />}
        </View>
        <AppText size={14} color={colors.ink2}>
          {n.body}
        </AppText>
        <AppText size={12} color={colors.ink3}>
          {ago(n.createdAt)}
        </AppText>
      </View>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 84, borderRadius: radius.md },
  empty: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  card: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.sheet, ...shadows.sheet },
  row: { flexDirection: 'row', gap: spacing.md, padding: 14 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  unread: { backgroundColor: colors.primary50 },
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
}));
