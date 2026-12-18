import { Image } from 'expo-image';
import { useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, View } from 'react-native';
import { mediaUrl } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles } from '@/core/theme-mode';

/**
 * D18: the product sheet's photos, swiped one at a time, the first the main one; the dots say which
 * is shown. One photo shows alone, with no dots.
 */
export function PhotoPager({ photos }: { photos: string[] }) {
  const styles = useStyles();
  const t = useT();
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const uris = photos.map((p) => mediaUrl(p)).filter((u): u is string => !!u);
  if (!uris.length) return null;
  const count = uris.length;
  const onSettle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement } = e.nativeEvent;
    const w = layoutMeasurement.width || width;
    if (w > 0) setPage(Math.max(0, Math.min(count - 1, Math.round(contentOffset.x / w))));
  };
  return (
    <View style={styles.frame} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        testID="product-photos"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={count > 1}
        onMomentumScrollEnd={onSettle}
      >
        {uris.map((uri, i) => (
          <Image
            key={uri}
            source={{ uri }}
            contentFit="cover"
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('product.photo', { n: i + 1, count })}
            style={[styles.photo, { width: width || 1 }]}
          />
        ))}
      </ScrollView>
      {count > 1 ? (
        <View accessible accessibilityLabel={t('product.photoAt', { n: page + 1, count })} style={styles.dots}>
          {uris.map((uri, i) => (
            <View key={uri} style={[styles.dot, i === page ? styles.dotOn : null]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  frame: { marginHorizontal: spacing.lg, marginTop: spacing.sm, borderRadius: 18, overflow: 'hidden', aspectRatio: 16 / 10 },
  photo: { height: '100%' },
  dots: { position: 'absolute', bottom: spacing.sm, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.onColor, opacity: 0.6 },
  dotOn: { width: 18, backgroundColor: colors.primary, opacity: 1 },
}));
