import { RefreshControl, type RefreshControlProps } from 'react-native';
import { useTheme } from '@/core/theme-mode';

/** RefreshControl in the app's mode: on a dark page its spinner would be dark, and on Android its circle white. */
export function PullToRefresh(props: RefreshControlProps) {
  const { dark, colors } = useTheme();
  return <RefreshControl {...(dark ? { tintColor: colors.primaryIcon, colors: [colors.primaryIcon], progressBackgroundColor: colors.inkFill } : null)} {...props} />;
}
