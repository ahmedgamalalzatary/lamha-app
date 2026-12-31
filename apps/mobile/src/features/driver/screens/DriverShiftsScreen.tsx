import { minuteOfDay, type ShiftRange } from '@tawsela/shared';
import type { TranslationKey } from '@/core/i18n';
import { CalendarDays, Clock, RotateCw } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDriverShift } from '../api/driver';

/** Index 0 is Sunday, as the schedule's week. */
const DAYS: TranslationKey[] = ['driver.day0', 'driver.day1', 'driver.day2', 'driver.day3', 'driver.day4', 'driver.day5', 'driver.day6'];
const LETTERS: TranslationKey[] = ['driver.letter0', 'driver.letter1', 'driver.letter2', 'driver.letter3', 'driver.letter4', 'driver.letter5', 'driver.letter6'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CAIRO = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric' });

/** "18:00" → "6:00 PM", like the other times in the app. */
const twelveHour = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

interface Day {
  /** 0 Sunday … 6 Saturday. */
  index: number;
  date: number;
  /** Midnight UTC of that date, to name its month. */
  at: number;
}

/** A shift's length in minutes; ending at its start is a whole day. */
const lengthOf = (r: ShiftRange) => (minuteOfDay(r.end) - minuteOfDay(r.start) + 1440) % 1440 || 1440;

/** This Cairo week, Sunday to Saturday, as the owner's picture (27 Sunday … 02 Saturday). */
function thisWeek(): { days: Day[]; today: number } {
  const p = Object.fromEntries(CAIRO.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = WEEKDAYS.indexOf(p.weekday!);
  const start = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) - today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start + i * 86_400_000);
    return { index: d.getUTCDay(), date: d.getUTCDate(), at: d.getTime() };
  });
  return { days, today };
}

/**
 * نوبات عملي → "نوبات العمل" as in the owner's picture (2026-12-31): the month with "اليوم", the strip of this
 * week's days (the chosen one orange, today at first, a dot under each day with a shift), and that day's
 * hours with their length. The admin sets the week; there is no booking [Owner, 2026-12-31].
 */
export function DriverShiftsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const shift = useDriverShift();
  const [{ days, today }] = useState(thisWeek);
  const [chosen, setChosen] = useState(today);
  const locale = useLocale();
  const week = shift.data?.week;
  const range = week?.[chosen];
  const month = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(days[chosen]!.at);
  const length = (r: ShiftRange) => {
    const all = lengthOf(r);
    const [hours, minutes] = [Math.floor(all / 60), all % 60];
    return [hours ? t('driver.hours', { count: hours }) : '', minutes ? t('driver.minutes', { count: minutes }) : ''].filter(Boolean).join(' ');
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar
        title={t('driver.shiftsTitle')}
        actions={
          <PressableScale accessibilityRole="button" accessibilityLabel={t('driver.reload')} onPress={() => void shift.refetch()} style={styles.action}>
            <RotateCw size={22} color={shift.isRefetching ? colors.ink3 : colors.ink} />
          </PressableScale>
        }
      />
      <View style={styles.month}>
        <AppText weight="bold" size={fontSizes.sectionTitle}>
          {month}
        </AppText>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('driver.shiftsToday')} hitSlop={8} onPress={() => setChosen(today)}>
          <AppText weight="semibold" color={colors.primaryText}>
            {t('driver.shiftsToday')}
          </AppText>
        </PressableScale>
      </View>
      <View style={styles.strip}>
        {days.map((day) => {
          const selected = day.index === chosen;
          return (
            <PressableScale
              key={day.index}
              accessibilityRole="button"
              accessibilityLabel={`${t(DAYS[day.index]!)} ${day.date}`}
              accessibilityState={{ selected }}
              accessibilityHint={week?.[day.index] ? t('driver.hasShift') : undefined}
              onPress={() => setChosen(day.index)}
              style={styles.chip}
            >
              <AppText size={13} color={selected ? colors.primaryText : colors.ink3}>
                {t(LETTERS[day.index]!)}
              </AppText>
              <View style={[styles.date, selected && styles.dateOn]}>
                <AppText weight="bold" size={fontSizes.listTitle + 1} color={selected ? colors.onColor : colors.ink}>
                  {String(day.date).padStart(2, '0')}
                </AppText>
              </View>
              {week?.[day.index] ? <View testID="shift-dot" style={styles.dot} /> : <View style={styles.noDot} />}
            </PressableScale>
          );
        })}
      </View>
      {shift.isPending ? (
        <View style={styles.content}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : shift.isError ? (
        <View style={styles.content}>
          <AppText color={colors.dangerText}>{errorMessage(shift.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void shift.refetch()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {range ? (
            <View accessible style={styles.card}>
              <View style={styles.icon}>
                <Clock size={22} color={colors.primaryIcon} />
              </View>
              <View style={styles.grow}>
                <AppText weight="bold" size={fontSizes.listTitle + 1}>
                  {`${t('driver.range', { from: twelveHour(range.start), to: twelveHour(range.end) })} (${length(range)})`}
                </AppText>
                <AppText size={13.5} color={colors.ink2}>
                  {`${t(DAYS[chosen]!)} ${days[chosen]!.date}`}
                </AppText>
              </View>
            </View>
          ) : (
            <View style={styles.none}>
              <CalendarDays size={28} color={colors.ink3} />
              <AppText size={fontSizes.listTitle + 1} color={colors.ink2}>
                {t('driver.noShiftsDay')}
              </AppText>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  strip: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  chip: { flex: 1, alignItems: 'center', gap: spacing.xs },
  content: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 64, borderRadius: radius.md },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.sheet, borderRadius: radius.lg + 2, padding: spacing.lg, ...shadows.sheet },
  none: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxl },
  grow: { flex: 1, gap: 2 },
  icon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  date: { width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  dateOn: { backgroundColor: colors.primary },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.primary },
  noDot: { height: 5 },
}));
