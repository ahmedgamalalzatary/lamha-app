import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { useLabelStart } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AppText } from './AppText';

/** A value that cannot be edited here, like the phone card on "التفاصيل الشخصية": grey fill, icon and label, value below. */
export function LockedField({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const textAlign = useLabelStart();
  return (
    <View style={styles.box} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={styles.head}>
        <Icon size={16} color={colors.ink2} />
        <AppText size={14} color={colors.ink2}>
          {label}
        </AppText>
      </View>
      <AppText weight="semibold" size={17} color={colors.lockedText} style={{ textAlign }}>
        {value}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  box: {
    borderRadius: radius.md + 2,
    borderWidth: 1,
    borderColor: colors.fieldBorder,
    backgroundColor: colors.locked,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    gap: spacing.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
}));
