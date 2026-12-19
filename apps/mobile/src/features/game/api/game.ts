import type { GameBagResult, GameSolveInput, GameStatus, MyGame } from '@tawsela/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import { useSession } from '@/core/auth/session';
import { pointsKey } from '@/features/points/api/points';
import { walletKey } from '@/features/wallet/api/wallet';

export const gameKey = ['game'] as const;

export const gameApi = {
  status: () => api<GameStatus>('/game'),
  get: () => api<MyGame>('/me/game'),
  solve: (body: GameSolveInput) => api<MyGame>('/me/game/solve', { method: 'POST', body }),
  bag: () => api<GameBagResult>('/me/game/bag', { method: 'POST', body: {} }),
};

/** وصّلها: today's map and the week (customers). */
export function useGame() {
  const user = useSession((s) => s.user);
  return useQuery({ queryKey: [...gameKey, user?.id], queryFn: gameApi.get, enabled: user?.role === 'customer' });
}

/** Whether the game is on, for a guest's home card. */
export function useGameStatus(enabled: boolean) {
  return useQuery({ queryKey: [...gameKey, 'status'], queryFn: gameApi.status, enabled });
}

/** Sends a finished route; the server stamps today and gives the week back. */
export function useSolveGame() {
  const client = useQueryClient();
  const user = useSession((s) => s.user);
  return useMutation({
    mutationFn: gameApi.solve,
    onSuccess: (game) => client.setQueryData([...gameKey, user?.id], game),
  });
}

/**
 * Opens the week's bag: the prize lands in نقاطي or the wallet, so that one reloads. A failure reloads
 * both, since the server may have given the prize and failed after (BagSheet reloads the week to show it).
 */
export function useOpenBag() {
  const client = useQueryClient();
  const user = useSession((s) => s.user);
  return useMutation({
    mutationFn: gameApi.bag,
    onSuccess: (result) => {
      client.setQueryData([...gameKey, user?.id], result.game);
      void client.invalidateQueries({ queryKey: result.prize.kind === 'points' ? pointsKey : walletKey });
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: pointsKey });
      void client.invalidateQueries({ queryKey: walletKey });
    },
  });
}
