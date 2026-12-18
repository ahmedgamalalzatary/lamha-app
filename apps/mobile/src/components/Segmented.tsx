import { type StyleProp, View, type ViewStyle } from 'react-native';
import { radius } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

interface Props<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  style?: StyleProp<ViewStyle>;
}

/** lamha's segmented tabs: a pale pen track; the chosen tab is a white raised chip with pen text. */
export function Segmented<T extends string>({ value, onChange, options, style }: Props<T>) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={[styles.track, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={o.value}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.tab, on && styles.on]}
          >
            <AppText weight="medium" color={on ? colors.primaryText : colors.ink2}>
              {o.label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  track: { flexDirection: 'row', padding: 4, borderRadius: radius.lg, backgroundColor: colors.segment },
  tab: { flex: 1, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: colors.segmentOn, ...shadows.sheet },
}));
