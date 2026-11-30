import { useQueryClient } from '@tanstack/react-query';
import { CUSTOMER_CANCEL_REASONS, type CustomerCancelInput, type CustomerOrderDetails } from '@tawsela/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { NO_REASON, ReasonForm, reasonBody, reasonReady, type ReasonValue } from '@/components/ReasonForm';
import { toast } from '@/components/Toast';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { ordersApi, ordersKey } from '../api/orders';

/**
 * "إلغاء الطلب" (D1): while قيد المراجعة only, why from a fixed list ("غير ذلك" with words). The wallet
 * money and points come back; the store is told. The parent gives it a new `key` on each opening.
 */
export function CancelSheet({ order, visible, onClose }: { order: CustomerOrderDetails; visible: boolean; onClose: () => void }) {
  const t = useT();
  const queries = useQueryClient();
  const [why, setWhy] = useState<ReasonValue>(NO_REASON);
  const send = useSubmit(async () => {
    await ordersApi.cancel(order.id, reasonBody<CustomerCancelInput['reason']>(why));
    await queries.invalidateQueries({ queryKey: ordersKey });
    toast.show(t('cancel.done'));
    onClose();
  });
  return (
    <BottomSheet visible={visible} title={t('cancel.title')} description={t('cancel.refundHint')} onClose={onClose} scroll>
      <View style={styles.body}>
        <ReasonForm reasons={CUSTOMER_CANCEL_REASONS} value={why} onChange={setWhy} />
        <Button label={t('cancel.confirm')} variant="danger" loading={send.busy} disabled={!reasonReady(CUSTOMER_CANCEL_REASONS, why)} onPress={() => void send.run()} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, paddingBottom: spacing.lg },
});
