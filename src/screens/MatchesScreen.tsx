import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

import { ProtectedAdminRoute } from '@src/components/auth/ProtectedAdminRoute';
import { ClubCrest } from '@src/components/clubs/ClubCrest';
import { DateTimeField } from '@src/components/inputs/DateTimeField';
import { SectionCard, StatusMessage, useFormStyles } from '@src/components/layout/AdminPage';
import { ManualMatchForm, type ManualMatchInput } from '@src/components/matches/ManualMatchForm';
import { useAppTheme } from '@src/contexts/ThemeContext';
import { useClubs } from '@src/hooks/useClubs';
import { useTournaments } from '@src/hooks/useTournaments';
import { usePlayers } from '@src/hooks/usePlayers';
import { formatDateFieldValue } from '@src/utils/dateTime';
import {
  createClientEventId,
  listTournamentMatchEvents,
  listTournamentPlayers,
  recordMatchEvent,
  removeMatchEvent,
  syncActiveTournamentPlayers,
} from '@src/repositories/matchEventRepository';
import {
  addTournamentClub,
  advanceKnockoutRound,
  assignTournamentGroup,
  assignTournamentGroups,
  createManualMatch,
  createGroupKnockoutMatches,
  createGroupStageMatches,
  createKnockoutMatches,
  createRoundRobinMatches,
  listTournamentClubs,
  listTournamentMatches,
  listTournamentScoring,
  removeTournamentClub,
  updateMatchSchedule,
  updateMatchScore,
  updateLiveMatchScore,
} from '@src/repositories/matchRepository';
import {
  calculateStandings,
  generateGroupFixtures,
  generateKnockoutFixtures,
  generateRoundRobinFixtures,
} from '@src/utils/competition';
import { getErrorMessage } from '@src/utils/errors';
import type { Match, TournamentClub } from '@src/types/match';
import type { MatchEvent, MatchEventType, TournamentPlayer } from '@src/types/matchEvent';

const EMPTY_PARTICIPANTS: TournamentClub[] = [];
const EMPTY_MATCHES: Match[] = [];
const EMPTY_PLAYERS: TournamentPlayer[] = [];
const EMPTY_EVENTS: MatchEvent[] = [];
const DEFAULT_SCORING = {
  points_win: 3,
  points_draw: 1,
  points_loss: 0,
};

export default function MatchesScreen() {
  return (
    <ProtectedAdminRoute
      title="Partidas e classificação"
      description="Monte os participantes, gere a tabela e acompanhe resultados e classificação."
      renderContent={(ownerId) => <MatchManager ownerId={ownerId} />}
    />
  );
}

function MatchManager({ ownerId }: { ownerId: string }) {
  const router = useRouter();
  const formStyles = useFormStyles();
  const { theme } = useAppTheme();
  const { tournaments, loading: tournamentsLoading, error: tournamentsError } =
    useTournaments(ownerId);
  const { clubs, loading: clubsLoading, error: clubsError } = useClubs(ownerId);
  const {
    players: registeredPlayers,
    loading: registeredPlayersLoading,
    error: registeredPlayersError,
  } = usePlayers(ownerId);
  const [requestedTournamentId, setRequestedTournamentId] = useState('');
  const [competitionData, setCompetitionData] = useState<{
    tournamentId: string;
    participants: TournamentClub[];
    players: TournamentPlayer[];
    matches: Match[];
    events: MatchEvent[];
    scoring: { points_win: number; points_draw: number; points_loss: number };
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [returnLegSelection, setReturnLegSelection] = useState<{
    tournamentId: string;
    value: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedTournamentId = tournaments.some(
    (tournament) => tournament.id === requestedTournamentId
  )
    ? requestedTournamentId
    : tournaments[0]?.id ?? '';
  const currentCompetition =
    competitionData?.tournamentId === selectedTournamentId ? competitionData : null;
  const participants = currentCompetition?.participants ?? EMPTY_PARTICIPANTS;
  const players = currentCompetition?.players ?? EMPTY_PLAYERS;
  const matches = currentCompetition?.matches ?? EMPTY_MATCHES;
  const events = currentCompetition?.events ?? EMPTY_EVENTS;
  const scoring = currentCompetition?.scoring ?? DEFAULT_SCORING;

  useEffect(() => {
    if (!selectedTournamentId) {
      return;
    }

    let active = true;
    void Promise.all([
      listTournamentClubs(selectedTournamentId),
      listTournamentMatches(selectedTournamentId),
      listTournamentScoring(selectedTournamentId),
      listTournamentPlayers(selectedTournamentId),
      listTournamentMatchEvents(selectedTournamentId),
    ])
      .then(([nextParticipants, nextMatches, nextScoring, nextPlayers, nextEvents]) => {
        if (active) {
          setError(null);
          setCompetitionData({
            tournamentId: selectedTournamentId,
            participants: nextParticipants,
            players: nextPlayers,
            matches: nextMatches,
            events: nextEvents,
            scoring: nextScoring,
          });
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar as partidas.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [selectedTournamentId]);

  const selectedTournament = tournaments.find(
    (tournament) => tournament.id === selectedTournamentId
  );
  const returnLeg =
    returnLegSelection?.tournamentId === selectedTournamentId
      ? returnLegSelection.value
      : selectedTournament?.settings?.return_leg ?? false;

  const availableClubs = clubs.filter(
    (club) => !participants.some((participant) => participant.club_id === club.id)
  );
  const standings = useMemo(
    () => calculateStandings(participants, matches, scoring),
    [participants, matches, scoring]
  );
  const groupNames = useMemo(() => {
    const assigned = new Set(
      participants
        .map((team) => team.group_name)
        .filter((name): name is string => Boolean(name))
    );
    const configuredNames = makeGroupNames(
      selectedTournament?.settings?.group_count ?? 2
    );
    return [...new Set([...configuredNames, ...assigned])];
  }, [participants, selectedTournament?.settings?.group_count]);
  const expectedGroupCount = selectedTournament?.settings?.group_count ?? 2;
  const currentGroupCounts = new Map<string, number>();
  for (const team of participants) {
    if (team.group_name) {
      currentGroupCounts.set(
        team.group_name,
        (currentGroupCounts.get(team.group_name) ?? 0) + 1
      );
    }
  }
  const groupAssignmentsReady =
    currentGroupCounts.size === expectedGroupCount &&
    [...currentGroupCounts.values()].every((count) => count >= 2);
  const knockoutSizeValid =
    participants.length >= 2 &&
    (participants.length & (participants.length - 1)) === 0;
  const standingsByGroup = useMemo(
    () =>
      groupNames.map((groupName) => ({
        groupName,
        standings: calculateStandings(
          participants.filter((team) => team.group_name === groupName),
          matches.filter((match) => match.group_name === groupName),
          scoring
        ),
      })),
    [groupNames, matches, participants, scoring]
  );
  const groupStageReady =
    selectedTournament?.format === 'groups_knockout' &&
    matches.length > 0 &&
    !matches.some((match) => match.group_name === null) &&
    matches.every((match) => match.status === 'finished');
  const knockoutMatches = matches.filter((match) => match.group_name === null);
  const latestKnockoutRound = Math.max(
    0,
    ...knockoutMatches.map((match) => match.round_number)
  );
  const latestKnockoutMatches = knockoutMatches.filter(
    (match) => match.round_number === latestKnockoutRound
  );
  const canAdvanceKnockout =
    selectedTournament?.format !== 'round_robin' &&
    latestKnockoutMatches.length > 1 &&
    latestKnockoutMatches.every((match) => match.status === 'finished');
  const matchesByRound = useMemo(() => {
    const rounds = new Map<string, { round: number; groupName: string | null; matches: Match[] }>();
    for (const match of matches) {
      const key = `${match.round_number}:${match.group_name ?? ''}`;
      const round = rounds.get(key) ?? {
        round: match.round_number,
        groupName: match.group_name,
        matches: [],
      };
      round.matches.push(match);
      rounds.set(key, round);
    }
    return [...rounds.values()].sort(
      (a, b) => a.round - b.round || (a.groupName ?? '').localeCompare(b.groupName ?? '')
    );
  }, [matches]);

  async function addParticipant(clubId: string) {
    setBusy(true);
    setError(null);
    try {
      await addTournamentClub(selectedTournamentId, clubId);
      const nextParticipants = await listTournamentClubs(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, participants: nextParticipants }
          : current
      );
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : 'Não foi possível adicionar o clube.');
    } finally {
      setBusy(false);
    }
  }

  async function removeParticipant(teamId: string) {
    setBusy(true);
    setError(null);
    try {
      await removeTournamentClub(selectedTournamentId, teamId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? {
              ...current,
              participants: current.participants.filter((team) => team.id !== teamId),
            }
          : current
      );
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : 'Não foi possível remover o clube.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function generateFixtures() {
    setBusy(true);
    setError(null);
    try {
      if (selectedTournament?.format === 'round_robin') {
        const fixtures = generateRoundRobinFixtures(
          participants.map((team) => team.id),
          returnLeg
        );
        await createRoundRobinMatches(selectedTournamentId, fixtures);
      } else if (selectedTournament?.format === 'knockout') {
        const fixtures = generateKnockoutFixtures(
          participants.map((team) => team.id)
        );
        await createKnockoutMatches(selectedTournamentId, fixtures);
      } else {
        const groupMap = new Map<string, string[]>();
        for (const team of participants) {
          if (team.group_name) {
            const teamIds = groupMap.get(team.group_name) ?? [];
            teamIds.push(team.id);
            groupMap.set(team.group_name, teamIds);
          }
        }
        const fixtures = generateGroupFixtures(
          [...groupMap.entries()].map(([name, teamIds]) => ({ name, teamIds })),
          selectedTournament?.settings?.return_leg ?? returnLeg
        );
        await createGroupStageMatches(selectedTournamentId, fixtures);
      }
      const [nextMatches, nextPlayers, nextEvents] = await Promise.all([
        listTournamentMatches(selectedTournamentId),
        listTournamentPlayers(selectedTournamentId),
        listTournamentMatchEvents(selectedTournamentId),
      ]);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? {
              ...current,
              matches: nextMatches,
              players: nextPlayers,
              events: nextEvents,
            }
          : current
      );
    } catch (generateError) {
      setError(
        generateError instanceof Error
          ? generateError.message
          : 'Não foi possível gerar as partidas.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveGroupAssignment(teamId: string, groupName: string | null) {
    setBusy(true);
    setError(null);
    try {
      await assignTournamentGroup(selectedTournamentId, teamId, groupName);
      const nextParticipants = await listTournamentClubs(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, participants: nextParticipants }
          : current
      );
    } catch (assignmentError) {
      setError(getErrorMessage(assignmentError, 'Não foi possível alterar a chave.'));
    } finally {
      setBusy(false);
    }
  }

  async function distributeGroups() {
    const configuredGroupCount = selectedTournament?.settings?.group_count ?? 2;
    const configuredGroups = makeGroupNames(configuredGroupCount);
    if (participants.length < configuredGroupCount * 2) {
      setError(`Adicione pelo menos ${configuredGroupCount * 2} clubes para formar os grupos.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await assignTournamentGroups(
        selectedTournamentId,
        participants.map((team, index) => ({
          team_id: team.id,
          group_name: configuredGroups[index % configuredGroupCount],
        }))
      );
      const nextParticipants = await listTournamentClubs(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, participants: nextParticipants }
          : current
      );
    } catch (assignmentError) {
      setError(getErrorMessage(assignmentError, 'Não foi possível distribuir os clubes.'));
    } finally {
      setBusy(false);
    }
  }

  async function startKnockoutPhase() {
    setBusy(true);
    setError(null);
    try {
      const qualifiersPerGroup =
        selectedTournament?.settings?.qualifiers_per_group ?? 2;
      const qualifiedTeams = standingsByGroup.flatMap((group) =>
        group.standings.slice(0, qualifiersPerGroup).map((standing) => standing.team_id)
      );
      const lastGroupRound = Math.max(
        0,
        ...matches.filter((match) => match.group_name !== null).map((match) => match.round_number)
      );
      const fixtures = generateKnockoutFixtures(qualifiedTeams).map((fixture) => ({
        ...fixture,
        round_number: lastGroupRound + 1,
      }));
      await createGroupKnockoutMatches(selectedTournamentId, fixtures);
      const nextMatches = await listTournamentMatches(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, matches: nextMatches }
          : current
      );
    } catch (advanceError) {
      setError(getErrorMessage(advanceError, 'Não foi possível gerar a fase eliminatória.'));
    } finally {
      setBusy(false);
    }
  }

  async function advanceRound() {
    setBusy(true);
    setError(null);
    try {
      await advanceKnockoutRound(selectedTournamentId);
      const nextMatches = await listTournamentMatches(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, matches: nextMatches }
          : current
      );
    } catch (advanceError) {
      setError(getErrorMessage(advanceError, 'Não foi possível avançar os vencedores.'));
    } finally {
      setBusy(false);
    }
  }

  async function saveScore(
    matchId: string,
    homeScore: number,
    awayScore: number,
    homePenaltyScore: number | null,
    awayPenaltyScore: number | null
  ) {
    setBusy(true);
    setError(null);
    try {
      const updatedMatch = await updateMatchScore(
        selectedTournamentId,
        matchId,
        homeScore,
        awayScore,
        homePenaltyScore,
        awayPenaltyScore
      );
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? {
              ...current,
              matches: current.matches.map((match) =>
                match.id === updatedMatch.id ? updatedMatch : match
              ),
            }
          : current
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'Não foi possível salvar o resultado.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveLiveScore(
    matchId: string,
    homeScore: number,
    awayScore: number,
    homePenaltyScore: number | null,
    awayPenaltyScore: number | null,
    currentStatus: Match['status']
  ): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const updatedMatch = await updateLiveMatchScore(
        selectedTournamentId,
        matchId,
        homeScore,
        awayScore,
        currentStatus,
        homePenaltyScore,
        awayPenaltyScore
      );
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? {
              ...current,
              matches: current.matches.map((match) =>
                match.id === updatedMatch.id ? updatedMatch : match
              ),
            }
          : current
      );
      return true;
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Não foi possível salvar o placar em tempo real.'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveSchedule(matchId: string, startsAt: string | null) {
    setBusy(true);
    setError(null);
    try {
      const updatedMatch = await updateMatchSchedule(
        selectedTournamentId,
        matchId,
        startsAt
      );
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? {
              ...current,
              matches: current.matches.map((match) =>
                match.id === updatedMatch.id ? updatedMatch : match
              ),
            }
          : current
      );
    } catch (scheduleError) {
      setError(getErrorMessage(scheduleError, 'Não foi possível agendar a partida.'));
    } finally {
      setBusy(false);
    }
  }

  async function addManualMatch(input: ManualMatchInput): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await createManualMatch({
        ownerId,
        tournamentId: selectedTournamentId,
        roundNumber: input.roundNumber,
        groupName: input.groupName,
        homeTeamId: input.homeTeamId,
        awayTeamId: input.awayTeamId,
        startsAt: input.startsAt,
      });
      const nextMatches = await listTournamentMatches(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, matches: nextMatches }
          : current
      );
      return true;
    } catch (createError) {
      setError(getErrorMessage(createError, 'Não foi possível criar a partida.'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addMatchEvent(
    matchId: string,
    teamId: string,
    playerId: string,
    eventType: MatchEventType,
    minute: number
  ) {
    setBusy(true);
    setError(null);
    try {
      await recordMatchEvent({
        matchId,
        teamId,
        playerId,
        eventType,
        minute,
        clientEventId: createClientEventId(),
      });
      const [nextMatches, nextEvents] = await Promise.all([
        listTournamentMatches(selectedTournamentId),
        listTournamentMatchEvents(selectedTournamentId),
      ]);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, matches: nextMatches, events: nextEvents }
          : current
      );
    } catch (eventError) {
      setError(getErrorMessage(eventError, 'Não foi possível registrar o evento.'));
    } finally {
      setBusy(false);
    }
  }

  async function deleteMatchEvent(matchId: string, eventId: string) {
    setBusy(true);
    setError(null);
    try {
      await removeMatchEvent(matchId, eventId);
      const [nextMatches, nextEvents] = await Promise.all([
        listTournamentMatches(selectedTournamentId),
        listTournamentMatchEvents(selectedTournamentId),
      ]);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, matches: nextMatches, events: nextEvents }
          : current
      );
    } catch (eventError) {
      setError(getErrorMessage(eventError, 'Não foi possível corrigir o evento.'));
    } finally {
      setBusy(false);
    }
  }

  async function syncTournamentRoster() {
    setBusy(true);
    setError(null);
    try {
      const insertedCount = await syncActiveTournamentPlayers(selectedTournamentId);
      const nextPlayers = await listTournamentPlayers(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, players: nextPlayers }
          : current
      );
      setError(
        insertedCount > 0
          ? null
          : 'Elenco atualizado: os jogadores já estavam vinculados a este campeonato.'
      );
    } catch (syncError) {
      setError(
        getErrorMessage(
          syncError,
          'Não foi possível sincronizar o elenco. O banco pode precisar do SQL de atualização manual.'
        )
      );
    } finally {
      setBusy(false);
    }
  }

  const loading =
    tournamentsLoading ||
    clubsLoading ||
    registeredPlayersLoading ||
    Boolean(selectedTournamentId && !currentCompetition);
  const pageError = tournamentsError ?? clubsError ?? registeredPlayersError ?? error;

  return (
    <>
      <View style={styles.libraryLinks}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/clubs')}
          style={[
            styles.libraryLink,
            { backgroundColor: theme.accentSoft, borderColor: theme.border },
          ]}>
          <Text style={[styles.libraryLinkText, { color: theme.accent }]}>
            Gerenciar cadastros
          </Text>
        </Pressable>
      </View>
      {pageError && <StatusMessage error>{pageError}</StatusMessage>}
      {loading ? (
        <ActivityIndicator color={theme.accent} style={styles.loader} />
      ) : tournaments.length === 0 ? (
        <SectionCard title="Comece criando um campeonato">
          <StatusMessage>Depois, você volta aqui para incluir os clubes e montar os jogos.</StatusMessage>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/')}
            style={[
              styles.libraryLink,
              { backgroundColor: theme.accentSoft, borderColor: theme.border },
            ]}>
            <Text style={[styles.libraryLinkText, { color: theme.accent }]}>Ir para início</Text>
          </Pressable>
        </SectionCard>
      ) : (
        <>
          <SectionCard title="Selecionar torneio">
            <View style={styles.chipList}>
              {tournaments.map((tournament) => {
                const selected = tournament.id === selectedTournamentId;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    key={tournament.id}
                    onPress={() => setRequestedTournamentId(tournament.id)}
                    style={[formStyles.chip, selected && formStyles.selectedChip]}>
                    <Text
                      style={[
                        formStyles.chipText,
                        selected && formStyles.selectedChipText,
                      ]}>
                      {tournament.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </SectionCard>

          {selectedTournament && (
            <SectionCard
              title={`Participantes · ${participants.length}`}
              subtitle="Adicione clubes da sua biblioteca. Os nomes e escudos são preservados como retrato histórico do torneio.">
              {selectedTournament.format === 'groups_knockout' && matches.length === 0 && (
                <View style={styles.groupSetup}>
                  <Text style={styles.sectionLabel}>
                    DISTRIBUIÇÃO EM {expectedGroupCount} CHAVES
                  </Text>
                  <StatusMessage>
                    Distribua automaticamente os clubes e, se quiser, altere a chave de cada um antes de gerar a tabela.
                  </StatusMessage>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy || participants.length < expectedGroupCount * 2}
                    onPress={() => void distributeGroups()}
                    style={[
                      styles.secondaryAction,
                      (busy || participants.length < expectedGroupCount * 2) &&
                        styles.disabledButton,
                    ]}>
                    <Text style={styles.secondaryActionText}>Distribuir clubes</Text>
                  </Pressable>
                </View>
              )}
              {participants.length === 0 ? (
                <View>
                  <StatusMessage>Adicione clubes para montar as partidas deste campeonato.</StatusMessage>
                  {clubs.length === 0 && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push('/clubs')}
                      style={[
                        styles.libraryLink,
                        { backgroundColor: theme.accentSoft, borderColor: theme.border },
                      ]}>
                      <Text style={[styles.libraryLinkText, { color: theme.accent }]}>
                        Abrir cadastros
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : (
                participants.map((team) => (
                  <View key={team.id} style={formStyles.row}>
                    <ClubCrest
                      name={team.club_name_snapshot}
                      path={team.crest_path_snapshot}
                      size={44}
                    />
                    <View style={formStyles.rowInfo}>
                      <Text style={formStyles.rowTitle}>{team.club_name_snapshot}</Text>
                      {selectedTournament.format === 'groups_knockout' && (
                        <Text style={formStyles.rowMeta}>
                          {team.group_name ?? 'Chave não definida'}
                        </Text>
                      )}
                    </View>
                    {selectedTournament.format === 'groups_knockout' &&
                      matches.length === 0 &&
                      groupNames.length > 0 && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => {
                            const currentIndex = groupNames.indexOf(team.group_name ?? '');
                            const nextIndex =
                              currentIndex < 0 ? 0 : (currentIndex + 1) % groupNames.length;
                            void saveGroupAssignment(team.id, groupNames[nextIndex]);
                          }}
                          style={formStyles.subtleButton}>
                          <Text style={formStyles.subtleText}>
                            {team.group_name ? 'Trocar chave' : 'Definir chave'}
                          </Text>
                        </Pressable>
                      )}
                    {matches.length === 0 && (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void removeParticipant(team.id)}
                        style={formStyles.dangerButton}>
                        <Text style={formStyles.dangerText}>Remover</Text>
                      </Pressable>
                    )}
                  </View>
                ))
              )}
              {matches.length === 0 &&
                availableClubs.map((club) => (
                  <View key={club.id} style={formStyles.row}>
                    <ClubCrest name={club.name} path={club.crest_path} size={44} />
                    <View style={formStyles.rowInfo}>
                      <Text style={formStyles.rowTitle}>{club.name}</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => void addParticipant(club.id)}
                      style={formStyles.subtleButton}>
                      <Text style={formStyles.subtleText}>Adicionar</Text>
                    </Pressable>
                  </View>
                ))}
              {clubs.length === 0 && (
                <StatusMessage>Cadastre clubes antes de montar os participantes.</StatusMessage>
              )}
              {matches.length === 0 && (
                <>
                  {selectedTournament.format === 'round_robin' && (
                    <>
                      <Text style={styles.sectionLabel}>FORMATO DA TABELA</Text>
                      <View style={styles.chipList}>
                        <OptionChip
                          selected={!returnLeg}
                          label="Turno único"
                          onPress={() =>
                            setReturnLegSelection({
                              tournamentId: selectedTournamentId,
                              value: false,
                            })
                          }
                        />
                        <OptionChip
                          selected={returnLeg}
                          label="Ida e volta"
                          onPress={() =>
                            setReturnLegSelection({
                              tournamentId: selectedTournamentId,
                              value: true,
                            })
                          }
                        />
                      </View>
                    </>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    disabled={
                      busy ||
                      (selectedTournament.format === 'round_robin' && participants.length < 2) ||
                      (selectedTournament.format === 'knockout' && !knockoutSizeValid) ||
                      (selectedTournament.format === 'groups_knockout' && !groupAssignmentsReady)
                    }
                    onPress={() => void generateFixtures()}
                    style={({ pressed }) => [
                      formStyles.primaryButton,
                      pressed && formStyles.pressed,
                      (busy ||
                        (selectedTournament.format === 'round_robin' && participants.length < 2) ||
                        (selectedTournament.format === 'knockout' && !knockoutSizeValid) ||
                        (selectedTournament.format === 'groups_knockout' && !groupAssignmentsReady)) &&
                        formStyles.disabled,
                    ]}>
                    {busy ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={formStyles.primaryButtonText}>
                        {selectedTournament.format === 'knockout'
                          ? 'Gerar confrontos'
                          : selectedTournament.format === 'groups_knockout'
                            ? 'Gerar fase de grupos'
                            : 'Gerar partidas'}
                      </Text>
                    )}
                  </Pressable>
                  {selectedTournament.format === 'round_robin' && participants.length < 2 && (
                    <StatusMessage>Adicione pelo menos dois clubes para iniciar.</StatusMessage>
                  )}
                  {selectedTournament.format === 'knockout' && !knockoutSizeValid && (
                    <StatusMessage>
                      O mata-mata precisa de 2, 4, 8, 16, 32 ou mais clubes em quantidade de potência de 2.
                    </StatusMessage>
                  )}
                  {selectedTournament.format === 'groups_knockout' && !groupAssignmentsReady && (
                    <StatusMessage>
                      Distribua todos os clubes em {expectedGroupCount} chaves com ao menos dois clubes em cada uma.
                    </StatusMessage>
                  )}
                </>
              )}
            </SectionCard>
          )}

          {selectedTournament && participants.length >= 2 && (
            <ManualMatchForm
              participants={participants}
              matches={matches}
              groupNames={groupNames}
              grouped={selectedTournament.format === 'groups_knockout'}
              disabled={busy || selectedTournament.status === 'completed'}
              onCreate={addManualMatch}
            />
          )}

          {matches.length > 0 && selectedTournament?.format === 'round_robin' && (
            <SectionCard title="Classificação">
              <View style={styles.tableHeader}>
                <Text style={[styles.tableCell, styles.positionCell]}>#</Text>
                <Text style={[styles.tableCell, styles.teamCell]}>Clube</Text>
                <Text style={styles.tableCell}>PJ</Text>
                <Text style={styles.tableCell}>SG</Text>
                <Text style={[styles.tableCell, styles.pointsCell]}>PTS</Text>
              </View>
              {standings.map((row, index) => (
                <View key={row.team_id} style={styles.tableRow}>
                  <Text style={[styles.tableCell, styles.positionCell]}>{index + 1}</Text>
                  <View style={styles.teamCell}>
                    <View style={styles.standingIdentity}>
                      <ClubCrest
                        name={row.team_name}
                        path={participants.find((team) => team.id === row.team_id)?.crest_path_snapshot ?? null}
                        size={28}
                      />
                      <View style={styles.teamDetails}>
                        <Text numberOfLines={1} style={styles.teamName}>{row.team_name}</Text>
                        <Text style={styles.teamRecord}>
                          {row.wins}V · {row.draws}E · {row.losses}D
                        </Text>
                      </View>
                    </View>
                  </View>
                  <Text style={styles.tableCell}>{row.played}</Text>
                  <Text style={styles.tableCell}>{row.goal_difference}</Text>
                  <Text style={[styles.tableCell, styles.pointsCell]}>{row.points}</Text>
                </View>
              ))}
              <Text style={styles.tableLegend}>Desempate: pontos, vitórias, saldo e gols marcados.</Text>
            </SectionCard>
          )}

          {matches.length > 0 && selectedTournament?.format === 'groups_knockout' && (
            <>
              {standingsByGroup.map((group) => (
                <SectionCard key={group.groupName} title={`Classificação · ${group.groupName}`}>
                  <StandingsTable standings={group.standings} teams={participants} />
                </SectionCard>
              ))}
            </>
          )}

          {groupStageReady && selectedTournament?.format === 'groups_knockout' && (
            <SectionCard
              title="Fase de grupos concluída"
              subtitle="Os classificados são definidos pela tabela de cada chave: pontos, vitórias, saldo e gols marcados.">
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void startKnockoutPhase()}
                style={[formStyles.primaryButton, busy && formStyles.disabled]}>
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={formStyles.primaryButtonText}>Gerar fase eliminatória</Text>
                )}
              </Pressable>
            </SectionCard>
          )}

          {canAdvanceKnockout && (
            <SectionCard
              title="Avançar vencedores"
              subtitle="Confirme os resultados e, em caso de empate, registre a disputa de pênaltis antes de continuar.">
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void advanceRound()}
                style={[formStyles.primaryButton, busy && formStyles.disabled]}>
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={formStyles.primaryButtonText}>Gerar próxima fase</Text>
                )}
              </Pressable>
            </SectionCard>
          )}

          {matchesByRound.map(({ round, groupName, matches: roundMatches }) => (
            <SectionCard
              key={`${round}:${groupName ?? ''}`}
              title={
                groupName
                  ? `${groupName} · Rodada ${round}`
                  : selectedTournament?.format === 'round_robin'
                    ? `Rodada ${round}`
                    : `Fase eliminatória · Rodada ${round}`
              }>
              {roundMatches.map((match, index) => (
                <View key={match.id} style={styles.matchFixtureItem}>
                  <View style={styles.matchFixtureHeader}>
                    <Text style={styles.matchFixtureNumber}>JOGO {index + 1}</Text>
                    <Text style={styles.matchFixtureStatus}>
                      {match.status === 'live'
                        ? 'AO VIVO'
                        : match.status === 'finished'
                          ? 'ENCERRADO'
                          : 'AGENDADO'}
                    </Text>
                  </View>
                  <MatchResultRow
                    match={match}
                    teams={participants}
                    players={players}
                    registeredPlayers={registeredPlayers}
                    events={events.filter((event) => event.match_id === match.id)}
                    onManagePlayers={() => router.push('/clubs')}
                    onSyncRoster={() => void syncTournamentRoster()}
                    disabled={busy}
                    readOnly={selectedTournament?.status === 'completed'}
                    eventsDisabled={selectedTournament?.status !== 'active'}
                    rosterSyncDisabled={selectedTournament?.status !== 'active'}
                    knockoutMatch={
                      selectedTournament?.format !== 'round_robin' &&
                      match.group_name === null
                    }
                    onSchedule={(startsAt) => void saveSchedule(match.id, startsAt)}
                    onEvent={(teamId, playerId, eventType, minute) =>
                      void addMatchEvent(match.id, teamId, playerId, eventType, minute)
                    }
                    onRemoveEvent={(eventId) => void deleteMatchEvent(match.id, eventId)}
                    onScoreChange={(homeScore, awayScore, homePenaltyScore, awayPenaltyScore) =>
                      saveLiveScore(
                        match.id,
                        homeScore,
                        awayScore,
                        homePenaltyScore,
                        awayPenaltyScore,
                        match.status
                      )
                    }
                    onSave={(homeScore, awayScore, homePenaltyScore, awayPenaltyScore) =>
                      void saveScore(
                        match.id,
                        homeScore,
                        awayScore,
                        homePenaltyScore,
                        awayPenaltyScore
                      )
                    }
                  />
                </View>
              ))}
            </SectionCard>
          ))}
        </>
      )}
    </>
  );
}

function OptionChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const formStyles = useFormStyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[formStyles.chip, selected && formStyles.selectedChip]}>
      <Text style={[formStyles.chipText, selected && formStyles.selectedChipText]}>{label}</Text>
    </Pressable>
  );
}

function StandingsTable({
  standings,
  teams,
}: {
  standings: ReturnType<typeof calculateStandings>;
  teams: TournamentClub[];
}) {
  return (
    <>
      <View style={styles.tableHeader}>
        <Text style={[styles.tableCell, styles.positionCell]}>#</Text>
        <Text style={[styles.tableCell, styles.teamCell]}>Clube</Text>
        <Text style={styles.tableCell}>PJ</Text>
        <Text style={styles.tableCell}>SG</Text>
        <Text style={[styles.tableCell, styles.pointsCell]}>PTS</Text>
      </View>
      {standings.map((row, index) => (
        <View key={row.team_id} style={styles.tableRow}>
          <Text style={[styles.tableCell, styles.positionCell]}>{index + 1}</Text>
          <View style={styles.teamCell}>
            <View style={styles.standingIdentity}>
              <ClubCrest
                name={row.team_name}
                path={teams.find((team) => team.id === row.team_id)?.crest_path_snapshot ?? null}
                size={28}
              />
              <View style={styles.teamDetails}>
                <Text numberOfLines={1} style={styles.teamName}>{row.team_name}</Text>
                <Text style={styles.teamRecord}>
                  {row.wins}V · {row.draws}E · {row.losses}D
                </Text>
              </View>
            </View>
          </View>
          <Text style={styles.tableCell}>{row.played}</Text>
          <Text style={styles.tableCell}>{row.goal_difference}</Text>
          <Text style={[styles.tableCell, styles.pointsCell]}>{row.points}</Text>
        </View>
      ))}
      <Text style={styles.tableLegend}>Desempate: pontos, vitórias, saldo e gols marcados.</Text>
    </>
  );
}

function MatchResultRow({
  match,
  teams,
  players,
  registeredPlayers,
  events,
  onManagePlayers,
  onSyncRoster,
  disabled,
  readOnly,
  eventsDisabled,
  rosterSyncDisabled,
  knockoutMatch,
  onSchedule,
  onEvent,
  onScoreChange,
  onRemoveEvent,
  onSave,
}: {
  match: Match;
  teams: TournamentClub[];
  players: TournamentPlayer[];
  registeredPlayers: ReturnType<typeof usePlayers>['players'];
  events: MatchEvent[];
  onManagePlayers: () => void;
  onSyncRoster: () => void;
  disabled: boolean;
  readOnly: boolean;
  eventsDisabled: boolean;
  rosterSyncDisabled: boolean;
  knockoutMatch: boolean;
  onSchedule: (startsAt: string | null) => void;
  onEvent: (
    teamId: string,
    playerId: string,
    eventType: MatchEventType,
    minute: number
  ) => void;
  onScoreChange: (
    homeScore: number,
    awayScore: number,
    homePenaltyScore: number | null,
    awayPenaltyScore: number | null
  ) => Promise<boolean>;
  onRemoveEvent: (eventId: string) => void;
  onSave: (
    homeScore: number,
    awayScore: number,
    homePenaltyScore: number | null,
    awayPenaltyScore: number | null
  ) => void;
}) {
  const homeTeam = teams.find((team) => team.id === match.home_team_id);
  const awayTeam = teams.find((team) => team.id === match.away_team_id);
  const [homeScore, setHomeScore] = useState(match.home_score ?? 0);
  const [awayScore, setAwayScore] = useState(match.away_score ?? 0);
  const [homePenaltyScore, setHomePenaltyScore] = useState<number | null>(
    match.home_penalty_score
  );
  const [awayPenaltyScore, setAwayPenaltyScore] = useState<number | null>(
    match.away_penalty_score
  );
  const [scheduleValue, setScheduleValue] = useState<string | null>(match.starts_at);
  const [editing, setEditing] = useState(false);
  const [eventsExpanded, setEventsExpanded] = useState(match.status === 'live');
  const [savingScore, setSavingScore] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);

  async function changeScore(side: 'home' | 'away', change: number) {
    if (savingScore || disabled || readOnly) {
      return;
    }

    const nextHome = side === 'home' ? Math.max(0, homeScore + change) : homeScore;
    const nextAway = side === 'away' ? Math.max(0, awayScore + change) : awayScore;
    if (nextHome === homeScore && nextAway === awayScore) {
      return;
    }

    const nextHomePenalties = nextHome === nextAway ? homePenaltyScore : null;
    const nextAwayPenalties = nextHome === nextAway ? awayPenaltyScore : null;
    setHomeScore(nextHome);
    setAwayScore(nextAway);
    setHomePenaltyScore(nextHomePenalties);
    setAwayPenaltyScore(nextAwayPenalties);
    setSavingScore(true);
    setScoreError(null);
    const saved = await onScoreChange(
      nextHome,
      nextAway,
      nextHomePenalties,
      nextAwayPenalties
    );
    if (!saved) {
      setHomeScore(match.home_score ?? 0);
      setAwayScore(match.away_score ?? 0);
      setHomePenaltyScore(match.home_penalty_score);
      setAwayPenaltyScore(match.away_penalty_score);
      setScoreError('Não foi possível salvar. Tente novamente.');
    }
    setSavingScore(false);
  }

  async function changePenalty(side: 'home' | 'away', change: number) {
    if (savingScore || disabled || readOnly) {
      return;
    }
    const nextHome = Math.max(
      0,
      (homePenaltyScore ?? 0) + (side === 'home' ? change : 0)
    );
    const nextAway = Math.max(
      0,
      (awayPenaltyScore ?? 0) + (side === 'away' ? change : 0)
    );
    if (
      nextHome === (homePenaltyScore ?? 0) &&
      nextAway === (awayPenaltyScore ?? 0)
    ) {
      return;
    }

    setHomePenaltyScore(nextHome);
    setAwayPenaltyScore(nextAway);
    setSavingScore(true);
    setScoreError(null);
    const saved = await onScoreChange(homeScore, awayScore, nextHome, nextAway);
    if (!saved) {
      setHomePenaltyScore(match.home_penalty_score);
      setAwayPenaltyScore(match.away_penalty_score);
      setScoreError('Não foi possível salvar os pênaltis. Tente novamente.');
    }
    setSavingScore(false);
  }

  function finishMatch() {
    if (
      knockoutMatch &&
      homeScore === awayScore &&
      (homePenaltyScore === null ||
        awayPenaltyScore === null ||
        homePenaltyScore === awayPenaltyScore)
    ) {
      setScoreError('No mata-mata empatado, informe os pênaltis e um vencedor.');
      return;
    }
    setScoreError(null);
    onSave(
      homeScore,
      awayScore,
      homeScore === awayScore ? homePenaltyScore : null,
      homeScore === awayScore ? awayPenaltyScore : null
    );
  }

  return (
    <View>
      <View style={styles.matchSummary}>
        <TeamScoreColumn
          team={homeTeam}
          score={match.home_score}
          editable={editing && !readOnly}
          disabled={disabled || savingScore}
          side="home"
          onChange={changeScore}
        />
        <Text style={styles.scoreSeparator}>×</Text>
        <TeamScoreColumn
          team={awayTeam}
          score={match.away_score}
          editable={editing && !readOnly}
          disabled={disabled || savingScore}
          side="away"
          onChange={changeScore}
        />
        {!readOnly && (
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => setEditing((current) => !current)}
            style={[styles.editMatchButton, disabled && styles.disabledButton]}>
            <Text style={styles.editMatchText}>
              {editing
                ? 'Concluir edição'
                : match.status === 'finished'
                  ? 'Editar resultado'
                  : 'Editar partida'}
            </Text>
          </Pressable>
        )}
        {match.starts_at && (
          <Text style={styles.matchTimeLabel}>
            {formatDateFieldValue(match.starts_at, 'datetime')}
          </Text>
        )}
      </View>
      {editing && (
        <View style={styles.matchEditPanel}>
          {knockoutMatch && homeScore === awayScore && (
            <View style={styles.penaltyRow}>
              <Text style={styles.penaltyLabel}>PÊNALTIS</Text>
              <ScoreStepper
                label={`Pênaltis de ${homeTeam?.club_name_snapshot ?? 'mandante'}`}
                value={homePenaltyScore ?? 0}
                disabled={disabled || savingScore || readOnly}
                onChange={(change) => void changePenalty('home', change)}
              />
              <Text style={styles.scoreSeparator}>×</Text>
              <ScoreStepper
                label={`Pênaltis de ${awayTeam?.club_name_snapshot ?? 'visitante'}`}
                value={awayPenaltyScore ?? 0}
                disabled={disabled || savingScore || readOnly}
                onChange={(change) => void changePenalty('away', change)}
              />
            </View>
          )}
          {match.status !== 'finished' && (
            <View style={styles.scheduleRow}>
              <DateTimeField
                label="Data e hora do jogo"
                mode="datetime"
                value={scheduleValue}
                onChange={setScheduleValue}
                clearable
                disabled={disabled}
              />
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                onPress={() => onSchedule(scheduleValue)}
                style={[styles.saveScoreButton, disabled && styles.disabledButton]}>
                <Text style={styles.saveScoreText}>Salvar horário</Text>
              </Pressable>
            </View>
          )}
          {match.status !== 'finished' && (
            <Pressable
              accessibilityRole="button"
              disabled={disabled || savingScore}
              onPress={finishMatch}
              style={[
                styles.finishMatchButton,
                (disabled || savingScore) && styles.disabledButton,
              ]}>
              <Text style={styles.finishMatchText}>Encerrar partida</Text>
            </Pressable>
          )}
        </View>
      )}
      {savingScore && <Text style={styles.saveStatus}>Salvando placar…</Text>}
      {scoreError && <Text style={styles.validationError}>{scoreError}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: eventsExpanded }}
        onPress={() => setEventsExpanded((expanded) => !expanded)}
        style={styles.eventsToggle}>
        <Text style={styles.eventsToggleText}>
          {eventsExpanded
            ? 'Ocultar jogadores e estatísticas'
            : `⚽ Jogadores e estatísticas${match.status === 'live' ? ' · AO VIVO' : ''}${events.length ? ` · ${events.length}` : ''}`}
        </Text>
      </Pressable>
      {eventsExpanded && (
        <MatchEventPanel
          match={match}
          teams={teams}
          players={players}
          registeredPlayers={registeredPlayers}
          events={events}
          onManagePlayers={onManagePlayers}
          onSyncRoster={onSyncRoster}
          rosterSyncDisabled={disabled || rosterSyncDisabled}
          disabled={disabled || readOnly || eventsDisabled || match.status === 'finished'}
          onEvent={onEvent}
          onRemoveEvent={onRemoveEvent}
        />
      )}
    </View>
  );
}

function TeamScoreColumn({
  team,
  score,
  editable,
  disabled,
  side,
  onChange,
}: {
  team: TournamentClub | undefined;
  score: number | null;
  editable: boolean;
  disabled: boolean;
  side: 'home' | 'away';
  onChange: (side: 'home' | 'away', change: number) => void;
}) {
  return (
    <View style={styles.scoreColumn}>
      {team && (
        <>
          <ClubCrest
            name={team.club_name_snapshot}
            path={team.crest_path_snapshot}
            size={32}
          />
          <Text numberOfLines={1} style={styles.scoreTeamName}>
            {team.club_name_snapshot}
          </Text>
        </>
      )}
      {editable ? (
        <ScoreStepper
          label={`Gols de ${team?.club_name_snapshot ?? (side === 'home' ? 'mandante' : 'visitante')}`}
          value={score ?? 0}
          disabled={disabled}
          onChange={(change) => onChange(side, change)}
        />
      ) : (
        <Text style={styles.summaryScore}>{score ?? '–'}</Text>
      )}
    </View>
  );
}

function ScoreStepper({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onChange: (change: number) => void;
}) {
  return (
    <View style={styles.scoreStepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Aumentar ${label.toLocaleLowerCase('pt-BR')}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => onChange(1)}
        style={[styles.scoreArrowButton, disabled && styles.disabledButton]}>
        <Text style={styles.scoreArrowText}>▲</Text>
      </Pressable>
      <Text accessibilityLabel={`${value} ${label}`} style={styles.stepperValue}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Diminuir ${label.toLocaleLowerCase('pt-BR')}`}
        accessibilityState={{ disabled: disabled || value === 0 }}
        disabled={disabled || value === 0}
        onPress={() => onChange(-1)}
        style={[styles.scoreArrowButton, (disabled || value === 0) && styles.disabledButton]}>
        <Text style={styles.scoreArrowText}>▼</Text>
      </Pressable>
    </View>
  );
}

function MatchEventPanel({
  match,
  teams,
  players,
  registeredPlayers,
  events,
  onManagePlayers,
  onSyncRoster,
  disabled,
  rosterSyncDisabled,
  onEvent,
  onRemoveEvent,
}: {
  match: Match;
  teams: TournamentClub[];
  players: TournamentPlayer[];
  registeredPlayers: ReturnType<typeof usePlayers>['players'];
  events: MatchEvent[];
  onManagePlayers: () => void;
  onSyncRoster: () => void;
  disabled: boolean;
  rosterSyncDisabled: boolean;
  onEvent: (
    teamId: string,
    playerId: string,
    eventType: MatchEventType,
    minute: number
  ) => void;
  onRemoveEvent: (eventId: string) => void;
}) {
  const [minuteText, setMinuteText] = useState('0');
  const [minuteError, setMinuteError] = useState<string | null>(null);
  const homeTeam = teams.find((team) => team.id === match.home_team_id);
  const awayTeam = teams.find((team) => team.id === match.away_team_id);
  const [selectedTeamId, setSelectedTeamId] = useState(homeTeam?.id ?? awayTeam?.id ?? '');
  const selectedTeam = [homeTeam, awayTeam].find((team) => team?.id === selectedTeamId);

  function record(teamId: string, playerId: string, eventType: MatchEventType) {
    const minute = Number(minuteText);
    if (!/^\d{1,3}$/.test(minuteText) || !Number.isInteger(minute) || minute < 0 || minute > 150) {
      setMinuteError('O minuto deve ser um número entre 0 e 150.');
      return;
    }
    setMinuteError(null);
    onEvent(teamId, playerId, eventType, minute);
  }

  return (
    <View style={styles.eventPanel}>
      {match.status === 'finished' && (
        <Text style={styles.eventFinishedNote}>
          Partida encerrada: os eventos ficam somente para consulta. O banco bloqueia novos
          registros após o encerramento.
        </Text>
      )}
      <View style={styles.minuteRow}>
        <Text style={styles.minuteLabel}>MINUTO</Text>
        <TextInput
          accessibilityLabel="Minuto do evento"
          editable={!disabled}
          keyboardType="number-pad"
          maxLength={3}
          onChangeText={setMinuteText}
          style={styles.minuteInput}
          value={minuteText}
        />
        <Text style={styles.minuteHint}>Use + ou - ao lado de cada estatística.</Text>
      </View>
      {minuteError && <Text style={styles.validationError}>{minuteError}</Text>}
      <View style={styles.eventTeamChoices}>
        {[homeTeam, awayTeam].map((team) =>
          team ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedTeamId === team.id }}
              key={team.id}
              onPress={() => setSelectedTeamId(team.id)}
              style={[
                styles.eventTeamChoice,
                selectedTeamId === team.id && styles.selectedEventTeamChoice,
              ]}>
              <Text
                numberOfLines={1}
                style={[
                  styles.eventTeamChoiceText,
                  selectedTeamId === team.id && styles.selectedEventTeamChoiceText,
                ]}>
                {team.club_name_snapshot}
              </Text>
            </Pressable>
          ) : null
        )}
      </View>
      {selectedTeam && (
        <View style={styles.eventTeam}>
          <Text style={styles.eventTeamName}>{selectedTeam.club_name_snapshot}</Text>
          {players.filter((player) => player.team_id === selectedTeam.id).length === 0 ? (
            <View style={styles.eventEmptyBlock}>
              {registeredPlayers.filter((player) => player.club_id === selectedTeam.club_id).length >
              0 ? (
                <>
                  <Text style={styles.eventEmpty}>
                    {registeredPlayers.filter((player) => player.club_id === selectedTeam.club_id).length}{' '}
                    atleta(s) cadastrado(s) no clube não foram incluídos no elenco histórico deste campeonato.
                  </Text>
                  {registeredPlayers
                    .filter((player) => player.club_id === selectedTeam.club_id)
                    .map((player) => (
                      <Text key={player.id} style={styles.eventPlayerName}>
                        {player.name}
                      </Text>
                    ))}
                  <Pressable
                    accessibilityRole="button"
                    disabled={rosterSyncDisabled}
                    onPress={onSyncRoster}
                    style={[
                      styles.syncRosterButton,
                      rosterSyncDisabled && styles.disabledButton,
                    ]}>
                    <Text style={styles.eventManageLink}>Atualizar elenco do campeonato</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.eventEmpty}>
                  Nenhum atleta cadastrado para este clube. Cadastre jogadores em Cadastros.
                </Text>
              )}
              <Pressable accessibilityRole="button" onPress={onManagePlayers}>
                <Text style={styles.eventManageLink}>Abrir cadastros</Text>
              </Pressable>
            </View>
          ) : (
            players
              .filter((player) => player.team_id === selectedTeam.id)
              .map((player) => {
                const playerEvents = events.filter(
                  (event) =>
                    event.team_id === selectedTeam.id &&
                    event.tournament_player_id === player.id
                );
                const eventsOfType = (type: MatchEventType) =>
                  playerEvents
                    .filter((event) => event.event_type === type)
                    .sort((a, b) => a.created_at.localeCompare(b.created_at));
                const countOf = (type: MatchEventType) => eventsOfType(type).length;
                const removeLast = (type: MatchEventType) => {
                  const matchingEvents = eventsOfType(type);
                  const lastEvent = matchingEvents[matchingEvents.length - 1];
                  if (lastEvent) {
                    onRemoveEvent(lastEvent.id);
                  }
                };

                return (
                  <View key={player.id} style={styles.eventPlayerRow}>
                    <View style={styles.eventPlayerInfo}>
                      <Text numberOfLines={1} style={styles.eventPlayerName}>
                        {player.player_name_snapshot}
                      </Text>
                      {player.position_snapshot ? (
                        <Text style={styles.eventPlayerPosition}>{player.position_snapshot}</Text>
                      ) : null}
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.eventActionsScroll}
                      contentContainerStyle={styles.eventActions}>
                      <EventCounter
                        label="Gols"
                        value={countOf('goal')}
                        icon="⚽"
                        color="#21834D"
                        disabled={disabled}
                        onDecrement={() => removeLast('goal')}
                        onIncrement={() => record(selectedTeam.id, player.id, 'goal')}
                      />
                      <EventCounter
                        label="Assistências"
                        value={countOf('assist')}
                        icon="↗"
                        color="#4383B5"
                        disabled={disabled}
                        onDecrement={() => removeLast('assist')}
                        onIncrement={() => record(selectedTeam.id, player.id, 'assist')}
                      />
                      <EventCounter
                        label="Amarelo"
                        value={countOf('yellow_card')}
                        max={2}
                        color="#D19B14"
                        cardColor="#E1B622"
                        disabled={disabled}
                        onDecrement={() => removeLast('yellow_card')}
                        onIncrement={() => record(selectedTeam.id, player.id, 'yellow_card')}
                      />
                      <EventCounter
                        label="Vermelho"
                        value={countOf('red_card')}
                        max={1}
                        color="#CF4545"
                        cardColor="#CF4545"
                        disabled={disabled}
                        onDecrement={() => removeLast('red_card')}
                        onIncrement={() => record(selectedTeam.id, player.id, 'red_card')}
                      />
                      <EventCounter
                        label="Substituições"
                        value={countOf('substitution')}
                        icon="↔"
                        color="#687784"
                        disabled={disabled}
                        onDecrement={() => removeLast('substitution')}
                        onIncrement={() => record(selectedTeam.id, player.id, 'substitution')}
                      />
                    </ScrollView>
                  </View>
                );
              })
          )}
        </View>
      )}
      <View style={styles.eventHistory}>
        <Text style={styles.eventTeamName}>Histórico da partida</Text>
        {events.length === 0 ? (
          <Text style={styles.eventEmpty}>Ainda não há estatísticas nesta partida.</Text>
        ) : (
          events.map((event) => (
            <Text key={event.id} style={styles.eventHistoryEntry}>
              {event.minute}&apos; · {event.scorer_name_snapshot ?? 'Jogador'} ·{' '}
              {eventLabel(event.event_type)}
            </Text>
          ))
        )}
      </View>
    </View>
  );
}

function EventCounter({
  label,
  value,
  max,
  disabled,
  color,
  icon,
  cardColor,
  onDecrement,
  onIncrement,
}: {
  label: string;
  value: number;
  max?: number;
  disabled: boolean;
  color: string;
  icon?: string;
  cardColor?: string;
  onDecrement: () => void;
  onIncrement: () => void;
}) {
  const canIncrement = !disabled && (max === undefined || value < max);

  return (
    <View style={styles.eventCounter}>
      <View style={styles.eventCounterValueRow}>
        {cardColor ? (
          <View style={[styles.eventCardIndicator, { backgroundColor: cardColor }]} />
        ) : (
          <Text style={[styles.eventCounterIcon, { color }]}>{icon}</Text>
        )}
        <Text
          accessibilityLabel={`${value} ${label.toLocaleLowerCase('pt-BR')}`}
          style={styles.counterValue}>
          {value}
        </Text>
      </View>
      <View style={styles.eventCounterActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Diminuir ${label.toLocaleLowerCase('pt-BR')}`}
          accessibilityState={{ disabled: disabled || value === 0 }}
          disabled={disabled || value === 0}
          onPress={onDecrement}
          style={[styles.counterAction, (disabled || value === 0) && styles.disabledButton]}>
          <Text style={[styles.counterActionText, { color }]}>−</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Aumentar ${label.toLocaleLowerCase('pt-BR')}${max ? `, máximo ${max}` : ''}`}
          accessibilityState={{ disabled: !canIncrement }}
          disabled={!canIncrement}
          onPress={onIncrement}
          style={[styles.counterAction, !canIncrement && styles.disabledButton]}>
          <Text style={[styles.counterActionText, { color }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function eventLabel(eventType: MatchEventType): string {
  switch (eventType) {
    case 'goal':
      return 'Gol';
    case 'own_goal':
      return 'Gol contra';
    case 'assist':
      return 'Assistência';
    case 'substitution':
      return 'Substituição';
    case 'yellow_card':
      return 'Cartão amarelo';
    case 'red_card':
      return 'Cartão vermelho';
  }
}

function makeGroupNames(count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    index < 26 ? `Chave ${String.fromCharCode(65 + index)}` : `Chave ${index + 1}`
  );
}

const styles = StyleSheet.create({
  libraryLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  libraryLink: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  libraryLinkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loader: {
    marginTop: 28,
  },
  chipList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  sectionLabel: {
    color: '#66736A',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 18,
  },
  groupSetup: {
    marginBottom: 8,
  },
  secondaryAction: {
    alignSelf: 'flex-start',
    backgroundColor: '#E8F3EB',
    borderRadius: 9,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  secondaryActionText: {
    color: '#21834D',
    fontSize: 12,
    fontWeight: '700',
  },
  tableHeader: {
    alignItems: 'center',
    borderBottomColor: '#CDD8D0',
    borderBottomWidth: 1,
    flexDirection: 'row',
    marginTop: 16,
    paddingBottom: 10,
  },
  tableRow: {
    alignItems: 'center',
    borderBottomColor: '#DDE5DE',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 55,
  },
  tableCell: {
    color: '#66736A',
    fontSize: 12,
    textAlign: 'center',
    width: 38,
  },
  positionCell: {
    color: '#21834D',
    width: 28,
  },
  teamCell: {
    flex: 1,
    minWidth: 0,
  },
  standingIdentity: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  teamDetails: {
    flex: 1,
    minWidth: 0,
  },
  teamName: {
    color: '#17221A',
    fontSize: 13,
    fontWeight: '700',
  },
  teamRecord: {
    color: '#7B877F',
    fontSize: 10,
    marginTop: 3,
  },
  pointsCell: {
    color: '#21834D',
    fontWeight: '800',
  },
  tableLegend: {
    color: '#7B877F',
    fontSize: 11,
    marginTop: 12,
  },
  matchFixtureItem: {
    backgroundColor: '#F8FAF8',
    borderColor: '#DDE5DE',
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingBottom: 10,
  },
  matchFixtureHeader: {
    alignItems: 'center',
    borderBottomColor: '#E4EAE5',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
    paddingBottom: 7,
    paddingTop: 9,
  },
  matchFixtureNumber: {
    color: '#66736A',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  matchFixtureStatus: {
    color: '#7B877F',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  matchRow: {
    alignItems: 'center',
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 13,
    paddingTop: 13,
  },
  matchSummary: {
    alignItems: 'center',
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 13,
    paddingTop: 13,
  },
  matchEditPanel: {
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    marginTop: 10,
    paddingTop: 10,
  },
  finishMatchButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#21834D',
    borderRadius: 9,
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 40,
    paddingHorizontal: 14,
  },
  finishMatchText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  saveStatus: {
    color: '#66736A',
    fontSize: 10,
    marginTop: 5,
  },
  scoreColumn: {
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  scoreTeamName: {
    color: '#17221A',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
    maxWidth: '100%',
    textAlign: 'center',
  },
  scoreStepper: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 5,
  },
  scoreArrowButton: {
    alignItems: 'center',
    backgroundColor: '#E8F3EB',
    borderRadius: 7,
    height: 34,
    justifyContent: 'center',
    width: 36,
  },
  scoreArrowText: {
    color: '#21834D',
    fontSize: 12,
    fontWeight: '900',
  },
  stepperValue: {
    color: '#17221A',
    fontSize: 24,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    minWidth: 30,
    textAlign: 'center',
  },
  summaryScore: {
    color: '#17221A',
    fontSize: 18,
    fontWeight: '800',
    minWidth: 22,
    textAlign: 'center',
  },
  matchTimeLabel: {
    color: '#66736A',
    flexBasis: '100%',
    fontSize: 11,
    marginTop: 5,
    textAlign: 'center',
  },
  editMatchButton: {
    alignItems: 'center',
    backgroundColor: '#E8F3EB',
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 34,
    paddingHorizontal: 10,
  },
  editMatchText: {
    color: '#21834D',
    fontSize: 11,
    fontWeight: '700',
  },
  scheduleRow: {
    alignItems: 'stretch',
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    flexDirection: 'column',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
  },
  cancelEditButton: {
    alignSelf: 'flex-start',
    marginTop: 7,
    minHeight: 32,
    justifyContent: 'center',
  },
  cancelEditText: {
    color: '#66736A',
    fontSize: 11,
    fontWeight: '700',
  },
  matchTeam: {
    color: '#17221A',
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    minWidth: 50,
  },
  matchTeamIdentity: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    minWidth: 0,
  },
  matchHome: {
    justifyContent: 'flex-end',
  },
  matchAway: {
    justifyContent: 'flex-start',
  },
  matchHomeText: {
    textAlign: 'right',
  },
  matchAwayText: {
    textAlign: 'left',
  },
  scoreInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CDD8D0',
    borderRadius: 8,
    borderWidth: 1,
    color: '#17221A',
    fontSize: 15,
    height: 38,
    textAlign: 'center',
    width: 40,
  },
  readOnlyScoreInput: {
    backgroundColor: '#EEF3EF',
    borderColor: '#DDE5DE',
    opacity: 0.9,
  },
  scoreSeparator: {
    color: '#7B877F',
    fontSize: 13,
  },
  penaltyRow: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    flexDirection: 'row',
    gap: 7,
    marginTop: 8,
  },
  penaltyLabel: {
    color: '#F2C66D',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  penaltyInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#8C7044',
    borderRadius: 8,
    borderWidth: 1,
    color: '#17221A',
    fontSize: 13,
    height: 36,
    textAlign: 'center',
    width: 48,
  },
  eventsToggle: {
    alignSelf: 'flex-start',
    marginTop: 10,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  eventsToggleText: {
    color: '#21834D',
    fontSize: 12,
    fontWeight: '700',
  },
  eventPanel: {
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    marginTop: 8,
    paddingTop: 12,
  },
  eventFinishedNote: {
    backgroundColor: '#F4F6F4',
    borderRadius: 8,
    color: '#66736A',
    fontSize: 11,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  minuteRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  minuteLabel: {
    color: '#7B877F',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  minuteInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CDD8D0',
    borderRadius: 8,
    borderWidth: 1,
    color: '#17221A',
    minHeight: 36,
    paddingHorizontal: 10,
    textAlign: 'center',
    width: 58,
  },
  minuteHint: {
    color: '#7B877F',
    flex: 1,
    fontSize: 11,
  },
  eventTeam: {
    marginTop: 14,
  },
  syncRosterButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#E8F3EB',
    borderRadius: 8,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  eventTeamChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  eventTeamChoice: {
    borderColor: '#DDE5DE',
    borderRadius: 9,
    borderWidth: 1,
    maxWidth: '100%',
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  selectedEventTeamChoice: {
    backgroundColor: '#E8F3EB',
    borderColor: '#21834D',
  },
  eventTeamChoiceText: {
    color: '#66736A',
    fontSize: 12,
    fontWeight: '700',
  },
  selectedEventTeamChoiceText: {
    color: '#21834D',
  },
  eventTeamName: {
    color: '#66736A',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  eventEmpty: {
    color: '#7B877F',
    fontSize: 12,
  },
  eventEmptyBlock: {
    gap: 8,
    paddingVertical: 8,
  },
  eventManageLink: {
    color: '#21834D',
    fontSize: 12,
    fontWeight: '700',
  },
  eventPlayerRow: {
    alignItems: 'center',
    borderBottomColor: '#DDE5DE',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 2,
    paddingVertical: 3,
  },
  eventPlayerInfo: {
    flexShrink: 0,
    width: 82,
  },
  eventPlayerName: {
    color: '#17221A',
    fontSize: 11,
    fontWeight: '700',
  },
  eventPlayerPosition: {
    color: '#7B877F',
    fontSize: 10,
    marginTop: 2,
  },
  eventActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  eventActionsScroll: {
    flex: 1,
    minWidth: 0,
  },
  eventCounter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 1,
  },
  eventCounterValueRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
    justifyContent: 'center',
  },
  eventCounterIcon: {
    fontSize: 11,
    fontWeight: '800',
  },
  eventCardIndicator: {
    borderRadius: 2,
    height: 12,
    width: 8,
  },
  eventCounterActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 0,
  },
  counterAction: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    width: 30,
  },
  counterActionText: {
    fontSize: 18,
    fontWeight: '800',
  },
  counterValue: {
    color: '#17221A',
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
    minWidth: 8,
    textAlign: 'center',
  },
  eventHistory: {
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 12,
  },
  eventHistoryEntry: {
    color: '#38463D',
    fontSize: 12,
    marginTop: 5,
  },
  saveScoreButton: {
    backgroundColor: '#E8F3EB',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  saveScoreText: {
    color: '#21834D',
    fontSize: 11,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.55,
  },
  validationError: {
    color: '#B83E3E',
    flexBasis: '100%',
    fontSize: 11,
    textAlign: 'right',
  },
});
