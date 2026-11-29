import { type ComponentRef, forwardRef, useImperativeHandle, useRef } from 'react';
import { type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, Platform, ScrollView, type ScrollViewProps } from 'react-native';
import { isRTL, useLocale } from '@/core/i18n';

export interface SideScrollHandle {
  /** Scrolls to this distance from the row's start (the right edge in Arabic). */
  scrollFromStart(x: number, animated?: boolean): void;
}

interface Props extends Omit<ScrollViewProps, 'horizontal'> {
  /** The scroll position as a distance from the row's start, when a fling or drag settles. */
  onSettle?: (fromStart: number) => void;
}

/**
 * A row that scrolls sideways and opens on its first item in both languages.
 *
 * The phone's own layout stays left-to-right (app.config.ts) and the root's `direction` style lays
 * Arabic out right to left, so a sideways row's first item sits at the far right of its content while
 * the scroll position still counts from the left: a bare ScrollView opened on the last items (phone
 * check, 2026-11-29). This one starts at the right end in Arabic, and keeps doing so as the row fills
 * in, until the user drags it. Positions it reports and takes count from the start. The web needs
 * none of this: the page's `dir` makes the browser start a row on the right.
 */
export const SideScroll = forwardRef<SideScrollHandle, Props>(function SideScroll(
  { onSettle, onLayout, onContentSizeChange, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd, ...rest },
  ref,
) {
  const flip = isRTL(useLocale()) && Platform.OS !== 'web';
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const size = useRef({ content: 0, view: 0 });
  const dragged = useRef(false);
  const physical = (x: number) => (flip ? Math.max(0, size.current.content - size.current.view - x) : x);

  const toStart = () => {
    if (!flip || dragged.current || !size.current.content || !size.current.view) return;
    scroll.current?.scrollTo({ x: physical(0), animated: false });
  };

  useImperativeHandle(ref, () => ({
    scrollFromStart: (x, animated = true) => scroll.current?.scrollTo({ x: physical(x), animated }),
  }));

  return (
    <ScrollView
      {...rest}
      ref={scroll}
      horizontal
      onLayout={(e: LayoutChangeEvent) => {
        size.current.view = e.nativeEvent.layout.width;
        toStart();
        onLayout?.(e);
      }}
      onContentSizeChange={(w, h) => {
        size.current.content = w;
        toStart();
        onContentSizeChange?.(w, h);
      }}
      onScrollBeginDrag={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
        dragged.current = true;
        onScrollBeginDrag?.(e);
      }}
      // A slow drag stops where the finger lifts, with no fling after it; a fling reports again when it stops.
      onScrollEndDrag={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
        onSettle?.(physical(e.nativeEvent.contentOffset.x));
        onScrollEndDrag?.(e);
      }}
      onMomentumScrollEnd={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
        onSettle?.(physical(e.nativeEvent.contentOffset.x));
        onMomentumScrollEnd?.(e);
      }}
    />
  );
});
