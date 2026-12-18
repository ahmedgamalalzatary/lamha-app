import { router } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useFavorites } from '@/features/store/api/store';
import { StoreRow, StoreRowSkeleton } from '@/features/stores/components/StoreRow';

/**
 * المفضلة (contract §8.14) in lamha's look (L5, c14): the top bar, then the stores saved with the heart
 * as lamha's store rows. Empty: "مفيش محلات في المفضلة" with "اتفرج على المحلات".
 */
export function FavoritesScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const favorites = useFavorites();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('favorites.title')} />
      <FlatList
        data={favorites.data ?? []}
        keyExtractor={(s) => String(s.id)}
        renderItem={({ item }) => <StoreRow store={item} />}
        contentContainerStyle={styles.list}
        refreshControl={<PullToRefresh refreshing={favorites.isRefetching} onRefresh={() => void favorites.refetch()} tintColor={colors.primaryIcon} />}
        ListEmptyComponent={
          favorites.isPending ? (
            <View>
              {[0, 1, 2].map((i) => (
                <StoreRowSkeleton key={i} />
              ))}
            </View>
          ) : favorites.isError ? (
            <View style={styles.errorBox}>
              <AppText color={colors.dangerText}>{errorMessage(favorites.error)}</AppText>
              <Button label={t('common.retry')} variant="secondary" onPress={() => void favorites.refetch()} />
            </View>
          ) : (
            <View style={styles.empty}>
              <EmptyState
                icon={Heart}
                title={t('favorites.emptyTitle')}
                message={t('favorites.emptyText')}
                action={{ label: t('cart.browse'), onPress: () => router.navigate('/customer') }}
              />
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  list: { flexGrow: 1, gap: spacing.md, paddingBottom: spacing.xl },
  errorBox: { padding: spacing.lg, gap: spacing.md },
  empty: { flex: 1, justifyContent: 'center', padding: spacing.xl },
}));
