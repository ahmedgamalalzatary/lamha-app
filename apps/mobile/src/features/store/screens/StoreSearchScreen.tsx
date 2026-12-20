import { SEARCH_MAX_LENGTH } from '@tawsela/shared';
import { useLocalSearchParams } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/BackButton';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { errorMessage } from '@/core/api/error-message';
import { useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useStorePage } from '../api/store';
import { CartBar } from '../components/CartBar';
import { ProductGridList } from '../components/ProductItems';
import { ProductSheet } from '../components/ProductSheet';
import { useProductTaps } from '../hooks/useProductTaps';

/**
 * Tawsilty's store search (contract §8.4, store-search-*): "البحث" in orange, a white box with
 * "ابحث عن كل ما تريد عند <store>", and the matching products two to a row as you type. Nothing
 * typed, or nothing matching, leaves the page blank. The bar shows once something is in the cart [Open].
 */
export function StoreSearchScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const textAlign = useTextStart();
  const t = useT();
  const storeId = Number(useLocalSearchParams<{ id: string }>().id);
  const page = useStorePage(storeId);
  const { cart, actions, sheet, setSheet } = useProductTaps(storeId);
  const [q, setQ] = useState('');
  const store = page.data;
  const menu = useMemo(() => store?.categories.flatMap((c) => c.products) ?? [], [store]);
  const sections = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [{ key: 'found', products: needle ? menu.filter((p) => p.name.toLowerCase().includes(needle)) : [] }];
  }, [menu, q]);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.bar}>
        <BackButton />
        <AppText accessibilityRole="header" weight="bold" size={22} color={colors.primaryText} style={styles.title}>
          {t('store.searchTitle')}
        </AppText>
        <View style={styles.side} />
      </View>

      <ProductGridList
        sections={sections}
        actions={actions}
        columns={2}
        contentContainerStyle={styles.content}
        empty={
          page.isError ? (
            <View style={styles.error}>
              <AppText color={colors.dangerText}>{errorMessage(page.error)}</AppText>
              <Button label={t('common.retry')} variant="soft" onPress={() => void page.refetch()} />
            </View>
          ) : undefined
        }
        header={
          <View style={styles.search}>
            <Search size={24} color={colors.ink} />
            <TextInput
              value={q}
              onChangeText={setQ}
              accessibilityLabel={t('store.search')}
              placeholder={store ? t('store.searchIn', { name: store.name }) : ''}
              maxLength={SEARCH_MAX_LENGTH}
              placeholderTextColor={colors.ink}
              returnKeyType="search"
              autoFocus
              style={[styles.input, { textAlign }]}
            />
          </View>
        }
      />

      {store ? (
        <>
          <CartBar store={store} count={cart.count} total={cart.total} minimumOrder={cart.count ? store.minimumOrder : 0} />
          <ProductSheet product={sheet} menu={menu} countOf={cart.countOf} onAdd={cart.add} onOpen={setSheet} onClose={() => setSheet(null)} />
        </>
      ) : null}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  side: { width: 26 },
  title: { flex: 1, textAlign: 'center' },
  content: { paddingBottom: 140 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    margin: spacing.lg,
    marginBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    minHeight: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.sheet,
    ...shadows.searchBox,
  },
  input: { flex: 1, fontFamily: fonts.medium, fontSize: fontSizes.listTitle, color: colors.ink },
  error: { padding: spacing.xl, gap: spacing.md, alignItems: 'center' },
}));
