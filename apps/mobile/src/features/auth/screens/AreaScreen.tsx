import type { ZoneOption } from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useNavigation } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Skeleton } from '@/components/Skeleton';
import { api } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { useOnboarding } from '@/core/onboarding';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AuthLayout } from '../components/AuthLayout';

/**
 * "نوصلك فين؟" (L8 #17, lamha c01e): the switched-on zones as chips, then "يلا نطلب". The zone is kept
 * on this phone and limits the store lists until a saved address takes over. Shown to a guest before
 * browsing and to a new account with no area yet. [Derived] lamha's "استخدم موقعي الحالي" is left out:
 * the address form's map does that once there is an account.
 */
export function AreaScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => api<ZoneOption[]>('/zones', { auth: false }) });
  const navigation = useNavigation();
  const current = useOnboarding((s) => s.zone);
  const pickZone = useOnboarding((s) => s.pickZone);
  const [picked, setPicked] = useState<ZoneOption | null>(current);

  return (
    <AuthLayout
      back={navigation.canGoBack()}
      title={t('area.title')}
      subtitle={t('area.body')}
      footer={
        <Button
          label={t('area.go')}
          disabled={!picked}
          onPress={() => {
            if (!picked) return;
            pickZone(picked);
            router.replace('/customer');
          }}
        />
      }
    >
      {zones.isPending ? (
        <Skeleton style={styles.skeleton} />
      ) : zones.isError ? (
        <View style={styles.error}>
          <AppText color={colors.dangerText}>{errorMessage(zones.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void zones.refetch()} />
        </View>
      ) : (
        <View accessibilityRole="radiogroup" style={styles.chips}>
          {zones.data.map((z) => {
            const on = picked?.id === z.id;
            return (
              <Pressable
                key={z.id}
                accessibilityRole="radio"
                accessibilityLabel={z.name}
                accessibilityState={{ checked: on }}
                onPress={() => setPicked(z)}
                style={[styles.chip, on && styles.chipOn]}
              >
                <MapPin size={16} color={on ? colors.onColor : colors.ink2} />
                <AppText color={on ? colors.onColor : colors.ink}>{z.name}</AppText>
              </Pressable>
            );
          })}
        </View>
      )}
    </AuthLayout>
  );
}

const useStyles = createStyles(({ colors }) => ({
  skeleton: { height: 120, borderRadius: radius.lg },
  error: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.lg, height: 44, borderRadius: radius.pill,
    backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primaryIcon },
}));
