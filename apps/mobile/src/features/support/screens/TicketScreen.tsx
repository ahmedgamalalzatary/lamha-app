import { TICKET_TEXT_LIMIT, ticketProblem, type TicketType } from '@tawsela/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { Lightbulb, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useStillHere } from '@/core/hooks/useStillHere';
import { useT, useTextStart } from '@/core/i18n';
import { fonts, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { supportApi } from '../api/support';

/**
 * قدّم شكوى and قدّم اقتراح (contract §8.14) in lamha's look and words (L6, the support form): the top
 * bar, a white card with the kind's icon, the question ("احكيلنا حصل إيه", or "… في طلب #<code>" about
 * a past order) and a line on what happens next, the text box on paper, and "ابعت". Customers and
 * delivery men (§10) share it.
 */
export function TicketScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textStart = useTextStart();
  const params = useLocalSearchParams<{ type: string; orderId?: string; code?: string }>();
  const type: TicketType = params.type === 'suggestion' ? 'suggestion' : 'complaint';
  const orderId = type === 'complaint' && params.orderId ? Number(params.orderId) : undefined;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const stillHere = useStillHere();
  const complaint = type === 'complaint';
  const Icon = complaint ? TriangleAlert : Lightbulb;

  async function send() {
    setBusy(true);
    try {
      await supportApi.ticket({ type, orderId, text: text.trim() });
      toast.show(t(complaint ? 'support.complaintSent' : 'support.suggestionSent'));
      if (stillHere()) router.back();
    } catch (e) {
      if (stillHere()) toast.show(errorMessage(e), 'error');
    } finally {
      if (stillHere()) setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t(complaint ? 'support.complaintTitle' : 'support.suggestionTitle')} />
      <KeyboardAvoidingView behavior="padding" style={styles.grow}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Icon size={26} color={complaint ? colors.dangerText : colors.gold} />
            <AppText weight="semibold" size={17}>
              {orderId !== undefined && params.code
                ? t('support.complaintQuestionOrder', { code: params.code })
                : t(complaint ? 'support.complaintQuestion' : 'support.suggestionQuestion')}
            </AppText>
            <AppText size={13} color={colors.ink3}>
              {t(complaint ? 'support.complaintNote' : 'support.suggestionNote')}
            </AppText>
            <TextInput
              accessibilityLabel={t(complaint ? 'support.complaintLabel' : 'support.suggestionLabel')}
              placeholder={t(complaint ? 'support.complaintHint' : 'support.suggestionHint')}
              placeholderTextColor={colors.ink3}
              value={text}
              onChangeText={setText}
              maxLength={TICKET_TEXT_LIMIT}
              multiline
              style={[styles.input, { textAlign: textStart }]}
            />
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <Button label={t('support.send')} size="lg" disabled={ticketProblem(text) !== null} loading={busy} onPress={() => void send()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  content: { padding: spacing.lg },
  card: { gap: spacing.sm, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.sheet, ...shadows.sheet },
  input: {
    minHeight: 140,
    marginTop: spacing.sm,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    padding: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
}));
