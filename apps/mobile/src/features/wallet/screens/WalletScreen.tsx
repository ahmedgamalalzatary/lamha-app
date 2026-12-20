import { formatMoney, type WalletEntry, type WalletKind } from '@tawsela/shared';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Segmented } from '@/components/Segmented';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { orderDate } from '@/features/partner/components/parts';
import { useWallet } from '../api/wallet';

/**
 * محفظتي (contract §8.15) in lamha's look (L6, c18): the pen card with "رصيدك", the balance and how it
 * is used, then "الحركات" with Tawsilty's two tabs الإضافات / الخصومات and the rows on one white card:
 * a green ↙ tile and "+amount" for an addition, a grey ↗ tile and "−amount" for a deduction. No top-up
 * (excluded for now [Owner, 2026-11-23]).
 */
export function WalletScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const wallet = useWallet();
  const [tab, setTab] = useState<WalletKind>('add');
  const entries = wallet.data?.entries.filter((e) => e.kind === tab) ?? [];

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('wallet.title')} />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<PullToRefresh refreshing={wallet.isRefetching} onRefresh={() => void wallet.refetch()} />}>
        <View style={styles.card}>
          <AppText size={13.5} color={colors.onColor}>
            {t('wallet.yourBalance')}
          </AppText>
          {wallet.data ? (
            <AppText weight="bold" size={40} color={colors.onColor}>
              {formatMoney(wallet.data.balance, locale)}
            </AppText>
          ) : (
            <Skeleton style={styles.balanceSkeleton} />
          )}
          <AppText size={12.5} color={colors.onColorSoft}>
            {t('wallet.how')}
          </AppText>
        </View>

        <AppText weight="semibold" size={16}>
          {t('wallet.moves')}
        </AppText>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'add', label: t('wallet.additions') },
            { value: 'deduct', label: t('wallet.deductions') },
          ]}
        />

        {wallet.isPending ? (
          [0, 1, 2].map((i) => <Skeleton key={i} style={styles.skeleton} />)
        ) : wallet.isError ? (
          <>
            <AppText color={colors.dangerText}>{errorMessage(wallet.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void wallet.refetch()} />
          </>
        ) : entries.length === 0 ? (
          tab === 'add' ? (
            <EmptyState icon={ArrowDownLeft} title={t('wallet.noAdditions')} message={t('wallet.noAdditionsBody')} />
          ) : (
            <EmptyState icon={ArrowUpRight} title={t('wallet.noDeductions')} message={t('wallet.noDeductionsBody')} />
          )
        ) : (
          <View style={styles.list}>
            {entries.map((e, i) => (
              <Row key={e.id} entry={e} first={i === 0} />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** The reason, the day, and the amount: green "+" for an addition, "−" for a deduction. */
function Row({ entry: e, first }: { entry: WalletEntry; first: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const add = e.kind === 'add';
  const titles: Partial<Record<WalletEntry['reason'], string>> = {
    invite_reward: t('wallet.inviteReward'),
    invite_welcome: t('wallet.inviteWelcome'),
    invite_expired: t('wallet.inviteExpired'),
    game: t('game.walletLine'),
  };
  const title =
    e.reason === 'order' && e.orderCode
      ? t('wallet.paidOrder', { code: e.orderCode })
      : e.reason === 'refund' && e.orderCode
        ? t('wallet.refund', { code: e.orderCode })
        : e.reason === 'change' && e.orderCode
          ? t('wallet.change', { code: e.orderCode })
          : (titles[e.reason] ?? e.note);
  const amount = `${add ? '+' : '-'}${formatMoney(e.amount, locale)}`;
  const Icon = add ? ArrowDownLeft : ArrowUpRight;
  return (
    <View accessible accessibilityLabel={`${title}${t('common.comma')}${amount}`} style={[styles.row, !first && styles.rule]}>
      <View style={[styles.rowIcon, { backgroundColor: add ? colors.success50 : colors.paper }]}>
        <Icon size={18} color={add ? colors.successText : colors.ink2} />
      </View>
      <View style={styles.grow}>
        <AppText size={15}>{title}</AppText>
        <AppText size={12.5} color={colors.ink3}>
          {orderDate(e.createdAt)}
        </AppText>
      </View>
      <AppText weight="bold" size={15} color={add ? colors.successText : colors.ink}>
        {amount}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  grow: { flex: 1 },
  card: { borderRadius: 22, backgroundColor: colors.primary, padding: spacing.xl, gap: spacing.xs, marginBottom: spacing.md, ...shadows.lift },
  balanceSkeleton: { height: 44, width: 140, borderRadius: radius.md },
  skeleton: { height: 64, borderRadius: radius.lg },
  list: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.sheet, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: 14 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
}));
