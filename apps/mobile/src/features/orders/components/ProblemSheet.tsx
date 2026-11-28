import {
  type CustomerOrderDetails,
  TICKET_PHOTOS_MAX,
  TICKET_TEXT_LIMIT,
  ticketProblem,
} from "@tawsela/shared";
import * as ImagePicker from "expo-image-picker";
import { Camera, Check, Headset, ImagePlus, X } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { AppText } from "@/components/AppText";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { Photo } from "@/components/Photo";
import { PressableScale } from "@/components/PressableScale";
import { toast } from "@/components/Toast";
import { useSubmit } from "@/core/hooks/useSubmit";
import { useT, useTextStart } from "@/core/i18n";
import { colors, fonts, fontSizes, radius, spacing } from "@/core/theme";
import { supportApi } from "@/features/support/api/support";

/** Clear enough to show what is wrong; the API keeps photos at 1600 px at most. */
const PICK: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.8,
  base64: true,
};

interface Props {
  order: CustomerOrderDetails;
  visible: boolean;
  onClose: () => void;
}

/**
 * "في مشكلة؟" (contract §8.8, lamha's report sheet; L4 #13): "إيه المشكلة؟", the order's items to tick
 * (optional), what happened (Tawsilty's complaint needs words), and up to three photos from the camera
 * or the gallery. "ابعت للدعم الفني" uploads the photos, then sends the complaint about this order; the
 * sheet then says it reached support. Nothing is refunded from the app: support handles it. The
 * parent gives it a new `key` each time it opens, so every opening starts on an empty form.
 */
export function ProblemSheet({ order, visible, onClose }: Props) {
  const t = useT();
  const textAlign = useTextStart();
  const [lineIds, setLineIds] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<{ uri: string; base64: string }[]>([]);
  const [sent, setSent] = useState(false);

  const pick = useSubmit(async (from: "camera" | "gallery") => {
    const allowed =
      from === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!allowed.granted) {
      toast.show(t("profile.photoDenied"));
      return;
    }
    const result =
      from === "camera"
        ? await ImagePicker.launchCameraAsync(PICK)
        : await ImagePicker.launchImageLibraryAsync(PICK);
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset?.base64) {
      const base64 = asset.base64;
      setPhotos((list) =>
        list.length < TICKET_PHOTOS_MAX
          ? [...list, { uri: asset.uri, base64 }]
          : list,
      );
    }
  });

  const send = useSubmit(async () => {
    const urls: string[] = [];
    for (const p of photos) urls.push((await supportApi.upload(p.base64)).url);
    await supportApi.ticket({
      type: "complaint",
      orderId: order.id,
      text: text.trim(),
      lineIds,
      photos: urls,
    });
    setSent(true);
  });

  const toggle = (id: number) =>
    setLineIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  const full = photos.length >= TICKET_PHOTOS_MAX;

  if (sent) {
    return (
      <BottomSheet visible={visible} onClose={onClose}>
        <View style={styles.done}>
          <View style={styles.doneIcon}>
            <Headset size={32} color={colors.primary} />
          </View>
          <AppText accessibilityRole="header" weight="bold" size={19}>
            {t("problem.sent")}
          </AppText>
          <AppText color={colors.ink2} style={styles.centred}>
            {t("problem.sentBody")}
          </AppText>
          <Button
            label={t("problem.ok")}
            variant="secondary"
            onPress={onClose}
            style={styles.wide}
          />
        </View>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      title={t("problem.title")}
      description={t("problem.description")}
      onClose={onClose}
      scroll
    >
      <View style={styles.body}>
        {order.lines.length ? (
          <>
            <AppText weight="medium">{t("problem.items")}</AppText>
            {order.lines.map((line) => {
              const on = lineIds.includes(line.id);
              const label = t("partner.line", {
                quantity: line.quantity,
                name: line.name,
              });
              return (
                <PressableScale
                  key={line.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: on }}
                  onPress={() => toggle(line.id)}
                  scaleTo={0.98}
                  style={[styles.item, on && styles.itemOn]}
                >
                  <View style={[styles.box, on && styles.boxOn]}>
                    {on ? (
                      <Check size={14} color={colors.sheet} strokeWidth={3} />
                    ) : null}
                  </View>
                  <AppText size={15} style={styles.grow}>
                    {label}
                  </AppText>
                </PressableScale>
              );
            })}
          </>
        ) : null}

        <TextInput
          accessibilityLabel={t("problem.text")}
          placeholder={t("problem.text")}
          placeholderTextColor={colors.ink3}
          value={text}
          onChangeText={setText}
          maxLength={TICKET_TEXT_LIMIT}
          multiline
          style={[styles.input, { textAlign }]}
        />

        <AppText weight="medium">
          {t("problem.photos", { max: TICKET_PHOTOS_MAX })}
        </AppText>
        <View style={styles.photos}>
          {photos.map((p, i) => (
            <View key={p.uri} style={styles.photo}>
              <Photo uri={p.uri} style={StyleSheet.absoluteFill} />
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t("problem.removePhoto", { n: i + 1 })}
                onPress={() => setPhotos((list) => list.filter((x) => x !== p))}
                hitSlop={6}
                style={styles.remove}
              >
                <X size={14} color={colors.sheet} />
              </PressableScale>
            </View>
          ))}
        </View>
        {full ? null : (
          <View style={styles.pickRow}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("problem.camera")}
              disabled={pick.busy}
              onPress={() => void pick.run("camera")}
              style={styles.pick}
            >
              <Camera size={18} color={colors.primary} />
              <AppText weight="medium" color={colors.primary}>
                {t("problem.camera")}
              </AppText>
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("problem.gallery")}
              disabled={pick.busy}
              onPress={() => void pick.run("gallery")}
              style={styles.pick}
            >
              <ImagePlus size={18} color={colors.primary} />
              <AppText weight="medium" color={colors.primary}>
                {t("problem.gallery")}
              </AppText>
            </PressableScale>
          </View>
        )}

        <Button
          label={t("problem.send")}
          size="lg"
          disabled={ticketProblem(text) !== null}
          loading={send.busy}
          onPress={() => void send.run()}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.md },
  grow: { flex: 1 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  itemOn: { backgroundColor: colors.danger50, borderColor: colors.danger },
  box: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.leader,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.danger, borderColor: colors.danger },
  input: {
    minHeight: 88,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    padding: spacing.md,
    fontFamily: fonts.regular,
    fontSize: fontSizes.listTitle - 1,
    color: colors.ink,
    textAlignVertical: "top",
  },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photo: { width: 72, height: 72, borderRadius: radius.md, overflow: "hidden" },
  remove: {
    position: "absolute",
    top: 4,
    end: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.pillDark,
    alignItems: "center",
    justifyContent: "center",
  },
  pickRow: { flexDirection: "row", gap: spacing.sm },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary50,
  },
  done: {
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  doneIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary50,
    alignItems: "center",
    justifyContent: "center",
  },
  centred: { textAlign: "center" },
  wide: { alignSelf: "stretch" },
});
