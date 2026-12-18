import { Eye, EyeOff, type LucideIcon, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, type TextInputProps, View } from 'react-native';
import { useT, useTextStart } from '@/core/i18n';
import { fonts, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AppText } from './AppText';

interface Props extends Omit<TextInputProps, 'style'> {
  /** Sits on the top border, as in Tawsilty's "التفاصيل الشخصية". Also the field's accessible name. */
  label?: string;
  /** Read by screen readers when there is no visible label (the invite code box). */
  accessibilityLabel?: string;
  error?: string | null;
  /** A password: hidden, with the eye to show it. */
  secure?: boolean;
  /** Shows "0/100" under the field (needs maxLength). */
  counter?: boolean;
  /** The grey icon on the start side (the lock on "أهلاً بعودتك"). */
  icon?: LucideIcon;
  /** The label as a bold line above the field ("أهلاً بعودتك", "كلمة مرور الحساب") instead of in the border. */
  labelAbove?: boolean;
  /** The grey ✕ that empties the field, as on Tawsilty's phone step. */
  clearable?: boolean;
}

/** Tawsilty's outlined field: soft fill, thin border, the label notched into the top border. */
export function TextField({
  label,
  error,
  secure,
  counter,
  icon: Icon,
  labelAbove,
  clearable,
  value = '',
  maxLength,
  accessibilityLabel,
  ...rest
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const textAlign = useTextStart();
  const t = useT();
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      {label && labelAbove ? (
        <AppText weight="semibold" size={16} style={styles.above}>
          {label}
        </AppText>
      ) : null}
      <View style={[styles.box, focused && styles.focused, !!error && styles.invalid]}>
        {label && !labelAbove ? (
          <AppText size={12} color={focused ? colors.primaryText : colors.ink2} style={styles.label}>
            {label}
          </AppText>
        ) : null}
        {Icon ? <Icon size={22} color={colors.ink2} style={styles.icon} /> : null}
        <TextInput
          {...rest}
          value={value}
          maxLength={maxLength}
          accessibilityLabel={accessibilityLabel ?? label}
          secureTextEntry={secure && hidden}
          placeholderTextColor={colors.ink2}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, { textAlign }, !label && !rest.placeholder && styles.centered]}
        />
        {clearable && value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.clear')}
            hitSlop={12}
            onPress={() => rest.onChangeText?.('')}
            style={styles.clear}
          >
            <X size={14} color={colors.onColor} strokeWidth={3} />
          </Pressable>
        ) : null}
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('auth.showPassword')}
            accessibilityState={{ selected: !hidden }}
            hitSlop={12}
            onPress={() => setHidden((h) => !h)}
            style={styles.eye}
          >
            {hidden ? <Eye size={22} color={colors.ink2} /> : <EyeOff size={22} color={colors.ink2} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText size={12} color={colors.dangerText}>
          {error}
        </AppText>
      ) : null}
      {counter && maxLength ? (
        <AppText size={12} color={colors.ink2} style={styles.counter}>
          {`${value.length}/${maxLength}`}
        </AppText>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  wrap: { gap: spacing.xs },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    borderWidth: 1,
    borderColor: colors.fieldBorder,
    borderRadius: radius.md + 2,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
  },
  focused: { borderColor: colors.primaryIcon },
  invalid: { borderColor: colors.dangerText },
  label: {
    position: 'absolute',
    top: -9,
    start: spacing.lg,
    backgroundColor: colors.sheet,
    paddingHorizontal: spacing.xs,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, paddingVertical: spacing.md },
  centered: { textAlign: 'center' },
  eye: { paddingStart: spacing.sm },
  icon: { marginEnd: spacing.sm, flexShrink: 0 },
  above: { marginBottom: spacing.xs },
  clear: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.clearButton,
    alignItems: 'center',
    justifyContent: 'center',
    marginStart: spacing.sm,
  },
  counter: { alignSelf: 'flex-end' },
}));
