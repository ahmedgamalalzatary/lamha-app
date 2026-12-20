import { Image } from 'expo-image';
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BackButton } from '@/components/BackButton';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
// The owner's logo (docs/brand/logo.png), on a transparent background.
import LOGO from '../../../../assets/images/logo.png';

interface Props {
  title: string;
  subtitle?: ReactNode;
  /** Hidden on the first screen, which has nothing to go back to. */
  back?: boolean;
  /** What the back chevron does instead of going back a screen. */
  onBack?: () => void;
  /** A small icon beside the title ("أهلاً بعودتك"). */
  icon?: LucideIcon;
  children: ReactNode;
  /** The main button, under the form ("ابعتلي الكود", "كمّل"). */
  footer?: ReactNode;
}

/**
 * lamha's sign-in frame (L8, c01b–c01e): the pen band with the back chevron and the logo, then a paper
 * sheet with rounded top corners: a 24pt title, a grey line under it, the form, and the button under the
 * form. Every sign-in, sign-up and password screen uses it.
 */
export function AuthLayout({ title, subtitle, back = true, onBack, icon: Icon, children, footer }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.band}>
        <View style={styles.backRow}>{back ? <BackButton onDark onPress={onBack} /> : null}</View>
        <View style={styles.logo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Image source={LOGO} contentFit="contain" style={styles.logoImage} />
        </View>
      </SafeAreaView>
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <KeyboardAvoidingView behavior="padding" style={styles.fill}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.titleRow}>
              {Icon ? <Icon size={24} color={colors.primaryIcon} /> : null}
              <AppText accessibilityRole="header" weight="bold" size={24}>
                {title}
              </AppText>
            </View>
            {typeof subtitle === 'string' ? (
              <AppText size={15} color={colors.ink2} style={styles.subtitle}>
                {subtitle}
              </AppText>
            ) : (
              subtitle
            )}
            <View style={styles.form}>{children}</View>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.primary },
  band: { backgroundColor: colors.primary, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl + spacing.md },
  backRow: { minHeight: 44, alignItems: 'flex-start', justifyContent: 'center' },
  logo: { alignSelf: 'flex-end', marginTop: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.md, backgroundColor: colors.logoTile },
  logoImage: { width: 96, height: 52 },
  sheet: { flex: 1, marginTop: -spacing.xl, borderTopStartRadius: 28, borderTopEndRadius: 28, backgroundColor: colors.paper, overflow: 'hidden' },
  fill: { flex: 1 },
  content: { paddingHorizontal: spacing.lg + spacing.xs, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  subtitle: { marginTop: 6 },
  form: { marginTop: spacing.xl, gap: spacing.lg },
  footer: { marginTop: spacing.xl, gap: spacing.md },
}));
