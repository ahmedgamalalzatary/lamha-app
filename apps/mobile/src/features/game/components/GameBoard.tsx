import { gameBack, type GameMap, gameStep } from '@tawsela/shared';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, View } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useT } from '@/core/i18n';
import { createStyles, useTheme } from '@/core/theme-mode';

type Palette = ReturnType<typeof useTheme>['tones']['game'];

interface Props {
  map: GameMap;
  path: number[];
  /** The new route after a finger move, and the stop that was refused as too early, if any. */
  onChange: (path: number[], early?: number) => void;
  /** Solved or sending: the finger draws nothing. */
  locked: boolean;
}

/** A cell's centre on the 100-per-cell board. */
const centre = (n: number, c: number): [number, number] => [(c % n) * 100 + 50, Math.floor(c / n) * 100 + 50];

/**
 * وصّلها's board (the demo the client approved): city blocks between dashed streets, the orange route,
 * the store, the numbered stops and the customer's door, and the rider at the head. One finger draws:
 * every street the finger passes counts, so a fast swipe skips nothing; touching a drawn street goes
 * back to it.
 */
export function GameBoard({ map, path, onChange, locked }: Props) {
  const { tones } = useTheme();
  const styles = useStyles();
  const t = useT();
  const p = tones.game;
  const n = map.size;
  const [width, setWidth] = useState(0);
  const last = useRef<[number, number] | null>(null);
  // The route as the finger left it: several steps can come in one move, before the screen re-renders.
  const live = useRef(path);
  // Undo, restart and the hint change the route from outside the board.
  useEffect(() => {
    live.current = path;
  }, [path]);

  const spot = (e: GestureResponderEvent): [number, number] => [(e.nativeEvent.locationX / width) * n, (e.nativeEvent.locationY / width) * n];
  const cellAt = ([x, y]: [number, number]) => (x < 0 || y < 0 || x >= n || y >= n ? -1 : Math.floor(y) * n + Math.floor(x));
  const apply = (next: number[], early?: number) => {
    live.current = next;
    onChange(next, early);
  };

  const grant = (e: GestureResponderEvent) => {
    if (locked || !width) return;
    const at = spot(e);
    last.current = at;
    const cell = cellAt(at);
    if (cell < 0) return;
    if (live.current.includes(cell)) {
      if (cell !== live.current[live.current.length - 1]) apply(gameBack(live.current, cell));
      return;
    }
    const moved = gameStep(map, live.current, cell);
    apply(moved.path, moved.early);
  };

  const move = (e: GestureResponderEvent) => {
    if (locked || !width || !last.current) return;
    const from = last.current;
    const to = spot(e);
    let path = live.current;
    let early: number | undefined;
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.15);
    for (let i = 1; i <= steps; i++) {
      const at: [number, number] = [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps];
      const cell = cellAt(at);
      // Only near a cell's middle, so brushing a corner doesn't turn into the next street.
      if (cell < 0 || cell === path[path.length - 1] || Math.abs((at[0] % 1) - 0.5) > 0.4 || Math.abs((at[1] % 1) - 0.5) > 0.4) continue;
      const moved = gameStep(map, path, cell);
      path = moved.path;
      if (moved.early !== undefined) early = moved.early;
    }
    last.current = to;
    if (path !== live.current) apply(path, early);
  };

  const head = path[path.length - 1]!;
  const prev = path[path.length - 2];
  const line = path.map((c) => centre(n, c).join(' ')).join(' L');
  const seen = new Set(path);
  const door = map.stops[map.stops.length - 1]!;
  const done = head === door && path.length === n * n;
  const [hx, hy] = centre(n, head);
  const flip = prev !== undefined && head % n < prev % n;

  return (
    <View accessible accessibilityLabel={t('game.board')} style={styles.board}>
      {/* The finger is read inside the frame, so a point maps straight onto the map. */}
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !locked}
        onMoveShouldSetResponder={() => !locked}
        onResponderTerminationRequest={() => false}
        onResponderGrant={grant}
        onResponderMove={move}
        onResponderRelease={() => (last.current = null)}
        onResponderTerminate={() => (last.current = null)}
        style={styles.fill}
      >
        <View pointerEvents="none" style={styles.fill}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${n * 100} ${n * 100}`}>
            <Rect x={0} y={0} width={n * 100} height={n * 100} fill={p.ground} />
            <City day={map.day} n={n} p={p} />
            {path.length > 1 ? (
              <>
                <Path d={`M${line}`} fill="none" stroke={p.routeEdge} strokeWidth={52} strokeLinecap="round" strokeLinejoin="round" />
                <Path d={`M${line}`} fill="none" stroke={p.route} strokeWidth={42} strokeLinecap="round" strokeLinejoin="round" />
              </>
            ) : null}
            {map.stops.map((c, i) => {
              const [x, y] = centre(n, c);
              return (
                <G key={c} transform={`translate(${x} ${y})`}>
                  {i === 0 ? (
                    <Store p={p} />
                  ) : i === map.stops.length - 1 ? (
                    <Home p={p} open={done} />
                  ) : (
                    <>
                      <Circle r={28} fill={seen.has(c) ? p.ink : p.pin} />
                      <SvgText y={12} textAnchor="middle" fontSize={34} fontWeight="bold" fill={seen.has(c) ? p.pin : p.ink}>
                        {String(i)}
                      </SvgText>
                    </>
                  )}
                </G>
              );
            })}
            {path.length > 1 && !done ? (
              <G transform={`translate(${hx} ${hy})${flip ? ' scale(-1 1)' : ''}`}>
                <Rider p={p} />
              </G>
            ) : null}
          </Svg>
        </View>
      </View>
    </View>
  );
}

/** The blocks between the streets, the same every time a day's map is drawn. */
const City = memo(function City({ day, n, p }: { day: string; n: number; p: Palette }) {
  const parts = useMemo(() => {
    const seed = [...day].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
    // A number in [0, 1) for each block and question, the same for the same day.
    const r = (i: number) => {
      let h = Math.imul(seed ^ i, 2654435761) >>> 0;
      h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
      return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
    };
    const out: { key: string; x: number; y: number; kind: 'tree' | 'house'; tone: number; door: boolean }[] = [];
    for (let y = 0; y <= n; y++)
      for (let x = 0; x <= n; x++) {
        const i = (y * (n + 1) + x) * 3;
        out.push({ key: `${x}-${y}`, x: x * 100, y: y * 100, kind: r(i) < 0.27 ? 'tree' : 'house', tone: Math.floor(r(i + 1) * 4), door: r(i + 2) > 0.5 });
      }
    return out;
  }, [day, n]);
  const streets: string[] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [a, b] = centre(n, y * n + x);
      if (x < n - 1) streets.push(`M${a + 14} ${b}H${a + 88}`);
      if (y < n - 1) streets.push(`M${a} ${b + 14}V${b + 88}`);
    }
  return (
    <>
      <Path d={streets.join('')} stroke={p.street} strokeWidth={4} strokeDasharray="9 9" />
      {parts.map((b) =>
        b.kind === 'tree' ? (
          <G key={b.key} transform={`translate(${b.x} ${b.y})`}>
            <Rect x={-22} y={-22} width={44} height={44} rx={9} fill={p.tree.lawn} />
            <Circle cx={-7} cy={-5} r={11} fill={p.tree.leaf} />
            <Circle cx={-9} cy={-8} r={6} fill={p.tree.light} />
            <Circle cx={9} cy={8} r={9} fill={p.tree.leaf} />
            <Circle cx={7} cy={6} r={5} fill={p.tree.light} />
          </G>
        ) : (
          <G key={b.key} transform={`translate(${b.x} ${b.y})`}>
            <Rect x={-22} y={-17} width={44} height={44} rx={8} fill={p.rim} />
            <Rect x={-22} y={-22} width={44} height={44} rx={8} fill={p.houses[b.tone]![0]} />
            <Rect x={-16} y={-16} width={32} height={32} rx={4} fill={p.houses[b.tone]![1]} />
            <Rect x={b.door ? -10 : 0} y={-9} width={12} height={9} rx={2} fill={p.houses[b.tone]![0]} />
          </G>
        ),
      )}
    </>
  );
});

function Store({ p }: { p: Palette }) {
  return (
    <>
      <Circle r={37} fill={p.pin} />
      <Path d="M-19-4V18H19V-4" fill={p.store.wall} stroke={p.ink} strokeWidth={3} />
      <Path d="M-24-18H24L27-3H-27Z" fill={p.store.awning} />
      <Path d="M-13-18-14-3H-1V-18ZM11-18 13-3H27L24-18Z" fill={p.pin} />
      <Path d="M-24-18H24L27-3H-27Z" fill="none" stroke={p.ink} strokeWidth={3} strokeLinejoin="round" />
      <Rect x={-6} y={4} width={12} height={14} fill={p.store.door} />
    </>
  );
}

function Home({ p, open }: { p: Palette; open: boolean }) {
  return (
    <>
      <Circle r={37} fill={open ? p.home.open : p.pin} />
      <Path d="M-19 0V20H19V0L0-18Z" fill={p.home.wall} stroke={p.ink} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M-25 3 0-21 25 3" fill="none" stroke={p.ink} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      <Rect x={-6} y={4} width={12} height={16} fill={open ? p.home.doorOpen : p.home.door} />
    </>
  );
}

function Rider({ p }: { p: Palette }) {
  return (
    <>
      <Circle r={31} fill={p.ink} />
      <G fill="none" stroke={p.pin} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
        <Circle cx={-13} cy={13} r={5} />
        <Circle cx={14} cy={13} r={5} />
        <Path d="M-8 13H6L12-6H7M-13 7H-2" />
      </G>
      <Rect x={-22} y={-9} width={15} height={14} rx={3} fill={p.rider.bag} />
      <Path d="M-3 5 0-7 8-3" fill="none" stroke={p.rider.skin} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={1} cy={-15} r={6.5} fill={p.rider.bag} />
    </>
  );
}

const useStyles = createStyles(({ colors }) => ({
  board: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 6,
    borderColor: colors.primaryTextStrong,
    // On the web a drag would select the stop numbers instead of drawing.
    userSelect: 'none',
  },
  fill: { flex: 1 },
}));
