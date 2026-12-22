import type { Category } from '@tawsela/shared';
import { Menu } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { SideScroll, type SideScrollHandle } from '@/components/SideScroll';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

export const TABS_HEIGHT = 48;
const BAR = 3;
const SLIDE = { duration: 260 };

/**
 * The restaurant layout's category tabs (contract §8.4) with ☰, which lists every category. The tab of
 * the category in view stays in the middle of the row, and its bar slides to it (owner 2026-12-22).
 */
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
  const row = useRef<SideScrollHandle>(null);
  // Each tab's box in the row, as its onLayout gives it.
  const boxes = useRef(new Map<number, { x: number; width: number }>());
  const barX = useSharedValue(0);
  const barWidth = useSharedValue(0);
  const placed = useRef(false);

  // The bar under the active tab and that tab in view: slides once it has been drawn, jumps the first time.
  const place = (animated: boolean) => {
    const box = active === undefined ? undefined : boxes.current.get(active);
    if (!box) return;
    const slide = animated && placed.current;
    barX.value = slide ? withTiming(box.x, SLIDE) : box.x;
    barWidth.value = slide ? withTiming(box.width, SLIDE) : box.width;
    placed.current = true;
    row.current?.reveal(box.x, box.width, slide);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new active tab moves the bar.
  useEffect(() => place(true), [active]);

  const bar = useAnimatedStyle(() => ({ width: barWidth.value, transform: [{ translateX: barX.value }] }));

  return (
    <View style={styles.row}>
      <PressableScale accessibilityRole="button" accessibilityLabel={t('store.allCategories')} onPress={onAll} hitSlop={8} scaleTo={0.9} style={styles.all}>
        <Menu size={22} color={colors.ink2} />
      </PressableScale>
      <View style={styles.divider} />
      <SideScroll ref={row} showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={styles.tabs}>
        {categories.map((c) => {
          const on = c.id === active;
          return (
            <PressableScale
              key={c.id}
              accessibilityRole="tab"
              accessibilityLabel={c.name}
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(c.id)}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                boxes.current.set(c.id, { x, width });
                // The row is drawn (or a name changed size): put the bar under the active tab.
                if (on) place(false);
              }}
              scaleTo={0.97}
              style={styles.tab}
            >
              <AppText weight={on ? 'bold' : 'regular'} size={14.5} color={on ? colors.ink : colors.ink2}>
                {c.name}
              </AppText>
            </PressableScale>
          );
        })}
        {/* Black bar for the active tab (owner's reference, image 49, 2026-12-20). */}
        <Animated.View pointerEvents="none" style={[styles.bar, bar]} />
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
  tab: { height: TABS_HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.md },
  bar: { position: 'absolute', left: 0, bottom: 0, height: BAR, borderRadius: BAR, backgroundColor: colors.ink },
}));
