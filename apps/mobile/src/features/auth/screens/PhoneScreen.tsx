import { isEgyptianMobile, normalizePhone } from '@tawsela/shared';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { useOnboarding } from '@/core/onboarding';
import { openSitePage } from '@/core/site';
import { spacing } from '@/core/theme';
import { useTheme } from '@/core/theme-mode';
import { authApi } from '../api/auth';
import { AuthLayout } from '../components/AuthLayout';
import { PhoneField } from '../components/PhoneField';
import { SocialButtons, useSocialSignUp } from '../social';

/**
 * The phone step in lamha's look (L8, c01b): "أهلاً بيك", the phone, "كمّل". A phone with an account goes
 * on to its password; a new one to sign-up, which asks for the email because the code is emailed
 * (contract §8.1). Under it: Google and Apple (hidden until their keys), "اتفرج على المحلات من غير حساب"
 * (L8 #17), and the terms line. After Google or Apple with no account yet: "خطوة أخيرة".
 */
export function PhoneScreen() {
  const { colors } = useTheme();
  const t = useT();
  const { social } = useLocalSearchParams<{ social?: string }>();
  const navigation = useNavigation();
  const zone = useOnboarding((s) => s.zone);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  // The plain phone step: a Google or Apple account left half-way must not join this sign-up.
  useEffect(() => {
    if (!social) useSocialSignUp.setState({ pending: null });
  }, [social]);

  const { run, busy } = useSubmit(async (p: string) => {
    const { registered } = await authApi.checkPhone(p);
    router.push({ pathname: registered ? '/sign-in/password' : '/sign-up', params: { phone: p } });
  });

  const submit = () => {
    if (!isEgyptianMobile(phone)) return setError(t('auth.badPhone'));
    setError(null);
    void run(normalizePhone(phone));
  };

  const browse = () => (zone ? router.replace('/customer') : router.push('/area'));

  return (
    <AuthLayout
      back={navigation.canGoBack()}
      title={social ? t('auth.phoneStep.lastTitle') : t('auth.phoneStep.title')}
      subtitle={social ? t('auth.phoneStep.lastBody') : t('auth.phoneStep.body')}
      footer={
        <>
          <Button label={t('auth.phoneStep.submit')} disabled={!phone} loading={busy} onPress={submit} />
          {social ? null : <SocialButtons />}
          {social ? null : (
            <Pressable accessibilityRole="button" onPress={browse} hitSlop={8} style={styles.browse}>
              <AppText color={colors.primaryText}>{t('guest.browse')}</AppText>
            </Pressable>
          )}
          {/* The terms and the privacy policy on wassal.team (store review S3). */}
          <View style={styles.terms}>
            <AppText size={12} color={colors.ink3}>
              {t('auth.phoneStep.terms')}
            </AppText>
            <TermsLink label={t('account.terms')} onPress={() => openSitePage('terms')} />
            <AppText size={12} color={colors.ink3}>
              {t('auth.phoneStep.and')}
            </AppText>
            <TermsLink label={t('account.privacy')} onPress={() => openSitePage('privacy')} />
          </View>
        </>
      }
    >
      <PhoneField value={phone} onChangeText={setPhone} error={error} />
    </AuthLayout>
  );
}

function TermsLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress} hitSlop={8}>
      <AppText size={12} color={colors.primaryText}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  browse: { alignSelf: 'center', paddingVertical: spacing.sm },
  terms: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 4, marginTop: spacing.md },
});
