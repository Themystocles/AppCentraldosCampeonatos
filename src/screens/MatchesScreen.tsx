import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ProtectedAdminRoute } from '@src/components/auth/ProtectedAdminRoute';
import { SectionCard, StatusMessage, useFormStyles } from '@src/components/layout/AdminPage';
import { useClubs } from '@src/hooks/useClubs';
import { useTournaments } from '@src/hooks/useTournaments';
import {
  createClientEventId,
  listTournamentMatchEvents,
  listTournamentPlayers,
  recordMatchEvent,
} from '@src/repositories/matchEventRepository';
import {
  addTournamentClub,
  advanceKnockoutRound,
  assignTournamentGroup,
  assignTournamentGroups,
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
  const formStyles = useFormStyles();
  const { tournaments, loading: tournamentsLoading, error: tournamentsError } =
    useTournaments(ownerId);
  const { clubs, loading: clubsLoading, error: clubsError } = useClubs(ownerId);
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

  const loading =
    tournamentsLoading ||
    clubsLoading ||
    Boolean(selectedTournamentId && !currentCompetition);
  const pageError = tournamentsError ?? clubsError ?? error;

  return (
    <>
      {pageError && <StatusMessage error>{pageError}</StatusMessage>}
      {loading ? (
        <ActivityIndicator color="#A8D96C" style={styles.loader} />
      ) : tournaments.length === 0 ? (
        <SectionCard title="Crie seu primeiro torneio">
          <StatusMessage>As partidas e a classificação aparecerão aqui após criar um torneio.</StatusMessage>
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
                <StatusMessage>Nenhum clube adicionado ao torneio.</StatusMessage>
              ) : (
                participants.map((team) => (
                  <View key={team.id} style={formStyles.row}>
                    <View style={formStyles.avatar}>
                      <Text style={formStyles.avatarText}>
                        {team.club_name_snapshot.slice(0, 2).toUpperCase()}
                      </Text>
                    </View>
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
                      <ActivityIndicator color="#071A2B" />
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
                    <Text numberOfLines={1} style={styles.teamName}>{row.team_name}</Text>
                    <Text style={styles.teamRecord}>
                      {row.wins}V · {row.draws}E · {row.losses}D
                    </Text>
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
                  <StandingsTable standings={group.standings} />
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
                  <ActivityIndicator color="#071A2B" />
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
                  <ActivityIndicator color="#071A2B" />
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
              {roundMatches.map((match) => (
                <MatchResultRow
                  key={`${match.id}:${match.home_score ?? ''}:${match.away_score ?? ''}:${match.home_penalty_score ?? ''}:${match.away_penalty_score ?? ''}:${match.starts_at ?? ''}`}
                  match={match}
                  teams={participants}
                  players={players}
                  events={events.filter((event) => event.match_id === match.id)}
                  disabled={busy}
                  readOnly={selectedTournament?.status === 'completed'}
                  eventsDisabled={selectedTournament?.status !== 'active'}
                  knockoutMatch={
                    selectedTournament?.format !== 'round_robin' &&
                    match.group_name === null
                  }
                  onSchedule={(startsAt) => void saveSchedule(match.id, startsAt)}
                  onEvent={(teamId, playerId, eventType, minute) =>
                    void addMatchEvent(match.id, teamId, playerId, eventType, minute)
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

function StandingsTable({ standings }: { standings: ReturnType<typeof calculateStandings> }) {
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
            <Text numberOfLines={1} style={styles.teamName}>{row.team_name}</Text>
            <Text style={styles.teamRecord}>
              {row.wins}V · {row.draws}E · {row.losses}D
            </Text>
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
  events,
  disabled,
  readOnly,
  eventsDisabled,
  knockoutMatch,
  onSchedule,
  onEvent,
  onSave,
}: {
  match: Match;
  teams: TournamentClub[];
  players: TournamentPlayer[];
  events: MatchEvent[];
  disabled: boolean;
  readOnly: boolean;
  eventsDisabled: boolean;
  knockoutMatch: boolean;
  onSchedule: (startsAt: string | null) => void;
  onEvent: (
    teamId: string,
    playerId: string,
    eventType: MatchEventType,
    minute: number
  ) => void;
  onSave: (
    homeScore: number,
    awayScore: number,
    homePenaltyScore: number | null,
    awayPenaltyScore: number | null
  ) => void;
}) {
  const homeTeam = teams.find((team) => team.id === match.home_team_id);
  const awayTeam = teams.find((team) => team.id === match.away_team_id);
  const [homeScore, setHomeScore] = useState(
    match.home_score === null ? '' : String(match.home_score)
  );
  const [awayScore, setAwayScore] = useState(
    match.away_score === null ? '' : String(match.away_score)
  );
  const [homePenaltyScore, setHomePenaltyScore] = useState(
    match.home_penalty_score === null ? '' : String(match.home_penalty_score)
  );
  const [awayPenaltyScore, setAwayPenaltyScore] = useState(
    match.away_penalty_score === null ? '' : String(match.away_penalty_score)
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [scheduleValue, setScheduleValue] = useState(
    formatLocalDateTime(match.starts_at)
  );
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [eventsExpanded, setEventsExpanded] = useState(false);

  function submit() {
    const home = Number(homeScore);
    const away = Number(awayScore);
    if (
      homeScore.trim() === '' ||
      awayScore.trim() === '' ||
      !Number.isInteger(home) ||
      !Number.isInteger(away) ||
      home < 0 ||
      away < 0
    ) {
      setValidationError('Informe dois placares inteiros iguais ou maiores que zero.');
      return;
    }
    let homePenalties: number | null = null;
    let awayPenalties: number | null = null;
    if (knockoutMatch && home === away) {
      homePenalties = Number(homePenaltyScore);
      awayPenalties = Number(awayPenaltyScore);
      if (
        homePenaltyScore.trim() === '' ||
        awayPenaltyScore.trim() === '' ||
        !Number.isInteger(homePenalties) ||
        !Number.isInteger(awayPenalties) ||
        homePenalties < 0 ||
        awayPenalties < 0 ||
        homePenalties === awayPenalties
      ) {
        setValidationError('No mata-mata, informe o placar dos pênaltis e um vencedor.');
        return;
      }
    }
    setValidationError(null);
    onSave(home, away, homePenalties, awayPenalties);
  }

  function submitSchedule() {
    if (!scheduleValue.trim()) {
      setScheduleError(null);
      onSchedule(null);
      return;
    }

    const startsAt = parseLocalDateTime(scheduleValue);
    if (!startsAt) {
      setScheduleError('Use uma data válida no formato AAAA-MM-DDTHH:mm.');
      return;
    }
    setScheduleError(null);
    onSchedule(startsAt);
  }

  return (
    <View>
      <View style={styles.matchRow}>
        <Text numberOfLines={1} style={[styles.matchTeam, styles.matchHome]}>
          {homeTeam?.club_name_snapshot ?? 'Clube'}
        </Text>
        <TextInput
          accessibilityLabel={`Gols de ${homeTeam?.club_name_snapshot ?? 'mandante'}`}
          keyboardType="number-pad"
          onChangeText={setHomeScore}
          editable={!disabled && !readOnly}
          style={[styles.scoreInput, readOnly && styles.readOnlyScoreInput]}
          value={homeScore}
        />
        <Text style={styles.scoreSeparator}>×</Text>
        <TextInput
          accessibilityLabel={`Gols de ${awayTeam?.club_name_snapshot ?? 'visitante'}`}
          keyboardType="number-pad"
          onChangeText={setAwayScore}
          editable={!disabled && !readOnly}
          style={[styles.scoreInput, readOnly && styles.readOnlyScoreInput]}
          value={awayScore}
        />
        <Text numberOfLines={1} style={[styles.matchTeam, styles.matchAway]}>
          {awayTeam?.club_name_snapshot ?? 'Clube'}
        </Text>
        {readOnly ? (
          <Text style={styles.finalResultLabel}>Resultado final</Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={submit}
            style={[styles.saveScoreButton, disabled && styles.disabledButton]}>
            <Text style={styles.saveScoreText}>Salvar placar</Text>
          </Pressable>
        )}
        {validationError && <Text style={styles.validationError}>{validationError}</Text>}
      </View>
      {knockoutMatch &&
        homeScore.trim() !== '' &&
        awayScore.trim() !== '' &&
        Number(homeScore) === Number(awayScore) && (
        <View style={styles.penaltyRow}>
          <Text style={styles.penaltyLabel}>PÊNALTIS</Text>
          <TextInput
            accessibilityLabel={`Pênaltis de ${homeTeam?.club_name_snapshot ?? 'mandante'}`}
            editable={!disabled && !readOnly}
            keyboardType="number-pad"
            onChangeText={setHomePenaltyScore}
            placeholder="Casa"
            placeholderTextColor="#8293A0"
            style={styles.penaltyInput}
            value={homePenaltyScore}
          />
          <Text style={styles.scoreSeparator}>×</Text>
          <TextInput
            accessibilityLabel={`Pênaltis de ${awayTeam?.club_name_snapshot ?? 'visitante'}`}
            editable={!disabled && !readOnly}
            keyboardType="number-pad"
            onChangeText={setAwayPenaltyScore}
            placeholder="Fora"
            placeholderTextColor="#8293A0"
            style={styles.penaltyInput}
            value={awayPenaltyScore}
          />
        </View>
      )}
      {!readOnly && match.status !== 'finished' && (
        <View style={styles.scheduleRow}>
          <TextInput
            accessibilityLabel="Data e hora da partida"
            editable={!disabled}
            onChangeText={setScheduleValue}
            placeholder="Data/hora · AAAA-MM-DDTHH:mm"
            placeholderTextColor="#8293A0"
            style={styles.scheduleInput}
            value={scheduleValue}
          />
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={submitSchedule}
            style={[styles.saveScoreButton, disabled && styles.disabledButton]}>
            <Text style={styles.saveScoreText}>Agendar</Text>
          </Pressable>
          {scheduleError && <Text style={styles.validationError}>{scheduleError}</Text>}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: eventsExpanded }}
        onPress={() => setEventsExpanded((expanded) => !expanded)}
        style={styles.eventsToggle}>
        <Text style={styles.eventsToggleText}>
          {eventsExpanded ? 'Ocultar eventos' : `Eventos da partida${events.length ? ` · ${events.length}` : ''}`}
        </Text>
      </Pressable>
      {eventsExpanded && (
        <MatchEventPanel
          match={match}
          teams={teams}
          players={players}
          events={events}
          disabled={disabled || readOnly || eventsDisabled || match.status === 'finished'}
          onEvent={onEvent}
        />
      )}
    </View>
  );
}

function MatchEventPanel({
  match,
  teams,
  players,
  events,
  disabled,
  onEvent,
}: {
  match: Match;
  teams: TournamentClub[];
  players: TournamentPlayer[];
  events: MatchEvent[];
  disabled: boolean;
  onEvent: (
    teamId: string,
    playerId: string,
    eventType: MatchEventType,
    minute: number
  ) => void;
}) {
  const [minuteText, setMinuteText] = useState('0');
  const [minuteError, setMinuteError] = useState<string | null>(null);
  const homeTeam = teams.find((team) => team.id === match.home_team_id);
  const awayTeam = teams.find((team) => team.id === match.away_team_id);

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
        <Text style={styles.minuteHint}>Escolha o jogador e toque no evento.</Text>
      </View>
      {minuteError && <Text style={styles.validationError}>{minuteError}</Text>}
      {[homeTeam, awayTeam].map((team) => {
        if (!team) {
          return null;
        }
        const teamPlayers = players.filter((player) => player.team_id === team.id);
        return (
          <View key={team.id} style={styles.eventTeam}>
            <Text style={styles.eventTeamName}>{team.club_name_snapshot}</Text>
            {teamPlayers.length === 0 ? (
              <Text style={styles.eventEmpty}>Nenhum jogador associado a esta equipe.</Text>
            ) : (
              teamPlayers.map((player) => (
                <View key={player.id} style={styles.eventPlayerRow}>
                  <View style={styles.eventPlayerInfo}>
                    <Text numberOfLines={1} style={styles.eventPlayerName}>
                      {player.player_name_snapshot}
                    </Text>
                    {player.position_snapshot ? (
                      <Text style={styles.eventPlayerPosition}>{player.position_snapshot}</Text>
                    ) : null}
                  </View>
                  <View style={styles.eventActions}>
                    <EventAction
                      label="Gol"
                      disabled={disabled}
                      color="#A8D96C"
                      onPress={() => record(team.id, player.id, 'goal')}
                    />
                    <EventAction
                      label="Amarelo"
                      disabled={disabled}
                      color="#F2C66D"
                      onPress={() => record(team.id, player.id, 'yellow_card')}
                    />
                    <EventAction
                      label="Vermelho"
                      disabled={disabled}
                      color="#FF7777"
                      onPress={() => record(team.id, player.id, 'red_card')}
                    />
                  </View>
                </View>
              ))
            )}
          </View>
        );
      })}
      <View style={styles.eventHistory}>
        <Text style={styles.eventTeamName}>Lances registrados</Text>
        {events.length === 0 ? (
          <Text style={styles.eventEmpty}>Ainda não há gols ou cartões nesta partida.</Text>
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

function EventAction({
  label,
  disabled,
  color,
  onPress,
}: {
  label: string;
  disabled: boolean;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Registrar ${label}`}
      disabled={disabled}
      onPress={onPress}
      style={[styles.eventAction, { borderColor: color }, disabled && styles.disabledButton]}>
      <Text style={[styles.eventActionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

function eventLabel(eventType: MatchEventType): string {
  switch (eventType) {
    case 'goal':
      return 'Gol';
    case 'own_goal':
      return 'Gol contra';
    case 'yellow_card':
      return 'Cartão amarelo';
    case 'red_card':
      return 'Cartão vermelho';
  }
}

function formatLocalDateTime(value: string | null): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function parseLocalDateTime(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const date = new Date(year, month - 1, day, hour, minute);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null;
  }
  return date.toISOString();
}

function makeGroupNames(count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    index < 26 ? `Chave ${String.fromCharCode(65 + index)}` : `Chave ${index + 1}`
  );
}

const styles = StyleSheet.create({
  loader: {
    marginTop: 28,
  },
  chipList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  sectionLabel: {
    color: '#B6C2CC',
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
    backgroundColor: '#1A3A46',
    borderRadius: 9,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  secondaryActionText: {
    color: '#A8D96C',
    fontSize: 12,
    fontWeight: '700',
  },
  tableHeader: {
    alignItems: 'center',
    borderBottomColor: '#365265',
    borderBottomWidth: 1,
    flexDirection: 'row',
    marginTop: 16,
    paddingBottom: 10,
  },
  tableRow: {
    alignItems: 'center',
    borderBottomColor: '#294357',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 55,
  },
  tableCell: {
    color: '#B6C2CC',
    fontSize: 12,
    textAlign: 'center',
    width: 38,
  },
  positionCell: {
    color: '#A8D96C',
    width: 28,
  },
  teamCell: {
    flex: 1,
    minWidth: 0,
  },
  teamName: {
    color: '#F6F8F3',
    fontSize: 13,
    fontWeight: '700',
  },
  teamRecord: {
    color: '#8293A0',
    fontSize: 10,
    marginTop: 3,
  },
  pointsCell: {
    color: '#A8D96C',
    fontWeight: '800',
  },
  tableLegend: {
    color: '#8293A0',
    fontSize: 11,
    marginTop: 12,
  },
  matchRow: {
    alignItems: 'center',
    borderTopColor: '#294357',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 13,
    paddingTop: 13,
  },
  scheduleRow: {
    alignItems: 'center',
    borderTopColor: '#294357',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
  },
  scheduleInput: {
    backgroundColor: '#071A2B',
    borderColor: '#365265',
    borderRadius: 8,
    borderWidth: 1,
    color: '#F6F8F3',
    flex: 1,
    fontSize: 13,
    minHeight: 38,
    minWidth: 190,
    paddingHorizontal: 10,
  },
  matchTeam: {
    color: '#F6F8F3',
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    minWidth: 50,
  },
  matchHome: {
    textAlign: 'right',
  },
  matchAway: {
    textAlign: 'left',
  },
  scoreInput: {
    backgroundColor: '#071A2B',
    borderColor: '#365265',
    borderRadius: 8,
    borderWidth: 1,
    color: '#F6F8F3',
    fontSize: 15,
    height: 38,
    textAlign: 'center',
    width: 40,
  },
  readOnlyScoreInput: {
    backgroundColor: '#10293A',
    borderColor: '#294357',
    opacity: 0.9,
  },
  scoreSeparator: {
    color: '#8293A0',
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
    backgroundColor: '#071A2B',
    borderColor: '#8C7044',
    borderRadius: 8,
    borderWidth: 1,
    color: '#F6F8F3',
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
    color: '#A8D96C',
    fontSize: 12,
    fontWeight: '700',
  },
  eventPanel: {
    borderTopColor: '#294357',
    borderTopWidth: 1,
    marginTop: 8,
    paddingTop: 12,
  },
  minuteRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  minuteLabel: {
    color: '#8293A0',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  minuteInput: {
    backgroundColor: '#071A2B',
    borderColor: '#365265',
    borderRadius: 8,
    borderWidth: 1,
    color: '#F6F8F3',
    minHeight: 36,
    paddingHorizontal: 10,
    textAlign: 'center',
    width: 58,
  },
  minuteHint: {
    color: '#8293A0',
    flex: 1,
    fontSize: 11,
  },
  eventTeam: {
    marginTop: 14,
  },
  eventTeamName: {
    color: '#B6C2CC',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  eventEmpty: {
    color: '#8293A0',
    fontSize: 12,
    paddingVertical: 8,
  },
  eventPlayerRow: {
    alignItems: 'center',
    borderTopColor: '#1C3A4E',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 8,
  },
  eventPlayerInfo: {
    flex: 1,
    minWidth: 100,
  },
  eventPlayerName: {
    color: '#F6F8F3',
    fontSize: 12,
    fontWeight: '700',
  },
  eventPlayerPosition: {
    color: '#8293A0',
    fontSize: 10,
    marginTop: 2,
  },
  eventActions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  eventAction: {
    borderRadius: 7,
    borderWidth: 1,
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  eventActionText: {
    fontSize: 10,
    fontWeight: '700',
  },
  eventHistory: {
    borderTopColor: '#294357',
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 12,
  },
  eventHistoryEntry: {
    color: '#D5E0E6',
    fontSize: 12,
    marginTop: 5,
  },
  saveScoreButton: {
    backgroundColor: '#1A3A46',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  saveScoreText: {
    color: '#A8D96C',
    fontSize: 11,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.55,
  },
  finalResultLabel: {
    color: '#A8D96C',
    flexBasis: '100%',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'right',
  },
  validationError: {
    color: '#FF8B8B',
    flexBasis: '100%',
    fontSize: 11,
    textAlign: 'right',
  },
});
