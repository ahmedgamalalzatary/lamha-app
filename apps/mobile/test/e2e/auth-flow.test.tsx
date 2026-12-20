import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';
import { Text } from 'react-native';
import { ToastHost, toast } from '@/components/Toast';
import { session, useSession } from '@/core/auth/session';
import { resetOnboarding } from '@/core/onboarding';
import { AreaScreen } from '@/features/auth/screens/AreaScreen';
import { ForgotPasswordScreen } from '@/features/auth/screens/ForgotPasswordScreen';
import { PhoneScreen } from '@/features/auth/screens/PhoneScreen';
import { WelcomeScreen } from '@/features/auth/screens/WelcomeScreen';
import { ResetPasswordScreen } from '@/features/auth/screens/ResetPasswordScreen';
import { SignInScreen } from '@/features/auth/screens/SignInScreen';
import { SignUpDetailsScreen } from '@/features/auth/screens/SignUpDetailsScreen';
import { SignUpScreen } from '@/features/auth/screens/SignUpScreen';
import { VerifyCodeScreen } from '@/features/auth/screens/VerifyCodeScreen';
import { useSocialSignUp } from '@/features/auth/social';
import { emailedCode, insertUser, PASSWORD, resetDb, signInAs, sql } from '../utils/db';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <ToastHost />
    </QueryClientProvider>
  );
}

const ROUTES = {
  _layout: Root,
  welcome: WelcomeScreen,
  'sign-in/index': PhoneScreen,
  'sign-in/password': SignInScreen,
  'sign-up/index': SignUpScreen,
  'sign-up/details': SignUpDetailsScreen,
  verify: VerifyCodeScreen,
  'forgot-password': ForgotPasswordScreen,
  'reset-password': ResetPasswordScreen,
  area: AreaScreen,
  'customer/index': () => <Text>واجهة العميل</Text>,
  'partner/index': () => <Text>واجهة المورد</Text>,
};

const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const otpRows = async () => (await sql<{ n: number }[]>('SELECT COUNT(*) AS n FROM otp_codes'))[0]!.n;

beforeEach(async () => {
  client = testQueryClient();
  await session.signOutLocally();
  await resetOnboarding();
  toast.clear();
  await resetDb();
});

describe('sign-in: welcome → phone → password (every role, contract §2, §8.1; real API)', () => {
  it('signs a partner in and opens the partner tabs', async () => {
    await insertUser('partner', '01000000002');
    await renderApp(ROUTES, { initialUrl: '/welcome' });

    // The two intro slides (L8 #17), with the owner's Arabic logo.
    expect(screen.getByText('اللي تشوفه هو اللي تدفعه')).toBeTruthy();
    expect(screen.getByRole('image', { name: 'وصّل' })).toBeTruthy();
    await press('التالي');
    expect(await screen.findByText('كل الفيوم في مكان واحد')).toBeTruthy();
    await press('يلا نبدأ');
    // The picture wall first (owner's reference, image 51), then the phone field.
    await fireEvent.press(await screen.findByRole('button', { name: 'كمّل برقم الموبايل' }));
    expect(await screen.findByRole('header', { name: 'أهلاً بيك' })).toBeTruthy();
    expect(screen.getByText('اكتب رقم موبايلك عشان تدخل أو تعمل حساب جديد.')).toBeTruthy();
    // Google and Apple stay hidden until the server has their keys.
    expect(screen.queryByRole('button', { name: 'المتابعة بحساب Google' })).toBeNull();
    expect(screen.getByRole('button', { name: 'كمّل' })).toBeDisabled();
    await type('رقم الهاتف', '01000000002');
    await press('كمّل');

    expect(await screen.findByText('أهلاً بعودتك')).toBeTruthy();
    expect(screen.getByText('01000000002')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'سجل الدخول' })).toBeDisabled();
    await type('كلمة المرور', PASSWORD);
    await press('سجل الدخول');

    expect(await screen.findByText('واجهة المورد')).toBeTruthy();
    expect(screen).toHavePathname('/partner');
    expect(useSession.getState().user).toMatchObject({ role: 'partner', phone: '01000000002' });
  });

  it('says so when the password is wrong', async () => {
    await insertUser('partner', '01000000002');
    await renderApp(ROUTES, { initialUrl: '/sign-in/password?phone=01000000002' });
    await type('كلمة المرور', 'wrongpass');
    await press('سجل الدخول');
    expect(await screen.findByText('رقم الهاتف أو كلمة المرور غير صحيحة')).toBeTruthy();
  });

  it('checks the phone before calling the API', async () => {
    await renderApp(ROUTES, { initialUrl: '/sign-in' });
    await fireEvent.press(await screen.findByRole('button', { name: 'كمّل برقم الموبايل' }));
    await type('رقم الهاتف', '0123');
    await press('كمّل');
    expect(screen.getByText('أدخل رقم موبايل مصري صحيح')).toBeTruthy();
  });

  it('the terms line opens the terms and the privacy policy on wassal.team (store review S3)', async () => {
    const open = jest.spyOn(WebBrowser, 'openBrowserAsync').mockResolvedValue({ type: WebBrowser.WebBrowserResultType.DISMISS });
    await renderApp(ROUTES, { initialUrl: '/sign-in' });
    expect(screen.getByText('بالمتابعة إنت موافق على')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'الشروط والأحكام' }));
    expect(open).toHaveBeenLastCalledWith('https://wassal.team/terms');
    await fireEvent.press(screen.getByRole('link', { name: 'سياسة الخصوصية' }));
    expect(open).toHaveBeenLastCalledWith('https://wassal.team/privacy');
    open.mockRestore();
  });
});

describe('sign-up (contract §8.1; real API)', () => {
  it('new phone → email → emailed code → personal details → signed in as a customer', async () => {
    const friend = await insertUser('customer', '01000000007', { email: 'friend@gmail.com', inviteCode: '3JXDEB' });
    await renderApp(ROUTES, { initialUrl: '/sign-in' });

    await sql("INSERT INTO zones (name, polygon) VALUES ('الحادقة', '[]')");
    await fireEvent.press(await screen.findByRole('button', { name: 'كمّل برقم الموبايل' }));
    await type('رقم الهاتف', '01554459196');
    await press('كمّل');
    // No SMS: the code goes to the email, so a new phone is asked for one (§8.1).
    expect(await screen.findByText('01554459196')).toBeTruthy();
    await type('البريد الإلكتروني', 'Ahmed@Gmail.com');
    await press('متابعة');

    expect(await screen.findByRole('header', { name: 'اكتب الكود' })).toBeTruthy();
    expect(screen.getByText('ahmed@gmail.com')).toBeTruthy();
    expect(screen.getByText('00:59')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'تأكيد' })).toBeDisabled();
    await type('رمز التحقق', await emailedCode('01554459196', 'signup'));
    await press('تأكيد');

    expect(await screen.findByText('التفاصيل الشخصية')).toBeTruthy();
    expect(screen.getByText('01554459196')).toBeTruthy();
    await type('الاسم الأول', 'احمد');
    await type('اسم العائلة', 'الزعتري');
    await type('كلمة المرور', 'secret123');
    await type('رمز الدعوة (اختياري)', '3jxdeb');
    await press('متابعة');

    // A new account with no area yet picks one (L8 #17).
    expect(await screen.findByRole('header', { name: 'نوصلك فين؟' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'يلا نطلب' })).toBeDisabled();
    await fireEvent.press(await screen.findByRole('radio', { name: 'الحادقة' }));
    await press('يلا نطلب');
    expect(await screen.findByText('واجهة العميل')).toBeTruthy();
    const [row] = await sql<{ email: string; first_name: string; invited_by_id: number }[]>(
      'SELECT email, first_name, invited_by_id FROM users WHERE phone = ?',
      ['01554459196'],
    );
    expect(row).toEqual({ email: 'ahmed@gmail.com', first_name: 'احمد', invited_by_id: friend });
    await expect(signInAs('01554459196', 'secret123')).resolves.toBeTruthy();
  });

  it('keeps only the digits of the code', async () => {
    await renderApp(ROUTES, { initialUrl: '/verify?purpose=signup&phone=01554459196&email=a%40b.co' });
    await type('رمز التحقق', '12a34');
    expect(screen.getByRole('button', { name: 'تأكيد' })).toBeEnabled();
  });

  it('tells a known phone to sign in instead', async () => {
    await insertUser('customer', '01554459196', { email: 'ahmed@gmail.com' });
    await renderApp(ROUTES, { initialUrl: '/sign-up?phone=01554459196' });
    await type('البريد الإلكتروني', 'new@gmail.com');
    await press('متابعة');
    expect(await screen.findByText('رقم الهاتف مسجل بالفعل، سجّل الدخول')).toBeTruthy();
  });

  it('shows the wrong-code message with the tries left', async () => {
    await fetch(`${process.env.EXPO_PUBLIC_API_URL}/auth/signup/code`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '01554459196', email: 'a@b.co' }),
    });
    const wrong = (await emailedCode('01554459196', 'signup')) === '9999' ? '1111' : '9999';
    await renderApp(ROUTES, { initialUrl: '/verify?purpose=signup&phone=01554459196&email=a%40b.co' });
    await type('رمز التحقق', wrong);
    await press('تأكيد');
    expect(await screen.findByText('الرمز غير صحيح، متبقي 4 محاولات')).toBeTruthy();
  });

  it('offers a new code once the 00:59 countdown ends, and sends it', async () => {
    // renderRouter keeps the fake timers on, to run the countdown.
    await renderRouter(ROUTES, { initialUrl: '/verify?purpose=signup&phone=01554459196&email=a%40b.co' });
    expect(screen.queryByRole('button', { name: 'إعادة إرسال الرمز' })).toBeNull();
    await act(() => jest.advanceTimersByTime(59_000));
    // The request itself runs on real timers.
    jest.useRealTimers();
    await press('إعادة إرسال الرمز');
    await waitFor(async () => expect(await otpRows()).toBe(1));
  });

  it('refuses a short password on the details screen', async () => {
    await renderApp(ROUTES, { initialUrl: '/sign-up/details?ticket=T1&phone=01554459196&email=a%40b.co' });
    await type('الاسم الأول', 'احمد');
    await type('اسم العائلة', 'الزعتري');
    await type('كلمة المرور', '1234567');
    await press('متابعة');
    expect(screen.getByText('8 خانات على الأقل (حروف أو أرقام أو رموز)')).toBeTruthy();
  });
});

describe('Google or Apple left half-way (L8 #17)', () => {
  const pending = { status: 'signUp' as const, socialToken: 'stale-token', email: 'a@gmail.com', firstName: 'منى', lastName: 'علي' };

  it('"خطوة أخيرة" keeps the provider account; the plain phone step forgets it, so it never joins another sign-up', async () => {
    useSocialSignUp.setState({ pending });
    await renderApp(ROUTES, { initialUrl: '/sign-in?social=1' });
    expect(await screen.findByText('خطوة أخيرة')).toBeTruthy();
    expect(useSocialSignUp.getState().pending).toEqual(pending);
  });

  it('opening the phone step without it drops the account left from before', async () => {
    useSocialSignUp.setState({ pending });
    await renderApp(ROUTES, { initialUrl: '/sign-in' });
    expect(await screen.findByRole('button', { name: 'كمّل برقم الموبايل' })).toBeTruthy();
    expect(useSocialSignUp.getState().pending).toBeNull();
  });
});

describe('forgot password (real API)', () => {
  it('sends the code to the masked email and sets the new password', async () => {
    await insertUser('customer', '01554459196', { email: 'ahmed@gmail.com' });
    await renderApp(ROUTES, { initialUrl: '/sign-in/password?phone=01554459196' });
    await press('هل نسيت كلمة المرور؟');
    expect(await screen.findByText('إسترجاع بيانات الدخول')).toBeTruthy();
    // The phone typed on the phone step is already there.
    await press('إرسال');
    expect(await screen.findByText('a***d@gmail.com')).toBeTruthy();
    await type('رمز التحقق', await emailedCode('01554459196', 'reset'));
    await press('تأكيد');
    expect(await screen.findByText('كلمة مرور الحساب')).toBeTruthy();
    await type('كلمة المرور', 'newpass99');
    await type('تأكيد كلمة المرور', 'newpass98');
    await press('حفظ');
    expect(screen.getByText('كلمتا المرور غير متطابقتين')).toBeTruthy();
    await type('تأكيد كلمة المرور', 'newpass99');
    await press('حفظ');
    expect(await screen.findByText('واجهة العميل')).toBeTruthy();
    await expect(signInAs('01554459196', 'newpass99')).resolves.toBeTruthy();
  });

  it('tells partners and drivers to ask the admin', async () => {
    await insertUser('partner', '01000000002');
    await renderApp(ROUTES, { initialUrl: '/forgot-password' });
    await type('رقم الهاتف', '01000000002');
    await press('إرسال');
    await waitFor(() => expect(screen.getByText('تواصل مع الإدارة لإعادة تعيين كلمة المرور')).toBeTruthy());
  });
});
