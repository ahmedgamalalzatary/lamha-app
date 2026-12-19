import { gameHint, type GameMap, gameNextStop, gamePathProblem, gameWeekDays, gameWeekday, type MyGame } from '@tawsela/shared';
import { Puzzle, Share2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Stamp } from '@/components/Stamp';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { ApiRequestError } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { type TranslationKey, useLocale, useT } from '@/core/i18n';
import { haptic } from '@/core/motion/haptics';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { messageFor, useInvite } from '@/features/invite/api/invite';
import { useGame, useSolveGame } from '../api/game';
import { BagSheet } from '../components/BagSheet';
import { GameBoard } from '../components/GameBoard';
import { prizeText } from '../prize';

type T = (key: TranslationKey, values?: Record<string, string | number>) => string;

/** "1:05". */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** "شارع واحد", "شارعين", "3 شوارع", "11 شارع". */
function streets(t: T, count: number): string {
  if (count === 1) return t('game.streets1');
  if (count === 2) return t('game.streets2');
  return t(count <= 10 ? 'game.streetsFew' : 'game.streetsMany', { count });
}

const dayName = (t: T, day: string) => t('game.days').split('|')[gameWeekday(day)] ?? day;

/**
 * وصّلها (item 3): today's map, the clock, رجوع / من الأول / ساعدني, and the week's receipt with its
 * stamps and the surprise bag. A finished route goes to the server, which stamps today.
 */
export function GameScreen() {
  const styles = useStyles();
  const t = useT();
  const game = useGame();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      {game.isPending ? (
        <>
          <TopBar title={t('game.title')} />
          <ActivityIndicator style={styles.loading} />
        </>
      ) : game.isError ? (
        <>
          <TopBar title={t('game.title')} />
          <View style={styles.center}>
            <AppText>{errorMessage(game.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void game.refetch()} />
          </View>
        </>
      ) : !game.data.enabled || !game.data.map ? (
        <>
          <TopBar title={t('game.title')} />
          <EmptyState icon={Puzzle} title={t('game.title')} message={t('game.off')} />
        </>
      ) : (
        <Play key={game.data.map.day} game={game.data} map={game.data.map} onDayOver={() => void game.refetch()} />
      )}
    </SafeAreaView>
  );
}

function Play({ game, map, onDayOver }: { game: MyGame; map: GameMap; onDayOver: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const locale = useLocale();
  const invite = useInvite();
  const solve = useSolveGame();
  const solved = game.week.stamps.find((s) => s.day === map.day);
  const [path, setPath] = useState<number[]>(() => (solved ? map.solution : [map.stops[0]!]));
  const [early, setEarly] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [won, setWon] = useState<number | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const sent = useRef(false);
  const full = gamePathProblem(map, path) === null;
  const locked = !!solved || full || solve.isPending;

  // The clock runs from the first step to the door.
  useEffect(() => {
    if (startedAt === null || full || solved) return;
    const tick = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [startedAt, full, solved]);

  // The door after every street: the server checks the route and stamps today. Sent once per finished
  // route: a failure takes the last street back, so it goes again only when the customer draws it again.
  const { mutate: sendRoute } = solve;
  useEffect(() => {
    if (!full || solved || sent.current) return;
    sent.current = true;
    const took = startedAt === null ? 0 : Math.floor((Date.now() - startedAt) / 1000);
    setSeconds(took);
    sendRoute(
      { day: map.day, path, seconds: took },
      {
        onSuccess: () => {
          haptic.success();
          setWon(took);
        },
        onError: (e) => {
          if (e instanceof ApiRequestError && e.code === 'GAME_DAY_OVER') {
            toast.show(t('game.dayOver'));
            onDayOver();
            return;
          }
          toast.show(errorMessage(e), 'error');
          sent.current = false;
          setPath((p) => p.slice(0, -1));
        },
      },
    );
  }, [full, solved, map.day, path, startedAt, sendRoute, t, onDayOver]);

  const change = (next: number[], tooEarly?: number) => {
    if (startedAt === null && next.length > 1) setStartedAt(Date.now());
    if (tooEarly !== undefined) {
      setEarly(tooEarly);
      haptic.error();
    } else if (next.length !== path.length) {
      setEarly(null);
      haptic.select();
    }
    setPath(next);
  };

  const n = map.size;
  const door = map.stops[map.stops.length - 1]!;
  const next = gameNextStop(map, path);
  const left = streets(t, n * n - path.length);
  const say = solved
    ? t('game.solvedToday', { time: clock(solved.seconds) })
    : full
      ? t('game.sending')
      : early !== null
        ? early === map.stops.length - 1
          ? t('game.earlyDoor', { next })
          : t('game.early', { stop: early, next })
        : path.length === 1
          ? t('game.start')
          : path[path.length - 1] === door
            ? t('game.atDoor', { left })
            : next < map.stops.length - 1
              ? t('game.next', { stop: next, left })
              : t('game.nextDoor', { left });

  const share = (time: number) => {
    const brag = t('game.shareMessage', { time: clock(time) });
    const code = invite.data?.code;
    void Share.share({ message: code ? `${brag}\n\n${messageFor(t, code, invite.data!.settings.friendReward, locale)}` : brag });
  };

  return (
    <>
      <TopBar
        title={t('game.title')}
        subtitle={t('game.subtitle', { day: dayName(t, map.day) })}
        actions={
          <AppText weight="bold" size={20} style={styles.clock}>
            {clock(solved ? solved.seconds : seconds)}
          </AppText>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        <AppText accessibilityLiveRegion="polite" size={15} style={styles.say}>
          {say}
        </AppText>
        <GameBoard map={map} path={path} onChange={change} locked={locked} />
        {solved ? null : (
          <View style={styles.row}>
            <Button
              label={t('game.undo')}
              variant="secondary"
              size="sm"
              disabled={locked || path.length < 2}
              onPress={() => change(path.slice(0, -1))}
              style={styles.grow}
            />
            <Button label={t('game.again')} variant="secondary" size="sm" disabled={locked || path.length < 2} onPress={() => change([path[0]!])} style={styles.grow} />
            <Button label={t('game.hint')} variant="secondary" size="sm" disabled={locked} onPress={() => change(gameHint(map, path))} style={styles.grow} />
          </View>
        )}
        {solve.isPending ? <ActivityIndicator color={colors.primaryIcon} /> : null}
        <WeekReceipt game={game} onOpenBag={() => setBagOpen(true)} />
      </ScrollView>

      <BottomSheet visible={won !== null} title={t('game.won')} onClose={() => setWon(null)}>
        <View style={styles.sheet}>
          <AppText size={15} color={colors.ink2}>
            {t('game.wonBody', { day: dayName(t, map.day), time: clock(won ?? 0) })}
          </AppText>
          <Stamp label={t('game.stamped')} size="lg" animate style={styles.bigStamp} />
          <Button label={t('game.share')} variant="secondary" icon={Share2} onPress={() => share(won ?? 0)} />
          <Button label={t('common.close')} onPress={() => setWon(null)} />
        </View>
      </BottomSheet>
      <BagSheet visible={bagOpen} onClose={() => setBagOpen(false)} />
    </>
  );
}

/** فاتورة الأسبوع: the seven days with their stamps, what's left, and the bag. */
function WeekReceipt({ game, onOpenBag }: { game: MyGame; onOpenBag: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const locale = useLocale();
  const { week } = game;
  const stamped = new Set(week.stamps.map((s) => s.day));
  const left = Math.max(0, week.stampsNeeded - week.stamps.length);
  const orderMissing = left === 0 && week.needsOrder && !week.ordered;
  const names = t('game.days').split('|');
  return (
    <View style={styles.receipt}>
      <AppText weight="bold" size={20}>
        {t('game.receipt')}
      </AppText>
      <AppText size={13.5} color={colors.ink2}>
        {week.bag
          ? t('game.bagDone', { prize: prizeText(t, week.bag, locale) })
          : left
            ? t('game.toGo', { left, needed: week.stampsNeeded })
            : orderMissing
              ? t('game.needOrder')
              : t('game.bagReady')}
      </AppText>
      <View style={styles.days}>
        {gameWeekDays(game.today).map((day, i) => {
          const on = stamped.has(day);
          const today = day === game.today;
          return (
            <View key={day} style={styles.day} accessible accessibilityLabel={`${names[i]}${on ? `${t('common.comma')}${t('game.stamped')}` : ''}`}>
              <View style={[styles.dot, today && !on && styles.dotToday, on && styles.dotOn]}>
                {on ? (
                  <AppText weight="bold" size={10.5} color={colors.successText}>
                    {t('game.stamped')}
                  </AppText>
                ) : null}
              </View>
              <AppText size={11} weight={today ? 'bold' : 'regular'} color={today ? colors.primaryText : colors.ink2} numberOfLines={1}>
                {names[i]}
              </AppText>
            </View>
          );
        })}
      </View>
      {!week.bag && !left && !orderMissing ? <Button label={t('game.openBag')} onPress={onOpenBag} /> : null}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  loading: { marginTop: spacing.xxl },
  center: { padding: spacing.lg, gap: spacing.md, alignItems: 'center' },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  clock: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  say: { minHeight: 44 },
  row: { flexDirection: 'row', gap: spacing.sm },
  grow: { flex: 1 },
  sheet: { gap: spacing.md, paddingBottom: spacing.md },
  bigStamp: { alignSelf: 'center', marginVertical: spacing.sm },
  receipt: { backgroundColor: colors.sheet, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md, marginTop: spacing.sm },
  days: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, borderTopWidth: 2, borderBottomWidth: 2, borderStyle: 'dashed', borderColor: colors.line },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  dot: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dotToday: { borderColor: colors.primaryIcon },
  /** The demo's rubber stamp, small: a tilted green ring (React Native draws no double border). */
  dotOn: { borderWidth: 3, borderStyle: 'solid', borderColor: colors.successText, transform: [{ rotate: '-12deg' }] },
}));
