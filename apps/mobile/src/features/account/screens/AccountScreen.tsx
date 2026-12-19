import { formatMoney } from '@tawsela/shared';
import { router } from 'expo-router';
import {
  Bell,
  BellRing,
  ChevronLeft,
  Clock,
  FileText,
  Headset,
  Heart,
  Languages,
  LifeBuoy,
  Lightbulb,
  LogOut,
  MapPin,
  ReceiptText,
  Settings,
  Share2,
  ShieldCheck,
  Star,
  SunMoon,
  Ticket,
  TriangleAlert,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { BottomSheet } from '@/components/BottomSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Segmented } from '@/components/Segmented';
import { TextField } from '@/components/TextField';
import { toast } from '@/components/Toast';
import { session, useSession } from '@/core/auth/session';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useLocale, useT } from '@/core/i18n';
import { localePreference } from '@/core/i18n/locale';
import { openSitePage } from '@/core/site';
import { spacing } from '@/core/theme';
import { createStyles, themePreference, useTheme, useThemeMode } from '@/core/theme-mode';
import { AddressesSheet } from '@/features/addresses/components/AddressesSheet';
import { meApi } from '../api/me';
import { AccountRow } from '../components/AccountRow';
import { PartnerStoreCard } from '@/features/partner/components/PartnerStoreCard';
import { ComplaintTypeMenu, SupportRows } from '@/features/support/components/SupportRows';
import { useNotifications } from '@/features/notifications/api/notifications';
import { useWallet } from '@/features/wallet/api/wallet';
import { usePoints } from '@/features/points/api/points';
import { useDriverMoney, useDriverPoints } from '@/features/driver/api/driver';
import { AccountInviteCard } from '@/features/invite/components/AccountInviteCard';
import { GameRow } from '@/features/game/components/GameCard';

/**
 * محفظتي and نقاطي (customer/account/account-top-wallet-points-invite.png): two tiles, each with its
 * icon, label and balance, opening حركة المحفظة and نقاطي.
 */
function MoneyTiles() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const wallet = useWallet();
  const points = usePoints();
  return (
    <View style={styles.tiles}>
      <Tile label={t('wallet.tile')} value={wallet.data ? formatMoney(wallet.data.balance, locale) : ''} onPress={() => router.push('/wallet')}>
        <Wallet size={20} color={colors.primaryIcon} />
      </Tile>
      <Tile label={t('points.title')} value={points.data ? String(points.data.balance) : ''} onPress={() => router.push('/points')}>
        <Star size={20} color={colors.star} fill={colors.star} />
      </Tile>
    </View>
  );
}

/**
 * The delivery man's فواتيري (D6: his التصفير balance, green when the app owes him, red with a minus
 * when he owes it) and نقاطي (speed points not yet paid out).
 */
function DriverTiles() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const money = useDriverMoney();
  const points = useDriverPoints();
  return (
    <View style={styles.tiles}>
      <Tile
        label={t('driver.money')}
        value={money.data ? `${money.data.balance.payer === 'driver' ? '- ' : ''}${formatMoney(money.data.balance.difference, locale)}` : ''}
        valueColor={money.data?.balance.payer === 'driver' ? colors.dangerText : colors.successText}
        onPress={() => router.push('/driver-money')}
      >
        <Wallet size={20} color={colors.primaryIcon} />
      </Tile>
      <Tile label={t('points.title')} value={points.data ? String(points.data.balance) : ''} onPress={() => router.push('/driver-points')}>
        <Star size={20} color={colors.star} fill={colors.star} />
      </Tile>
    </View>
  );
}

/**
 * العمل and الدعم والمساعدة of the delivery man, as in the photos (and lamha r05's "الخصومات والغرامات"
 * row with their count, L9): no "التواصل معنا"; تقديم شكوى asks
 * "نوع الشكوى" first, and طلب سابق opens his طلباتى, whose cards each have تقديم شكوى.
 */
function DriverRows() {
  const t = useT();
  const money = useDriverMoney();
  const [menu, setMenu] = useState(false);
  const ticket = (type: 'complaint' | 'suggestion') => router.push({ pathname: '/driver-support/[type]', params: { type } });
  const go = (to: () => void) => {
    setMenu(false);
    to();
  };
  return (
    <>
      <GroupTitle label={t('driver.groupWork')} />
      <AccountRow icon={Clock} label={t('driver.myShifts')} onPress={() => router.push('/driver-shifts')} />
      <AccountRow icon={ReceiptText} label={t('driver.historyRow')} onPress={() => router.push('/driver-history')} />
      <AccountRow
        icon={TriangleAlert}
        label={t('driver.fines')}
        value={money.data ? String(money.data.records.length) : undefined}
        onPress={() => router.push('/driver-money')}
      />
      <GroupTitle label={t('support.group')} />
      {/* B1: the live chat with the team, like the customer's كلّم الدعم. */}
      <AccountRow icon={Headset} label={t('driver.supportChat')} onPress={() => router.push('/support-chat')} />
      <AccountRow icon={Lightbulb} label={t('support.suggest')} onPress={() => ticket('suggestion')} />
      <AccountRow icon={TriangleAlert} label={t('support.complain')} onPress={() => setMenu(true)} />
      <ComplaintTypeMenu
        visible={menu}
        onClose={() => setMenu(false)}
        onPastOrder={() => go(() => router.push('/driver-history'))}
        onGeneral={() => go(() => ticket('complaint'))}
      />
    </>
  );
}

/** A group's grey title over its rows (lamha's "الدعم والمساعدة", "الحساب"). */
function GroupTitle({ label }: { label: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <AppText weight="semibold" size={14} color={colors.ink3} style={styles.group}>
      {label}
    </AppText>
  );
}

function Tile({ label, value, valueColor, onPress, children }: { label: string; value: string; valueColor?: string; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`${label} ${value}`.trim()} onPress={onPress} scaleTo={0.98} style={styles.tile}>
      <View style={styles.tileTop}>
        {children}
        <AppText weight="semibold" size={15} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.tileLabel}>
          {label}
        </AppText>
      </View>
      <AppText weight="bold" size={22} color={valueColor} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {value}
      </AppText>
    </PressableScale>
  );
}

/** المظهر: light, dark, or the phone's own setting (owner, 2026-12-18). A tap changes the app at once. */
function Appearance() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const mode = useThemeMode();
  return (
    <View style={styles.language}>
      <View style={styles.languageHead}>
        <SunMoon size={18} color={colors.ink3} />
        <AppText weight="semibold" size={14} color={colors.ink3}>
          {t('account.theme')}
        </AppText>
      </View>
      <Segmented
        value={mode}
        onChange={(next) => {
          if (next !== mode) void themePreference.save(next).then((kept) => (kept ? undefined : toast.show(t('account.themeStorageFailed'), 'error')));
        }}
        options={(['light', 'dark', 'auto'] as const).map((value) => ({ value, label: t(`account.theme.${value}`) }))}
      />
    </View>
  );
}

/**
 * "حسابي" (contract §8.14) in lamha's look (L5, c12): the title with the bell and its count, the profile
 * row, محفظتي and نقاطي, the invite card, اللغة as two tabs (a tap switches at once, no
 * question, no restart), then the groups of plain rows, and تسجيل الخروج in red at the end. The rows and flows stay
 * Tawsilty's; drivers and partners share the screen.
 */
export function AccountScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const nextLocale = locale === 'ar' ? 'en' : 'ar';
  const user = useSession((s) => s.user);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmOut, setConfirmOut] = useState(false);
  const [addressesOpen, setAddressesOpen] = useState(false);
  const unread = useNotifications().data?.unread ?? 0;

  const changeLanguage = useSubmit(async () => {
    const generation = session.generation();
    const updated = await meApi.update({ locale: nextLocale });
    if (generation !== session.generation()) return;
    session.setUser(updated);
    await localePreference.save(updated.locale, () => generation === session.generation());
  });

  const signOut = useSubmit(async () => {
    await session.signOut();
    router.replace('/welcome');
  });

  const remove = useSubmit(async () => {
    await meApi.remove(password);
    setDeleting(false);
    await session.signOutLocally();
    router.replace('/welcome');
  });

  if (!user) return null;
  const name = `${user.firstName} ${user.lastName}`.trim();

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <AppText accessibilityRole="header" weight="bold" size={28}>
            {t('account.title')}
          </AppText>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={unread ? t('notifications.bellUnread', { count: unread }) : t('account.notifications')}
            onPress={() => router.push('/notifications')}
            scaleTo={0.9}
            style={styles.bell}
          >
            <Bell size={24} color={colors.ink} />
            {unread ? (
              <View style={styles.bellCount}>
                <AppText weight="bold" size={11.5} color={colors.onColor}>
                  {String(unread)}
                </AppText>
              </View>
            ) : null}
          </PressableScale>
        </View>

        <PressableScale accessibilityRole="button" onPress={() => router.push('/profile')} scaleTo={0.98} style={styles.profile}>
          <Avatar size={64} photo={user.avatar} />
          <View style={styles.profileText}>
            <AppText weight="bold" size={20} numberOfLines={1}>
              {name}
            </AppText>
            <AppText size={14} color={colors.ink3}>
              {t('account.viewProfile')}
            </AppText>
          </View>
          <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
        </PressableScale>

        {user.role === 'customer' ? (
          <>
            <MoneyTiles />
            <AccountInviteCard />
            <GameRow />
          </>
        ) : null}

        {/* L10, lamha p05: the store, its hours, استقبال الطلبات, آراء العملاء and the orders it made. */}
        {user.role === 'partner' ? <PartnerStoreCard /> : null}

        <View style={styles.language}>
          <View style={styles.languageHead}>
            <Languages size={18} color={colors.ink3} />
            <AppText weight="semibold" size={14} color={colors.ink3}>
              {t('account.language')}
            </AppText>
          </View>
          <Segmented
            value={locale}
            onChange={(v) => {
              if (v !== locale && !changeLanguage.busy) void changeLanguage.run();
            }}
            options={[
              { value: 'ar', label: 'العربية' },
              { value: 'en', label: 'English' },
            ]}
          />
        </View>

        <Appearance />

        {user.role === 'customer' ? <SupportRows /> : null}

        {/* driver/driver-account-invoices-points-shifts-history.jpg: the tiles, العمل, الدعم والمساعدة, then الحساب. */}
        {user.role === 'driver' ? (
          <>
            <DriverTiles />
            <DriverRows />
          </>
        ) : null}

        <GroupTitle label={t('account.groupAccount')} />
        <AccountRow icon={Settings} label={t('account.settings')} onPress={() => router.push('/profile')} />
        {user.role === 'customer' ? (
          <>
            <AccountRow icon={MapPin} label={t('account.addresses')} onPress={() => setAddressesOpen(true)} />
            <AccountRow icon={Heart} label={t('account.favorites')} onPress={() => router.push('/favorites')} />
            <AccountRow icon={Ticket} label={t('account.offers')} onPress={() => router.push('/offers')} />
            <AddressesSheet visible={addressesOpen} onClose={() => setAddressesOpen(false)} />
          </>
        ) : null}
        <AccountRow icon={BellRing} label={t('notifications.settingsRow')} onPress={() => router.push('/notification-settings')} />

        {/* التطبيق for every role (store review S3): the public pages on wassal.team. Customers get
            help in the app (المساعدة above), the others the support page. */}
        <GroupTitle label={t('account.groupApp')} />
        {user.role === 'customer' ? (
          // customer/account/account-app-group-share-app.png. [Open] Tawsilty's shared text is not captured.
          <AccountRow icon={Share2} label={t('account.shareApp')} onPress={() => void Share.share({ message: t('account.shareAppMessage') })} />
        ) : (
          <AccountRow icon={LifeBuoy} label={t('account.supportPage')} onPress={() => openSitePage('support')} />
        )}
        <AccountRow icon={ShieldCheck} label={t('account.privacy')} onPress={() => openSitePage('privacy')} />
        <AccountRow icon={FileText} label={t('account.terms')} onPress={() => openSitePage('terms')} />
        {user.role === 'customer' ? <AccountRow icon={Trash2} label={t('account.delete')} danger onPress={() => setDeleting(true)} /> : null}

        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('account.signOut')}
          disabled={signOut.busy}
          onPress={() => setConfirmOut(true)}
          style={styles.signOut}
        >
          <DirectionalIcon icon={LogOut} size={24} color={colors.dangerText} />
          <AppText weight="medium" size={16} color={colors.dangerText}>
            {t('account.signOut')}
          </AppText>
        </PressableScale>
      </ScrollView>

      <ConfirmDialog
        visible={confirmOut}
        tone="outline"
        title={t('account.signOutConfirm')}
        confirmLabel={t('common.confirm')}
        onConfirm={() => {
          setConfirmOut(false);
          void signOut.run();
        }}
        onCancel={() => setConfirmOut(false)}
      />

      <BottomSheet visible={deleting} title={t('account.delete')} onClose={() => setDeleting(false)}>
        <View style={styles.sheet}>
          <AppText color={colors.ink2}>{t('account.deleteBody')}</AppText>
          <TextField label={t('auth.password')} value={password} onChangeText={setPassword} secure />
          <Button label={t('account.deleteConfirm')} variant="danger" disabled={!password} loading={remove.busy} onPress={() => remove.run()} />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  bell: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  bellCount: {
    position: 'absolute',
    top: -2,
    end: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.lg },
  profileText: { flex: 1, gap: 2 },
  language: { marginTop: spacing.xl, gap: spacing.sm },
  languageHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  group: { marginTop: spacing.xl, marginBottom: spacing.xs },
  signOut: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginTop: spacing.lg, paddingVertical: spacing.lg },
  sheet: { gap: spacing.lg, paddingTop: spacing.sm },
  tiles: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg },
  tile: { flex: 1, gap: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.sheet, padding: spacing.lg },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tileLabel: { flexShrink: 1 },
}));
