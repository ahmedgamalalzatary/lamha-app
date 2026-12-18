import type { AuthProviders, SocialSignInInput, SocialSignInResult } from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import * as AppleAuthentication from 'expo-apple-authentication';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import * as Google from 'expo-auth-session/providers/google';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { create } from 'zustand';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { api } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { finishSignIn } from './finish';

WebBrowser.maybeCompleteAuthSession();

/** The Google OAuth client ids of the app's builds, from the root .env or the build's repo variables. */
const GOOGLE_IDS = {
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};
/**
 * On the phones Google's own sign-in shows the phone's accounts inside the app, no browser. Its ID
 * token is issued to the web client (Android finds the app's Android client by package and SHA-1;
 * iOS also needs its own client). The web build keeps the browser sign-in.
 */
const nativeGoogle = Platform.OS === 'android' || Platform.OS === 'ios';
const googleIdHere = Platform.select({
  android: GOOGLE_IDS.webClientId,
  ios: GOOGLE_IDS.iosClientId && GOOGLE_IDS.webClientId,
  default: GOOGLE_IDS.webClientId,
});
if (nativeGoogle && googleIdHere) GoogleSignin.configure({ webClientId: GOOGLE_IDS.webClientId, iosClientId: GOOGLE_IDS.iosClientId });

/** A Google or Apple account with no Tawsela account yet, on its way through the phone sign-up (L8 #17). */
export const useSocialSignUp = create<{ pending: Extract<SocialSignInResult, { status: 'signUp' }> | null }>(() => ({ pending: null }));

const socialApi = {
  providers: () => api<AuthProviders>('/auth/providers', { auth: false }),
  google: (body: SocialSignInInput) => api<SocialSignInResult>('/auth/google', { method: 'POST', body, auth: false }),
  apple: (body: SocialSignInInput) => api<SocialSignInResult>('/auth/apple', { method: 'POST', body, auth: false }),
};

/** Which buttons the server has keys for; a failed check shows none. */
function useProviders() {
  return useQuery({ queryKey: ['auth', 'providers'], queryFn: socialApi.providers, staleTime: 10 * 60_000 });
}

/** Signed in, or on to the phone step with the provider's details kept for the sign-up. */
async function afterProvider(result: SocialSignInResult): Promise<void> {
  if (result.status === 'signedIn') {
    await finishSignIn(result.auth);
    return;
  }
  useSocialSignUp.setState({ pending: result });
  router.push({ pathname: '/sign-in', params: { social: '1' } });
}

/**
 * "أو" then "المتابعة بحساب Google" and "المتابعة بحساب Apple" (lamha c01b). Each shows only when the
 * server has its keys and, for Google, the app has this platform's client id; Apple only on iOS.
 * [Owner, 2026-11-28] Hidden until the owner sends the Google OAuth client and Apple developer access.
 */
export function SocialButtons() {
  const { colors } = useTheme();
  const styles = useStyles();
  const providers = useProviders();
  const google = !!providers.data?.google && !!googleIdHere;
  const apple = !!providers.data?.apple && Platform.OS === 'ios';
  const t = useT();
  if (!google && !apple) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.or}>
        <View style={styles.rule} />
        <AppText size={13} color={colors.ink3}>
          {t('pharmacy.or')}
        </AppText>
        <View style={styles.rule} />
      </View>
      {google ? nativeGoogle ? <NativeGoogleButton /> : <GoogleButton /> : null}
      {apple ? <AppleButton /> : null}
    </View>
  );
}

/** The phone's Google accounts in Google's own sheet; the token goes to the API as from the browser. */
function NativeGoogleButton() {
  const t = useT();
  const send = useSubmit(async () => {
    try {
      if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      if (!isSuccessResponse(result)) return;
      // Forget the account on the phone's side: the next tap offers every account again.
      void GoogleSignin.signOut().catch(() => undefined);
      if (!result.data.idToken) return;
      await afterProvider(await socialApi.google({ token: result.data.idToken }));
    } catch (e) {
      if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) return;
      toast.show(errorMessage(e), 'error');
    }
  });
  return <Button label={t('auth.social.google')} variant="outline" loading={send.busy} onPress={() => void send.run()} />;
}

/** The web build: Google's page in the browser. */
function GoogleButton() {
  const t = useT();
  const [request, response, prompt] = Google.useIdTokenAuthRequest(GOOGLE_IDS);
  const send = useSubmit(async (token: string) => {
    try {
      await afterProvider(await socialApi.google({ token }));
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  });
  useEffect(() => {
    const token = response?.type === 'success' ? response.params.id_token : undefined;
    if (token) void send.run(token);
    // Only a new answer from Google signs in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);
  return <Button label={t('auth.social.google')} variant="outline" disabled={!request} loading={send.busy} onPress={() => void prompt()} />;
}

function AppleButton() {
  const t = useT();
  const send = useSubmit(async () => {
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!cred.identityToken) return;
      // Apple gives the name only the first time.
      const firstName = cred.fullName?.givenName ?? undefined;
      const lastName = cred.fullName?.familyName ?? undefined;
      await afterProvider(await socialApi.apple({ token: cred.identityToken, firstName, lastName }));
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return;
      toast.show(errorMessage(e), 'error');
    }
  });
  return <Button label={t('auth.social.apple')} variant="ink" loading={send.busy} onPress={() => void send.run()} />;
}

const useStyles = createStyles(({ colors }) => ({
  wrap: { gap: spacing.md },
  or: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.xs },
  rule: { flex: 1, height: 1, backgroundColor: colors.line },
}));
