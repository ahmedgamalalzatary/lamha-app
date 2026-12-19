import { RefreshControl, type RefreshControlProps } from 'react-native';
import { useTheme } from '@/core/theme-mode';

/**
 * RefreshControl in the app's mode: on a dark page its spinner would be dark, and on Android its circle
 * white. The colours go in both modes: a `colors` taken away reaches Android as an empty list, and its
 * spinner closed the app on dark → light (build235, the phone's crash log, owner 2026-12-19).
 */
export function PullToRefresh(props: RefreshControlProps) {
  const { dark, colors } = useTheme();
  return <RefreshControl tintColor={colors.primaryIcon} colors={[colors.primaryIcon]} progressBackgroundColor={dark ? colors.inkFill : colors.sheet} {...props} />;
}
