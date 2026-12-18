import type { CartSummary } from '@tawsela/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronLeft, ReceiptText, ShoppingBag, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { cartApi, cartKeys, useCarts } from '../api/cart';

/**
 * "سلاتي" (contract §8.6) in the lamha look (L3): a white card per store's cart, which opens it, with its own
 * bin; the top bar's bin asks "حذف كل السلات؟". Empty: lamha's empty bill with "اتفرج على المحلات".
 */
export function MyCartsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const query = useCarts();
  const client = useQueryClient();
  const userId = useSession((s) => s.user?.id);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState<CartSummary | null>(null);
  const carts = query.data?.carts ?? [];
  const clearAll = useSubmit(async () => {
    setConfirming(false);
    try {
      client.setQueryData(cartKeys.list(userId), await cartApi.clearAll());
      client.removeQueries({ queryKey: ['cart', userId] });
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  });
  const clearStore = useSubmit(async (storeId: number) => {
    try {
      client.setQueryData(cartKeys.list(userId), await cartApi.clearStore(storeId));
      client.removeQueries({ queryKey: cartKeys.store(userId, storeId) });
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  });
  // One delete at a time: a late answer to one must not bring back carts the other just emptied.
  const deletingAny = clearAll.busy || clearStore.busy;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar
        title={t('cart.mine')}
        back={false}
        actions={
          carts.length ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('cart.deleteAll')}
              disabled={deletingAny}
              onPress={() => setConfirming(true)}
              style={styles.trash}
            >
              <Trash2 size={16} color={colors.dangerText} />
              <AppText size={13.5} color={colors.dangerText}>{t('cart.deleteAllShort')}</AppText>
            </PressableScale>
          ) : null
        }
      />
      {carts.length ? (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
        >
          {carts.map((cart) => <CartCard key={cart.id} cart={cart} busy={deletingAny} onDelete={() => setDeleting(cart)} />)}
        </ScrollView>
      ) : query.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.cardSkeleton} />
          <Skeleton style={styles.cardSkeleton} />
        </View>
      ) : query.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(query.error)}</AppText>
          <Button label={t('common.retry')} variant="soft" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <EmptyState icon={ReceiptText} title={t('cart.empty')} message={t('cart.emptyMessage')} action={{ label: t('cart.browse'), onPress: () => router.navigate('/customer') }} />
      )}
      <ConfirmDialog
        visible={confirming}
        title={t('cart.deleteAllTitle')}
        message={t('cart.deleteAllMessage')}
        confirmLabel={t('cart.delete')}
        onConfirm={() => void clearAll.run()}
        onCancel={() => setConfirming(false)}
      />
      <ConfirmDialog
        visible={deleting !== null}
        title={deleting ? t('cart.deleteStoreTitle', { store: deleting.store.name }) : ''}
        message={t('cart.deleteStoreMessage')}
        confirmLabel={t('cart.delete')}
        onConfirm={() => {
          // Not `deleting!.store`: the React Compiler reads such a property while rendering, where it is null.
          if (!deleting) return;
          const storeId = deleting.store.id;
          setDeleting(null);
          void clearStore.run(storeId);
        }}
        onCancel={() => setDeleting(null)}
      />
    </SafeAreaView>
  );
}

function CartCard({ cart, busy, onDelete }: { cart: CartSummary; busy: boolean; onDelete: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${cart.store.name}, ${t('cart.items', { count: cart.items })}`}
      onPress={() => router.push(`/cart/${cart.store.id}`)}
      scaleTo={0.98}
      style={styles.card}
    >
      <StoreLogo name={cart.store.name} logo={cart.store.logo} size={52} />
      <View style={styles.grow}>
        <AppText weight="semibold" size={16} numberOfLines={1}>{cart.store.name}</AppText>
        <View style={styles.items}>
          <ShoppingBag size={14} color={colors.ink3} />
          <AppText size={13} color={colors.ink3}>{t('cart.items', { count: cart.items })}</AppText>
        </View>
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t('cart.deleteStore', { store: cart.store.name })}
        disabled={busy}
        onPress={onDelete}
        hitSlop={8}
        scaleTo={0.9}
        style={styles.remove}
      >
        <Trash2 size={18} color={colors.dangerText} />
      </PressableScale>
      <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  trash: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, height: 36, paddingHorizontal: spacing.md, borderRadius: radius.md },
  list: { padding: spacing.lg, gap: spacing.md },
  center: { flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg },
  cardSkeleton: { height: 84, borderRadius: 18 },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: 18, backgroundColor: colors.sheet, ...shadows.sheet },
  items: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  remove: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.danger50, alignItems: 'center', justifyContent: 'center' },
}));
