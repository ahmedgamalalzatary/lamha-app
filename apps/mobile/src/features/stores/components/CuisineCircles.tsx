import type { Cuisine } from '@tawsela/shared';
import { Image } from 'expo-image';
import { UtensilsCrossed } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { SideScroll } from '@/components/SideScroll';
import { mediaUrl } from '@/core/api/client';
import { fontSizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

const SIZE = 64;

/** Cuisine circles (contract §8.3, restaurants only). The chosen one has an orange ring; tap it again to clear. */
export function CuisineCircles({ cuisines, selected, onSelect }: { cuisines: Cuisine[]; selected?: number; onSelect: (id?: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {cuisines.map((c) => {
        const on = c.id === selected;
        const uri = mediaUrl(c.image);
        return (
          <PressableScale
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={c.name}
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(on ? undefined : c.id)}
            style={styles.item}
          >
            <View style={[styles.circle, on && styles.circleOn]}>
              {uri ? <Image source={{ uri }} contentFit="cover" style={styles.image} /> : <UtensilsCrossed size={24} color={colors.primaryIcon} />}
            </View>
            <AppText weight={on ? 'semibold' : 'regular'} color={on ? colors.primaryText : colors.ink} size={fontSizes.caption} numberOfLines={1}>
              {c.name}
            </AppText>
          </PressableScale>
        );
      })}
    </SideScroll>
  );
}

const useStyles = createStyles(({ colors }) => ({
  row: { gap: spacing.md, paddingHorizontal: spacing.lg },
  item: { alignItems: 'center', gap: 6, width: SIZE + 8 },
  circle: {
    width: SIZE + 8,
    height: SIZE + 8,
    borderRadius: (SIZE + 8) / 2,
    borderWidth: 3,
    borderColor: 'transparent',
    backgroundColor: colors.primary50,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  circleOn: { borderColor: colors.primaryIcon },
  image: { width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
}));
