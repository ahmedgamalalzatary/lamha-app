import { type Address, type AddressType, addressLine } from '@tawsela/shared';
import { router } from 'expo-router';
import { Briefcase, Building2, Check, House, type LucideIcon, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Skeleton } from '@/components/Skeleton';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PressableScale } from '@/components/PressableScale';
import { toast } from '@/components/Toast';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useAddresses, useAddressActions } from '../api/addresses';
import { useChosenAddress } from '../hooks/chosen-address';

const TYPE_ICONS: Record<AddressType, LucideIcon> = { apartment: Building2, office: Briefcase, villa: House };

/**
 * The saved addresses (contract §8.10) in lamha's look (L5, c02b "نوصلك فين؟" and c13): each address on
 * a card with its type's icon, its landmark, "شارع، مبنى، شقه - المنطقة", "تعديل" and "حذف"; the chosen
 * one is pen-tinted with "الحالي" and a tick. "ضيف عنوان جديد من الخريطة" opens the map, and "تمام"
 * closes. Tapping an address delivers there (Tawsilty's flow).
 */
export function AddressesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const addresses = useAddresses();
  const { address: chosen, choose } = useChosenAddress();
  const actions = useAddressActions();
  const [deleting, setDeleting] = useState<Address | null>(null);
  const remove = useSubmit(async (id: number) => {
    await actions.remove(id);
    toast.show(t('address.deleted'), 'success');
  });

  const go = (path: '/address/map' | `/address/${number}`) => {
    onClose();
    router.push(path);
  };

  return (
    <BottomSheet visible={visible} title={t('address.saved')} onClose={onClose}>
      <View testID="addresses-sheet" style={styles.body}>
        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {addresses.isError ? (
            // [Open] Not captured: the failure and its retry (review F24).
            <View style={styles.failed}>
              <AppText color={colors.dangerText}>{t('address.loadFailed')}</AppText>
              <Button label={t('common.retry')} variant="soft" onPress={() => void addresses.refetch()} />
            </View>
          ) : addresses.isPending ? (
            [0, 1].map((i) => <Skeleton key={i} style={styles.skeleton} />)
          ) : addresses.data.length === 0 ? (
            <AppText color={colors.ink2}>{t('address.none')}</AppText>
          ) : (
            addresses.data.map((a) => {
              const on = a.id === chosen?.id;
              const Icon = TYPE_ICONS[a.type];
              return (
                <View key={a.id} style={[styles.card, on && styles.cardOn]}>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={a.landmark}
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      choose(a.id);
                      onClose();
                    }}
                    scaleTo={0.98}
                    style={styles.pick}
                  >
                    <View style={[styles.icon, on && styles.iconOn]}>
                      <Icon size={20} color={on ? colors.onColor : colors.primaryIcon} />
                    </View>
                    <View style={styles.text}>
                      <View style={styles.titleRow}>
                        <AppText weight="semibold" size={15.5} numberOfLines={1} style={styles.shrink}>
                          {a.landmark}
                        </AppText>
                        {on ? (
                          <View style={styles.current}>
                            <AppText size={11.5} weight="medium" color={colors.primaryText}>
                              {t('address.current')}
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                      <AppText color={colors.ink2} size={13}>
                        {addressLine(a)}
                      </AppText>
                    </View>
                    {on ? <Check size={20} color={colors.primaryIcon} strokeWidth={2.5} /> : null}
                  </PressableScale>
                  <View style={styles.actions}>
                    <Action icon={Pencil} label={t('address.edit')} color={colors.primaryIcon} onPress={() => go(`/address/${a.id}`)} />
                    <Action icon={Trash2} label={t('address.delete')} color={colors.dangerText} onPress={() => setDeleting(a)} />
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('address.other')} onPress={() => go('/address/map')} style={styles.other}>
          <View style={styles.plus}>
            <Plus size={20} color={colors.primaryIcon} />
          </View>
          <AppText weight="medium" size={15} color={colors.primaryText}>
            {t('address.other')}
          </AppText>
        </PressableScale>
        <Button label={t('address.done')} size="lg" onPress={onClose} />
      </View>
      <ConfirmDialog
        visible={deleting !== null}
        title={t('address.deleteTitle')}
        message={t('address.deleteBody')}
        confirmLabel={t('common.confirm')}
        tone="primary"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          // Not `deleting!.id`: the React Compiler takes a property read it believes non-null as a
          // memo dependency and reads it while rendering, where `deleting` is null (build 75 crashed
          // on every customer's home screen).
          if (!deleting) return;
          const { id } = deleting;
          setDeleting(null);
          return remove.run(id);
        }}
      />
    </BottomSheet>
  );
}

function Action({ icon: Icon, label, color, onPress }: { icon: typeof Pencil; label: string; color: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} scaleTo={0.92} style={styles.action}>
      <Icon size={15} color={color} />
      <AppText weight="medium" color={color} size={13}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  body: { gap: spacing.md, minHeight: 420 },
  list: { flexGrow: 1 },
  failed: { gap: spacing.md, alignItems: 'flex-start' },
  skeleton: { height: 72, borderRadius: radius.md },
  listContent: { gap: spacing.sm },
  card: { gap: spacing.sm, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sheet },
  cardOn: { borderColor: colors.primaryIcon, backgroundColor: colors.primary50 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
  iconOn: { backgroundColor: colors.primary },
  text: { flex: 1, gap: 2, alignItems: 'flex-start' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flexShrink: 1 },
  current: { backgroundColor: colors.sheet, borderRadius: 4, paddingHorizontal: 6 },
  actions: { flexDirection: 'row', gap: spacing.xl, paddingStart: 44 + spacing.md },
  action: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  other: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  plus: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
}));
