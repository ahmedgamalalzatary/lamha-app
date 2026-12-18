import type { ReactNode } from 'react';
import { View } from 'react-native';
import { createStyles } from '@/core/theme-mode';

/** lamha's highlighter: a lime stroke across the lower half of a total or a key word. */
export function Marked({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.wrap}>
      <View style={styles.stroke} pointerEvents="none" />
      {children}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  wrap: { alignSelf: 'flex-start' },
  stroke: { position: 'absolute', start: -4, end: -4, top: '52%', bottom: '8%', backgroundColor: colors.markerStroke },
}));
