import { type CatalogStore, formatAmount, formatClock, formatMinutes, formatMoney } from '@tawsela/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Bike, Clock, Info as InfoIcon, Star, Store as StoreIcon } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { StoreLogo } from '@/components/StoreLogo';
import { mediaUrl } from '@/core/api/client';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { closedLook, GREYSCALE } from '@/features/stores/components/closed-look';
import { BusyTag } from '@/features/stores/components/BusyTag';

export const COVER_HEIGHT = 270;

/**
 * The top of a store page in the lamha look (contract §8.4, L2): the cover with the logo, name and stars
 * (they open the reviews) and ⓘ (the info sheet); then a row with مدة التوصيل · رسوم التوصيل ·
 * التوصيل بواسطة, the free-delivery and payment chips, and the closed notice. A closed store's cover is grey.
 */
export function StoreHeader({ store, onReviews, onInfo }: { store: CatalogStore; onReviews: () => void; onInfo: () => void }) {
  const { colors, tones } = useTheme();
  const styles = useStyles();
  const locale = useLocale();
  const t = useT();
  const cover = mediaUrl(store.cover);
  const free = store.offers.freeDeliveryFrom;
  return (
    <View>
      <View style={styles.cover}>
        {cover ? (
          <View style={[StyleSheet.absoluteFill, !store.isOpen && GREYSCALE ? closedLook.greyscale : null]}>
            <Image source={{ uri: cover }} contentFit="cover" style={StyleSheet.absoluteFill} />
          </View>
        ) : null}
        <LinearGradient colors={tones.coverShade} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.identity}>
          <View style={styles.logoRing}>
            <StoreLogo name={store.name} logo={store.logo} size={84} />
          </View>
          <View style={styles.names}>
            <AppText accessibilityRole="header" weight="bold" size={23} color={colors.onColor} numberOfLines={2}>
              {store.name}
            </AppText>
            {store.rating === null ? (
              <AppText weight="semibold" color={colors.onColor}>
                {t('stores.new')}
              </AppText>
            ) : (
              <PressableScale accessibilityRole="button" accessibilityLabel={t('reviews.open')} onPress={onReviews} hitSlop={8} style={styles.rating}>
                <Star size={16} color={colors.star} fill={colors.star} />
                <AppText weight="bold" color={colors.onColor}>
                  {store.rating.toFixed(1)}
                </AppText>
                <AppText color={colors.glassRing}>{`(${store.ratingCount})`}</AppText>
              </PressableScale>
            )}
          </View>
          <PressableScale accessibilityRole="button" accessibilityLabel={t('store.info')} onPress={onInfo} hitSlop={6} scaleTo={0.9} style={styles.infoButton}>
            <InfoIcon size={18} color={colors.onColor} />
          </PressableScale>
        </View>
      </View>

      <View style={styles.sheet}>
        <View style={styles.card}>
          <Info
            icon={Clock}
            label={t('store.deliveryTime')}
            value={
              store.busy ? (
                <View style={styles.busyRow}>
                  <AppText weight="bold" size={15} color={colors.primaryText}>
                    {formatMinutes(store.deliveryMinutes, locale)}
                  </AppText>
                  <BusyTag />
                </View>
              ) : (
                formatMinutes(store.deliveryMinutes, locale)
              )
            }
            color={colors.primaryIcon}
          />
          <View style={styles.divider} />
          <Info
            icon={Bike}
            label={t('store.deliveryFee')}
            value={
              store.deliveryFee === 0 ? (
                t('store.free')
              ) : free === 0 ? (
                <View style={styles.freeRow}>
                  <AppText color={colors.dangerText} style={styles.struck} accessibilityLabel={t('stores.usualFee', { amount: formatAmount(store.deliveryFee, locale) })}>
                    {formatAmount(store.deliveryFee, locale)}
                  </AppText>
                  <View style={styles.freePill}>
                    <AppText weight="bold" color={colors.successText}>
                      {t('store.free')}
                    </AppText>
                  </View>
                </View>
              ) : (
                formatAmount(store.deliveryFee, locale)
              )
            }
            color={store.deliveryFee === 0 ? colors.successText : colors.ink}
          />
          <View style={styles.divider} />
          <Info icon={StoreIcon} label={t('store.deliveredBy')} value={t(`store.deliveredBy.${store.deliveredBy}`)} color={colors.primaryIcon} />
        </View>
        {/* The owner took the «كاش» chip off (2026-12-20). */}
        {free !== null && free > 0 ? (
          <View style={styles.chips}>
            <Chip label={t('store.freeOver', { amount: formatMoney(free, locale) })} tone="free" />
          </View>
        ) : null}
        {store.isOpen ? null : (
          <View style={styles.closed}>
            <Clock size={20} color={colors.dangerText} />
            <AppText style={styles.flex}>
              {store.opensAt ? t('store.closedUntil', { time: formatClock(store.opensAt, locale) }) : t('store.closedNow')}
            </AppText>
          </View>
        )}
      </View>
    </View>
  );
}

function Info({ icon: Icon, label, value, color }: { icon: LucideIcon; label: string; value: ReactNode; color: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.infoItem}>
      <View style={styles.infoLabel}>
        <Icon size={14} color={colors.ink3} />
        <AppText color={colors.ink3} size={12}>
          {label}
        </AppText>
      </View>
      {typeof value === 'string' ? (
        <AppText weight="bold" size={15} color={color}>
          {value}
        </AppText>
      ) : (
        value
      )}
    </View>
  );
}

function Chip({ label, tone }: { label: string; tone?: 'free' }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.chip, tone === 'free' ? styles.chipFree : null]}>
      <AppText weight={tone ? 'medium' : 'regular'} size={fontSizes.caption} color={tone ? colors.successText : colors.ink2}>
        {label}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  cover: { height: COVER_HEIGHT, backgroundColor: colors.inkFill, justifyContent: 'flex-end' },
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: 48 },
  logoRing: { borderRadius: 22, ...shadows.lift },
  names: { flex: 1, gap: 2, alignItems: 'flex-start', paddingBottom: spacing.xs },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  sheet: {
    marginTop: -32,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  // Owner's reference (image 49, 2026-12-20): a plain row on the white sheet with a line under it, not a floating card.
  card: { flexDirection: 'row', paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, marginHorizontal: -spacing.lg },
  infoItem: { flex: 1, alignItems: 'center', gap: 2 },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  infoLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  freeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  struck: { textDecorationLine: 'line-through' },
  freePill: { borderRadius: radius.sm, paddingHorizontal: spacing.sm, backgroundColor: colors.success50 },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderRadius: 6, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  chipFree: { backgroundColor: colors.success50, borderColor: colors.success50 },
  closed: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.danger50 },
  flex: { flex: 1 },
}));
