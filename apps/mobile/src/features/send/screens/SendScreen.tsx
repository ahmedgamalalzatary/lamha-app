import { type Address, formatMoney, SEND_SIZES, SEND_TEXT_MAX, SEND_WHATS, type SendSize, type SendWhat, sendPriceFor, sendProblem, sendSizeExtra, sendTotal } from '@tawsela/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowDown, Box, ChevronDown, FileText, KeyRound, type LucideIcon, MoreHorizontal, Package, Soup } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Marked } from '@/components/Marked';
import { Leader, Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useChosenAddress, useDeliveryScope } from '@/features/addresses/hooks/chosen-address';
import { newRequestId } from '@/features/checkout/api/checkout';
import { RadioSheet } from '@/features/stores/components/RadioSheet';
import { sendApi, useSendOptions } from '../api/send';

const WHAT_ICONS: Record<SendWhat, LucideIcon> = { documents: FileText, home_food: Soup, keys: KeyRound, parcel: Package, other: MoreHorizontal };

/** A saved address as the rider reads it: street, building, floor, flat, landmark. */
const addressText = (a: Address) =>
  [a.street, a.building, a.floor, a.apartment, a.landmark]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join('، ');

/**
 * "ابعت أي حاجة" (L7 #18, lamha c10): where the rider picks up and drops off (a zone and the details
 * of each; the drop-off starts at the chosen address), what is sent and its size, then "سعر المشوار"
 * from the admin's price for the pair of zones plus the size's extra. The sender pays it in cash at
 * pickup. It goes straight to the riders.
 */
export function SendScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const options = useSendOptions();
  const { address } = useChosenAddress();
  // The drop-off starts at the chosen address, so the form waits for the addresses (or their failure).
  const scope = useDeliveryScope();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t('send.title')} subtitle={t('send.subtitle')} />
      {options.data && (scope.ready || scope.failed) ? (
        <SendForm options={options.data} address={address} />
      ) : options.isError ? (
        <View style={styles.body}>
          <AppText color={colors.dangerText}>{errorMessage(options.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void options.refetch()} />
        </View>
      ) : (
        <View style={styles.body}>
          <Skeleton style={styles.skeleton} />
        </View>
      )}
    </SafeAreaView>
  );
}

function SendForm({ options, address }: { options: NonNullable<ReturnType<typeof useSendOptions>['data']>; address: Address | undefined }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const client = useQueryClient();
  const userId = useSession((s) => s.user?.id);
  const first = options.zones[0]?.id ?? 0;
  const home = address && options.zones.some((z) => z.id === address.zone.id) ? address : undefined;
  const [from, setFrom] = useState({ zoneId: first, text: '' });
  const [to, setTo] = useState({ zoneId: home?.zone.id ?? first, text: home ? addressText(home) : '' });
  const [what, setWhat] = useState<SendWhat>('documents');
  const [size, setSize] = useState<SendSize>('small');
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const requestId = useRef(newRequestId());

  const zoneName = (id: number) => options.zones.find((z) => z.id === id)?.name ?? '';
  const pair = sendPriceFor(options.prices, from.zoneId, to.zoneId);
  const total = sendTotal(options.prices, from.zoneId, to.zoneId, size);
  const written = sendProblem({ from, to }) === null;
  const ready = options.open && total !== null && written;

  const submit = useSubmit(async () => {
    if (!ready || total === null) return;
    try {
      const { order } = await sendApi.place({ requestId: requestId.current, from, to, what, size, expectedTotal: total });
      void client.invalidateQueries({ queryKey: ['orders', userId] });
      toast.show(t('send.placed'), 'success');
      router.replace(`/order/${order.id}`);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      void client.invalidateQueries({ queryKey: ['send', 'options'] });
    }
  });

  return (
    <>
      <KeyboardAvoidingView style={styles.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {options.open ? null : (
            <View style={styles.closed}>
              <AppText color={colors.dangerText}>{t('send.closed')}</AppText>
            </View>
          )}
          <View style={styles.card}>
            <Place
              label={t('send.from')}
              dot={colors.primaryIcon}
              zone={zoneName(from.zoneId)}
              text={from.text}
              placeholder={t('send.fromHint')}
              onZone={() => setPicking('from')}
              onText={(text) => setFrom((p) => ({ ...p, text }))}
            />
            <View style={styles.between}>
              <ArrowDown size={16} color={colors.ink3} />
              <View style={styles.grow}>
                <Leader />
              </View>
            </View>
            <Place
              label={t('send.to')}
              dot={colors.successText}
              zone={zoneName(to.zoneId)}
              text={to.text}
              placeholder={t('send.toHint')}
              onZone={() => setPicking('to')}
              onText={(text) => setTo((p) => ({ ...p, text }))}
            />
          </View>

          <AppText weight="semibold" size={fontSizes.listTitle}>
            {t('send.what')}
          </AppText>
          <View accessibilityRole="radiogroup" style={styles.whats}>
            {SEND_WHATS.map((w) => {
              const Icon = WHAT_ICONS[w];
              const on = what === w;
              return (
                <Pressable
                  key={w}
                  accessibilityRole="radio"
                  accessibilityLabel={t(`send.whats.${w}`)}
                  accessibilityState={{ checked: on }}
                  onPress={() => setWhat(w)}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Icon size={20} color={on ? colors.primaryIcon : colors.ink2} />
                  <AppText size={12} color={on ? colors.primaryText : colors.ink2} numberOfLines={1}>
                    {t(`send.whats.${w}`)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <AppText weight="semibold" size={fontSizes.listTitle}>
            {t('send.size')}
          </AppText>
          <View accessibilityRole="radiogroup" style={styles.sizes}>
            {SEND_SIZES.map((s) => {
              const on = size === s;
              return (
                <Pressable
                  key={s}
                  accessibilityRole="radio"
                  accessibilityLabel={t(`send.sizes.${s}`)}
                  accessibilityState={{ checked: on }}
                  onPress={() => setSize(s)}
                  style={[styles.size, on && styles.chipOn]}
                >
                  <Box size={20} color={on ? colors.primaryIcon : colors.ink3} />
                  <AppText weight="medium">{t(`send.sizes.${s}`)}</AppText>
                  <AppText size={11.5} color={colors.ink3}>
                    {t(`send.sizeHints.${s}`)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <Receipt style={styles.receipt}>
            <AppText weight="semibold" size={15}>
              {t('send.price')}
            </AppText>
            {pair === null ? (
              <AppText color={colors.dangerText}>{t('send.noPrice')}</AppText>
            ) : (
              <>
                <ReceiptRow label={`${zoneName(from.zoneId)} ← ${zoneName(to.zoneId)}`} amount={pair} />
                <ReceiptRow label={t('send.sizeLine', { size: t(`send.sizes.${size}`) })} amount={sendSizeExtra(size)} />
                <Perforation />
                <View style={styles.totalRow}>
                  <Marked>
                    <AppText weight="bold" size={17}>
                      {t('orders.grandTotal')}
                    </AppText>
                  </Marked>
                  <Leader />
                  <AppText weight="bold" size={17}>
                    {formatMoney(total ?? 0, locale)}
                  </AppText>
                </View>
              </>
            )}
            <AppText size={12.5} color={colors.ink3}>
              {t('send.fixed')}
            </AppText>
            <AppText size={12.5} color={colors.ink3}>
              {t('send.cash')}
            </AppText>
          </Receipt>
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={styles.footer}>
        {written ? null : (
          <AppText size={13} color={colors.ink3} style={styles.centred}>
            {t('send.missing')}
          </AppText>
        )}
        <Button
          label={total === null ? t('send.order') : `${t('send.order')} • ${formatMoney(total, locale)}`}
          disabled={!ready}
          loading={submit.busy}
          onPress={() => void submit.run()}
        />
      </View>
      <RadioSheet<number>
        visible={picking !== null}
        title={picking === 'to' ? t('send.to') : t('send.from')}
        value={picking === 'to' ? to.zoneId : from.zoneId}
        options={options.zones.map((z) => ({ value: z.id, label: z.name }))}
        onChange={(zoneId) => (picking === 'to' ? setTo((p) => ({ ...p, zoneId })) : setFrom((p) => ({ ...p, zoneId })))}
        onClose={() => setPicking(null)}
      />
    </>
  );
}

/** "هيستلم من" / "هيسلم في": the zone (opens the list) and the written details. */
function Place(p: { label: string; dot: string; zone: string; text: string; placeholder: string; onZone: () => void; onText: (text: string) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  return (
    <View style={styles.place}>
      <View style={styles.placeLabel}>
        <View style={[styles.dot, { backgroundColor: p.dot }]} />
        <AppText size={13} weight="medium" color={colors.ink2}>
          {p.label}
        </AppText>
      </View>
      <View style={styles.placeRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('send.zoneOf', { place: p.label, zone: p.zone })} onPress={p.onZone} style={styles.zone}>
          <AppText numberOfLines={1} style={styles.grow}>
            {p.zone}
          </AppText>
          <ChevronDown size={16} color={colors.ink2} />
        </Pressable>
        <TextInput
          accessibilityLabel={t('send.detailsOf', { place: p.label })}
          value={p.text}
          onChangeText={p.onText}
          placeholder={p.placeholder}
          placeholderTextColor={colors.ink3}
          maxLength={SEND_TEXT_MAX}
          style={[styles.input, { textAlign }]}
        />
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  body: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  skeleton: { height: 220, borderRadius: radius.card },
  closed: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.danger50 },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm, ...shadows.sheet },
  place: { gap: spacing.sm },
  placeLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  placeRow: { flexDirection: 'row', gap: spacing.sm },
  zone: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, width: 110, height: 48, paddingHorizontal: spacing.md, borderRadius: radius.md,
    backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  input: { flex: 1, height: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line,
    fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  between: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingStart: spacing.xs },
  whats: { flexDirection: 'row', gap: spacing.sm },
  chip: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: spacing.md, borderRadius: radius.lg, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.primary50, borderColor: colors.primaryIcon },
  sizes: { flexDirection: 'row', gap: spacing.sm },
  size: { flex: 1, gap: spacing.xs, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  receipt: { gap: spacing.sm },
  totalRow: { flexDirection: 'row', alignItems: 'center' },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, backgroundColor: colors.sheet,
    borderTopWidth: 1, borderTopColor: colors.line },
  centred: { textAlign: 'center' },
}));
