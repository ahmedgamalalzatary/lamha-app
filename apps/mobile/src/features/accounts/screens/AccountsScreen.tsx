import { useQueryClient } from '@tanstack/react-query';
import { isEgyptianMobile, normalizePhone } from '@tawsela/shared';
import * as Clipboard from 'expo-clipboard';
import { Ban, CircleCheck, KeyRound, Search, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Segmented } from '@/components/Segmented';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { TextField } from '@/components/TextField';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { ApiRequestError } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { radius, sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { apiOf, type Account, type Kind, useAccounts } from '../api/accounts';
import { driversApi } from '../api/drivers';
import { partnersApi, useAccountStores } from '../api/partners';

type Pending = { kind: 'reset' | 'disable' | 'enable'; account: Account };
type Shown = { phone: string; password: string };

const fullName = (a: Account) => `${a.firstName} ${a.lastName}`.trim();

/**
 * The admin's one area in the app (contract §11.2, M2): partner and delivery-man accounts with search;
 * create one, reset its password, disable or enable it. A generated password is shown once, with copy
 * and share. L11: no lamha twin, so it is built from lamha's parts: the top bar with the count ("3 حساب •
 * 1 موقوف", like p03's "9 صنف • 1 خلصان"), the segmented tabs, p03's search, a white card per account on
 * paper with a letter logo, and p05's white list for the store pick. The words stay Tawsilty's.
 */
export function AccountsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const client = useQueryClient();
  const [kind, setKind] = useState<Kind>('partner');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);

  // Ask the server once typing pauses.
  useEffect(() => {
    const id = setTimeout(() => setSearch(query), 300);
    return () => clearTimeout(id);
  }, [query]);

  const accounts = useAccounts(kind, search);
  const refresh = () => client.invalidateQueries({ queryKey: ['admin', `${kind}s`] });

  const act = useSubmit(async ({ kind: action, account }: Pending) => {
    setPending(null);
    if (action === 'reset') {
      const { password } = await apiOf(kind).resetPassword(account.id);
      setShown({ phone: account.phone, password });
    } else {
      await apiOf(kind).setDisabled(account.id, action === 'disable');
    }
    await refresh();
  });

  const titles = { reset: t('accounts.reset'), disable: t('accounts.disable'), enable: t('accounts.enable') } as const;
  const bodies = { reset: 'accounts.resetBody', disable: 'accounts.disableBody', enable: 'accounts.enableBody' } as const;
  const list = accounts.data;
  const off = list?.filter((a) => a.disabled).length ?? 0;
  const subtitle = list ? (off ? t('accounts.countOff', { count: list.length, off }) : t('accounts.count', { count: list.length })) : t('accounts.subtitle');

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <TopBar title={t('accounts.title')} subtitle={subtitle} back={false} />
      <View style={styles.head}>
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'partner', label: t('accounts.tabPartners') },
            { value: 'driver', label: t('accounts.tabDrivers') },
          ]}
        />
        <TextField
          icon={Search}
          value={query}
          onChangeText={setQuery}
          accessibilityLabel={t('accounts.search')}
          placeholder={t('accounts.searchPlaceholder')}
          clearable
        />
      </View>

      {accounts.isPending ? (
        <View style={styles.list}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : accounts.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(accounts.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void accounts.refetch()} />
        </View>
      ) : (
        <FlatList
          data={accounts.data}
          keyExtractor={(a) => String(a.id)}
          contentContainerStyle={[styles.list, accounts.data.length === 0 && styles.grow]}
          ListEmptyComponent={
            <View style={styles.center}>
              <EmptyState icon={Users} title={t('accounts.empty')} message={t(kind === 'partner' ? 'accounts.emptyBody' : 'accounts.driversEmptyBody')} />
            </View>
          }
          renderItem={({ item }) => (
            <AccountCard
              account={item}
              onReset={() => setPending({ kind: 'reset', account: item })}
              onToggle={() => setPending({ kind: item.disabled ? 'enable' : 'disable', account: item })}
            />
          )}
        />
      )}

      <View style={styles.footer}>
        <Button label={t('accounts.add')} size="lg" onPress={() => setAdding(true)} />
      </View>

      <ConfirmDialog
        visible={pending !== null}
        tone="primary"
        title={pending ? titles[pending.kind] : ''}
        message={pending ? t(bodies[pending.kind], { name: fullName(pending.account) }) : undefined}
        confirmLabel={t('accounts.confirm')}
        onConfirm={() => pending && void act.run(pending)}
        onCancel={() => setPending(null)}
      />
      <NewAccountSheet
        kind={kind}
        visible={adding}
        onClose={() => setAdding(false)}
        onCreated={async (s) => {
          setAdding(false);
          setShown(s);
          await refresh();
        }}
      />
      <PasswordSheet shown={shown} onClose={() => setShown(null)} />
    </SafeAreaView>
  );
}

/** A small status pill on the card: موقوف in the void colour, في الشفت in the stamp colour. */
function Tag({ label, tone }: { label: string; tone: 'danger' | 'success' }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.tag, tone === 'danger' ? styles.tagDanger : styles.tagOk]}>
      <AppText size={12} weight="semibold" color={tone === 'danger' ? colors.dangerText : colors.successText}>
        {label}
      </AppText>
    </View>
  );
}

function AccountCard({ account, onReset, onToggle }: { account: Account; onReset: () => void; onToggle: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const name = fullName(account);
  return (
    <View testID={`account-${name}`} style={styles.card}>
      <StoreLogo name={name} logo={null} size={48} />
      <View style={styles.cardText}>
        <View style={styles.row}>
          <AppText weight="bold" size={16} numberOfLines={1} color={account.disabled ? colors.ink3 : colors.ink} style={styles.shrink}>
            {name}
          </AppText>
          {account.disabled ? <Tag label={t('accounts.disabled')} tone="danger" /> : null}
          {'onShift' in account && account.onShift ? <Tag label={t('accounts.onShift')} tone="success" /> : null}
        </View>
        {'store' in account ? (
          <AppText size={14} color={colors.ink2} numberOfLines={1}>
            {account.store.name}
          </AppText>
        ) : null}
        <AppText size={13} color={colors.ink3} style={styles.ltr}>
          {account.phone}
        </AppText>
      </View>
      <IconAction label={t('accounts.reset')} onPress={onReset}>
        <KeyRound size={20} color={colors.primaryIcon} />
      </IconAction>
      <IconAction label={t(account.disabled ? 'accounts.enable' : 'accounts.disable')} onPress={onToggle}>
        {account.disabled ? <CircleCheck size={20} color={colors.successText} /> : <Ban size={20} color={colors.dangerText} />}
      </IconAction>
    </View>
  );
}

function IconAction({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} scaleTo={0.92} style={styles.iconAction}>
      {children}
    </PressableScale>
  );
}

function NewAccountSheet({ kind, visible, onClose, onCreated }: { kind: Kind; visible: boolean; onClose: () => void; onCreated: (s: Shown) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const forStore = kind === 'partner';
  const stores = useAccountStores(visible && forStore);
  const [storeQuery, setStoreQuery] = useState('');
  const [storeId, setStoreId] = useState<number | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = (!forStore || storeId !== null) && firstName.trim() !== '' && isEgyptianMobile(normalizePhone(phone));
  const matching = (stores.data ?? []).filter((s) => s.name.includes(storeQuery.trim()));
  const shownStores = matching.slice(0, 8);

  const reset = () => {
    setStoreQuery('');
    setStoreId(null);
    setFirstName('');
    setLastName('');
    setPhone('');
    setError(null);
  };

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const person = { firstName: firstName.trim(), lastName: lastName.trim(), phone: normalizePhone(phone) };
      const res = forStore && storeId !== null ? await partnersApi.create({ storeId, ...person }) : await driversApi.create(person);
      reset();
      onCreated({ phone: res.account.phone, password: res.password });
    } catch (e) {
      setError(e instanceof ApiRequestError && e.code === 'PHONE_TAKEN' ? t('accounts.phoneTaken') : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title={t(forStore ? 'accounts.newTitle' : 'accounts.newDriverTitle')} description={t('accounts.generatedNote')} onClose={onClose} scroll>
      <View style={styles.sheetBody}>
        {forStore ? (
          <View style={styles.storePick}>
            <AppText weight="semibold" size={15}>
              {t('accounts.store')}
            </AppText>
            <TextField icon={Search} value={storeQuery} onChangeText={setStoreQuery} accessibilityLabel={t('accounts.storeSearch')} placeholder={t('accounts.storeSearch')} clearable />
            {stores.isError ? (
              <View style={styles.storesError}>
                <AppText color={colors.dangerText}>{errorMessage(stores.error)}</AppText>
                <Button label={t('common.retry')} variant="secondary" onPress={() => void stores.refetch()} />
              </View>
            ) : null}
            {stores.data && matching.length === 0 ? <AppText color={colors.ink2}>{t('accounts.noStores')}</AppText> : null}
            {shownStores.length > 0 ? (
              <View accessibilityRole="radiogroup" style={styles.stores}>
                {shownStores.map((s, i) => {
                  const on = s.id === storeId;
                  return (
                    <Pressable
                      key={s.id}
                      accessibilityRole="radio"
                      accessibilityLabel={s.name}
                      accessibilityState={{ checked: on }}
                      onPress={() => setStoreId(s.id)}
                      style={[styles.storeRow, i > 0 && styles.rowLine, on && styles.storeRowOn]}
                    >
                      <StoreLogo name={s.name} logo={s.logo} size={32} />
                      <AppText weight={on ? 'semibold' : 'regular'} size={15} style={styles.fill}>
                        {s.name}
                      </AppText>
                      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}
        <TextField label={t('auth.details.firstName')} value={firstName} onChangeText={setFirstName} maxLength={100} />
        <TextField label={t('auth.details.lastName')} value={lastName} onChangeText={setLastName} maxLength={100} />
        <TextField label={t('auth.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="01xxxxxxxxx" />
        {error ? (
          <AppText accessibilityRole="alert" color={colors.dangerText}>
            {error}
          </AppText>
        ) : null}
        <Button label={t('common.save')} size="lg" disabled={!ready} loading={busy} onPress={() => void save()} />
      </View>
    </BottomSheet>
  );
}

/** The generated password, once (contract §2, §11.2): copy or share it, then it is gone. */
function PasswordSheet({ shown, onClose }: { shown: Shown | null; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const [copied, setCopied] = useState(false);
  const close = () => {
    setCopied(false);
    onClose();
  };
  return (
    <BottomSheet visible={shown !== null} title={t('accounts.passwordTitle')} description={t('accounts.passwordBody')} onClose={close}>
      {shown ? (
        <View style={styles.sheetBody}>
          <View style={styles.passwordBox}>
            <AppText size={13} color={colors.ink3} style={styles.ltrCentered}>
              {shown.phone}
            </AppText>
            <AppText testID="generated-password" weight="bold" size={26} style={styles.password}>
              {shown.password}
            </AppText>
          </View>
          <View style={styles.row}>
            <Button
              label={copied ? t('accounts.copied') : t('accounts.copy')}
              variant="secondary"
              style={styles.flex}
              onPress={() => {
                void Clipboard.setStringAsync(shown.password).then(() => {
                  setCopied(true);
                  toast.show(t('accounts.copied'), 'success');
                });
              }}
            />
            <Button
              label={t('accounts.share')}
              variant="secondary"
              style={styles.flex}
              onPress={() => void Share.share({ message: t('accounts.shareMessage', { phone: shown.phone, password: shown.password }) })}
            />
          </View>
          <Button label={t('accounts.done')} size="lg" onPress={close} />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  head: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  grow: { flexGrow: 1 },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  skeleton: { height: 88, borderRadius: radius.lg + 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg + 4,
    backgroundColor: colors.sheet,
    ...shadows.sheet,
  },
  cardText: { flex: 1, gap: 2, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flexShrink: 1 },
  ltr: { writingDirection: 'ltr', alignSelf: 'flex-start' },
  ltrCentered: { writingDirection: 'ltr' },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  tagDanger: { backgroundColor: colors.danger50 },
  tagOk: { backgroundColor: colors.success50 },
  iconAction: { width: sizes.icon, height: sizes.icon, alignItems: 'center', justifyContent: 'center', borderRadius: sizes.icon / 2, backgroundColor: colors.paper },
  footer: { padding: spacing.lg, backgroundColor: colors.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  sheetBody: { gap: spacing.md, paddingBottom: spacing.md },
  storePick: { gap: spacing.sm },
  storesError: { gap: spacing.sm, alignItems: 'flex-start' },
  stores: { borderRadius: radius.lg + 2, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  storeRowOn: { backgroundColor: colors.primary50 },
  fill: { flex: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primaryIcon },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  passwordBox: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg + 4,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  password: { letterSpacing: 2, writingDirection: 'ltr' },
  flex: { flex: 1 },
}));
