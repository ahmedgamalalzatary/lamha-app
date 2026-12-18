import { router } from 'expo-router';
import { ChevronLeft, Headset, List, MessageSquare, PhoneCall } from 'lucide-react-native';
import { Linking, Modal, Pressable, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { fontSizes, radius, sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AccountRow } from '@/features/account/components/AccountRow';
import { useSupportPhones } from '../api/support';

/**
 * حسابي › الدعم والمساعدة (contract §8.14): one row to المساعدة (L12 #15, demo c17), which holds the live
 * chat, قدّم شكوى (the "نوع الشكوى" menu), قدّم اقتراح, أسئلة بتتكرر and التواصل معنا's numbers.
 */
export function SupportRows() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <>
      <AppText weight="semibold" size={14} color={colors.ink3} style={styles.group}>
        {t('support.group')}
      </AppText>
      <AccountRow icon={Headset} label={t('help.title')} onPress={() => router.push('/help')} />
    </>
  );
}

/**
 * "نوع الشكوى": طلب سابق or عامة, floating over the rows as in the photos (customer and
 * driver/driver-complaint-type-picker-previous-general.jpg) [Derived: its exact place].
 */
export function ComplaintTypeMenu({ visible, onClose, onPastOrder, onGeneral }: { visible: boolean; onClose: () => void; onPastOrder: () => void; onGeneral: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.menuBackdrop} onPress={onClose}>
        <View style={styles.menu}>
          <AppText size={fontSizes.caption} color={colors.ink2} style={styles.menuTitle}>
            {t('support.complaintType')}
          </AppText>
          <MenuRow icon={List} label={t('support.pastOrder')} onPress={onPastOrder} />
          <MenuRow icon={MessageSquare} label={t('support.general')} onPress={onGeneral} />
        </View>
      </Pressable>
    </Modal>
  );
}

function MenuRow({ icon: Icon, label, onPress }: { icon: typeof List; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.menuRow}>
      <AppText size={fontSizes.listTitle + 1} style={styles.grow}>
        {label}
      </AppText>
      <Icon size={22} color={colors.ink} />
    </PressableScale>
  );
}

/** التواصل معنا: the numbers the admin keeps; tapping one calls it. */
export function ContactList({ open }: { open: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const phones = useSupportPhones(open);
  if (phones.isPending) return <Skeleton style={styles.skeleton} />;
  if (phones.isError) return <AppText color={colors.dangerText}>{errorMessage(phones.error)}</AppText>;
  if (phones.data.length === 0) return <AppText color={colors.ink2}>{t('support.noPhones')}</AppText>;
  return (
    <View style={styles.phones}>
      {phones.data.map((p, i) => (
        <PressableScale
          key={i}
          accessibilityRole="button"
          accessibilityLabel={`${p.label} ${p.phone}`}
          onPress={() => void Linking.openURL(`tel:${p.phone}`)}
          style={styles.phone}
        >
          <View style={styles.phoneIcon}>
            <PhoneCall size={22} color={colors.info} />
          </View>
          <View style={styles.grow}>
            <AppText weight="bold">{p.label}</AppText>
            <AppText color={colors.ink2}>{p.phone}</AppText>
          </View>
          <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink2} />
        </PressableScale>
      ))}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  group: { marginTop: spacing.xl, marginBottom: spacing.xs },
  grow: { flex: 1 },
  menuBackdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xxl * 2 },
  menu: {
    backgroundColor: colors.sheet,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...shadows.menu,
  },
  menuTitle: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.line },
  skeleton: { height: 72, borderRadius: radius.md },
  phones: { gap: spacing.md, paddingBottom: spacing.md },
  phone: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.lg },
  phoneIcon: { width: sizes.touch, height: sizes.touch, borderRadius: radius.md, backgroundColor: colors.blue50, alignItems: 'center', justifyContent: 'center' },
}));
