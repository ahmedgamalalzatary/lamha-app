import { ChevronLeft, type LucideIcon } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/** A row of "حسابي" (lamha, L5): grey icon, the label, a grey chevron, a hairline under it. Red for "حذف الحساب". */
export function AccountRow({ icon: Icon, label, value, danger, disabled, onPress }: {
  icon: LucideIcon;
  label: string;
  /** A number shown before the chevron (the partner's orders count). */
  value?: string;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const color = danger ? colors.dangerText : colors.ink;
  const iconColor = danger ? colors.dangerText : colors.ink2;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={value === undefined ? label : `${label}: ${value}`}
      disabled={disabled}
      onPress={onPress}
      scaleTo={0.98}
      style={styles.row}
    >
      <Icon size={24} color={iconColor} strokeWidth={1.8} />
      <AppText weight="medium" size={16} color={color} style={styles.label}>
        {label}
      </AppText>
      {value === undefined ? null : (
        <AppText weight="bold" size={16} color={colors.primaryText}>
          {value}
        </AppText>
      )}
      <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  label: { flex: 1 },
}));
