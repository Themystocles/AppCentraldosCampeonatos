import { useCallback, useEffect, useState } from 'react';

import {
  createPlayer,
  deletePlayer,
  listPlayers,
  updatePlayer,
} from '@src/repositories/playerRepository';
import { Player } from '@src/types/club';

type PlayerInput = Pick<Player, 'name' | 'club_id' | 'birth_date' | 'position'>;

export function usePlayers(ownerId: string) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listPlayers(ownerId)
      .then((data) => {
        if (active) {
          setPlayers(data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar os jogadores.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [ownerId]);

  const addPlayer = useCallback(
    async (input: PlayerInput) => {
      const player = await createPlayer(ownerId, input);
      setPlayers((current) =>
        [...current, player].sort((a, b) => a.name.localeCompare(b.name))
      );
    },
    [ownerId]
  );

  const editPlayer = useCallback(
    async (playerId: string, input: PlayerInput) => {
      const player = await updatePlayer(ownerId, playerId, input);
      setPlayers((current) =>
        current
          .map((item) => (item.id === playerId ? player : item))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    },
    [ownerId]
  );

  const removePlayer = useCallback(
    async (playerId: string) => {
      await deletePlayer(ownerId, playerId);
      setPlayers((current) => current.filter((player) => player.id !== playerId));
    },
    [ownerId]
  );

  return { players, loading, error, addPlayer, editPlayer, removePlayer };
}
