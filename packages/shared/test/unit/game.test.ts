import { describe, expect, it } from 'vitest';
import {
  GAME,
  GAME_DEFAULTS,
  gameBack,
  gameHint,
  gameMap,
  gameNextStop,
  gamePathProblem,
  gameStep,
  gameSettingsProblem,
  gameWeekday,
  gameWeekDays,
  gameWeekStart,
  pickGamePrize,
} from '../../src/game.js';
import { ADMIN_NAV_KEYS, PERMISSION_DEPENDENCIES, PERMISSION_KEYS } from '../../src/permissions.js';
import { AUDIT_ACTIONS } from '../../src/audit.js';
import { POINTS_REASONS } from '../../src/points.js';
import { WALLET_REASONS } from '../../src/wallet.js';

const near = (n: number, a: number, b: number) => Math.abs((a % n) - (b % n)) + Math.abs(Math.floor(a / n) - Math.floor(b / n)) === 1;

describe('وصّلها: the week', () => {
  it('starts on Saturday (Cairo days)', () => {
    // 2026-12-19 is a Saturday.
    expect(gameWeekday('2026-12-19')).toBe(0);
    expect(gameWeekday('2026-12-25')).toBe(6);
    expect(gameWeekStart('2026-12-19')).toBe('2026-12-19');
    expect(gameWeekStart('2026-12-25')).toBe('2026-12-19');
    expect(gameWeekStart('2026-12-26')).toBe('2026-12-26');
    expect(gameWeekStart('2027-01-01')).toBe('2026-12-26');
  });

  it("lists the week's seven days from Saturday", () => {
    expect(gameWeekDays('2026-12-31')).toEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('وصّلها: the day map', () => {
  it('is the same for everyone on a day, and grows over the week', () => {
    expect(gameMap('2026-12-21')).toEqual(gameMap('2026-12-21'));
    expect(gameMap('2026-12-21')).not.toEqual(gameMap('2026-12-20'));
    expect(gameWeekDays('2026-12-19').map((d) => gameMap(d).size)).toEqual([...GAME.sizes]);
  });

  it('always has a route through every street that passes the stops in order', () => {
    for (let i = 0; i < 400; i++) {
      const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      const map = gameMap(day);
      const { size: n, stops, solution } = map;
      expect(stops).toHaveLength(GAME.stops[n as keyof typeof GAME.stops]);
      expect(new Set(stops).size).toBe(stops.length);
      expect(new Set(solution).size).toBe(n * n);
      for (let k = 1; k < solution.length; k++) expect(near(n, solution[k - 1]!, solution[k]!)).toBe(true);
      expect(gamePathProblem(map, solution)).toBeNull();
    }
  });
});

describe('وصّلها: checking a route', () => {
  // 4×4: the snake 0 1 2 3 / 7 6 5 4 / 8 9 10 11 / 15 14 13 12.
  const snake = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12];
  const map = { day: '2026-12-19', size: 4, stops: [0, 6, 9, 12], solution: snake };

  it('takes any route that fills the map, not only ours', () => {
    expect(gamePathProblem(map, snake)).toBeNull();
    const other = { ...map, stops: [0, 2, 13, 12] };
    expect(gamePathProblem(other, snake)).toBeNull();
  });

  it('refuses a short route, a wrong start or end, a jump, a repeat and stops out of order', () => {
    expect(gamePathProblem(map, snake.slice(0, -1))).toBe('length');
    expect(gamePathProblem(map, [...snake].reverse())).toBe('start');
    expect(gamePathProblem({ ...map, stops: [0, 6, 9, 15] }, snake)).toBe('end');
    expect(gamePathProblem(map, [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 12, 13])).toBe('step');
    expect(gamePathProblem(map, [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 13])).toBe('repeat');
    expect(gamePathProblem({ ...map, stops: [0, 9, 6, 12] }, snake)).toBe('order');
    expect(gamePathProblem(map, [...snake.slice(0, -1), 16])).toBe('step');
    expect(gamePathProblem(map, [0.5, ...snake.slice(1)])).toBe('start');
  });
});

describe('وصّلها: the bag', () => {
  const prizes = [
    { kind: 'points' as const, amount: 30, weight: 3 },
    { kind: 'wallet' as const, amount: 10, weight: 1 },
  ];

  it('picks a prize by its weight', () => {
    expect(pickGamePrize(prizes, 0)).toEqual({ kind: 'points', amount: 30 });
    expect(pickGamePrize(prizes, 0.74)).toEqual({ kind: 'points', amount: 30 });
    expect(pickGamePrize(prizes, 0.75)).toEqual({ kind: 'wallet', amount: 10 });
    expect(pickGamePrize(prizes, 0.9999)).toEqual({ kind: 'wallet', amount: 10 });
  });

  it('starts off, with 5 stamps, no order needed and small prizes', () => {
    expect(GAME_DEFAULTS).toMatchObject({ enabled: false, stampsNeeded: 5, needsOrder: false });
    expect(gameSettingsProblem(GAME_DEFAULTS)).toBeNull();
  });

  it("refuses settings the admin can't save", () => {
    expect(gameSettingsProblem({ stampsNeeded: 0 })).toBe('stampsNeeded');
    expect(gameSettingsProblem({ stampsNeeded: 8 })).toBe('stampsNeeded');
    expect(gameSettingsProblem({ needsOrder: 'yes' as unknown as boolean })).toBe('needsOrder');
    expect(gameSettingsProblem({ prizes: [] })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: Array.from({ length: GAME.prizesMax + 1 }, () => prizes[0]!) })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: [{ kind: 'coupon' as 'points', amount: 5, weight: 1 }] })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: [{ kind: 'points', amount: 0, weight: 1 }] })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: [{ kind: 'points', amount: 1.5, weight: 1 }] })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: [{ kind: 'wallet', amount: GAME.walletMax + 1, weight: 1 }] })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: [{ kind: 'points', amount: 5, weight: 0 }] })).toBe('prizes');
    expect(gameSettingsProblem({ prizes: [{ kind: 'points', amount: GAME.pointsMax, weight: 100 }] })).toBeNull();
  });

  it('has its permissions, its page, its audit action and its wallet and points reason', () => {
    expect(PERMISSION_KEYS).toEqual(expect.arrayContaining(['game.read', 'game.settings']));
    expect(PERMISSION_DEPENDENCIES['game.settings']).toEqual(['game.read']);
    expect(ADMIN_NAV_KEYS['/settings/game']).toEqual(['game.read']);
    expect(AUDIT_ACTIONS).toContain('settings.game');
    expect(WALLET_REASONS).toContain('game');
    expect(POINTS_REASONS).toContain('game');
  });
});

describe('وصّلها: drawing', () => {
  // The 4×4 snake again, stops 0 (store), 6, 9 and 12 (door).
  const snake = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12];
  const map = { day: '2026-12-19', size: 4, stops: [0, 6, 9, 12], solution: snake };

  it('moves one street at a time, never twice on one', () => {
    expect(gameStep(map, [0], 1)).toEqual({ path: [0, 1] });
    expect(gameStep(map, [0], 5)).toEqual({ path: [0] });
    expect(gameStep(map, [0, 1, 5, 4], 0)).toEqual({ path: [0, 1, 5, 4] });
    expect(gameStep(map, [0], -1)).toEqual({ path: [0] });
    expect(gameStep(map, [0], 16)).toEqual({ path: [0] });
  });

  it('steps back onto the street before', () => {
    expect(gameStep(map, [0, 1, 2], 1)).toEqual({ path: [0, 1] });
  });

  it('refuses a stop out of order and says which one is next', () => {
    expect(gameStep(map, [0, 4, 8], 9)).toEqual({ path: [0, 4, 8], early: 2 });
    expect(gameStep(map, [0, 1, 2, 3, 7, 6, 5, 4, 8], 9)).toEqual({ path: [0, 1, 2, 3, 7, 6, 5, 4, 8, 9] });
    expect(gameNextStop(map, [0, 1, 2, 3, 7, 6])).toBe(2);
  });

  it('stops at the door', () => {
    const atDoor = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 13, 12];
    expect(gameStep(map, atDoor, 8)).toEqual({ path: atDoor });
    expect(gameStep(map, atDoor, 13)).toEqual({ path: atDoor.slice(0, -1) });
  });

  it('touching a drawn street goes back to it', () => {
    expect(gameBack([0, 1, 2, 3, 7], 2)).toEqual([0, 1, 2]);
    expect(gameBack([0, 1, 2], 9)).toEqual([0, 1, 2]);
    expect(gameBack([0, 1, 2], 0)).toEqual([0]);
  });

  it('a hint keeps the right part and draws two more streets', () => {
    expect(gameHint(map, [0])).toEqual([0, 1, 2]);
    expect(gameHint(map, [0, 1, 2, 3])).toEqual([0, 1, 2, 3, 7, 6]);
    expect(gameHint(map, [0, 4, 8])).toEqual([0, 1, 2]);
    expect(gameHint(map, snake.slice(0, -1))).toEqual(snake);
  });
});
