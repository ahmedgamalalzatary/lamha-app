import { CASH_EXTRA_MAX, cashExtra, collectedProblem, formatMoney } from '@tawsela/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { useLocale, useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

/** Arabic or Western digits, a comma or a dot: the number he typed, or NaN. */
const amountOf = (text: string) => Number(text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,،٫]/g, '.').trim() || 'x');

/**
 * "تم التوصيل" on a cash delivery (owner, 2026-12-20): he took the exact cash, or another amount. More
 * than the cash due and at most CASH_EXTRA_MAX more; he sees where the extra goes before it is saved.
 */
export function CollectedSheet({ visible, due, busy, onClose, onDelivered }: { visible: boolean; due: number; busy: boolean; onClose: () => void; onDelivered: (collected?: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const money = (n: number) => formatMoney(n, locale);
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const [sure, setSure] = useState(false);
  const amount = amountOf(text);
  const problem = text.trim() ? collectedProblem(amount, due) : null;
  const close = () => {
    setOther(false);
    setText('');
    setSure(false);
    onClose();
  };

  return (
    <BottomSheet visible={visible} title={t('collect.title')} description={t('collect.due', { amount: money(due) })} onClose={close}>
      {sure ? (
        <View style={styles.body}>
          <AppText size={16} weight="semibold">
            {t('collect.sureTitle', { amount: money(amount) })}
          </AppText>
          <AppText size={15} color={colors.ink2}>
            {t('collect.sureBody', { extra: money(cashExtra(amount, due)) })}
          </AppText>
          <Button label={t('collect.confirm')} size="lg" loading={busy} onPress={() => onDelivered(amount)} />
          <Button label={t('collect.back')} variant="ghost" disabled={busy} onPress={() => setSure(false)} />
        </View>
      ) : other ? (
        <View style={styles.body}>
          <TextField
            label={t('collect.amount')}
            labelAbove
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            autoFocus
            maxLength={10}
            error={problem === 'not_more' ? t('collect.notMore', { amount: money(due) }) : problem === 'too_much' ? t('collect.tooMuch', { amount: money(CASH_EXTRA_MAX) }) : null}
          />
          <Button label={t('collect.next')} size="lg" disabled={!text.trim() || problem !== null} onPress={() => setSure(true)} />
          <Button label={t('collect.back')} variant="ghost" onPress={() => setOther(false)} />
        </View>
      ) : (
        <View style={styles.body}>
          <Button label={t('collect.exact', { amount: money(due) })} size="lg" loading={busy} onPress={() => onDelivered()} />
          <Button label={t('collect.other')} size="lg" variant="outline" disabled={busy} onPress={() => setOther(true)} />
        </View>
      )}
    </BottomSheet>
  );
}

const useStyles = createStyles(() => ({
  body: { gap: spacing.md, paddingTop: spacing.sm },
}));
