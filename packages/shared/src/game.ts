// وصّلها (the game, item 3): a daily route puzzle. The player draws one line from the store, through
// the numbered stops in order, to the customer's door, filling every street. Each solved day stamps
// the week's receipt; enough stamps open a surprise bag with a prize the admin set [Owner, 2026-12-19].
// Everyone gets the same map on a Cairo day; the server checks the route before it stamps.

export const GAME = {
  /** The map's side each day of the week, Saturday first: small at the start, bigger at the end. */
  sizes: [4, 4, 4, 5, 5, 6, 6],
  /** Stops on a map of each side, the store and the door included. */
  stops: { 4: 4, 5: 6, 6: 7 },
  /** How many times the starting snake is twisted: enough that no two days look alike. */
  twists: 30,
  /** The most prizes the bag holds, and the largest prize of each kind. */
  prizesMax: 6,
  pointsMax: 10_000,
  walletMax: 500,
  weightMax: 100,
  /** The longest time a solve may report; more is kept as this. */
  secondsMax: 24 * 3600,
} as const;

/** The stamps a bag may need. */
export const GAME_STAMPS_RANGE = { min: 1, max: 7 } as const;

export const GAME_PRIZE_KINDS = ['points', 'wallet'] as const;
export type GamePrizeKind = (typeof GAME_PRIZE_KINDS)[number];

/** A prize in the bag: whole points, or ج.م into the wallet; weight is its chance against the others. */
export interface GamePrize {
  kind: GamePrizeKind;
  amount: number;
  weight: number;
}

/** What a customer won. */
export type GameWin = Pick<GamePrize, 'kind' | 'amount'>;

/** الإعدادات › وصّلها. */
export interface GameSettings {
  enabled: boolean;
  /** Stamps in a week (Saturday to Friday, Cairo) that open the bag. */
  stampsNeeded: number;
  /** The bag also needs a delivered order in that week [Owner, 2026-12-19: the admin chooses]. */
  needsOrder: boolean;
  prizes: GamePrize[];
}

/**
 * Off until the admin turns it on, since prizes are money [Derived]. Small prizes, points the most
 * likely: 30 points, 50 points, 10 ج.م in the wallet.
 */
export const GAME_DEFAULTS: GameSettings = {
  enabled: false,
  stampsNeeded: 5,
  needsOrder: false,
  prizes: [
    { kind: 'points', amount: 30, weight: 5 },
    { kind: 'points', amount: 50, weight: 3 },
    { kind: 'wallet', amount: 10, weight: 2 },
  ],
};

/** The first field the admin can't save, or null. */
export function gameSettingsProblem(change: Partial<GameSettings>): keyof GameSettings | null {
  if (change.enabled !== undefined && typeof change.enabled !== 'boolean') return 'enabled';
  const s = change.stampsNeeded;
  if (s !== undefined && (!Number.isInteger(s) || s < GAME_STAMPS_RANGE.min || s > GAME_STAMPS_RANGE.max)) return 'stampsNeeded';
  if (change.needsOrder !== undefined && typeof change.needsOrder !== 'boolean') return 'needsOrder';
  const prizes = change.prizes;
  if (prizes !== undefined) {
    if (!Array.isArray(prizes) || prizes.length < 1 || prizes.length > GAME.prizesMax) return 'prizes';
    for (const p of prizes) {
      if (!p || !GAME_PRIZE_KINDS.includes(p.kind)) return 'prizes';
      const max = p.kind === 'points' ? GAME.pointsMax : GAME.walletMax;
      if (!Number.isInteger(p.amount) || p.amount < 1 || p.amount > max) return 'prizes';
      if (!Number.isInteger(p.weight) || p.weight < 1 || p.weight > GAME.weightMax) return 'prizes';
    }
  }
  return null;
}

/** The prize for a random number in [0, 1), each by its weight. */
export function pickGamePrize(prizes: readonly GamePrize[], random: number): GameWin {
  const total = prizes.reduce((sum, p) => sum + p.weight, 0);
  let at = random * total;
  for (const p of prizes) {
    if (at < p.weight) return { kind: p.kind, amount: p.amount };
    at -= p.weight;
  }
  const last = prizes[prizes.length - 1]!;
  return { kind: last.kind, amount: last.amount };
}

// The week.

const utc = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
const DAY_MS = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** 0 for Saturday … 6 for Friday. */
export const gameWeekday = (day: string) => (new Date(utc(day)).getUTCDay() + 1) % 7;

/** The Saturday a day's week starts on. */
export const gameWeekStart = (day: string) => dayOf(utc(day) - gameWeekday(day) * DAY_MS);

/** The seven days of a day's week, Saturday first. */
export const gameWeekDays = (day: string) => {
  const start = utc(gameWeekStart(day));
  return Array.from({ length: 7 }, (_, i) => dayOf(start + i * DAY_MS));
};

// The map.

/** A day's map: cells are numbered row by row from 0; stops[0] is the store, the last the door. */
export interface GameMap {
  day: string;
  size: number;
  stops: number[];
  /** One route that works, for the hint. Any route that fills the map in order is taken. */
  solution: number[];
}

/** A small seeded random (mulberry32), the same on the server and in the app. */
function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seedOf = (day: string) => [...day].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

const isNear = (n: number, a: number, b: number) => Math.abs((a % n) - (b % n)) + Math.abs(Math.floor(a / n) - Math.floor(b / n)) === 1;

/**
 * The day's map. A route through every cell: a snake, its ends twisted many times (each twist keeps
 * it one unbroken line), then stops spread along it, so a solution always exists.
 */
export function gameMap(day: string): GameMap {
  const n = GAME.sizes[gameWeekday(day)]!;
  const r = seeded(seedOf(day));
  let p: number[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) p.push(y * n + (y % 2 ? n - 1 - x : x));
  for (let k = 0; k < n * n * GAME.twists; k++) {
    if (r() < 0.5) p.reverse();
    const end = p[p.length - 1]!;
    const options: number[] = [];
    for (let i = 0; i < p.length - 2; i++) if (isNear(n, p[i]!, end)) options.push(i);
    const i = options[Math.floor(r() * options.length)];
    if (i !== undefined) p = p.slice(0, i + 1).concat(p.slice(i + 1).reverse());
  }
  const count = GAME.stops[n as keyof typeof GAME.stops];
  const last = n * n - 1;
  const at = Array.from({ length: count }, (_, i) => (i === 0 ? 0 : i === count - 1 ? last : Math.round((last * i) / (count - 1) + (r() - 0.5) * 1.6)));
  return { day, size: n, stops: at.map((i) => p[i]!), solution: p };
}

/** Why a drawn route doesn't finish the map, or null when it does. */
export type GamePathProblem = 'length' | 'start' | 'end' | 'step' | 'repeat' | 'order';

export function gamePathProblem(map: Pick<GameMap, 'size' | 'stops'>, path: readonly number[]): GamePathProblem | null {
  const n = map.size;
  if (!Array.isArray(path) || path.length !== n * n) return 'length';
  if (path[0] !== map.stops[0]) return 'start';
  const seen = new Set<number>();
  let next = 1;
  for (let i = 0; i < path.length; i++) {
    const c = path[i]!;
    if (!Number.isInteger(c) || c < 0 || c >= n * n) return 'step';
    if (seen.has(c)) return 'repeat';
    if (i > 0 && !isNear(n, path[i - 1]!, c)) return 'step';
    seen.add(c);
    const s = map.stops.indexOf(c);
    if (s > 0) {
      if (s !== next) return 'order';
      next++;
    }
  }
  if (path[path.length - 1] !== map.stops[map.stops.length - 1]) return 'end';
  return null;
}

// Drawing, as the app does it.

/** Which stop comes next: the stops already on the route. */
export const gameNextStop = (map: Pick<GameMap, 'stops'>, path: readonly number[]) => map.stops.filter((c) => path.includes(c)).length;

/**
 * One finger step onto a cell: forward onto a free street next to the head, back onto the street
 * before, or nothing. A stop out of order is refused with `early` (its number); the door ends it.
 */
export function gameStep(map: Pick<GameMap, 'size' | 'stops'>, path: readonly number[], cell: number): { path: number[]; early?: number } {
  const n = map.size;
  const same = { path: [...path] };
  if (!Number.isInteger(cell) || cell < 0 || cell >= n * n) return same;
  if (path.length > 1 && cell === path[path.length - 2]) return { path: path.slice(0, -1) };
  const head = path[path.length - 1]!;
  if (!isNear(n, head, cell) || path.includes(cell) || head === map.stops[map.stops.length - 1]) return same;
  const stop = map.stops.indexOf(cell);
  if (stop > 0 && stop !== gameNextStop(map, path)) return { ...same, early: stop };
  return { path: [...path, cell] };
}

/** Touching a street already drawn: the route goes back to it. */
export function gameBack(path: readonly number[], cell: number): number[] {
  const at = path.indexOf(cell);
  return at < 0 ? [...path] : path.slice(0, at + 1);
}

/** ساعدني: the part that follows our route stays, then two more streets of it. */
export function gameHint(map: Pick<GameMap, 'solution'>, path: readonly number[]): number[] {
  let i = 0;
  while (i < path.length && path[i] === map.solution[i]) i++;
  return map.solution.slice(0, Math.max(1, i) + 2);
}

// API shapes.

/** GET /v1/me/game. */
export interface MyGame {
  enabled: boolean;
  /** Today (Cairo) and its map; null while the game is off. */
  today: string;
  map: GameMap | null;
  week: {
    /** The Saturday it starts on. */
    start: string;
    /** The days already solved, with how long each took. */
    stamps: { day: string; seconds: number }[];
    stampsNeeded: number;
    needsOrder: boolean;
    /** A delivered order this week (only asked when needsOrder). */
    ordered: boolean;
    /** The prize, once the bag is opened; one bag a week. */
    bag: GameWin | null;
  };
}

/** GET /v1/game: public, so a guest's home card shows only while the game is on. */
export interface GameStatus {
  enabled: boolean;
}

/** POST /v1/me/game/solve. */
export interface GameSolveInput {
  day: string;
  path: number[];
  seconds: number;
}

/** POST /v1/me/game/bag. */
export interface GameBagResult {
  prize: GameWin;
  game: MyGame;
}

/** What the dashboard shows beside the settings: this week so far (Cairo). */
export interface AdminGameSettings extends GameSettings {
  week: {
    start: string;
    /** Customers with at least one stamp, stamps given, bags opened and what they paid out. */
    players: number;
    stamps: number;
    bags: number;
    points: number;
    wallet: number;
  };
}
