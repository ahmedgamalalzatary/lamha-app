import { type BotAnswer, type BotProgress, formatMoney, type Product } from '@tawsela/shared';
import { Image } from 'expo-image';
import { type Href, router } from 'expo-router';
import { BotMessageSquare, Headset, RotateCcw, SquarePen, UtensilsCrossed } from 'lucide-react-native';
import { useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { SideScroll } from '@/components/SideScroll';
import { TopBar } from '@/components/TopBar';
import { mediaUrl } from '@/core/api/client';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { Composer } from '@/features/chat/components/ChatParts';
import { StoreRow } from '@/features/stores/components/StoreRow';
import { useBotChat } from '../api/bot';
import type { BotItem } from '../bot-stream';

/**
 * مساعد وصّل (E3, item 1): the customer's AI chat, opened from home. Questions on the start side, answers
 * with their store and dish cards, "كلّم الدعم" when the answer sends the customer there, and the follow-up
 * questions as chips over the box. The chat lives only while the app is open (owner, 2026-12-15).
 */
export function BotScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const chat = useBotChat();
  const scroll = useRef<ScrollViewInstance>(null);
  const last = chat.items.at(-1);
  const quick = chat.asking ? [] : !chat.items.length ? t('bot.starters').split('|') : last?.kind === 'answer' ? last.answer.followUps : [];

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar
        title={t('bot.title')}
        subtitle={t('bot.subtitle')}
        actions={
          chat.items.length && !chat.asking ? (
            <PressableScale accessibilityRole="button" accessibilityLabel={t('bot.newChat')} hitSlop={8} onPress={chat.clear}>
              <SquarePen size={22} color={colors.primaryIcon} />
            </PressableScale>
          ) : null
        }
      />
      {/* Padding on Android too: the app draws behind the system bars, so the window never shrinks for
          the keyboard and it covered the box (owner, 2026-12-19). */}
      <KeyboardAvoidingView style={styles.grow} behavior="padding">
        <ScrollView ref={scroll} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {!chat.items.length ? <Hello /> : null}
          {chat.items.map((item) => (
            <Item key={item.id} item={item} onRetry={chat.retry} retryable={item === last && !chat.asking} />
          ))}
          {chat.asking ? <Thinking progress={chat.progress} /> : null}
        </ScrollView>
        {/* Kept over the follow-up questions, not moved along with each answer (owner, 2026-12-19). */}
        {chat.items.length ? (
          <AppText size={12} color={colors.ink3} style={styles.note}>
            {t('bot.note')}
          </AppText>
        ) : null}
        <Composer quick={quick} sending={chat.asking} placeholder={t('bot.placeholder')} onSend={async ({ text }) => chat.ask(text)} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Hello() {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.hello}>
      <View style={styles.helloIcon}>
        <BotMessageSquare size={30} color={colors.primaryIcon} />
      </View>
      <AppText weight="bold" size={18}>
        {t('bot.hello')}
      </AppText>
      <AppText color={colors.ink2} style={styles.centerText}>
        {t('bot.helloBody')}
      </AppText>
    </View>
  );
}

function Item({ item, onRetry, retryable }: { item: BotItem; onRetry: () => void; retryable: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  if (item.kind === 'question') {
    return (
      <View style={[styles.row, styles.start]}>
        <View style={[styles.bubble, styles.mine]}>
          <AppText color={colors.onColor} style={styles.text}>
            {item.text}
          </AppText>
        </View>
      </View>
    );
  }
  if (item.kind === 'answer') return <Answer answer={item.answer} />;
  const message = item.code === 'BOT_DAILY_LIMIT' ? t('bot.limit', { limit: item.limit ?? '' }) : item.code === 'BOT_OFF' ? t('bot.off') : item.code === 'NETWORK' ? t('errors.network') : t('bot.failed');
  const canRetry = retryable && item.code !== 'BOT_DAILY_LIMIT' && item.code !== 'BOT_OFF';
  return (
    <View style={[styles.row, styles.end]}>
      <View style={[styles.bubble, styles.theirs, styles.failed]}>
        <AppText color={colors.dangerText} style={styles.text}>
          {message}
        </AppText>
        {canRetry ? <Button label={t('common.retry')} variant="soft" size="sm" icon={RotateCcw} onPress={onRetry} /> : null}
      </View>
    </View>
  );
}

function Answer({ answer }: { answer: BotAnswer }) {
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.answer}>
      <View style={[styles.row, styles.end]}>
        <View style={[styles.bubble, styles.theirs]}>
          <AppText style={styles.text}>{answer.reply}</AppText>
          {answer.support ? (
            <Button label={t('bot.support')} variant="soft" size="sm" icon={Headset} onPress={() => router.push('/support-chat' as Href)} />
          ) : null}
        </View>
      </View>
      {answer.stores.map((store) => (
        <StoreRow key={store.id} store={store} heart={false} />
      ))}
      {answer.products.length ? (
        <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.products}>
          {answer.products.map((p) => (
            <Dish key={p.id} product={p} />
          ))}
        </SideScroll>
      ) : null}
    </View>
  );
}

/** A dish card: opens its store on the dish's sheet, as search does. */
function Dish({ product }: { product: Product }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const locale = useLocale();
  const uri = mediaUrl(product.image);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={product.name}
      onPress={() => router.push(`/store/${product.storeId}?product=${product.id}` as Href)}
      style={styles.dish}
    >
      <View style={styles.dishImage}>
        {uri ? <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} /> : <UtensilsCrossed size={28} color={colors.primaryIcon} />}
      </View>
      <AppText weight="bold" numberOfLines={1}>
        {product.name}
      </AppText>
      <AppText weight="bold">{formatMoney(product.price, locale)}</AppText>
    </PressableScale>
  );
}

/** The bot at work: what it is doing now ("بدوّر على بيتزا…"), or "بفكّر…". */
function Thinking({ progress }: { progress: BotProgress | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const words = !progress
    ? t('bot.thinking')
    : progress.step === 'search'
      ? t('bot.stepSearch', { query: progress.query })
      : progress.step === 'store'
        ? progress.name
          ? t('bot.stepStore', { name: progress.name })
          : t('bot.stepMenu')
        : progress.step === 'offers'
          ? t('bot.stepOffers')
          : progress.step === 'favorites'
            ? t('bot.stepFavorites')
            : progress.step === 'orders'
              ? t('bot.stepOrders')
              : t('bot.stepOrder');
  return (
    <View style={[styles.row, styles.end]} accessibilityLiveRegion="polite">
      <View style={[styles.bubble, styles.theirs, styles.thinking]}>
        <ActivityIndicator size="small" color={colors.primaryIcon} />
        <AppText color={colors.ink2}>{words}</AppText>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  hello: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  helloIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  centerText: { textAlign: 'center' },
  row: { flexDirection: 'row' },
  start: { justifyContent: 'flex-start' },
  end: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '85%', paddingHorizontal: spacing.md + 2, paddingVertical: spacing.sm, borderRadius: radius.lg, gap: spacing.sm },
  mine: { backgroundColor: colors.primary, borderTopStartRadius: 6 },
  theirs: { backgroundColor: colors.sheet, borderTopEndRadius: 6, ...shadows.sheet },
  failed: { alignItems: 'flex-start' },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { lineHeight: 23 },
  answer: { gap: spacing.sm },
  products: { gap: spacing.md },
  dish: { width: 130, gap: spacing.xs },
  dishImage: { width: 130, height: 130, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
  note: { textAlign: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
}));
