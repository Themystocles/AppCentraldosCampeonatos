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
import { formStyles, SectionCard, StatusMessage } from '@src/components/layout/AdminPage';
import { useClubs } from '@src/hooks/useClubs';
import { useTournaments } from '@src/hooks/useTournaments';
import {
  addTournamentClub,
  createRoundRobinMatches,
  listTournamentClubs,
  listTournamentMatches,
  listTournamentScoring,
  removeTournamentClub,
  updateMatchScore,
} from '@src/repositories/matchRepository';
import { calculateStandings, generateRoundRobinFixtures } from '@src/utils/competition';
import type { Match, TournamentClub } from '@src/types/match';

const EMPTY_PARTICIPANTS: TournamentClub[] = [];
const EMPTY_MATCHES: Match[] = [];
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
  const { tournaments, loading: tournamentsLoading, error: tournamentsError } =
    useTournaments(ownerId);
  const { clubs, loading: clubsLoading, error: clubsError } = useClubs(ownerId);
  const [requestedTournamentId, setRequestedTournamentId] = useState('');
  const [competitionData, setCompetitionData] = useState<{
    tournamentId: string;
    participants: TournamentClub[];
    matches: Match[];
    scoring: { points_win: number; points_draw: number; points_loss: number };
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [returnLeg, setReturnLeg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedTournamentId = tournaments.some(
    (tournament) => tournament.id === requestedTournamentId
  )
    ? requestedTournamentId
    : tournaments[0]?.id ?? '';
  const currentCompetition =
    competitionData?.tournamentId === selectedTournamentId ? competitionData : null;
  const participants = currentCompetition?.participants ?? EMPTY_PARTICIPANTS;
  const matches = currentCompetition?.matches ?? EMPTY_MATCHES;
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
    ])
      .then(([nextParticipants, nextMatches, nextScoring]) => {
        if (active) {
          setError(null);
          setCompetitionData({
            tournamentId: selectedTournamentId,
            participants: nextParticipants,
            matches: nextMatches,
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
  const availableClubs = clubs.filter(
    (club) => !participants.some((participant) => participant.club_id === club.id)
  );
  const standings = useMemo(
    () => calculateStandings(participants, matches, scoring),
    [participants, matches, scoring]
  );
  const matchesByRound = useMemo(() => {
    const rounds = new Map<number, Match[]>();
    for (const match of matches) {
      const round = rounds.get(match.round_number) ?? [];
      round.push(match);
      rounds.set(match.round_number, round);
    }
    return [...rounds.entries()].sort(([a], [b]) => a - b);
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
      const fixtures = generateRoundRobinFixtures(
        participants.map((team) => team.id),
        returnLeg
      );
      await createRoundRobinMatches(selectedTournamentId, fixtures);
      const nextMatches = await listTournamentMatches(selectedTournamentId);
      setCompetitionData((current) =>
        current?.tournamentId === selectedTournamentId
          ? { ...current, matches: nextMatches }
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

  async function saveScore(matchId: string, homeScore: number, awayScore: number) {
    setBusy(true);
    setError(null);
    try {
      const updatedMatch = await updateMatchScore(
        selectedTournamentId,
        matchId,
        homeScore,
        awayScore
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
                    </View>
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
                  <Text style={styles.sectionLabel}>FORMATO DA TABELA</Text>
                  <View style={styles.chipList}>
                    <OptionChip
                      selected={!returnLeg}
                      label="Turno único"
                      onPress={() => setReturnLeg(false)}
                    />
                    <OptionChip
                      selected={returnLeg}
                      label="Ida e volta"
                      onPress={() => setReturnLeg(true)}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy || participants.length < 2 || selectedTournament.format !== 'round_robin'}
                    onPress={() => void generateFixtures()}
                    style={({ pressed }) => [
                      formStyles.primaryButton,
                      pressed && formStyles.pressed,
                      (busy || participants.length < 2 || selectedTournament.format !== 'round_robin') &&
                        formStyles.disabled,
                    ]}>
                    {busy ? (
                      <ActivityIndicator color="#071A2B" />
                    ) : (
                      <Text style={formStyles.primaryButtonText}>Gerar partidas</Text>
                    )}
                  </Pressable>
                  {selectedTournament.format !== 'round_robin' && (
                    <StatusMessage>
                      A geração automática de mata-mata e grupos será habilitada na próxima etapa.
                    </StatusMessage>
                  )}
                  {participants.length < 2 && (
                    <StatusMessage>Adicione pelo menos dois clubes para iniciar.</StatusMessage>
                  )}
                </>
              )}
            </SectionCard>
          )}

          {matches.length > 0 && (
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

          {matchesByRound.map(([round, roundMatches]) => (
            <SectionCard key={round} title={`Rodada ${round}`}>
              {roundMatches.map((match) => (
                <MatchResultRow
                  key={match.id}
                  match={match}
                  teams={participants}
                  disabled={busy}
                  readOnly={selectedTournament?.status === 'completed'}
                  onSave={(homeScore, awayScore) =>
                    void saveScore(match.id, homeScore, awayScore)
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

function MatchResultRow({
  match,
  teams,
  disabled,
  readOnly,
  onSave,
}: {
  match: Match;
  teams: TournamentClub[];
  disabled: boolean;
  readOnly: boolean;
  onSave: (homeScore: number, awayScore: number) => void;
}) {
  const homeTeam = teams.find((team) => team.id === match.home_team_id);
  const awayTeam = teams.find((team) => team.id === match.away_team_id);
  const [homeScore, setHomeScore] = useState(
    match.home_score === null ? '' : String(match.home_score)
  );
  const [awayScore, setAwayScore] = useState(
    match.away_score === null ? '' : String(match.away_score)
  );
  const [validationError, setValidationError] = useState<string | null>(null);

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
    setValidationError(null);
    onSave(home, away);
  }

  return (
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
          <Text style={styles.saveScoreText}>Salvar</Text>
        </Pressable>
      )}
      {validationError && <Text style={styles.validationError}>{validationError}</Text>}
    </View>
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
