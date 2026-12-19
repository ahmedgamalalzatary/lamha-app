import type { GameWin } from '@tawsela/shared';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path, Text as SvgText } from 'react-native-svg';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { useReduceMotion } from '@/core/hooks/useReduceMotion';
import { haptic } from '@/core/motion/haptics';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useGame, useOpenBag } from '../api/game';
import { prizeText } from '../prize';

/** كيس المفاجأة: three bags, pick one; the server chooses the prize, the bag only shakes and opens. */
export function BagSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const locale = useLocale();
  const open = useOpenBag();
  const game = useGame();
  const [picked, setPicked] = useState<number | null>(null);
  const [prize, setPrize] = useState<GameWin | null>(null);
  const reduced = useReduceMotion();
  const reveal = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (reveal.current && clearTimeout(reveal.current)), []);

  // Closed, it starts over (the next week's bag shows three closed bags again), but not while a bag is
  // being opened: its answer still belongs to this pick, and the bags stay shut until it comes.
  const close = () => {
    if (!open.isPending) {
      setPicked(null);
      setPrize(null);
    }
    onClose();
  };

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    haptic.tap();
    open.mutate(undefined, {
      onSuccess: (result) => {
        reveal.current = setTimeout(
          () => {
            haptic.success();
            setPrize(result.prize);
          },
          reduced ? 0 : 750,
        );
      },
      onError: async (e) => {
        // The prize may be given already (the server failed after): then it is shown, not offered again.
        const recorded = (await game.refetch()).data?.week.bag;
        if (recorded) {
          setPrize(recorded);
          return;
        }
        setPicked(null);
        toast.show(errorMessage(e), 'error');
      },
    });
  };

  return (
    <BottomSheet visible={visible} title={t('game.bagTitle')} description={prize ? undefined : t('game.bagPick')} onClose={close}>
      <View style={styles.body}>
        <View style={styles.bags}>
          {[0, 1, 2].map((i) => (
            <PressableScale
              key={i}
              accessibilityRole="button"
              accessibilityLabel={t('game.bagNumber', { n: i + 1 })}
              disabled={picked !== null}
              onPress={() => pick(i)}
              style={[styles.bag, picked !== null && picked !== i && styles.faded]}
            >
              <Bag shaking={picked === i && !prize && !reduced} />
            </PressableScale>
          ))}
        </View>
        {prize ? (
          <View style={styles.prize} accessibilityLiveRegion="polite">
            <AppText weight="bold" size={30} color={colors.primaryText}>
              {prizeText(t, prize, locale)}
            </AppText>
            <AppText color={colors.ink2}>{t(prize.kind === 'points' ? 'game.prizePointsNote' : 'game.prizeWalletNote')}</AppText>
          </View>
        ) : null}
        {prize ? <Button label={t('common.close')} onPress={close} /> : null}
      </View>
    </BottomSheet>
  );
}

function Bag({ shaking }: { shaking: boolean }) {
  const { tones } = useTheme();
  const p = tones.game.bag;
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!shaking) {
      turn.set(0);
      return;
    }
    turn.set(
      withSequence(
        withTiming(-9, { duration: 120 }),
        withTiming(9, { duration: 120 }),
        withTiming(-9, { duration: 120 }),
        withTiming(9, { duration: 120 }),
        withTiming(0, { duration: 120 }),
      ),
    );
  }, [shaking, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <Animated.View style={style}>
      <Svg width="100%" height={110} viewBox="0 0 100 124">
        <Ellipse cx={50} cy={116} rx={42} ry={6} fill={p.shadow} opacity={0.18} />
        <Path d="M34 30C34 2 66 2 66 30" fill="none" stroke={p.handle} strokeWidth={5} />
        <Path d="M12 28 22 20 32 28 41 20 50 28 59 20 68 28 78 20 88 28V114H12Z" fill={p.paper} />
        <Path d="M70 27 78 20 88 28V114H70Z" fill={p.side} />
        <Circle cx={42} cy={70} r={20} fill={p.badge} />
        <SvgText x={42} y={80} textAnchor="middle" fontSize={28} fontWeight="bold" fill={tones.game.pin}>
          ?
        </SvgText>
      </Svg>
    </Animated.View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  body: { gap: spacing.lg, paddingBottom: spacing.md },
  bags: { flexDirection: 'row', gap: spacing.sm },
  bag: { flex: 1, padding: spacing.xs },
  faded: { opacity: 0.25 },
  prize: { alignItems: 'center', gap: spacing.xs, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.primaryIcon },
}));
