import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AuthForm } from '@src/components/auth/AuthForm';
import { ClubCrest } from '@src/components/clubs/ClubCrest';
import {
  AdminPage,
  SectionCard,
  StatusMessage,
  useFormStyles,
} from '@src/components/layout/AdminPage';
import { useAuth } from '@src/contexts/AuthContext';
import { useAppTheme } from '@src/contexts/ThemeContext';
import { useTournamentMemberships } from '@src/hooks/useTournamentMemberships';
import {
  listTournamentClubs,
  listTournamentMatches,
  listTournamentScoring,
} from '@src/repositories/matchRepository';
import {
  listOwnedTournamentAccess,
  searchPublicTournaments,
  setTournamentAccess,
  type OwnedTournamentAccess,
  type PublicTournament,
  type TournamentVisibility,
} from '@src/repositories/tournamentAccessRepository';
import type { Match, Standing, TournamentClub } from '@src/types/match';
import type { Tournament } from '@src/types/tournament';
import { calculateStandings } from '@src/utils/competition';
import { getErrorMessage } from '@src/utils/errors';

export default function TournamentMembershipScreen() {
  const { session, loading, error: authError, signOut } = useAuth();

  if (!session) {
    return (
      <AdminPage
        title="Acompanhar campeonatos"
        description="Entre na sua conta para acessar os campeonatos que acompanha.">
        {authError ? (
          <StatusMessage error>{authError}</StatusMessage>
        ) : loading ? (
          <StatusMessage>Restaurando sua sessão...</StatusMessage>
        ) : (
          <AuthForm />
        )}
      </AdminPage>
    );
  }

  return (
    <AdminPage
      title="Acompanhar"
      description="Acompanhe partidas, grupos e resultados dos campeonatos vinculados à sua conta."
      email={session.user.email}
      onSignOut={() => void signOut()}>
      <MembershipDashboard key={session.user.id} userId={session.user.id} />
    </AdminPage>
  );
}

function MembershipDashboard({ userId }: { userId: string }) {
  const { theme } = useAppTheme();
  const formStyles = useFormStyles();
  const {
    tournaments,
    selectedTournament,
    selectedTournamentId,
    loading,
    error,
    joinByCode,
    joinByCodeWithPassword,
    joinById,
    leave,
    selectTournament,
    refresh,
  } = useTournamentMemberships(userId);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedLeaveId, setConfirmedLeaveId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [publicTournaments, setPublicTournaments] = useState<PublicTournament[]>([]);
  const [publicSearchUsed, setPublicSearchUsed] = useState(false);
  const [publicSearchBusy, setPublicSearchBusy] = useState(false);
  const [publicSearchError, setPublicSearchError] = useState<string | null>(null);

  async function submitCode() {
    setBusy(true);
    setFormError(null);
    try {
      if (password) {
        await joinByCodeWithPassword(code, password);
      } else {
        await joinByCode(code);
      }
      setCode('');
      setPassword('');
    } catch (joinError) {
      setFormError(
        getTournamentAccessError(
          joinError,
          'Não foi possível entrar no campeonato.'
        )
      );
    } finally {
      setBusy(false);
    }
  }

  async function searchTournaments() {
    setPublicSearchBusy(true);
    setPublicSearchUsed(true);
    setPublicSearchError(null);
    try {
      setPublicTournaments(await searchPublicTournaments(searchTerm));
    } catch (searchError) {
      setPublicSearchError(
        getTournamentAccessError(
          searchError,
          'Não foi possível pesquisar campeonatos públicos.'
        )
      );
    } finally {
      setPublicSearchBusy(false);
    }
  }

  async function joinPublicTournament(tournament: PublicTournament) {
    setPublicSearchBusy(true);
    setPublicSearchError(null);
    try {
      await joinById(tournament.id);
      setPublicTournaments((current) =>
        current.filter((item) => item.id !== tournament.id)
      );
    } catch (joinError) {
      setPublicSearchError(
        getTournamentAccessError(joinError, 'Não foi possível entrar no campeonato.')
      );
    } finally {
      setPublicSearchBusy(false);
    }
  }

  async function select(tournament: Tournament) {
    setFormError(null);
    try {
      await selectTournament(tournament.id);
    } catch (selectionError) {
      setFormError(
        getErrorMessage(selectionError, 'Não foi possível salvar o campeonato selecionado.')
      );
    }
  }

  async function leaveTournament(tournamentId: string) {
    setFormError(null);
    try {
      await leave(tournamentId);
      setConfirmedLeaveId(null);
    } catch (leaveError) {
      setFormError(
        getTournamentAccessError(leaveError, 'Não foi possível sair do campeonato.')
      );
    }
  }

  return (
    <>
      <SectionCard title={`Campeonatos que acompanho · ${tournaments.length}`}>
        {error && <StatusMessage error>{error}</StatusMessage>}
        {loading ? (
          <ActivityIndicator color={theme.accent} style={styles.loader} />
        ) : tournaments.length === 0 ? (
          <StatusMessage>
            Você ainda não acompanha campeonatos. Entre usando um código de convite.
          </StatusMessage>
        ) : (
          tournaments.map((tournament) => {
            const selected = tournament.id === selectedTournamentId;
            return (
              <View
                key={tournament.id}
                style={[
                  styles.tournamentRow,
                  { borderTopColor: theme.border },
                  selected && { backgroundColor: theme.accentSoft },
                ]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => void select(tournament)}
                  style={styles.selectTournamentButton}>
                  <View style={styles.tournamentInfo}>
                    <Text style={[styles.tournamentName, { color: theme.text }]}>
                      {tournament.name}
                    </Text>
                    <Text style={[styles.tournamentMeta, { color: theme.mutedText }]}>
                      {formatLabel(tournament.format)} · {statusLabel(tournament.status)}
                    </Text>
                  </View>
                  <Text style={[styles.selectionLabel, { color: theme.accent }]}>
                    {selected ? 'Selecionado' : 'Selecionar'}
                  </Text>
                </Pressable>
                {confirmedLeaveId === tournament.id ? (
                  <View style={styles.leaveActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void leaveTournament(tournament.id)}
                      style={formStyles.dangerButton}>
                      <Text style={formStyles.dangerText}>Confirmar saída</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setConfirmedLeaveId(null)}
                      style={formStyles.subtleButton}>
                      <Text style={formStyles.subtleText}>Cancelar</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setConfirmedLeaveId(tournament.id)}
                    style={formStyles.subtleButton}>
                    <Text style={[styles.leaveText, { color: theme.danger }]}>Sair</Text>
                  </Pressable>
                )}
              </View>
            );
          })
        )}
        {tournaments.length > 0 && (
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void refresh()}
            style={formStyles.subtleButton}>
            <Text style={formStyles.subtleText}>Atualizar lista</Text>
          </Pressable>
        )}
      </SectionCard>

      {selectedTournament && (
        <TournamentOverview key={selectedTournament.id} tournament={selectedTournament} />
      )}

      <SectionCard
        title="Entrar em um campeonato"
        subtitle="Peça o código ao organizador e informe-o abaixo.">
        <TextInput
          accessibilityLabel="Código do campeonato"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          onChangeText={setCode}
          onSubmitEditing={() => void submitCode()}
          placeholder="Código do campeonato"
          placeholderTextColor={theme.mutedText}
          returnKeyType="next"
          style={formStyles.input}
          value={code}
        />
        <TextInput
          accessibilityLabel="Senha do campeonato privado"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          onChangeText={setPassword}
          onSubmitEditing={() => void submitCode()}
          placeholder="Senha (somente para campeonato privado)"
          placeholderTextColor={theme.mutedText}
          returnKeyType="join"
          secureTextEntry
          style={formStyles.input}
          value={password}
        />
        {formError && <StatusMessage error>{formError}</StatusMessage>}
        <Pressable
          accessibilityRole="button"
          disabled={busy || !code.trim()}
          onPress={() => void submitCode()}
          style={({ pressed }) => [
            formStyles.primaryButton,
            pressed && formStyles.pressed,
            (busy || !code.trim()) && formStyles.disabled,
          ]}>
          {busy ? (
            <ActivityIndicator color={theme.accentText} />
          ) : (
            <Text style={formStyles.primaryButtonText}>Entrar no campeonato</Text>
          )}
        </Pressable>
      </SectionCard>

      <SectionCard
        title="Encontrar campeonatos públicos"
        subtitle="Pesquise pelo nome e entre sem senha.">
        <TextInput
          accessibilityLabel="Pesquisar campeonatos públicos"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!publicSearchBusy}
          onChangeText={setSearchTerm}
          onSubmitEditing={() => void searchTournaments()}
          placeholder="Nome do campeonato (opcional)"
          placeholderTextColor={theme.mutedText}
          returnKeyType="search"
          style={formStyles.input}
          value={searchTerm}
        />
        <Pressable
          accessibilityRole="button"
          disabled={publicSearchBusy}
          onPress={() => void searchTournaments()}
          style={({ pressed }) => [
            formStyles.primaryButton,
            pressed && formStyles.pressed,
            publicSearchBusy && formStyles.disabled,
          ]}>
          {publicSearchBusy ? (
            <ActivityIndicator color={theme.accentText} />
          ) : (
            <Text style={formStyles.primaryButtonText}>Buscar campeonatos</Text>
          )}
        </Pressable>
        {publicSearchError && (
          <StatusMessage error>{publicSearchError}</StatusMessage>
        )}
        {publicSearchBusy ? (
          <ActivityIndicator color={theme.accent} style={styles.loader} />
        ) : publicSearchUsed && publicTournaments.length === 0 && !publicSearchError ? (
          <StatusMessage>Nenhum campeonato público encontrado.</StatusMessage>
        ) : (
          publicTournaments.map((tournament) => (
            <View
              key={tournament.id}
              style={[styles.publicTournamentRow, { borderTopColor: theme.border }]}>
              <View style={styles.tournamentInfo}>
                <Text style={[styles.tournamentName, { color: theme.text }]}>
                  {tournament.name}
                </Text>
                <Text style={[styles.tournamentMeta, { color: theme.mutedText }]}>
                  {formatLabel(tournament.format)} · {statusLabel(tournament.status)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={publicSearchBusy}
                onPress={() => void joinPublicTournament(tournament)}
                style={formStyles.subtleButton}>
                <Text style={formStyles.subtleText}>Entrar</Text>
              </Pressable>
            </View>
          ))
        )}
      </SectionCard>

      <TournamentAccessManager ownerId={userId} />
    </>
  );
}

function TournamentAccessManager({ ownerId }: { ownerId: string }) {
  const { theme } = useAppTheme();
  const formStyles = useFormStyles();
  const [tournaments, setTournaments] = useState<OwnedTournamentAccess[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<TournamentVisibility>('public');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listOwnedTournamentAccess(ownerId)
      .then((items) => {
        if (active) {
          setTournaments(items);
          setSelectedId(items[0]?.id ?? null);
          setVisibility(items[0]?.visibility ?? 'private');
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            getTournamentAccessError(
              loadError,
              'Não foi possível carregar as configurações de acesso.'
            )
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

  const selectedTournament = tournaments.find((tournament) => tournament.id === selectedId);

  function chooseTournament(tournament: OwnedTournamentAccess) {
    setSelectedId(tournament.id);
    setVisibility(tournament.visibility ?? 'private');
    setPassword('');
    setError(null);
    setNotice(null);
  }

  async function saveAccess() {
    if (!selectedTournament) {
      return;
    }
    if (visibility === 'private' && password.trim().length < 8) {
      setError('Para um campeonato privado, informe uma senha com pelo menos 8 caracteres.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await setTournamentAccess(
        selectedTournament.id,
        visibility,
        visibility === 'private' ? password : null
      );
      setTournaments((current) =>
        current.map((tournament) =>
          tournament.id === selectedTournament.id
            ? { ...tournament, visibility }
            : tournament
        )
      );
      setPassword('');
      setNotice(
        visibility === 'public'
          ? 'O campeonato agora pode ser encontrado por usuários autenticados.'
          : 'A senha privada foi salva com segurança pelo Supabase.'
      );
    } catch (saveError) {
      setError(
        getTournamentAccessError(
          saveError,
          'Não foi possível salvar as configurações de acesso.'
        )
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Acesso dos meus campeonatos"
      subtitle="Somente o proprietário pode alterar a visibilidade e a senha.">
      {error && <StatusMessage error>{error}</StatusMessage>}
      {notice && <StatusMessage>{notice}</StatusMessage>}
      {loading ? (
        <ActivityIndicator color={theme.accent} style={styles.loader} />
      ) : tournaments.length === 0 ? (
        !error && <StatusMessage>Seus campeonatos aparecerão aqui.</StatusMessage>
      ) : (
        <>
          <Text style={[styles.accessLabel, { color: theme.mutedText }]}>
            SELECIONE UM CAMPEONATO
          </Text>
          <View style={styles.accessTournamentList}>
            {tournaments.map((tournament) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: selectedId === tournament.id }}
                key={tournament.id}
                onPress={() => chooseTournament(tournament)}
                style={[
                  formStyles.chip,
                  selectedId === tournament.id && formStyles.selectedChip,
                ]}>
                <Text
                  style={[
                    formStyles.chipText,
                    selectedId === tournament.id && formStyles.selectedChipText,
                  ]}>
                  {tournament.name}
                </Text>
              </Pressable>
            ))}
          </View>
          {selectedTournament && (
            <>
              <Text style={[styles.accessLabel, { color: theme.mutedText }]}>
                VISIBILIDADE
              </Text>
              <View style={styles.accessOptions}>
                {([
                  ['public', 'Público'],
                  ['private', 'Privado'],
                ] as const).map(([value, label]) => {
                  const selected = visibility === value;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={value}
                      onPress={() => {
                        setVisibility(value);
                        setPassword('');
                        setError(null);
                      }}
                      style={[
                        formStyles.chip,
                        selected && formStyles.selectedChip,
                      ]}>
                      <Text
                        style={[
                          formStyles.chipText,
                          selected && formStyles.selectedChipText,
                        ]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {visibility === 'private' && (
                <>
                  <TextInput
                    accessibilityLabel="Nova senha do campeonato"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                    onChangeText={setPassword}
                    placeholder="Nova senha (mínimo 8 caracteres)"
                    placeholderTextColor={theme.mutedText}
                    secureTextEntry
                    style={formStyles.input}
                    value={password}
                  />
                  <Text style={[styles.accessHelp, { color: theme.mutedText }]}>
                    A senha não é exibida nem armazenada em texto puro.
                  </Text>
                </>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void saveAccess()}
                style={({ pressed }) => [
                  formStyles.primaryButton,
                  pressed && formStyles.pressed,
                  busy && formStyles.disabled,
                ]}>
                {busy ? (
                  <ActivityIndicator color={theme.accentText} />
                ) : (
                  <Text style={formStyles.primaryButtonText}>Salvar acesso</Text>
                )}
              </Pressable>
            </>
          )}
        </>
      )}
    </SectionCard>
  );
}

type TournamentOverviewData = {
  tournamentId: string;
  clubs: TournamentClub[];
  matches: Match[];
  scoring: { points_win: number; points_draw: number; points_loss: number };
};

type TournamentSection = 'matches' | 'groups' | 'finals';

function TournamentOverview({ tournament }: { tournament: Tournament }) {
  const { theme } = useAppTheme();
  const [loaded, setLoaded] = useState<TournamentOverviewData | null>(null);
  const [activeSection, setActiveSection] = useState<TournamentSection>('matches');
  const [loadError, setLoadError] = useState<{ tournamentId: string; message: string } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      listTournamentClubs(tournament.id),
      listTournamentMatches(tournament.id),
      listTournamentScoring(tournament.id),
    ])
      .then(([clubs, matches, scoring]) => {
        if (active) {
          setLoaded({ tournamentId: tournament.id, clubs, matches, scoring });
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError({
            tournamentId: tournament.id,
            message: getErrorMessage(error, 'Não foi possível carregar o campeonato.'),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [tournament.id]);

  const data = loaded?.tournamentId === tournament.id ? loaded : null;
  const error = loadError?.tournamentId === tournament.id ? loadError.message : null;
  if (!data && !error) {
    return (
      <SectionCard title="Carregando campeonato">
        <ActivityIndicator color={theme.accent} style={styles.loader} />
      </SectionCard>
    );
  }
  if (error || !data) {
    return (
      <SectionCard title="Não foi possível abrir o campeonato">
        <StatusMessage error>{error ?? 'Tente novamente mais tarde.'}</StatusMessage>
      </SectionCard>
    );
  }

  const teamsById = new Map(data.clubs.map((club) => [club.id, club]));
  const groupedTeams = new Map<string, TournamentClub[]>();
  for (const club of data.clubs) {
    const groupName = club.group_name?.trim() ?? '';
    const groupTeams = groupedTeams.get(groupName) ?? [];
    groupTeams.push(club);
    groupedTeams.set(groupName, groupTeams);
  }
  const standingsGroups = [...groupedTeams].map(([groupName, clubs]) => ({
    groupName: groupName || 'Classificação',
    standings: calculateStandings(
      clubs,
      data.matches.filter((match) =>
        !groupName
          ? match.group_name === null
          : match.group_name === groupName
      ),
      data.scoring
    ),
  }));
  const hasStandings = tournament.format !== 'knockout';
  const finalMatches =
    tournament.format === 'knockout'
      ? data.matches
      : data.matches.filter((match) => match.bracket_position !== null);
  const overviewTabs: { key: TournamentSection; label: string }[] = [
    { key: 'matches', label: 'Partidas' },
  ];
  if (hasStandings) {
    overviewTabs.push({
      key: 'groups',
      label: tournament.format === 'groups_knockout' ? 'Grupos' : 'Classificação',
    });
  }
  if (tournament.format !== 'round_robin') {
    overviewTabs.push({ key: 'finals', label: 'Finais' });
  }

  return (
    <SectionCard
      title={tournament.name}
      subtitle={`${formatLabel(tournament.format)} · ${statusLabel(tournament.status)}`}>
      <Text style={[styles.selectionNote, { color: theme.mutedText }]}>
        Sua seleção fica salva nesta conta neste dispositivo.
      </Text>
      <View style={[styles.overviewTabs, { borderBottomColor: theme.border }]}>
        {overviewTabs.map(({ key, label }) => {
          const selected = activeSection === key;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={key}
              onPress={() => setActiveSection(key)}
              style={styles.overviewTab}>
              <Text
                style={[
                  styles.overviewTabText,
                  { color: selected ? theme.accent : theme.mutedText },
                ]}>
                {label}
              </Text>
              <View
                style={[
                  styles.overviewTabIndicator,
                  { backgroundColor: selected ? theme.accent : 'transparent' },
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      {activeSection === 'matches' && (
        <View>
          <Text style={[styles.contentHeading, { color: theme.text }]}>
            Jogos · {data.matches.length}
          </Text>
          {data.matches.length === 0 ? (
            <StatusMessage>As partidas aparecerão aqui quando forem cadastradas.</StatusMessage>
          ) : (
            data.matches.map((match) => (
              <MatchRow
                key={match.id}
                match={match}
                homeTeam={teamsById.get(match.home_team_id)}
                awayTeam={teamsById.get(match.away_team_id)}
              />
            ))
          )}
        </View>
      )}

      {activeSection === 'groups' && (
        <View>
          {standingsGroups.length === 0 ? (
            <StatusMessage>Os grupos aparecerão aqui quando forem cadastrados.</StatusMessage>
          ) : (
            standingsGroups.map(({ groupName, standings }) => (
              <View key={groupName}>
                {(tournament.format === 'groups_knockout' || standingsGroups.length > 1) && (
                  <Text style={[styles.groupHeading, { color: theme.text }]}>
                    {groupName}
                  </Text>
                )}
                <View style={[styles.standingHeader, { borderBottomColor: theme.border }]}>
                  <Text style={[styles.standingHeaderLabel, styles.position, { color: theme.mutedText }]}>
                    #
                  </Text>
                  <Text style={[styles.standingHeaderLabel, styles.standingHeaderTeam, { color: theme.mutedText }]}>
                    Equipe
                  </Text>
                  <Text style={[styles.standingHeaderLabel, { color: theme.mutedText }]}>
                    Pts
                  </Text>
                </View>
                {standings.length === 0 ? (
                  <StatusMessage>A classificação será atualizada após os jogos.</StatusMessage>
                ) : (
                  standings.map((standing, index) => (
                    <StandingRow
                      key={standing.team_id}
                      position={index + 1}
                      standing={standing}
                      team={teamsById.get(standing.team_id)}
                    />
                  ))
                )}
              </View>
            ))
          )}
        </View>
      )}

      {activeSection === 'finals' && (
        <View>
          <Text style={[styles.contentHeading, { color: theme.text }]}>Fase eliminatória</Text>
          {finalMatches.length === 0 ? (
            <StatusMessage>As finais aparecerão aqui quando forem geradas.</StatusMessage>
          ) : (
            finalMatches.map((match) => (
              <MatchRow
                key={match.id}
                match={match}
                homeTeam={teamsById.get(match.home_team_id)}
                awayTeam={teamsById.get(match.away_team_id)}
              />
            ))
          )}
        </View>
      )}
    </SectionCard>
  );
}

function StandingRow({
  position,
  standing,
  team,
}: {
  position: number;
  standing: Standing;
  team?: TournamentClub;
}) {
  const { theme } = useAppTheme();
  if (!team) {
    return null;
  }

  return (
    <View style={[styles.standingRow, { borderTopColor: theme.border }]}>
      <Text style={[styles.position, { color: theme.accent }]}>{position}</Text>
      <ClubCrest name={team.club_name_snapshot} path={team.crest_path_snapshot} size={36} />
      <View style={styles.standingInfo}>
        <Text numberOfLines={1} style={[styles.teamName, { color: theme.text }]}>
          {team.club_name_snapshot}
        </Text>
      </View>
      <Text style={[styles.points, { color: theme.text }]}>{standing.points} pts</Text>
    </View>
  );
}

function MatchRow({
  match,
  homeTeam,
  awayTeam,
}: {
  match: Match;
  homeTeam?: TournamentClub;
  awayTeam?: TournamentClub;
}) {
  const { theme } = useAppTheme();

  return (
    <View style={[styles.matchCard, { borderColor: theme.border }]}>
      <View style={styles.matchMeta}>
        <Text style={[styles.teamStats, { color: theme.mutedText }]}>
          Rodada {match.round_number}
          {match.group_name ? ` · ${match.group_name}` : ''}
          {match.starts_at ? ` · ${formatMatchDate(match.starts_at)}` : ''}
        </Text>
        <Text
          style={[
            styles.matchStatus,
            { color: match.status === 'live' ? theme.accent : theme.mutedText },
          ]}>
          {match.status === 'live'
            ? 'Ao vivo'
            : match.status === 'finished'
              ? 'Finalizada'
              : 'Agendada'}
        </Text>
      </View>
      <View style={styles.matchTeams}>
        <View style={styles.matchTeam}>
          {homeTeam && (
            <ClubCrest name={homeTeam.club_name_snapshot} path={homeTeam.crest_path_snapshot} size={34} />
          )}
          <Text numberOfLines={1} style={[styles.teamName, { color: theme.text }]}>
            {homeTeam?.club_name_snapshot ?? 'Equipe'}
          </Text>
        </View>
        <Text style={[styles.matchScore, { color: theme.text }]}>
          {match.home_score ?? '–'} : {match.away_score ?? '–'}
        </Text>
        <View style={styles.matchTeam}>
          <Text numberOfLines={1} style={[styles.teamName, { color: theme.text }]}>
            {awayTeam?.club_name_snapshot ?? 'Equipe'}
          </Text>
          {awayTeam && (
            <ClubCrest name={awayTeam.club_name_snapshot} path={awayTeam.crest_path_snapshot} size={34} />
          )}
        </View>
      </View>
    </View>
  );
}

function formatMatchDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLabel(format: Tournament['format']): string {
  switch (format) {
    case 'round_robin':
      return 'Pontos corridos';
    case 'knockout':
      return 'Mata-mata';
    case 'groups_knockout':
      return 'Grupos + mata-mata';
  }
}

function statusLabel(status: Tournament['status']): string {
  switch (status) {
    case 'draft':
      return 'Em preparação';
    case 'active':
      return 'Em andamento';
    case 'completed':
      return 'Finalizado';
    case 'archived':
      return 'Arquivado';
  }
}

function getTournamentAccessError(error: unknown, fallback: string): string {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string' &&
    ['42703', '42883', 'PGRST202', 'PGRST204'].includes(error.code)
  ) {
    return 'Esta ação depende da atualização SQL de acesso do Copa Fácil. Execute o SQL manual indicado ao final desta etapa.';
  }
  return getErrorMessage(error, fallback);
}

const styles = StyleSheet.create({
  loader: {
    marginVertical: 20,
  },
  tournamentRow: {
    alignItems: 'center',
    borderTopWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
    minHeight: 64,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  selectTournamentButton: {
    alignItems: 'center',
    flexDirection: 'row',
    flex: 1,
    gap: 12,
    minWidth: 0,
  },
  tournamentInfo: {
    flex: 1,
    minWidth: 0,
  },
  tournamentName: {
    fontSize: 15,
    fontWeight: '700',
  },
  tournamentMeta: {
    fontSize: 12,
    marginTop: 4,
  },
  selectionLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  leaveActions: {
    alignItems: 'flex-end',
  },
  leaveText: {
    fontSize: 13,
    fontWeight: '700',
  },
  publicTournamentRow: {
    alignItems: 'center',
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
  },
  accessLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 16,
  },
  accessTournamentList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  accessOptions: {
    flexDirection: 'row',
  },
  accessHelp: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
  },
  overviewTabs: {
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
    marginTop: 12,
  },
  overviewTab: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 2,
    position: 'relative',
  },
  overviewTabText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  overviewTabIndicator: {
    borderRadius: 2,
    bottom: -1,
    height: 2,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  contentHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 12,
  },
  selectionNote: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  groupHeading: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 16,
  },
  standingHeader: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 9,
    marginTop: 10,
    paddingBottom: 8,
  },
  standingHeaderLabel: {
    fontSize: 10,
    fontWeight: '700',
  },
  standingHeaderTeam: {
    flex: 1,
  },
  standingRow: {
    alignItems: 'center',
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 9,
    marginTop: 10,
    paddingTop: 10,
  },
  position: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
    width: 22,
  },
  standingInfo: {
    flex: 1,
    minWidth: 0,
  },
  teamName: {
    fontSize: 13,
    fontWeight: '700',
  },
  teamStats: {
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  points: {
    fontSize: 13,
    fontWeight: '800',
  },
  matchCard: {
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
    padding: 12,
  },
  matchMeta: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  matchStatus: {
    fontSize: 10,
    fontWeight: '700',
  },
  matchTeams: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginTop: 14,
  },
  matchTeam: {
    alignItems: 'center',
    flex: 1,
    gap: 6,
    minWidth: 0,
  },
  matchScore: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
});
