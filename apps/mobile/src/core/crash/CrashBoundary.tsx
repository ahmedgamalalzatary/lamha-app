import * as SplashScreen from 'expo-splash-screen';
import { RotateCcw } from 'lucide-react-native';
import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { reportCrash, useCrash } from './crash-report';
import { resetApp } from './reset';

/**
 * "حصلت مشكلة" (owner 2026-11-30): the app's code failed and it cannot go on. In place of Android's
 * "وصّل توقف", it says so and offers "reset the app", which does what clearing its data does.
 */
export function CrashScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const [resetting, setResetting] = useState(false);
  const [failed, setFailed] = useState(false);
  // A failure before the first screen leaves the orange splash up: take it down.
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  const reset = () => {
    setResetting(true);
    setFailed(false);
    resetApp().catch(() => {
      setResetting(false);
      setFailed(true);
    });
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.tile}>
        <RotateCcw size={36} color={colors.primaryIcon} strokeWidth={1.8} />
      </View>
      <AppText accessibilityRole="header" weight="bold" size={22} style={styles.center}>
        {t('crash.title')}
      </AppText>
      <AppText color={colors.ink2} style={[styles.center, styles.message]}>
        {t('crash.body')}
      </AppText>
      {failed ? (
        <AppText color={colors.dangerText} style={[styles.center, styles.message]}>
          {t('crash.resetFailed')}
        </AppText>
      ) : null}
      <Button label={t('crash.reset')} size="lg" loading={resetting} onPress={reset} style={styles.button} />
    </SafeAreaView>
  );
}

class Boundary extends Component<{ crashed: boolean; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    void reportCrash(error, { fatal: true, componentStack: info.componentStack });
  }

  override render() {
    return this.state.failed || this.props.crashed ? <CrashScreen /> : this.props.children;
  }
}

/**
 * Around the whole app: a failure while drawing any screen, or a fatal one anywhere else (the crash
 * handler sets `crashed`), shows CrashScreen and sends the report.
 */
export function CrashBoundary({ children }: { children: ReactNode }) {
  const crashed = useCrash((s) => s.crashed);
  return <Boundary crashed={crashed}>{children}</Boundary>;
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper, padding: spacing.xl, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  tile: { width: 80, height: 80, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary50, marginBottom: spacing.sm },
  center: { textAlign: 'center' },
  message: { maxWidth: 300, lineHeight: 24 },
  button: { alignSelf: 'stretch', marginTop: spacing.md },
}));
