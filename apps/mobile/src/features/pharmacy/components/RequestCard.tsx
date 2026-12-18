import type { CatalogStore, PharmacyRequestKind } from '@tawsela/shared';
import { router } from 'expo-router';
import { ArrowLeft, Camera, type LucideIcon, ReceiptText, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { OfferBadges } from '@/features/offers/components/OfferBadges';
import { useStores } from '@/features/stores/api/stores';
import { StoreMeta } from '@/features/stores/components/StoreMeta';
import { StorePicture } from '@/features/stores/components/StoreRow';

/**
 * "سهلنا الطلب عليك" on the pharmacies page (contract §8.11) in lamha's look (L7, c09): a white card with
 * the pen "توصيل فوري" strip and its "30 - 60 دقيقة" pill, then "روشتة طبية" and "صورة المنتج" on paper.
 * Each opens "اختر صيدلية (<n>)"; a pharmacy's "التالي" opens "الروشتة" for it.
 */
export function PharmacyRequestCard() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const [kind, setKind] = useState<PharmacyRequestKind | null>(null);
  return (
    <View style={styles.section}>
      <AppText accessibilityRole="header" weight="bold" size={19}>
        {t('pharmacy.easyTitle')}
      </AppText>
      <View style={styles.card}>
        <View style={styles.strip}>
          <Zap size={17} color={colors.onColor} fill={colors.onColor} />
          <AppText weight="semibold" size={15.5} color={colors.onColor} style={styles.grow}>
            {t('pharmacy.instant')}
          </AppText>
          <View style={styles.eta}>
            <AppText weight="semibold" size={13} color={colors.primaryText}>
              {t('pharmacy.eta')}
            </AppText>
          </View>
        </View>
        <View style={styles.tiles}>
          <Tile icon={ReceiptText} label={t('pharmacy.kind.prescription')} onPress={() => setKind('prescription')} />
          <Tile icon={Camera} label={t('pharmacy.kind.product')} onPress={() => setKind('product')} />
        </View>
      </View>
      <ChoosePharmacy kind={kind} onClose={() => setKind(null)} />
    </View>
  );
}

function Tile({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.tile}>
      <Icon size={32} color={colors.primaryIcon} strokeWidth={1.6} />
      <AppText size={14.5} color={colors.ink2}>
        {label}
      </AppText>
    </PressableScale>
  );
}

/**
 * "اختر صيدلية (<n>)": every pharmacy of the customer's area, each with "التالي". With `prefill` (a
 * cancelled request sent again, L7 #19) the request screen starts with its photo and text.
 */
export function ChoosePharmacy({ kind, onClose, prefill }: { kind: PharmacyRequestKind | null; onClose: () => void; prefill?: { image: string | null; text: string } }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const pharmacies = useStores({ vertical: 'pharmacy' });
  const list = pharmacies.data ?? [];
  const next = (store: CatalogStore) => {
    if (!kind) return;
    onClose();
    const again = prefill ? { ...(prefill.image ? { image: prefill.image } : {}), ...(prefill.text ? { text: prefill.text } : {}) } : {};
    router.push({ pathname: '/pharmacy-request', params: { pharmacy: String(store.id), kind, ...again } });
  };
  return (
    <BottomSheet visible={kind !== null} onClose={onClose} title={t('pharmacy.choose', { count: list.length })}>
      {pharmacies.isPending ? (
        <Skeleton style={styles.cardSkeleton} />
      ) : list.length ? (
        <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetContent}>
          {list.map((store) => (
            <View key={store.id} style={styles.pharmacy}>
              <View style={styles.row}>
                <StorePicture store={store} size={80} />
                <View style={styles.grow}>
                  <AppText weight="bold" size={fontSizes.listTitle} numberOfLines={1}>
                    {store.name}
                  </AppText>
                  <StoreMeta store={store} />
                  <OfferBadges offers={store.offers} />
                </View>
              </View>
              <PressableScale accessibilityRole="button" accessibilityLabel={`${t('pharmacy.next')} ${store.name}`} onPress={() => next(store)} style={styles.next}>
                <AppText weight="semibold" color={colors.primaryText}>
                  {t('pharmacy.next')}
                </AppText>
                <DirectionalIcon icon={ArrowLeft} size={18} color={colors.primaryIcon} />
              </PressableScale>
            </View>
          ))}
        </ScrollView>
      ) : (
        <AppText color={colors.ink2} style={styles.none}>
          {t('pharmacy.none')}
        </AppText>
      )}
    </BottomSheet>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  section: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  grow: { flex: 1 },
  card: { borderRadius: 20, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', backgroundColor: colors.sheet },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  eta: { backgroundColor: colors.sheet, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  tiles: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: 20, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  cardSkeleton: { height: 180, borderRadius: radius.card },
  sheetList: { maxHeight: 520 },
  sheetContent: { gap: spacing.md, paddingBottom: spacing.lg },
  pharmacy: { gap: spacing.md, padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line, ...shadows.sheet },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  next: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 46, borderRadius: radius.md, backgroundColor: colors.primary50 },
  none: { textAlign: 'center', paddingVertical: spacing.xl },
}));
