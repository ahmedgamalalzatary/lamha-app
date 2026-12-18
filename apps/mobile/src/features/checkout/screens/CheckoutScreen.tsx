import {
  addressLine,
  cashDue,
  type CheckoutQuote,
  type CustomerCart,
  formatMoney,
  type LatLng,
  PHARMACY_REQUEST_KINDS,
  type PharmacyRequest,
  type PharmacyRequestKind,
  pointsPay,
  pointsToGo,
  pointsWorth,
  slotLabel,
  TIP_MAX,
  TIP_PRESETS,
  toLatinDigits,
  walletPays,
} from '@tawsela/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Banknote, CalendarClock, Check, ChevronLeft, Info, MapPin, ReceiptText, Sparkles, Store as StoreIcon, TicketPercent, Wallet } from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { EmptyState } from '@/components/EmptyState';
import { Marked } from '@/components/Marked';
import { PressableScale } from '@/components/PressableScale';
import { Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { ApiRequestError } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useChosenAddress } from '@/features/addresses/hooks/chosen-address';
import { AddressesSheet } from '@/features/addresses/components/AddressesSheet';
import { confirmOnMap, usePickedSpot } from '@/features/addresses/picked-spot';
import { cartChanged, cartKeys, useCart } from '@/features/cart/api/cart';
import { Block } from '@/features/cart/screens/CartScreen';
import { useStorePage } from '@/features/store/api/store';
import { pointsKey } from '@/features/points/api/points';
import { walletKey } from '@/features/wallet/api/wallet';
import { checkoutApi, newRequestId, useCheckoutQuote } from '../api/checkout';

/** "سيصل خلال 30 دقيقة" when the store page has not said its own time yet. */
const DEFAULT_MINUTES = 30;

const couponError = (e: unknown) => e instanceof ApiRequestError && e.code?.startsWith('COUPON_') === true;

/**
 * Tawsilty's "إتمام الدفع" (contract §8.7, customer/checkout/*): the delivery address with "تغيير", now or
 * a later slot today, cash on delivery, the bill (products and the distance delivery fee, no service
 * fee) and "تنفيذ الطلب <total>". A delivery is confirmed on the map first [Client, §8.6]. "رصيدك"
 * pays from the wallet (Phase 17); the coupon box joins in Phase 20. A pharmacy request (§8.11) comes
 * here straight from "الروشتة": a delivery with the fees only, under the red "سيتم إعلامك بسعر الطلب من
 * قبل الصيدلية"; codes and points are not offered on it [Owner, 2026-11-26].
 */
export function CheckoutScreen() {
  const styles = useStyles();
  const t = useT();
  const params = useLocalSearchParams<{ storeId?: string; pharmacy?: string; kind?: string; image?: string; text?: string }>();
  const request = requestFrom(params);
  const storeId = request?.storeId ?? Number(params.storeId);
  const { cart, query } = useCart(request ? 0 : storeId);
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('checkout.title')} subtitle={cart?.store.name} onBack={() => (router.canGoBack() ? router.back() : router.navigate(`/cart/${storeId}`))} />
      {request ? (
        <CheckoutBody request={request} />
      ) : cart ? (
        <CheckoutBody key={cart.id} cart={cart} />
      ) : query.isPending ? (
        <View style={styles.padded}>
          <Skeleton style={styles.skeleton} />
          <Skeleton style={styles.skeleton} />
        </View>
      ) : (
        <EmptyState icon={ReceiptText} title={t('cart.empty')} message={t('cart.emptyMessage')} action={{ label: t('cart.browse'), onPress: () => router.navigate('/customer') }} />
      )}
    </SafeAreaView>
  );
}

type Requested = PharmacyRequest & { storeId: number };

/** The request "الروشتة" handed over in the route, or null for a store's cart. */
function requestFrom(p: { pharmacy?: string; kind?: string; image?: string; text?: string }): Requested | null {
  const storeId = Number(p.pharmacy);
  if (!p.pharmacy || !Number.isInteger(storeId) || !PHARMACY_REQUEST_KINDS.includes(p.kind as PharmacyRequestKind)) return null;
  return { storeId, kind: p.kind as PharmacyRequestKind, image: p.image || null, text: p.text ?? '' };
}

function CheckoutBody({ cart, request }: { cart: CustomerCart; request?: undefined } | { cart?: undefined; request: Requested }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const client = useQueryClient();
  const userId = useSession((s) => s.user?.id);
  const delivery = cart ? cart.mode === 'delivery' : true;
  const storeId = cart ? cart.store.id : request.storeId;
  /** What the bill is for: the store's cart, or the pharmacy request. */
  const paidFor = cart ? { cartId: cart.id } : { request };
  const { address } = useChosenAddress();
  const page = useStorePage(storeId);
  const addressId = delivery ? address?.id : undefined;
  /** The spot confirmed on the map, for the address it was confirmed for. */
  const [confirmed, setConfirmed] = useState<{ addressId: number; spot: LatLng } | null>(null);
  const location = confirmed && confirmed.addressId === addressId ? confirmed.spot : undefined;
  const [slot, setSlot] = useState<number | null>(null);
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [picking, setPicking] = useState<number | null>(null);
  const [addressesOpen, setAddressesOpen] = useState(false);
  /** "رصيد المحفظة": off until the customer switches it on [Derived]. */
  const [payWallet, setPayWallet] = useState(false);
  /** "نقاطي": off until switched on [Derived]; it pays what the wallet left [Owner, 2026-11-26]. */
  const [payPoints, setPayPoints] = useState(false);
  /** "وفر على طلبك": what is typed, and the code the bill was priced with (§8.7). */
  const [codeText, setCodeText] = useState('');
  const [couponCode, setCouponCode] = useState<string>();
  const [applying, setApplying] = useState(false);
  /** "إكرامية للطيار" (L3 #8): 0 is "لأ شكراً"; "other" shows the box for any amount. */
  const [tipChoice, setTipChoice] = useState<number | 'other'>(0);
  const [tipText, setTipText] = useState('');
  const textAlign = useTextStart();
  const requestId = useRef(newRequestId());
  /** Stops listening for the map's "تأكيد الموقع", while the map is open. */
  const awaitingMap = useRef<(() => void) | null>(null);

  const quoteKey = ['checkout', userId, cart ? cart.id : JSON.stringify(request), cart?.total ?? 0, cart?.mode ?? 'delivery', addressId ?? null, location?.lat ?? null, location?.lng ?? null, couponCode ?? null];
  const quote = useCheckoutQuote(quoteKey, { ...paidFor, addressId, location, couponCode }, !delivery || addressId !== undefined, (error) => {
    // Remove a code that stopped working and ask for the bill again without it.
    if (couponCode && couponError(error)) {
      toast.show(errorMessage(error), 'hint');
      setCouponCode(undefined);
    }
  });
  const bill = quote.data;
  /** The tip on this bill: none when it cannot take one; a typed amount stops at the cap. */
  const typedTip = Number(tipText);
  const tip = !bill?.tipAllowed ? 0 : tipChoice === 'other' ? (Number.isInteger(typedTip) && typedTip > 0 ? Math.min(typedTip, TIP_MAX) : 0) : tipChoice;

  /** تطبيق: prices the bill with the code; a code that cannot be used says why and changes nothing. */
  const applyCode = async () => {
    const code = codeText.trim();
    if (!code) {
      toast.show(t('checkout.couponEmpty'), 'error');
      return;
    }
    setApplying(true);
    try {
      const priced = await checkoutApi.quote({ ...paidFor, addressId, location, couponCode: code });
      client.setQueryData([...quoteKey.slice(0, 8), code], priced);
      setCouponCode(code);
    } catch (e) {
      // A code that cannot be used shows in the dark toast (customer/checkout/coupon-invalid-code-toast.png).
      toast.show(errorMessage(e), couponError(e) ? 'hint' : 'error');
    } finally {
      setApplying(false);
    }
  };

  const refresh = () => {
    if (cart) void client.invalidateQueries({ queryKey: cartKeys.store(userId, cart.store.id) });
    void client.invalidateQueries({ queryKey: ['checkout', userId] });
  };

  /** `picked`: a spot just confirmed on the map, for this address; it is kept once the server prices it. */
  const submit = useSubmit(async (shown: CheckoutQuote, spot?: LatLng, picked?: number) => {
    // The map may have moved the spot: price it before placing, and stop if the bill changed.
    const current = spot && picked !== undefined ? await checkoutApi.quote({ ...paidFor, addressId: picked, location: spot, couponCode }) : shown;
    if (spot && picked !== undefined) {
      client.setQueryData([...quoteKey.slice(0, 5), picked, spot.lat, spot.lng, couponCode ?? null], current);
      setConfirmed({ addressId: picked, spot });
    }
    const pay = (bill: CheckoutQuote) => paidFrom(bill, payWallet, payPoints);
    const { walletPaid, points } = pay(current);
    const before = pay(shown);
    if (current.total !== shown.total || walletPaid !== before.walletPaid || points.points !== before.points.points) {
      throw new ApiRequestError(409, 'The bill changed', 'CHECKOUT_TOTAL_CHANGED');
    }
    try {
      await checkoutApi.place({
        ...(cart ? { cartId: current.cartId ?? cart.id } : { request }),
        addressId,
        location: spot,
        slot,
        expectedTotal: current.total,
        expectedWalletPaid: walletPaid,
        expectedPointsSpent: points.points,
        couponCode,
        tip: current.tipAllowed && tip > 0 ? tip : undefined,
        requestId: requestId.current,
      });
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 409) refresh();
      throw e;
    }
    if (cart) {
      client.setQueryData(cartKeys.store(userId, cart.store.id), { cart: null });
      cartChanged(client, userId);
    }
    void client.invalidateQueries({ queryKey: ['orders', userId] });
    if (walletPaid > 0) void client.invalidateQueries({ queryKey: [...walletKey, userId] });
    if (points.points > 0) void client.invalidateQueries({ queryKey: [...pointsKey, userId] });
    toast.show(t('checkout.placed'), 'success');
    router.replace('/customer/orders');
  });

  // A map left open when the screen goes stops listening.
  useEffect(() => () => awaitingMap.current?.(), []);

  const place = () => {
    if (!bill) return;
    if (!delivery || location) {
      void submit.run(bill, location);
      return;
    }
    if (!address) return;
    const forAddress = address.id;
    // Back from the map with "تأكيد الموقع": go on with that spot.
    awaitingMap.current?.();
    awaitingMap.current = usePickedSpot.subscribe((state) => {
      if (!state.confirmed || !state.spot) return;
      awaitingMap.current?.();
      awaitingMap.current = null;
      usePickedSpot.setState({ confirmed: false });
      void submit.run(bill, { lat: state.spot.lat, lng: state.spot.lng }, forAddress);
    });
    confirmOnMap({ lat: address.lat, lng: address.lng });
  };

  const minutes = page.data?.deliveryMinutes ?? DEFAULT_MINUTES;
  const slots = bill?.slots ?? [];
  const { walletPaid, points: pointsUsed } = bill ? paidFrom(bill, payWallet, payPoints) : { walletPaid: 0, points: { points: 0, value: 0 } };
  const toPay = bill ? cashDue({ total: bill.total, walletPaid, pointsPaid: pointsUsed.value, tip }) : 0;
  const canSpendPoints = !!bill && bill.points.pointValue > 0 && bill.pointsBalance >= bill.points.minimum && bill.pointsBalance > 0;

  return (
    <>
      <ScrollView style={styles.grow} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Block title={t('checkout.deliveryBlock')}>
          {delivery ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('checkout.change')}
              onPress={() => (address ? setAddressesOpen(true) : router.push('/address/map'))}
              style={styles.optionRow}
            >
              <View style={styles.tile}>
                <MapPin size={20} color={colors.primaryIcon} />
              </View>
              <View style={styles.grow}>
                <AppText weight="medium" size={15} numberOfLines={1}>
                  {address?.landmark ?? t('checkout.chooseAddress')}
                </AppText>
                {address ? (
                  <AppText size={13} color={colors.ink2} numberOfLines={1}>
                    {addressLine(address)}
                  </AppText>
                ) : null}
              </View>
              <AppText weight="medium" size={13.5} color={colors.primaryText}>
                {t('checkout.change')}
              </AppText>
            </PressableScale>
          ) : (
            <View style={styles.optionRow}>
              <View style={styles.tile}>
                <StoreIcon size={20} color={colors.primaryIcon} />
              </View>
              <AppText weight="medium" size={15} style={styles.grow}>
                {t('checkout.pickupFrom', { store: cart?.store.name ?? '' })}
              </AppText>
            </View>
          )}
          <View accessibilityRole="radiogroup" style={styles.choices}>
            <Choice
              icon={<CalendarClock size={20} color={slot === null ? colors.onColor : colors.ink2} />}
              label={t(delivery ? 'checkout.now' : 'checkout.nowPickup', { minutes })}
              checked={slot === null}
              onPress={() => setSlot(null)}
            />
            <Choice
              icon={<CalendarClock size={20} color={slot !== null ? colors.onColor : colors.ink2} />}
              label={slot === null ? t('checkout.later') : t('checkout.laterAt', { time: slotLabel(slot) })}
              checked={slot !== null}
              chevron
              onPress={() => {
                setPicking(slot);
                setSlotsOpen(true);
              }}
            />
          </View>
        </Block>

        <Block title={t('checkout.payment')}>
          <View accessibilityRole="radiogroup">
            <Choice icon={<Banknote size={20} color={colors.onColor} />} label={t('checkout.payCash')} sub={t('checkout.cashSub')} checked onPress={() => undefined} />
          </View>
          <View style={styles.paper}>
            {/* customer/checkout/checkout-address-time-wallet-payment.png, without "شحن المحفظة" (top-up excluded). */}
            <View style={styles.switchRow}>
              <Wallet size={20} color={colors.primaryIcon} />
              <View style={styles.grow}>
                <AppText size={14.5}>{t('wallet.balance')}</AppText>
                {bill ? (
                  bill.walletBalance > 0 ? (
                    <AppText color={colors.ink3} size={fontSizes.caption}>
                      {t('checkout.available', { amount: formatMoney(bill.walletBalance, locale) })}
                    </AppText>
                  ) : (
                    <AppText color={colors.dangerText} size={fontSizes.caption}>
                      {t('checkout.noBalance')}
                    </AppText>
                  )
                ) : null}
              </View>
              <Switch
                accessibilityRole="switch"
                accessibilityLabel={t('wallet.balance')}
                accessibilityState={{ disabled: !bill || bill.walletBalance <= 0, checked: payWallet }}
                value={payWallet && !!bill && bill.walletBalance > 0}
                disabled={!bill || bill.walletBalance <= 0}
                trackColor={{ true: colors.success, false: colors.line }}
                thumbColor={colors.onColor}
                onValueChange={setPayWallet}
              />
            </View>
            {/* [Open] Tawsilty's checkout has no points row in the captures; it follows the wallet's. */}
            {request ? null : (
              <View style={styles.switchRow}>
                <Sparkles size={20} color={colors.gold} />
                <View style={styles.grow}>
                  <AppText size={14.5}>{t('points.title')}</AppText>
                  {bill ? (
                    canSpendPoints ? (
                      <AppText color={colors.ink3} size={fontSizes.caption}>
                        {t('points.available', { count: bill.pointsBalance, amount: formatMoney(pointsWorth(bill.pointsBalance, bill.points.pointValue), locale) })}
                      </AppText>
                    ) : (
                      <AppText color={colors.dangerText} size={fontSizes.caption}>
                        {t('points.toGo', { count: pointsToGo(bill.pointsBalance, bill.points.minimum) })}
                      </AppText>
                    )
                  ) : null}
                </View>
                <Switch
                  accessibilityRole="switch"
                  accessibilityLabel={t('points.title')}
                  accessibilityState={{ disabled: !canSpendPoints, checked: payPoints }}
                  value={payPoints && canSpendPoints}
                  disabled={!canSpendPoints}
                  trackColor={{ true: colors.success, false: colors.line }}
                  thumbColor={colors.onColor}
                  onValueChange={setPayPoints}
                />
              </View>
            )}
          </View>
          {request ? null : couponCode ? (
            <View style={styles.couponOn}>
              <TicketPercent size={20} color={colors.successText} />
              <AppText style={styles.grow}>{t('checkout.couponApplied', { code: couponCode })}</AppText>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('checkout.removeCoupon')}
                onPress={() => {
                  setCouponCode(undefined);
                  setCodeText('');
                }}
                hitSlop={8}
              >
                <AppText size={13.5} color={colors.dangerText}>
                  {t('checkout.removeCoupon')}
                </AppText>
              </PressableScale>
            </View>
          ) : (
            /* customer/checkout/checkout-coupon-and-summary-fees.png */
            <View style={styles.coupon}>
              <TextInput
                value={codeText}
                onChangeText={setCodeText}
                accessibilityLabel={t('checkout.couponPlaceholder')}
                placeholder={t('checkout.couponPlaceholder')}
                placeholderTextColor={colors.ink3}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={() => void applyCode()}
                style={[styles.couponInput, { textAlign }]}
              />
              <Button label={t('checkout.apply')} variant="secondary" loading={applying} onPress={() => void applyCode()} />
            </View>
          )}
        </Block>

        {bill?.tipAllowed ? (
          <Block title={t('checkout.tip')} hint={t('checkout.tipHint')}>
            <View accessibilityRole="radiogroup" style={styles.tips}>
              {[0, ...TIP_PRESETS, 'other' as const].map((value) => {
                const on = tipChoice === value;
                const label = value === 0 ? t('checkout.noTip') : value === 'other' ? t('checkout.otherTip') : formatMoney(value, locale);
                return (
                  <PressableScale
                    key={String(value)}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: on }}
                    onPress={() => setTipChoice(value)}
                    scaleTo={0.96}
                    style={[styles.tip, on ? styles.tipOn : null]}
                  >
                    <AppText weight="medium" size={13.5} color={on ? colors.onColor : colors.ink}>
                      {label}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
            {tipChoice === 'other' ? (
              <TextInput
                value={tipText}
                onChangeText={(v) => setTipText(toLatinDigits(v).replace(/[^0-9]/g, ''))}
                accessibilityLabel={t('checkout.tipAmount')}
                placeholder={t('checkout.tipAmount')}
                placeholderTextColor={colors.ink3}
                keyboardType="number-pad"
                maxLength={String(TIP_MAX).length}
                autoFocus
                style={[styles.couponInput, styles.tipInput, { textAlign }]}
              />
            ) : null}
          </Block>
        ) : null}

        <View style={styles.padded}>
          <Receipt top>
            <AppText accessibilityRole="header" weight="semibold" size={16}>
              {t('checkout.summary')}
            </AppText>
            {request ? (
              <View accessibilityRole="alert" style={styles.priceLater}>
                <Info size={20} color={colors.dangerText} />
                <AppText color={colors.dangerText} style={styles.grow}>{t('pharmacy.priceLater')}</AppText>
              </View>
            ) : null}
            {bill ? (
              <Summary bill={bill} walletPaid={walletPaid} pointsPaid={pointsUsed.value} tip={tip} toPay={toPay} />
            ) : quote.isError ? (
              <View style={styles.failed}>
                <AppText color={colors.dangerText}>{errorMessage(quote.error)}</AppText>
                <Button label={t('common.retry')} variant="soft" onPress={() => void quote.refetch()} />
              </View>
            ) : delivery && addressId === undefined ? null : (
              <Skeleton style={styles.skeleton} />
            )}
          </Receipt>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label={bill ? t('checkout.placeWith', { amount: formatMoney(toPay, locale) }) : t('checkout.place')}
          size="lg"
          disabled={!bill}
          loading={submit.busy}
          onPress={place}
        />
      </View>

      <BottomSheet visible={slotsOpen} title={t('checkout.slotsTitle')} onClose={() => setSlotsOpen(false)} scroll>
        <View accessibilityRole="radiogroup">
          {slots.length === 0 ? (
            <AppText color={colors.ink2}>{t('checkout.noSlots')}</AppText>
          ) : (
            slots.map((s) => (
              <PressableScale
                key={s}
                accessibilityRole="radio"
                accessibilityLabel={slotLabel(s)}
                accessibilityState={{ checked: picking === s }}
                onPress={() => setPicking(s)}
                style={styles.slot}
              >
                <AppText weight="semibold" style={styles.grow}>
                  {slotLabel(s)}
                </AppText>
                <View style={styles.radio}>{picking === s ? <View style={styles.radioDot} /> : null}</View>
              </PressableScale>
            ))
          )}
        </View>
        <Button
          label={t('checkout.pickSlot')}
          disabled={picking === null}
          onPress={() => {
            setSlot(picking);
            setSlotsOpen(false);
          }}
        />
      </BottomSheet>
      <AddressesSheet visible={addressesOpen} onClose={() => setAddressesOpen(false)} />
    </>
  );
}

/** What the wallet pays, then what points pay of the rest [Owner, 2026-11-26: wallet first]. */
function paidFrom(bill: CheckoutQuote, wallet: boolean, points: boolean) {
  const walletPaid = wallet ? walletPays(bill.walletBalance, bill.total) : 0;
  return {
    walletPaid,
    points: points ? pointsPay(bill.pointsBalance, cashDue({ total: bill.total, walletPaid }), bill.points) : { points: 0, value: 0 },
  };
}

/** A radio card: an icon tile, the label (and a grey line), and the dot; orange once chosen (lamha's PayOption). */
function Choice({ icon, label, sub, checked, chevron, onPress }: { icon: ReactNode; label: string; sub?: string; checked: boolean; chevron?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress} scaleTo={0.99} style={[styles.choice, checked && styles.choiceOn]}>
      <View style={[styles.choiceTile, checked && styles.choiceTileOn]}>{icon}</View>
      <View style={styles.grow}>
        <AppText weight="medium" size={15}>
          {label}
        </AppText>
        {sub ? (
          <AppText size={12.5} color={colors.ink3}>
            {sub}
          </AppText>
        ) : null}
      </View>
      {chevron && !checked ? <DirectionalIcon icon={ChevronLeft} size={18} color={colors.ink3} /> : null}
      <View style={[styles.radio, checked && styles.radioOn]}>{checked ? <View style={styles.radioDot} /> : null}</View>
    </PressableScale>
  );
}

/**
 * الحساب on a receipt: the items, the fee (struck through beside "مجاني" when free), the code, the wallet
 * and points (green, taken off), the tip (L3 #8), then الإجمالي: what is left to pay in cash.
 */
function Summary({ bill, walletPaid, pointsPaid, tip, toPay }: { bill: CheckoutQuote; walletPaid: number; pointsPaid: number; tip: number; toPay: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  return (
    <View>
      {bill.cartId === null ? null : <ReceiptRow label={t('checkout.subtotal')} amount={bill.itemsTotal} />}
      {bill.mode === 'delivery' ? (
        bill.usualDeliveryFee > bill.deliveryFee ? (
          bill.deliveryFee === 0 ? (
            <ReceiptRow label={t('checkout.deliveryFee')} struck={bill.usualDeliveryFee} value={t('store.free')} tone="success" />
          ) : (
            <ReceiptRow label={t('checkout.deliveryFee')} struck={bill.usualDeliveryFee} amount={bill.deliveryFee} />
          )
        ) : (
          <ReceiptRow label={t('checkout.deliveryFee')} amount={bill.deliveryFee} />
        )
      ) : (
        <ReceiptRow label={t('checkout.deliveryFee')} value={t('checkout.pickupFree')} tone="muted" note={t('checkout.pickupNote')} />
      )}
      {bill.coupon ? <ReceiptRow label={t('checkout.couponDiscount')} value={`-${formatMoney(bill.coupon.discount, locale)}`} tone="success" note={bill.coupon.code} /> : null}
      {walletPaid > 0 ? <ReceiptRow label={t('wallet.paid')} value={`-${formatMoney(walletPaid, locale)}`} tone="success" /> : null}
      {pointsPaid > 0 ? <ReceiptRow label={t('points.paid')} value={`-${formatMoney(pointsPaid, locale)}`} tone="success" /> : null}
      {tip > 0 ? <ReceiptRow label={t('checkout.tipLine')} amount={tip} note={t('checkout.tipNote')} /> : null}
      <Perforation />
      <View style={styles.totalRow}>
        <Marked>
          <AppText weight="bold" size={19}>
            {t('checkout.total')}
          </AppText>
        </Marked>
        <View style={styles.grow} />
        <AppText weight="bold" size={19}>
          {formatMoney(toPay, locale)}
        </AppText>
      </View>
      {/* A pharmacy request (no cart) is priced later, so its bill is not the final amount. */}
      {bill.cartId === null ? null : (
        <View style={styles.final}>
          <Check size={16} color={colors.primaryIcon} />
          <AppText size={12.5} color={colors.ink2} style={styles.grow}>
            {t('checkout.final')}
          </AppText>
        </View>
      )}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  body: { paddingBottom: spacing.xl, gap: spacing.lg, paddingTop: spacing.sm },
  padded: { paddingHorizontal: spacing.lg },
  skeleton: { height: 64, borderRadius: radius.lg },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
  choices: { gap: spacing.sm },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  choiceOn: { borderColor: colors.primaryIcon, backgroundColor: colors.primary50 },
  choiceTile: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  choiceTileOn: { backgroundColor: colors.primary },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.leader, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primaryIcon },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  paper: { borderRadius: radius.lg, backgroundColor: colors.paper, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  coupon: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  couponInput: { flex: 1, height: 48, borderRadius: radius.lg, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, paddingHorizontal: spacing.lg, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  couponOn: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.success50 },
  tips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tip: { flexGrow: 1, minWidth: 64, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sheet, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  tipOn: { backgroundColor: colors.primary, borderColor: colors.primaryIcon },
  tipInput: { flex: 0 },
  failed: { gap: spacing.md },
  priceLater: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.danger50, padding: spacing.md, marginTop: spacing.sm },
  totalRow: { flexDirection: 'row', alignItems: 'baseline' },
  final: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, padding: spacing.sm + 2, borderRadius: radius.md, backgroundColor: colors.primary50 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.sheet },
  slot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
}));
