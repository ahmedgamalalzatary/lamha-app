import DateTimePicker from '@react-native-community/datetimepicker';
import { BUSY_MINUTES, formatClock, type PartnerStore, toLatinDigits } from '@tawsela/shared';
import { router } from 'expo-router';
import { ChartLine, ChevronLeft, Clock, type LucideIcon, MessageSquareText, Power, Printer, ReceiptText } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { Photo } from '@/components/Photo';
import { PressableScale } from '@/components/PressableScale';
import { Rating } from '@/components/Rating';
import { StoreLogo } from '@/components/StoreLogo';
import { Switch } from '@/components/Switch';
import { toast } from '@/components/Toast';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { usePartnerOrderCounts, usePartnerStore, useUpdatePartnerStore } from '../api/partner';
import { useAutoPrint } from '../auto-print';

type Taking = 'open' | 'busy' | 'closed';
const takingOf = (s: PartnerStore): Taking => (s.closedNow ? 'closed' : s.busyMinutes !== null ? 'busy' : 'open');

/**
 * The partner's store at the top of حسابي (L10, lamha p05): the cover with the letter logo, the name, the
 * stars and the area, then a white card: مواعيد العمل (a sheet changes them), استقبال الطلبات (مفتوح ·
 * زحمة · مقفول; زحمة asks for the extra minutes, L10 #21), آراء العملاء (#23) and "الطلبات اللي اتعملت"
 * [Client]. p05's bank and staff rows are left out: neither exists here.
 */
export function PartnerStoreCard() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const store = usePartnerStore();
  const counts = usePartnerOrderCounts();
  const [hours, setHours] = useState(false);
  if (!store.data) return null;
  const s = store.data;
  return (
    <View style={styles.wrap}>
      <View>
        <Photo uri={mediaUrl(s.cover)} style={styles.cover} />
        <View style={styles.logo}>
          <StoreLogo name={s.name} logo={mediaUrl(s.logo)} size={64} />
        </View>
      </View>
      <View style={styles.names}>
        <AppText accessibilityRole="header" weight="bold" size={21}>
          {s.name}
        </AppText>
        <View style={styles.meta}>
          {s.rating !== null ? <Rating value={s.rating} count={s.ratingCount} /> : null}
          {s.rating !== null && s.area ? <AppText color={colors.ink3}>•</AppText> : null}
          {s.area ? (
            <AppText size={13.5} color={colors.ink2}>
              {s.area}
            </AppText>
          ) : null}
        </View>
      </View>
      <View style={styles.card}>
        <Row
          icon={Clock}
          label={t('partner.hours')}
          value={t('partner.hoursValue', { from: formatClock(s.opensAt, locale), to: formatClock(s.closesAt, locale) })}
          first
          onPress={() => setHours(true)}
        />
        <TakingRow store={s} />
        <AutoPrintRow />
        <Row icon={MessageSquareText} label={t('partner.reviews')} onPress={() => router.push('/partner-reviews')} />
        {/* D4, demo #22. */}
        <Row icon={ChartLine} label={t('partner.reports')} onPress={() => router.push('/partner-reports')} />
        <Row
          icon={ReceiptText}
          label={t('partner.ordersMade')}
          badge={counts.data ? String(counts.data.delivered) : undefined}
          onPress={() => router.push('/partner/orders')}
        />
      </View>
      <HoursSheet store={s} visible={hours} onClose={() => setHours(false)} />
    </View>
  );
}

function Row({ icon: Icon, label, value, badge, first, onPress }: { icon: LucideIcon; label: string; value?: string; badge?: string; first?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[label, value ?? badge].filter(Boolean).join(': ')}
      onPress={onPress}
      scaleTo={0.99}
      style={[styles.row, !first && styles.rowLine]}
    >
      <Icon size={20} color={colors.ink2} />
      <AppText size={15} style={styles.grow}>
        {label}
      </AppText>
      {value ? (
        <AppText size={13} color={colors.ink3}>
          {value}
        </AppText>
      ) : null}
      {badge !== undefined ? (
        <View style={styles.badge}>
          <AppText weight="bold" size={12} color={colors.onColor}>
            {badge}
          </AppText>
        </View>
      ) : null}
      <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
    </PressableScale>
  );
}

/** "طباعة الطلبات تلقائيًا": this phone's own switch, off at first. */
function AutoPrintRow() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const on = useAutoPrint((s) => s.on);
  return (
    <View style={[styles.row, styles.rowLine]}>
      <Printer size={20} color={colors.ink2} />
      <View style={styles.grow}>
        <AppText size={15}>{t('partner.autoPrint')}</AppText>
        <AppText size={12} color={colors.ink3}>
          {t('partner.autoPrintHint')}
        </AppText>
      </View>
      <Switch label={t('partner.autoPrint')} value={on} onChange={(next) => useAutoPrint.setState({ on: next })} />
    </View>
  );
}

/** "استقبال الطلبات" with مفتوح · زحمة · مقفول; زحمة opens the minutes sheet. */
function TakingRow({ store }: { store: PartnerStore }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const update = useUpdatePartnerStore();
  const [asking, setAsking] = useState(false);
  const now = takingOf(store);
  const save = (body: Parameters<typeof update.mutate>[0], word: Parameters<typeof t>[0], after?: () => void) =>
    update.mutate(body, {
      onSuccess: () => {
        toast.show(t(word));
        after?.();
      },
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  const pick = (to: Taking) => {
    if (to === 'busy') return setAsking(true);
    if (to === now) return;
    save(to === 'closed' ? { closedNow: true, busyMinutes: null } : { closedNow: false, busyMinutes: null }, to === 'closed' ? 'partner.toastClosed' : 'partner.toastOpen');
  };
  const options: { value: Taking; label: string }[] = [
    { value: 'open', label: t('partner.statusOpen') },
    { value: 'busy', label: t('partner.statusBusy') },
    { value: 'closed', label: t('partner.statusClosed') },
  ];
  return (
    <View style={[styles.row, styles.rowLine]}>
      <Power size={20} color={colors.ink2} />
      <View style={styles.grow}>
        <AppText size={15}>{t('partner.taking')}</AppText>
        {store.busyMinutes !== null && !store.closedNow ? (
          <AppText size={12} color={colors.primaryText}>
            {t('partner.busyNow', { n: store.busyMinutes })}
          </AppText>
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('partner.taking')} style={styles.radios}>
        {options.map((o) => {
          const on = o.value === now;
          return (
            <PressableScale
              key={o.value}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ checked: on, disabled: update.isPending }}
              disabled={update.isPending}
              onPress={() => pick(o.value)}
              scaleTo={0.95}
              style={[styles.radio, on && styles.radioOn]}
            >
              <AppText size={12.5} weight={on ? 'semibold' : 'regular'} color={on ? colors.ink : colors.ink2}>
                {o.label}
              </AppText>
            </PressableScale>
          );
        })}
      </View>
      <BusySheet
        visible={asking}
        current={store.busyMinutes}
        busy={update.isPending}
        onClose={() => setAsking(false)}
        onSave={(minutes) => save({ closedNow: false, busyMinutes: minutes }, 'partner.toastBusy', () => setAsking(false))}
      />
    </View>
  );
}

/** "المحل زحمة": the minutes customers see added to the delivery time, 5 to 120. */
function BusySheet({ visible, current, busy, onClose, onSave }: { visible: boolean; current: number | null; busy: boolean; onClose: () => void; onSave: (minutes: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? (current === null ? '' : String(current));
  const digits = toLatinDigits(text).trim();
  const minutes = /^\d+$/.test(digits) ? Number(digits) : null;
  const ok = minutes !== null && minutes >= BUSY_MINUTES.min && minutes <= BUSY_MINUTES.max;
  const close = () => {
    setTyped(null);
    onClose();
  };
  return (
    <BottomSheet visible={visible} title={t('partner.busyTitle')} description={t('partner.busyNote')} onClose={close}>
      <View style={styles.sheet}>
        <View style={styles.inputBox}>
          <TextInput
            accessibilityLabel={t('partner.busyMinutes')}
            placeholder={t('partner.busyMinutes')}
            placeholderTextColor={colors.ink3}
            value={text}
            onChangeText={setTyped}
            keyboardType="number-pad"
            maxLength={3}
            autoFocus
            style={[styles.input, { textAlign }]}
          />
        </View>
        <AppText size={13} color={ok || !text ? colors.ink3 : colors.dangerText}>
          {t('partner.busyHint', { min: BUSY_MINUTES.min, max: BUSY_MINUTES.max })}
        </AppText>
        <Button
          label={t('partner.busyOk')}
          size="lg"
          disabled={!ok}
          loading={busy}
          onPress={() => {
            if (ok) {
              setTyped(null);
              onSave(minutes);
            }
          }}
        />
      </View>
    </BottomSheet>
  );
}

type Field = 'opensAt' | 'closesAt';
const dateOf = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return new Date(2026, 0, 1, h, m);
};
const hhmmOf = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** مواعيد العمل: when the store opens and closes (Cairo time; closing earlier runs past midnight). */
function HoursSheet({ store, visible, onClose }: { store: PartnerStore; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const update = useUpdatePartnerStore();
  const [draft, setDraft] = useState<Record<Field, string> | null>(null);
  const [editing, setEditing] = useState<Field | null>(null);
  const hours = draft ?? { opensAt: store.opensAt, closesAt: store.closesAt };
  const pick = (field: Field, date: Date) => setDraft({ ...hours, [field]: hhmmOf(date) });
  const close = () => {
    setDraft(null);
    setEditing(null);
    update.reset();
    onClose();
  };
  const fieldButton = (field: Field, label: string): ReactNode => (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${label} ${formatClock(hours[field], locale)}`}
      onPress={() => setEditing(field)}
      style={[styles.timeBox, editing === field && styles.timeBoxOn]}
    >
      <AppText size={13} color={colors.ink3}>
        {label}
      </AppText>
      <AppText weight="semibold" size={17}>
        {formatClock(hours[field], locale)}
      </AppText>
    </PressableScale>
  );
  return (
    <BottomSheet visible={visible} title={t('partner.hours')} onClose={close}>
      <View style={styles.sheet}>
        <View style={styles.times}>
          {fieldButton('opensAt', t('partner.opensAt'))}
          {fieldButton('closesAt', t('partner.closesAt'))}
        </View>
        {editing && Platform.OS !== 'android' ? (
          <DateTimePicker testID="store-hours-time" value={dateOf(hours[editing])} mode="time" display="spinner" onValueChange={(_, date) => pick(editing, date)} />
        ) : null}
        {editing && Platform.OS === 'android' ? (
          <DateTimePicker
            value={dateOf(hours[editing])}
            mode="time"
            onValueChange={(_, date) => {
              setEditing(null);
              pick(editing, date);
            }}
            onDismiss={() => setEditing(null)}
          />
        ) : null}
        {update.error ? (
          <AppText accessibilityRole="alert" color={colors.dangerText}>
            {errorMessage(update.error)}
          </AppText>
        ) : null}
        <Button
          label={t('partner.saveHours')}
          size="lg"
          disabled={draft === null}
          loading={update.isPending}
          onPress={() =>
            update.mutate(hours, {
              onSuccess: () => {
                toast.show(t('partner.hoursSaved'), 'success');
                close();
              },
            })
          }
        />
      </View>
    </BottomSheet>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  wrap: { gap: spacing.md },
  grow: { flex: 1 },
  cover: { height: 150, borderRadius: radius.lg + 4 },
  logo: { position: 'absolute', bottom: -28, start: spacing.lg, borderRadius: radius.lg + 4, borderWidth: 3, borderColor: colors.sheet, ...shadows.sheet },
  names: { paddingTop: spacing.xl + spacing.sm, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 4, overflow: 'hidden', ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md + 2 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  badge: { minWidth: 24, height: 22, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  radios: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.lg, backgroundColor: colors.segmentGrey },
  radio: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md },
  radioOn: { backgroundColor: colors.segmentOn, ...shadows.sheet },
  sheet: { gap: spacing.lg, paddingBottom: spacing.md },
  inputBox: { height: 60, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.lg + 4, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  input: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink },
  times: { flexDirection: 'row', gap: spacing.md },
  timeBox: { flex: 1, gap: 2, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  timeBoxOn: { borderColor: colors.primaryIcon },
}));
