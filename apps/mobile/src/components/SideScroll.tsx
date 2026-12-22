import { type ComponentRef, forwardRef, useImperativeHandle, useRef } from 'react';
import { type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, Platform, ScrollView, type ScrollViewProps } from 'react-native';
import { isRTL, useLocale } from '@/core/i18n';

export interface SideScrollHandle {
  /** Scrolls to this distance from the row's start (the right edge in Arabic). */
  scrollFromStart(x: number, animated?: boolean): void;
  /**
   * Brings a child into the middle of the row, given its own onLayout box (x counts from the left, as
   * layouts do). Before the row is measured it is kept and done once it is, instead of the start.
   */
  reveal(x: number, width: number, animated?: boolean): void;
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
  // The child to keep in view (reveal), until the user drags the row.
  const wanted = useRef<{ x: number; width: number } | null>(null);
  const showWanted = (animated: boolean) => {
    const { content, view } = size.current;
    if (!wanted.current || !content || !view) return false;
    const { x, width } = wanted.current;
    scroll.current?.scrollTo({ x: Math.min(Math.max(0, x + width / 2 - view / 2), Math.max(0, content - view)), animated });
    return true;
  };
  const settle = () => {
    if (!showWanted(false)) toStart();
  };

  useImperativeHandle(ref, () => ({
    scrollFromStart: (x, animated = true) => scroll.current?.scrollTo({ x: physical(x), animated }),
    reveal: (x, width, animated = true) => {
      wanted.current = { x, width };
      showWanted(animated);
    },
  }));

  return (
    <ScrollView
      {...rest}
      ref={scroll}
      horizontal
      onLayout={(e: LayoutChangeEvent) => {
        size.current.view = e.nativeEvent.layout.width;
        settle();
        onLayout?.(e);
      }}
      onContentSizeChange={(w, h) => {
        size.current.content = w;
        settle();
        onContentSizeChange?.(w, h);
      }}
      onScrollBeginDrag={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
        dragged.current = true;
        wanted.current = null;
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
