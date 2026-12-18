import { LocateFixed, RotateCw, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { useT } from '@/core/i18n';
import { type LocationMissing, locationMissing, turnOnLocation } from '@/core/location/turn-on-location';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

async function whatIsMissing(): Promise<LocationMissing> {
  try {
    return await locationMissing();
  } catch {
    return 'service';
  }
}

/**
 * Whether the app may read the phone's location now: the permission and the location service, and
 * which one is missing. Read again whenever the app comes back to the front (from the phone's
 * settings). `on` is null while the first check runs.
 */
export function useLocationOn() {
  const [missing, setMissing] = useState<LocationMissing | undefined>(undefined);
  const mounted = useRef(true);
  // Checks can overlap (coming back to the app while one runs): only the latest sets the state.
  const latest = useRef(0);
  const check = useCallback(async () => {
    const mine = ++latest.current;
    const now = await whatIsMissing();
    if (mounted.current && mine === latest.current) setMissing(now);
    return now === null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      mounted.current = false;
      sub.remove();
    };
  }, [check]);

  const on = missing === undefined ? null : missing === null;
  return { on, missing: missing ?? null, check };
}

/**
 * الرئيسية with the location off (driver/driver-home-location-off-enable-location.jpg): "يرجى تفعيل
 * الموقع", its line and the orange "تفعيل الموقع" with ↻, which checks again and otherwise opens the
 * small dialog (driver-home-location-service-popup.jpg): ✕ and the outlined "تفعيل خدمة الموقع".
 * Without the app's permission (the phone's location may well be on) it says that instead, and
 * "السماح بالموقع" asks for the permission straight away.
 */
export function LocationGate({ check, missing }: { check: () => Promise<boolean>; missing: LocationMissing }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    const on = await check();
    setBusy(false);
    if (!on) setDialog(true);
  }

  async function enable() {
    setDialog(false);
    await turnOnLocation();
    await check();
  }

  async function allow() {
    setBusy(true);
    await turnOnLocation();
    await check();
    setBusy(false);
  }

  if (missing === 'permission') {
    return (
      <View style={styles.screen}>
        <AppText accessibilityRole="header" weight="bold" size={fontSizes.screenTitle} style={styles.centred}>
          {t('driver.permissionTitle')}
        </AppText>
        <AppText color={colors.ink2} size={fontSizes.listTitle + 1} style={styles.centred}>
          {t('driver.permissionBody')}
        </AppText>
        <Button label={t('driver.permissionButton')} icon={LocateFixed} loading={busy} onPress={() => void allow()} style={styles.button} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppText accessibilityRole="header" weight="bold" size={fontSizes.screenTitle} style={styles.centred}>
        {t('driver.locationTitle')}
      </AppText>
      <AppText color={colors.ink2} size={fontSizes.listTitle + 1} style={styles.centred}>
        {t('driver.locationBody')}
      </AppText>
      <Button label={t('driver.locationButton')} icon={RotateCw} loading={busy} onPress={() => void retry()} style={styles.button} />

      <Modal visible={dialog} transparent animationType="fade" onRequestClose={() => setDialog(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={12} onPress={() => setDialog(false)} style={styles.close}>
              <X size={26} color={colors.ink} />
            </Pressable>
            <PressableScale accessibilityRole="button" accessibilityLabel={t('driver.locationService')} onPress={() => void enable()} style={styles.service}>
              <LocateFixed size={24} color={colors.primaryIcon} />
              <AppText weight="semibold" size={fontSizes.listTitle + 1} color={colors.primaryText}>
                {t('driver.locationService')}
              </AppText>
            </PressableScale>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  centred: { textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: spacing.md },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.backdrop },
  dialog: { backgroundColor: colors.sheet, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.lg, ...shadows.card },
  close: { alignSelf: 'flex-start' },
  service: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.primaryIcon,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
  },
}));
