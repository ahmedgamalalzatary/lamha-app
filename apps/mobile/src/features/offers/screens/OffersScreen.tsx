import { OFFER_KINDS, type OfferKind, SEARCH_SCOPES, type SearchScope } from '@tawsela/shared';
import { useLocalSearchParams } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Segmented } from '@/components/Segmented';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { StoreRow, StoreRowSkeleton } from '@/features/stores/components/StoreRow';
import { useOfferStores } from '../api/offers';

const SCOPE_LABEL = { all: 'search.all', restaurants: 'search.restaurants', others: 'search.others' } as const;

/**
 * The offers screen (contract §8.10) in lamha's look (L6, c08): "العروض والكوبونات" in the top bar,
 * Tawsilty's kinds خصومات · كوبونات · عروض التوصيل as lamha's tabs, the tab's title and line, the
 * scopes الكل · مطاعم · متاجر أخرى, then lamha's store rows with their offer badges.
 */
export function OffersScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<OfferKind>(OFFER_KINDS.includes(params.kind as OfferKind) ? (params.kind as OfferKind) : 'discounts');
  const [scope, setScope] = useState<SearchScope>('all');
  const stores = useOfferStores(kind, scope);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t('offers.section')} />
      <View style={styles.head}>
        <Segmented value={kind} onChange={setKind} options={OFFER_KINDS.map((k) => ({ value: k, label: t(`offers.tab.${k}`) }))} />
        <View style={styles.titles}>
          <AppText accessibilityRole="header" weight="semibold" size={17}>
            {t(`offers.title.${kind}`)}
          </AppText>
          <AppText size={13} color={colors.ink3}>
            {t(`offers.subtitle.${kind}`)}
          </AppText>
        </View>
        <Segmented value={scope} onChange={setScope} options={SEARCH_SCOPES.map((s) => ({ value: s, label: t(SCOPE_LABEL[s]) }))} />
      </View>

      {stores.isError ? (
        <View style={styles.errorBox}>
          <AppText color={colors.dangerText}>{errorMessage(stores.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void stores.refetch()} />
        </View>
      ) : !stores.data ? (
        <View>
          {[0, 1, 2].map((i) => (
            <StoreRowSkeleton key={i} />
          ))}
        </View>
      ) : (
        <FlatList
          data={stores.data}
          keyExtractor={(s) => String(s.id)}
          renderItem={({ item }) => <StoreRow store={item} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<EmptyState icon={SearchX} title={t('stores.emptyTitle')} message={t('stores.emptyText')} />}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  head: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.md },
  titles: { gap: 2 },
  list: { gap: spacing.md, paddingBottom: spacing.xl },
  errorBox: { padding: spacing.lg, gap: spacing.md },
}));
