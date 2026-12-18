import { router } from 'expo-router';
import { ChevronDown, Lightbulb, MessageCircle, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { ComplaintTypeMenu, ContactList } from '@/features/support/components/SupportRows';
import { useFaqs, useMyChat } from '../api/chat';

/**
 * المساعدة (L12 #15, demo c17), حسابي's one support row: "كلّم الدعم دلوقتي" (the live chat, with the
 * team's unread answers), قدّم شكوى (Tawsilty's طلب سابق / عامة menu) and قدّم اقتراح, أسئلة بتتكرر
 * from the dashboard, then التواصل معنا's numbers. The demo's promises ("أقل من دقيقة", "خلال ساعة")
 * are left out: nothing in the app keeps them.
 */
export function HelpScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const chat = useMyChat();
  const unread = chat.data?.pages[0]?.unread ?? 0;
  const [menu, setMenu] = useState(false);
  const go = (to: () => void) => {
    setMenu(false);
    to();
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('help.title')} />
      <ScrollView contentContainerStyle={styles.content}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={unread ? `${t('help.chat')}${t('common.comma')}${t('help.unread', { count: unread })}` : t('help.chat')}
          onPress={() => router.push('/support-chat')}
          scaleTo={0.98}
          style={styles.chat}
        >
          <View style={styles.chatIcon}>
            <MessageCircle size={26} color={colors.onColor} />
          </View>
          <View style={styles.grow}>
            <AppText weight="semibold" size={16} color={colors.onColor}>
              {t('help.chat')}
            </AppText>
            <AppText size={13} color={colors.onPrimarySoft}>
              {t('help.chatNote')}
            </AppText>
          </View>
          {unread ? (
            <View style={styles.badge}>
              <AppText size={12} weight="bold" color={colors.primaryText}>
                {unread}
              </AppText>
            </View>
          ) : null}
        </PressableScale>

        <View style={styles.pair}>
          <Card icon={<TriangleAlert size={24} color={colors.dangerText} />} title={t('support.complaintTitle')} note={t('help.complaintNote')} onPress={() => setMenu(true)} />
          <Card
            icon={<Lightbulb size={24} color={colors.star} />}
            title={t('support.suggestionTitle')}
            note={t('support.suggestionNote')}
            onPress={() => router.push({ pathname: '/support/[type]', params: { type: 'suggestion' } })}
          />
        </View>

        <Faqs />

        <AppText weight="semibold" size={16} style={styles.heading}>
          {t('support.contactTitle')}
        </AppText>
        <ContactList open />
      </ScrollView>

      <ComplaintTypeMenu
        visible={menu}
        onClose={() => setMenu(false)}
        onPastOrder={() => go(() => router.push('/support-orders'))}
        onGeneral={() => go(() => router.push({ pathname: '/support/[type]', params: { type: 'complaint' } }))}
      />
    </SafeAreaView>
  );
}

function Card({ icon, title, note, onPress }: { icon: React.ReactNode; title: string; note: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={title} onPress={onPress} scaleTo={0.97} style={styles.card}>
      {icon}
      <AppText weight="semibold" size={15} style={styles.cardTitle}>
        {title}
      </AppText>
      <AppText size={12.5} color={colors.ink3}>
        {note}
      </AppText>
    </PressableScale>
  );
}

/** أسئلة بتتكرر: one answer open at a time, the first open to start, as c17 shows it. */
function Faqs() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const faqs = useFaqs();
  const [open, setOpen] = useState<number | null | undefined>(undefined);
  if (faqs.data?.length === 0) return null;
  const shown = open === undefined ? faqs.data?.[0]?.id : open;
  return (
    <View style={styles.section}>
      <AppText weight="semibold" size={16} style={styles.heading}>
        {t('help.faqs')}
      </AppText>
      {faqs.isPending ? (
        <Skeleton style={styles.skeleton} />
      ) : faqs.isError ? (
        <View style={styles.error}>
          <AppText color={colors.dangerText}>{errorMessage(faqs.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void faqs.refetch()} />
        </View>
      ) : (
        <View style={styles.list}>
          {faqs.data.map((f, i) => {
            const on = f.id === shown;
            return (
              <View key={f.id} style={i > 0 && styles.line}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={f.question}
                  accessibilityState={{ expanded: on }}
                  onPress={() => setOpen(on ? null : f.id)}
                  scaleTo={0.99}
                  style={styles.question}
                >
                  <AppText weight="medium" size={15} style={styles.grow}>
                    {f.question}
                  </AppText>
                  <ChevronDown size={20} color={colors.ink3} style={on && styles.up} />
                </PressableScale>
                {on ? (
                  <AppText size={14} color={colors.ink2} style={styles.answer}>
                    {f.answer}
                  </AppText>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  grow: { flex: 1 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg + 2, backgroundColor: colors.primary },
  chatIcon: { width: 48, height: 48, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary700 },
  badge: { minWidth: 26, height: 26, paddingHorizontal: 6, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sheet },
  pair: { flexDirection: 'row', gap: spacing.md },
  card: { flex: 1, padding: spacing.lg, borderRadius: radius.lg + 2, backgroundColor: colors.sheet, gap: 2, ...shadows.sheet },
  cardTitle: { marginTop: spacing.sm },
  section: { gap: 0 },
  heading: { marginTop: spacing.md, marginBottom: spacing.sm },
  skeleton: { height: 160, borderRadius: radius.lg + 2 },
  error: { gap: spacing.sm, alignItems: 'flex-start' },
  list: { borderRadius: radius.lg + 2, backgroundColor: colors.sheet, overflow: 'hidden', ...shadows.sheet },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  question: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md + 2 },
  up: { transform: [{ rotate: '180deg' }] },
  answer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, lineHeight: 23 },
}));
