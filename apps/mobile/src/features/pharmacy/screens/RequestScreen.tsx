import {
  PHARMACY_REQUEST_KINDS,
  PHARMACY_REQUEST_TEXT_LIMIT,
  type PharmacyRequestKind,
  prescriptionPhotoMissing,
  REQUEST_IMAGE_PATTERN,
  requestComplete,
} from '@tawsela/shared';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, Images, type LucideIcon, Pencil, X } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT, useTextStart } from '@/core/i18n';
import { fonts, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { pharmacyApi, requestCheckout } from '../api/pharmacy';

/** Sharp enough to read a prescription; the API keeps it at 1600 px at most. */
const PICK: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, base64: true };

/** A photo picked now (sent on "التالي"), or one already sent with an earlier request (L7 #19). */
type Photo = { uri: string; base64: string } | { uri: string; uploaded: string };

/**
 * "الروشتة" (contract §8.11) in lamha's look (L7): the top bar, then a white card with "أضف صورة الروشتة
 * أو المنتج الذي تريده" and the camera box, "أو", and a white card with "اكتب طلبك" and its text area;
 * "التالي" at the bottom. Neither a photo nor a text: the red toast "يرجى رفع صورة او كتابة طلبك".
 * "التالي" sends the photo and opens إتمام الدفع. A request sent again to another pharmacy (L7 #19)
 * starts with its photo and text.
 */
export function RequestScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  const params = useLocalSearchParams<{ pharmacy: string; kind: string; image?: string; text?: string }>();
  const pharmacy = Number(params.pharmacy);
  const kind: PharmacyRequestKind = PHARMACY_REQUEST_KINDS.includes(params.kind as PharmacyRequestKind) ? (params.kind as PharmacyRequestKind) : 'prescription';
  const earlier = params.image && REQUEST_IMAGE_PATTERN.test(params.image) ? params.image : null;
  const [photo, setPhoto] = useState<Photo | null>(earlier ? { uri: mediaUrl(earlier) ?? earlier, uploaded: earlier } : null);
  const [text, setText] = useState(params.text ?? '');
  const [choosing, setChoosing] = useState(false);

  const pick = useSubmit(async (from: 'camera' | 'gallery') => {
    const allowed = from === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!allowed.granted) {
      toast.show(t('profile.photoDenied'));
      return;
    }
    const result = from === 'camera' ? await ImagePicker.launchCameraAsync(PICK) : await ImagePicker.launchImageLibraryAsync(PICK);
    const asset = result.canceled ? undefined : result.assets[0];
    setChoosing(false);
    if (asset?.base64) setPhoto({ uri: asset.uri, base64: asset.base64 });
  });

  const next = useSubmit(async () => {
    const asked = { kind, image: photo?.uri ?? null, text };
    if (!requestComplete(asked)) {
      // S8 f: a prescription is its photo; words alone are not one.
      toast.show(t(prescriptionPhotoMissing(asked) ? 'pharmacy.photoNeeded' : 'pharmacy.missing'), 'error');
      return;
    }
    try {
      const image = photo ? ('uploaded' in photo ? photo.uploaded : (await pharmacyApi.upload(photo.base64)).url) : null;
      router.push(requestCheckout({ pharmacy, kind, image, text }));
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  });

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t(`pharmacy.requestTitle.${kind}`)} />
      <KeyboardAvoidingView style={styles.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <AppText weight="semibold" size={15.5}>
              {t('pharmacy.addPhoto')}
            </AppText>
            {photo ? (
              <View style={styles.photoWrap}>
                <Image source={{ uri: photo.uri }} contentFit="cover" style={styles.photo} accessibilityIgnoresInvertColors />
                <PressableScale accessibilityRole="button" accessibilityLabel={t('pharmacy.removePhoto')} onPress={() => setPhoto(null)} style={styles.remove}>
                  <X size={16} color={colors.onColor} />
                </PressableScale>
              </View>
            ) : (
              <PressableScale accessibilityRole="button" accessibilityLabel={t('pharmacy.choosePhoto')} onPress={() => setChoosing(true)} style={styles.camera}>
                <Camera size={30} color={colors.primaryIcon} strokeWidth={1.6} />
              </PressableScale>
            )}
          </View>

          <View style={styles.or}>
            <View style={styles.rule} />
            <AppText color={colors.ink3}>{t('pharmacy.or')}</AppText>
            <View style={styles.rule} />
          </View>

          <View style={styles.card}>
            <View style={styles.writeHead}>
              <Pencil size={20} color={colors.primaryIcon} />
              <AppText weight="semibold" size={15.5}>
                {t('pharmacy.writeTitle')}
              </AppText>
            </View>
            <AppText size={13} color={colors.ink3}>
              {t('pharmacy.writeHint')}
            </AppText>
            <TextInput
              accessibilityLabel={t('pharmacy.writeTitle')}
              placeholder={t('pharmacy.writePlaceholder')}
              placeholderTextColor={colors.ink3}
              value={text}
              onChangeText={setText}
              maxLength={PHARMACY_REQUEST_TEXT_LIMIT}
              multiline
              style={[styles.input, { textAlign }]}
            />
          </View>
          <AppText size={12.5} color={colors.ink3} style={styles.centred}>
            {t('pharmacy.approveNote')}
          </AppText>
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={styles.footer}>
        <Button label={t('pharmacy.next')} loading={next.busy} onPress={() => void next.run()} />
      </View>
      <BottomSheet visible={choosing} onClose={() => setChoosing(false)} title={t('pharmacy.choosePhoto')}>
        <View style={styles.choices}>
          <Choice icon={Camera} label={t('pharmacy.takePhoto')} onPress={() => void pick.run('camera')} />
          <Choice icon={Images} label={t('pharmacy.fromGallery')} onPress={() => void pick.run('gallery')} />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

/** "التقط صورة" and "اختر من المعرض": two soft pen boxes. */
function Choice({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.choice}>
      <Icon size={30} color={colors.primaryIcon} />
      <AppText weight="semibold" color={colors.primaryText}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  body: { padding: spacing.lg, gap: spacing.lg },
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.sheet, ...shadows.sheet },
  camera: { alignSelf: 'flex-start', width: 96, height: 84, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed',
    borderColor: colors.leader, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  photoWrap: { alignSelf: 'flex-start' },
  photo: { width: 120, height: 150, borderRadius: radius.md, backgroundColor: colors.paper },
  remove: { position: 'absolute', top: spacing.xs, end: spacing.xs, width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.pillDark, alignItems: 'center', justifyContent: 'center' },
  or: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rule: { flex: 1, height: 1, backgroundColor: colors.line },
  writeHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  centred: { textAlign: 'center' },
  input: { minHeight: 140, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.paper,
    fontFamily: fonts.regular, fontSize: 15, color: colors.ink, textAlignVertical: 'top' },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, backgroundColor: colors.sheet, borderTopWidth: 1, borderTopColor: colors.line },
  choices: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.lg },
  choice: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, minHeight: 110, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.primary100, backgroundColor: colors.primary50 },
}));
