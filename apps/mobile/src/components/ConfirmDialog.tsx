import { Modal, StyleSheet, View } from 'react-native';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  /** The action button, e.g. "حذف" or "تأكيد". */
  confirmLabel: string;
  /**
   * Tawsilty has two dialogs (contract §6.3):
   * - danger (cart "حذف المنتج"): rounded card, red pill action, orange "إلغاء";
   * - primary (address "حذف العنوان"): square card, orange rounded action, red "إلغاء".
   * - outline (account "تسجيل الخروج"): centred question over a line, an orange pill and a
   *   red-outlined "إلغاء" pill of the same width.
   */
  tone?: 'danger' | 'primary' | 'outline';
  /** Render over the content of a native modal that is already open. */
  inline?: boolean;
  confirmDisabled?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

const SHAPE = {
  danger: { card: 20, actionRadius: 999 },
  primary: { card: 4, actionRadius: 8 },
} as const;

export function ConfirmDialog({ visible, title, message, confirmLabel, tone = 'danger', inline, confirmDisabled, error, onConfirm, onCancel }: Props) {
  const { colors, tones } = useTheme();
  const styles = useStyles();
  const t = useT();
  if (tone === 'outline') {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
        <View style={styles.backdrop}>
          <View style={[styles.card, styles.outlineCard]} accessibilityViewIsModal>
            <AppText size={fontSizes.sectionTitle} style={styles.centred}>
              {title}
            </AppText>
            <View style={styles.line} />
            <View style={styles.pills}>
              <PressableScale accessibilityRole="button" accessibilityLabel={confirmLabel} onPress={onConfirm} style={[styles.pill, styles.pillOn]}>
                <AppText size={17} color={colors.onColor}>
                  {confirmLabel}
                </AppText>
              </PressableScale>
              <PressableScale accessibilityRole="button" accessibilityLabel={t('common.cancel')} onPress={onCancel} style={[styles.pill, styles.pillOff]}>
                <AppText size={17} color={colors.dangerText}>
                  {t('common.cancel')}
                </AppText>
              </PressableScale>
            </View>
          </View>
        </View>
      </Modal>
    );
  }
  const look = { ...SHAPE[tone], ...tones.dialog[tone] };
  const content = (
      <View style={[styles.backdrop, inline && StyleSheet.absoluteFill]}>
        <View style={[styles.card, { borderRadius: look.card }]} accessibilityViewIsModal>
          <AppText weight="bold" size={fontSizes.sectionTitle}>
            {title}
          </AppText>
          {message ? <AppText size={15}>{message}</AppText> : null}
          {error ? <AppText accessibilityRole="alert" size={15} color={colors.dangerText}>{error}</AppText> : null}
          <View style={styles.actions}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              disabled={confirmDisabled}
              onPress={onConfirm}
              style={[styles.confirm, { backgroundColor: look.action, borderRadius: look.actionRadius }]}
            >
              <AppText weight="bold" color={colors.onColor}>
                {confirmLabel}
              </AppText>
            </PressableScale>
            <PressableScale accessibilityRole="button" accessibilityLabel={t('common.cancel')} onPress={onCancel} style={styles.cancel}>
              <AppText weight="bold" color={look.cancel}>
                {t('common.cancel')}
              </AppText>
            </PressableScale>
          </View>
        </View>
      </View>
  );
  if (inline) return visible ? content : null;
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>{content}</Modal>;
}

const useStyles = createStyles(({ colors }) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl * 2 - 4 },
  card: { width: '100%', backgroundColor: colors.sheet, padding: spacing.xl, gap: spacing.xl },
  // Row-reverse puts the action at the far end (left in RTL), as in the screenshots.
  actions: { flexDirection: 'row-reverse', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.lg, marginTop: spacing.md },
  cancel: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  confirm: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xl },
  outlineCard: { borderRadius: radius.xl, gap: spacing.lg },
  centred: { textAlign: 'center' },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  pills: { flexDirection: 'row', gap: spacing.lg },
  pill: { flex: 1, minHeight: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: colors.primary },
  pillOff: { borderWidth: 1.5, borderColor: colors.dangerText },
}));
