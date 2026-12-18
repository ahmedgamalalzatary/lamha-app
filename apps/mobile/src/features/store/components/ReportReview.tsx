import { REVIEW_REPORT_LABELS, REVIEW_REPORT_REASONS, type ReviewReportReason } from '@tawsela/shared';
import { Ban, Flag } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useBlockReviewer, useReportReview } from '../api/store';

/**
 * "إبلاغ" under a review (store review S4, Apple 1.2): the reasons open right under it as radio rows,
 * then "ابعت البلاغ". The admin sees the reports in التقييمات and may hide the review.
 */
export function ReportReview({ reviewId, author }: { reviewId: number; author: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReviewReportReason | null>(null);
  const report = useReportReview();
  const block = useBlockReviewer();
  const blockLabel = author ? t('reviews.block', { name: author }) : t('reviews.blockAuthor');

  if (!open) {
    return (
      <PressableScale accessibilityRole="button" accessibilityLabel={t('reviews.reportA11y')} onPress={() => setOpen(true)} hitSlop={8} style={styles.open}>
        <Flag size={13} color={colors.ink3} />
        <AppText size={12} color={colors.ink3}>
          {t('reviews.report')}
        </AppText>
      </PressableScale>
    );
  }

  const send = () => {
    if (!reason) return;
    report.mutate(
      { id: reviewId, reason },
      {
        onSuccess: () => {
          setOpen(false);
          setReason(null);
          toast.show(t('reviews.reported'));
        },
        onError: (e) => toast.show(errorMessage(e), 'error'),
      },
    );
  };

  return (
    <View style={styles.form}>
      <AppText weight="semibold" size={14}>
        {t('reviews.reportWhy')}
      </AppText>
      <View accessibilityRole="radiogroup" style={styles.list}>
        {REVIEW_REPORT_REASONS.map((r) => {
          const on = reason === r;
          const label = REVIEW_REPORT_LABELS[r][locale];
          return (
            <PressableScale
              key={r}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: on }}
              onPress={() => setReason(r)}
              scaleTo={0.98}
              style={[styles.item, on && styles.itemOn]}
            >
              <View style={[styles.dot, on && styles.dotOn]}>{on ? <View style={styles.core} /> : null}</View>
              <AppText size={14} style={styles.grow}>
                {label}
              </AppText>
            </PressableScale>
          );
        })}
      </View>
      <View style={styles.buttons}>
        <Button label={t('reviews.reportSend')} size="sm" disabled={!reason} loading={report.isPending} onPress={send} style={styles.grow} />
        <Button label={t('common.cancel')} variant="ghost" size="sm" onPress={() => setOpen(false)} />
      </View>
      {/* S8 g (Apple 1.2): a customer may block an abusive reviewer; their reviews stop showing to them. */}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={blockLabel}
        disabled={block.isPending}
        onPress={() =>
          block.mutate(reviewId, {
            onSuccess: () => toast.show(t('reviews.blocked')),
            onError: (e) => toast.show(errorMessage(e), 'error'),
          })
        }
        style={styles.open}
      >
        <Ban size={13} color={colors.dangerText} />
        <AppText size={12.5} color={colors.dangerText}>
          {blockLabel}
        </AppText>
      </PressableScale>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  open: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2 },
  form: { gap: spacing.sm, marginTop: spacing.xs, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.paper },
  list: { gap: spacing.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sheet },
  itemOn: { borderColor: colors.primaryIcon, backgroundColor: colors.primary50 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.ink3, alignItems: 'center', justifyContent: 'center' },
  dotOn: { borderColor: colors.primaryIcon },
  core: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  grow: { flex: 1 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
}));
