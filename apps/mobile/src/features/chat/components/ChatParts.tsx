import { CHAT, type ChatMessage, type ChatSender } from '@tawsela/shared';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, ReceiptText, SendHorizontal, X } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Photo } from '@/components/Photo';
import { PressableScale } from '@/components/PressableScale';
import { toast } from '@/components/Toast';
import { SideScroll } from '@/components/SideScroll';
import { mediaUrl } from '@/core/api/client';
import { useT, useTextStart } from '@/core/i18n';
import { fonts, radius, sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { cairoTime } from '@/features/driver/components/parts';

const PICK: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, base64: true };

interface ListProps {
  messages: ChatMessage[];
  /** Whose messages sit on the start side in the pen colour: the viewer's. */
  me: ChatSender;
  onOlder?: () => void;
  loadingOlder?: boolean;
  /** Shown under the newest message ("المحادثة اتقفلت"). */
  footer?: ReactElement | null;
  empty?: ReactElement | null;
}

/**
 * The thread as lamha's chat sheet draws it (c17's "كلّم الدعم"): the viewer's messages on the start side
 * in pen, the other side's on the end side in white, each with its time; newest at the bottom.
 */
export function MessageList({ messages, me, onOlder, loadingOlder, footer, empty }: ListProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <FlatList
      inverted={messages.length > 0}
      data={messages}
      keyExtractor={(m) => String(m.id)}
      renderItem={({ item }) => <Bubble message={item} mine={item.from === me} />}
      contentContainerStyle={[styles.list, messages.length === 0 && styles.grow]}
      onEndReached={onOlder}
      onEndReachedThreshold={0.3}
      ListHeaderComponent={messages.length && footer ? footer : undefined}
      ListFooterComponent={loadingOlder ? <ActivityIndicator color={colors.primaryIcon} style={styles.older} /> : undefined}
      ListEmptyComponent={empty ?? undefined}
      keyboardShouldPersistTaps="handled"
    />
  );
}

function Bubble({ message: m, mine }: { message: ChatMessage; mine: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const ink = mine ? colors.onColor : colors.ink;
  return (
    <View testID={`message-${m.id}`} style={[styles.bubbleRow, mine ? styles.start : styles.end]}>
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        {m.order ? (
          <View style={[styles.orderTag, mine ? styles.orderTagMine : styles.orderTagTheirs]}>
            <ReceiptText size={14} color={ink} />
            <AppText size={13} weight="semibold" color={ink}>
              {t('chat.aboutOrder', { code: m.order.code })}
            </AppText>
          </View>
        ) : null}
        {m.photos.length ? (
          <View style={styles.photos}>
            {m.photos.map((p) => (
              <Photo key={p} uri={mediaUrl(p)} style={styles.photo} />
            ))}
          </View>
        ) : null}
        {m.text ? (
          <AppText size={15} color={ink} style={styles.text}>
            {m.text}
          </AppText>
        ) : null}
        <AppText size={11} color={mine ? colors.onPrimarySoft : colors.ink3}>
          {cairoTime(m.createdAt)}
        </AppText>
      </View>
    </View>
  );
}

interface ComposerProps {
  /** Words to start from, his to finish and send (a help topic's). */
  initialText?: string;
  onSend: (message: { text: string; photos: string[] }) => Promise<unknown>;
  sending: boolean;
  /** The demo's ready messages over the box. */
  quick?: readonly string[];
  /** The photo button: every side sends photos (owner, 2026-12-20). */
  photos?: boolean;
  /** "عن طلب #…" over the box until it is sent or removed. */
  attached?: { code: string; onRemove: () => void } | null;
  /** The box's hint; "اكتب رسالة" by default. */
  placeholder?: string;
}

/** The box at the bottom: ready messages, the attached order, picked photos, the text and "ابعت". */
export function Composer({ onSend, sending, quick, photos: withPhotos, attached, placeholder, initialText = '' }: ComposerProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  const [text, setText] = useState(initialText);
  const [photos, setPhotos] = useState<{ uri: string; base64: string }[]>([]);
  const ready = (text.trim() !== '' || photos.length > 0) && !sending;

  const send = async (words: string, pics = photos) => {
    if (!words.trim() && !pics.length) return;
    try {
      await onSend({ text: words.trim(), photos: pics.map((p) => p.base64) });
      setText('');
      setPhotos([]);
    } catch {
      // The screen shows the error; the words stay in the box.
    }
  };

  const pick = async () => {
    if (photos.length >= CHAT.photosMax) return;
    const allowed = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!allowed.granted) {
      toast.show(t('profile.photoDenied'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync(PICK);
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset?.base64) {
      const base64 = asset.base64;
      setPhotos((list) => (list.length < CHAT.photosMax ? [...list, { uri: asset.uri, base64 }] : list));
    }
  };

  return (
    <View style={styles.composer}>
      {quick?.length ? (
        <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick} keyboardShouldPersistTaps="handled">
          {quick.map((q) => (
            <PressableScale key={q} accessibilityRole="button" accessibilityLabel={q} disabled={sending} onPress={() => void send(q, [])} style={styles.chip}>
              <AppText size={14} color={colors.primaryText}>
                {q}
              </AppText>
            </PressableScale>
          ))}
        </SideScroll>
      ) : null}
      {attached ? (
        <View style={styles.attached}>
          <ReceiptText size={16} color={colors.primaryIcon} />
          <AppText size={14} weight="medium" style={styles.grow}>
            {t('chat.aboutOrder', { code: attached.code })}
          </AppText>
          <PressableScale accessibilityRole="button" accessibilityLabel={t('chat.removeOrder')} hitSlop={8} onPress={attached.onRemove}>
            <X size={18} color={colors.ink2} />
          </PressableScale>
        </View>
      ) : null}
      {photos.length ? (
        <View style={styles.picked}>
          {photos.map((p, i) => (
            <View key={p.uri} style={styles.pickedItem}>
              <Photo uri={p.uri} style={styles.pickedPhoto} />
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('chat.removePhoto')}
                onPress={() => setPhotos((list) => list.filter((_, j) => j !== i))}
                style={styles.pickedRemove}
              >
                <X size={14} color={colors.onColor} />
              </PressableScale>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.inputRow}>
        {withPhotos ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('chat.addPhoto')}
            disabled={photos.length >= CHAT.photosMax}
            onPress={() => void pick()}
            style={[styles.round, styles.roundSoft]}
          >
            <ImagePlus size={22} color={photos.length >= CHAT.photosMax ? colors.ink3 : colors.primaryIcon} />
          </PressableScale>
        ) : null}
        <TextInput
          accessibilityLabel={placeholder ?? t('chat.placeholder')}
          placeholder={placeholder ?? t('chat.placeholder')}
          placeholderTextColor={colors.ink3}
          value={text}
          onChangeText={setText}
          maxLength={CHAT.textMax}
          multiline
          style={[styles.input, { textAlign }]}
        />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('chat.send')}
          accessibilityState={{ disabled: !ready, busy: sending }}
          disabled={!ready}
          onPress={() => void send(text)}
          style={[styles.round, ready ? styles.roundOn : styles.roundOff]}
        >
          {sending ? <ActivityIndicator color={colors.onColor} /> : <SendHorizontal size={20} color={colors.onColor} style={styles.flip} />}
        </PressableScale>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  grow: { flex: 1 },
  list: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  older: { paddingVertical: spacing.md },
  bubbleRow: { flexDirection: 'row' },
  start: { justifyContent: 'flex-start' },
  end: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '80%', paddingHorizontal: spacing.md + 2, paddingVertical: spacing.sm, borderRadius: radius.lg, gap: 4 },
  mine: { backgroundColor: colors.primary, borderTopStartRadius: 6 },
  theirs: { backgroundColor: colors.sheet, borderTopEndRadius: 6, ...shadows.sheet },
  text: { lineHeight: 23 },
  orderTag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  orderTagMine: { backgroundColor: colors.primary700 },
  orderTagTheirs: { backgroundColor: colors.paper },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photo: { width: 120, height: 120, borderRadius: radius.md },
  composer: { backgroundColor: colors.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingBottom: spacing.sm },
  quick: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  chip: { height: 36, justifyContent: 'center', paddingHorizontal: spacing.md + 2, borderRadius: radius.pill, backgroundColor: colors.primary50 },
  attached: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary50,
  },
  picked: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  pickedItem: { position: 'relative' },
  pickedPhoto: { width: 64, height: 64, borderRadius: radius.md },
  pickedRemove: { position: 'absolute', top: 4, end: 4, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inkFill },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  input: {
    flex: 1,
    minHeight: sizes.touch,
    maxHeight: 120,
    paddingHorizontal: spacing.lg,
    paddingTop: 13,
    paddingBottom: 13,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  round: { width: sizes.touch, height: sizes.touch, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  roundSoft: { backgroundColor: colors.primary50 },
  roundOn: { backgroundColor: colors.primary },
  roundOff: { backgroundColor: colors.primary100 },
  flip: { transform: [{ scaleX: -1 }] },
}));
