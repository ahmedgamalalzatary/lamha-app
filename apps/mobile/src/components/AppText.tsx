import { StyleSheet, Text, type TextProps } from 'react-native';
import { fonts, fontSizes } from '@/core/theme';
import { useTheme } from '@/core/theme-mode';

type Weight = keyof typeof fonts;

interface Props extends TextProps {
  weight?: Weight;
  size?: number;
  color?: string;
}

/** Text in Noto Sans Arabic. Every screen uses this instead of a bare <Text>. */
export function AppText({ weight = 'regular', size = fontSizes.body, color, style, ...rest }: Props) {
  const { colors } = useTheme();
  return <Text {...rest} style={[styles.base, { fontFamily: fonts[weight], fontSize: size, color: color ?? colors.ink }, style]} />;
}

const styles = StyleSheet.create({
  base: { textAlign: 'auto', writingDirection: 'auto' },
});
