import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import {
  joinTournamentByCode as joinTournamentByCodeRecord,
  listJoinedTournaments,
} from '@src/repositories/tournamentMembershipRepository';
import {
  joinTournamentByCodeWithPassword,
  joinTournamentById,
  leaveTournament as leaveTournamentRecord,
} from '@src/repositories/tournamentAccessRepository';
import type { Tournament } from '@src/types/tournament';
import { getErrorMessage } from '@src/utils/errors';

const selectionStorageKey = (userId: string) =>
  `central-dos-torneios.selected-tournament.${userId}`;

export function useTournamentMemberships(userId: string) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const nextTournaments = await listJoinedTournaments(userId);
      setTournaments(nextTournaments);
      setSelectedTournamentId((current) =>
        nextTournaments.some((tournament) => tournament.id === current)
          ? current
          : nextTournaments[0]?.id ?? null
      );
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Não foi possível carregar seus campeonatos.'));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    let active = true;

    void Promise.all([
      listJoinedTournaments(userId),
      AsyncStorage.getItem(selectionStorageKey(userId)),
    ])
      .then(([nextTournaments, storedSelection]) => {
        if (!active) {
          return;
        }

        const selected = nextTournaments.some(
          (tournament) => tournament.id === storedSelection
        )
          ? storedSelection
          : nextTournaments[0]?.id ?? null;
        setError(null);
        setTournaments(nextTournaments);
        setSelectedTournamentId(selected);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(getErrorMessage(loadError, 'Não foi possível carregar seus campeonatos.'));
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
  }, [userId]);

  const selectTournament = useCallback(
    async (tournamentId: string) => {
      if (!tournaments.some((tournament) => tournament.id === tournamentId)) {
        throw new Error('Esse campeonato não está vinculado à sua conta.');
      }

      setError(null);
      setSelectedTournamentId(tournamentId);
      try {
        await AsyncStorage.setItem(selectionStorageKey(userId), tournamentId);
      } catch (saveError) {
        const message = getErrorMessage(
          saveError,
          'Não foi possível salvar o campeonato selecionado.'
        );
        setError(message);
        throw new Error(message);
      }
    },
    [tournaments, userId]
  );

  const finishJoin = useCallback(
    async (tournamentId: string) => {
      const nextTournaments = await listJoinedTournaments(userId);
      const joinedTournament = nextTournaments.find(
        (tournament) => tournament.id === tournamentId
      );
      if (!joinedTournament) {
        throw new Error('O campeonato foi vinculado, mas não apareceu na sua lista.');
      }

      setTournaments(nextTournaments);
      setSelectedTournamentId(tournamentId);
      try {
        await AsyncStorage.setItem(selectionStorageKey(userId), tournamentId);
      } catch (saveError) {
        const message = getErrorMessage(
          saveError,
          'Você entrou no campeonato, mas não foi possível salvar sua seleção.'
        );
        setError(message);
        throw new Error(message);
      }

      return joinedTournament;
    },
    [userId]
  );

  const joinByCode = useCallback(
    async (code: string) => {
      setError(null);
      return finishJoin(await joinTournamentByCodeRecord(code));
    },
    [finishJoin]
  );

  const joinByCodeWithPassword = useCallback(
    async (code: string, password: string) => {
      setError(null);
      return finishJoin(await joinTournamentByCodeWithPassword(code, password));
    },
    [finishJoin]
  );

  const joinById = useCallback(
    async (tournamentId: string) => {
      setError(null);
      return finishJoin(await joinTournamentById(tournamentId));
    },
    [finishJoin]
  );

  const leave = useCallback(
    async (tournamentId: string) => {
      setError(null);
      await leaveTournamentRecord(tournamentId);
      const nextTournaments = await listJoinedTournaments(userId);
      const nextSelection = nextTournaments.some(
        (tournament) => tournament.id === selectedTournamentId
      )
        ? selectedTournamentId
        : nextTournaments[0]?.id ?? null;

      setTournaments(nextTournaments);
      setSelectedTournamentId(nextSelection);
      try {
        if (nextSelection) {
          await AsyncStorage.setItem(selectionStorageKey(userId), nextSelection);
        } else {
          await AsyncStorage.removeItem(selectionStorageKey(userId));
        }
      } catch (saveError) {
        const message = getErrorMessage(
          saveError,
          'Você saiu do campeonato, mas não foi possível salvar a nova seleção.'
        );
        setError(message);
        throw new Error(message);
      }
    },
    [selectedTournamentId, userId]
  );

  return {
    tournaments,
    selectedTournamentId,
    selectedTournament:
      tournaments.find((tournament) => tournament.id === selectedTournamentId) ?? null,
    loading,
    error,
    refresh,
    joinByCode,
    joinByCodeWithPassword,
    joinById,
    leave,
    selectTournament,
  };
}
