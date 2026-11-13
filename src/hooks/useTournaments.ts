import { useCallback, useEffect, useState } from 'react';

import {
  archiveTournament,
  completeTournament,
  createTournament,
  listTournaments,
} from '@src/repositories/tournamentRepository';
import { Tournament, TournamentFormat } from '@src/types/tournament';

export function useTournaments(ownerId: string) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listTournaments(ownerId)
      .then((data) => {
        if (active) {
          setTournaments(data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar os torneios.'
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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      setTournaments(await listTournaments(ownerId));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Não foi possível carregar os torneios.'
      );
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  const addTournament = useCallback(
    async (name: string, format: TournamentFormat) => {
      const tournament = await createTournament(ownerId, name, format);
      setTournaments((current) => [tournament, ...current]);
    },
    [ownerId]
  );

  const archive = useCallback(
    async (tournamentId: string) => {
      await archiveTournament(ownerId, tournamentId);
      setTournaments((current) =>
        current.filter((tournament) => tournament.id !== tournamentId)
      );
    },
    [ownerId]
  );

  const complete = useCallback(
    async (tournamentId: string) => {
      await completeTournament(tournamentId);
      setTournaments((current) =>
        current.map((tournament) =>
          tournament.id === tournamentId
            ? { ...tournament, status: 'completed' }
            : tournament
        )
      );
    },
    []
  );

  return { tournaments, loading, error, refresh, addTournament, archive, complete };
}
