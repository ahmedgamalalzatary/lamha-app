import type { Category } from '@tawsela/shared';
import { Menu } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { SideScroll } from '@/components/SideScroll';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

export const TABS_HEIGHT = 48;

/** The restaurant layout's category tabs (contract §8.4) with ☰, which lists every category. */
export function CategoryTabs({
  categories,
  active,
  onSelect,
  onAll,
}: {
  categories: Pick<Category, 'id' | 'name'>[];
  active: number | undefined;
  onSelect: (id: number) => void;
  onAll: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.row}>
      <PressableScale accessibilityRole="button" accessibilityLabel={t('store.allCategories')} onPress={onAll} hitSlop={8} scaleTo={0.9} style={styles.all}>
        <Menu size={22} color={colors.ink2} />
      </PressableScale>
      <View style={styles.divider} />
      <SideScroll showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={styles.tabs}>
        {categories.map((c) => {
          const on = c.id === active;
          return (
            <PressableScale
              key={c.id}
              accessibilityRole="tab"
              accessibilityLabel={c.name}
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(c.id)}
              scaleTo={0.97}
              style={[styles.tab, on ? styles.tabOn : null]}
            >
              <AppText weight={on ? 'bold' : 'regular'} size={14.5} color={on ? colors.ink : colors.ink2}>
                {c.name}
              </AppText>
            </PressableScale>
          );
        })}
      </SideScroll>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  row: {
    height: TABS_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.sheet,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  all: { paddingHorizontal: spacing.lg },
  divider: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: colors.line },
  tabs: { paddingHorizontal: spacing.sm },
  tab: { height: TABS_HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  // Black text and bar for the active tab (owner's reference, image 49, 2026-12-20).
  tabOn: { borderBottomColor: colors.ink },
}));
