import { type OrderRequest, type PharmacyRequestKind, prescriptionCheckNeeded } from '@tawsela/shared';
import { Image } from 'expo-image';
import { Check } from 'lucide-react-native';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { mediaUrl } from '@/core/api/client';
import { useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/**
 * A pharmacy request on the store's side (contract §8.11): which card it came from, its photo (tap
 * opens it full size) and the customer's text. [Derived] Tawsilty's partner side is not captured.
 */
export function RequestDetails({ request }: { request: OrderRequest }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const uri = mediaUrl(request.image);
  return (
    <View style={styles.wrap}>
      <AppText weight="bold" size={fontSizes.sectionTitle} color={colors.primaryText}>
        {t(`pharmacy.kind.${request.kind}`)}
      </AppText>
      {uri ? (
        <PressableScale accessibilityRole="imagebutton" accessibilityLabel={t('pharmacy.openPhoto')} onPress={() => void Linking.openURL(uri)}>
          <Image source={{ uri }} contentFit="cover" style={styles.photo} accessibilityIgnoresInvertColors />
        </PressableScale>
      ) : null}
      {request.text ? (
        <View style={styles.text}>
          <AppText weight="semibold">{t('pharmacy.writeTitle')}</AppText>
          <AppText size={fontSizes.listTitle}>{request.text}</AppText>
        </View>
      ) : null}
    </View>
  );
}

/** "سعر الطلب": the items price the pharmacy sets before قبول. */
export function PriceField({
  value,
  onChange,
  kind,
  checked,
  onChecked,
}: {
  value: string;
  onChange: (text: string) => void;
  kind: PharmacyRequestKind;
  checked: boolean;
  onChecked: (on: boolean) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  return (
    <View style={styles.price}>
      <AppText weight="bold">{t('pharmacy.priceLabel')}</AppText>
      <TextInput
        accessibilityLabel={t('pharmacy.priceLabel')}
        placeholder={t('pharmacy.pricePlaceholder')}
        placeholderTextColor={colors.ink2}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={onChange}
        style={[styles.input, { textAlign }]}
      />
      <AppText size={fontSizes.caption} color={colors.ink2}>{t('pharmacy.priceHint')}</AppText>
      {/* S8 f: a prescription is priced only once the pharmacy confirms it checked it. */}
      {kind === 'prescription' ? (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={t('pharmacy.checked')} onPress={() => onChecked(!checked)} style={styles.check}>
          <View style={[styles.box, checked && styles.boxOn]}>{checked ? <Check size={14} color={colors.onColor} /> : null}</View>
          <AppText size={fontSizes.caption + 1} style={styles.grow}>
            {t('pharmacy.checked')}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** قبول of a request is ready with a valid price, and for a prescription the pharmacy's check (S8 f). */
export const priceReady = (price: number | null, kind: PharmacyRequestKind, checked: boolean) => price !== null && !prescriptionCheckNeeded(kind, checked);

const useStyles = createStyles(({ colors }) => ({
  wrap: { gap: spacing.sm },
  photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.lg, backgroundColor: colors.paper },
  text: { gap: spacing.xs, backgroundColor: colors.paper, borderRadius: radius.md, padding: spacing.md },
  price: { gap: spacing.xs },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.ink3, alignItems: 'center', justifyContent: 'center' },
  boxOn: { borderColor: colors.primaryIcon, backgroundColor: colors.primary },
  grow: { flex: 1 },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, backgroundColor: colors.paper, paddingHorizontal: spacing.md,
    fontFamily: fonts.regular, fontSize: fontSizes.listTitle, color: colors.ink },
}));
