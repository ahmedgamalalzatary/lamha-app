import { CANCEL_NOTE_LIMIT, type CancelReason, cancelProblem, cancelReasonLabel } from '@tawsela/shared';
import { TextInput, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

export interface ReasonValue {
  reason: CancelReason | null;
  note: string;
}

export const NO_REASON: ReasonValue = { reason: null, note: '' };

/** A reason from its list, and what "غير ذلك" was (D1). */
export const reasonReady = (list: readonly CancelReason[], v: ReasonValue) => v.reason !== null && cancelProblem(list, { reason: v.reason, note: v.note }) === null;

/** What the API takes: the reason, and the note only when there is one. */
export function reasonBody<R extends CancelReason>(v: ReasonValue): { reason: R; note?: string } {
  const note = v.note.trim();
  return { reason: v.reason as R, ...(note ? { note } : {}) };
}

/**
 * D1: why an order is cancelled or rejected, from a fixed list, as radio rows, and "ملاحظات" under
 * them; "غير ذلك" needs the note. The caller puts its own buttons below.
 */
export function ReasonForm({ reasons, value, onChange }: { reasons: readonly CancelReason[]; value: ReasonValue; onChange: (v: ReasonValue) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const textAlign = useTextStart();
  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {reasons.map((r) => {
        const on = value.reason === r;
        const label = cancelReasonLabel(r, locale);
        return (
          <PressableScale
            key={r}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: on }}
            onPress={() => onChange({ ...value, reason: r })}
            scaleTo={0.98}
            style={[styles.item, on && styles.itemOn]}
          >
            <View style={[styles.dot, on && styles.dotOn]}>{on ? <View style={styles.core} /> : null}</View>
            <AppText size={15} style={styles.grow}>
              {label}
            </AppText>
          </PressableScale>
        );
      })}
      <TextInput
        accessibilityLabel={t('cancel.note')}
        placeholder={t('cancel.note')}
        placeholderTextColor={colors.ink3}
        value={value.note}
        onChangeText={(note) => onChange({ ...value, note })}
        maxLength={CANCEL_NOTE_LIMIT}
        multiline
        style={[styles.note, { textAlign }]}
      />
      {value.reason === 'other' && !value.note.trim() ? (
        <AppText size={12.5} color={colors.dangerText}>
          {t('cancel.noteNeeded')}
        </AppText>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  list: { gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  itemOn: { borderColor: colors.primaryIcon, backgroundColor: colors.primary50 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.ink3, alignItems: 'center', justifyContent: 'center' },
  dotOn: { borderColor: colors.primaryIcon },
  core: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  grow: { flex: 1 },
  note: {
    minHeight: 72,
    borderRadius: radius.md,
    backgroundColor: colors.paper,
    padding: spacing.md,
    fontFamily: fonts.regular,
    fontSize: fontSizes.body,
    color: colors.ink,
    textAlignVertical: 'top',
  },
}));
