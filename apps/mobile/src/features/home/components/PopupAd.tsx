import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { type AppPopup, cairoDay, popupDue } from '@tawsela/shared';
import { Image } from 'expo-image';
import { type Href, router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { PressableScale } from '@/components/PressableScale';
import { api, mediaUrl } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDeliveryScope } from '@/features/addresses/hooks/chosen-address';

/** Each pop-up's id → the Cairo day it last showed on this phone. */
const SEEN_KEY = 'tawsela.popups.seen';
/** One pop-up per launch of the app at most: "every open" means each time the app starts. */
let shownThisLaunch = false;

async function readSeen(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Where a tap on the image goes; a picture-only pop-up just closes. */
function open(p: AppPopup): void {
  if (p.target === 'store' && p.storeId) router.push(`/store/${p.storeId}` as Href);
  else if (p.target === 'product' && p.storeId && p.productId) router.push(`/store/${p.storeId}?product=${p.productId}` as Href);
  else if (p.target === 'link' && p.url) void WebBrowser.openBrowserAsync(p.url).catch(() => undefined);
}

/**
 * الإعلانات المنبثقة [Owner, 2026-12-20, after Rabbito's]: the admin's image over the home when the app
 * opens, with an X. The API sends the pop-ups running now for the customer's address or zone, newest
 * first; the first one due by its frequency (once, once a day, each launch) shows, and is noted here.
 */
export function PopupAd() {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const { width, height } = useWindowDimensions();
  const { ready, failed, addressId, zoneId } = useDeliveryScope();
  const params = new URLSearchParams();
  if (!failed && addressId !== undefined) params.set('addressId', String(addressId));
  if (!failed && zoneId !== undefined) params.set('zoneId', String(zoneId));
  const query = params.toString();
  const popups = useQuery({
    queryKey: ['popups', failed ? null : addressId, failed ? null : zoneId],
    queryFn: () => api<AppPopup[]>(`/catalog/popups${query ? `?${query}` : ''}`),
    enabled: (ready || failed) && !shownThisLaunch,
    staleTime: Infinity,
    retry: false,
  });
  const [shown, setShown] = useState<AppPopup | null>(null);
  // The image's own shape, once loaded; a tall card until then.
  const [ratio, setRatio] = useState(0.8);

  useEffect(() => {
    const list = popups.data;
    if (shownThisLaunch || !list?.length) return;
    let live = true;
    void readSeen().then((seen) => {
      if (!live || shownThisLaunch) return;
      const today = cairoDay(new Date());
      const pick = list.find((p) => popupDue(p.frequency, seen[String(p.id)] ?? null, today));
      if (!pick) return;
      shownThisLaunch = true;
      setShown(pick);
      void AsyncStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen, [String(pick.id)]: today })).catch(() => undefined);
    });
    return () => {
      live = false;
    };
  }, [popups.data]);

  const uri = shown ? mediaUrl(shown.image) : null;
  if (!shown || !uri) return null;
  const close = () => setShown(null);
  // As wide as the screen allows, never taller than 75% of it.
  const maxW = width - spacing.xl * 2;
  const w = Math.min(maxW, height * 0.75 * ratio);
  const tappable = shown.target !== 'none';

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      <Pressable accessibilityLabel={t('common.close')} onPress={close} style={styles.backdrop}>
        <View style={{ width: w }} accessibilityViewIsModal>
          <PressableScale
            accessibilityRole={tappable ? 'button' : 'image'}
            accessibilityLabel={t('home.popupAd')}
            disabled={!tappable}
            scaleTo={0.98}
            onPress={() => {
              close();
              open(shown);
            }}
            style={[styles.card, { width: w, height: w / ratio }]}
          >
            <Image
              source={{ uri }}
              contentFit="cover"
              transition={150}
              style={StyleSheet.absoluteFill}
              onLoad={(e) => e.source.width && e.source.height && setRatio(e.source.width / e.source.height)}
            />
          </PressableScale>
          <PressableScale accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} hitSlop={12} style={styles.close}>
            <X size={22} color={colors.onColor} strokeWidth={2.6} />
          </PressableScale>
        </View>
      </Pressable>
    </Modal>
  );
}

const useStyles = createStyles(({ colors }) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.sheet },
  close: {
    position: 'absolute',
    top: -16,
    end: -12,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.onColor,
  },
}));
