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
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthForm } from '@src/components/auth/AuthForm';
import { ClubCrest } from '@src/components/clubs/ClubCrest';
import { SectionCard, StatusMessage } from '@src/components/layout/AdminPage';
import { useAuth } from '@src/contexts/AuthContext';
import { useClubs } from '@src/hooks/useClubs';
import { useTournaments } from '@src/hooks/useTournaments';
import { listUpcomingMatches, UpcomingMatch } from '@src/repositories/dashboardRepository';
import { getSupabaseConfigurationError } from '@src/services/supabase/client';
import { Tournament, tournamentFormats, TournamentFormat } from '@src/types/tournament';

export default function TournamentsScreen() {
  const { session, loading: authLoading, error: authError, signOut } = useAuth();

  if (authError && !session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <BrandHeader />
          <Text style={styles.error}>{authError}</Text>
          {getSupabaseConfigurationError() === null && <AuthForm />}
        </View>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.container}>
          <BrandHeader />
          {authLoading && (
            <Text style={styles.initializing}>Restaurando sua sessão…</Text>
          )}
          <AuthForm />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const metadataName = session.user.user_metadata.full_name;
  const displayName =
    typeof metadataName === 'string' && metadataName.trim()
      ? metadataName.trim().split(/\s+/)[0]
      : session.user.email?.split('@')[0] ?? 'esportista';

  return (
    <TournamentDashboard
      userId={session.user.id}
      email={session.user.email}
      displayName={displayName}
      onSignOut={signOut}
    />
  );
}

function TournamentDashboard({
  userId,
  email,
  displayName,
  onSignOut,
}: {
  userId: string;
  email?: string;
  displayName: string;
  onSignOut: () => Promise<void>;
}) {
  const { tournaments, loading, error, refresh, addTournament, archive, complete } =
    useTournaments(userId);
  const { clubs, loading: clubsLoading, error: clubsError } = useClubs(userId);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('round_robin');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [finishConfirmId, setFinishConfirmId] = useState<string | null>(null);
  const [upcomingState, setUpcomingState] = useState<{
    key: string;
    matches: UpcomingMatch[];
  } | null>(null);
  const [upcomingFailure, setUpcomingFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const activeTournaments = useMemo(
    () => tournaments.filter((tournament) => tournament.status === 'active'),
    [tournaments]
  );
  const draftTournaments = useMemo(
    () => tournaments.filter((tournament) => tournament.status === 'draft'),
    [tournaments]
  );
  const completedTournaments = useMemo(
    () => tournaments.filter((tournament) => tournament.status === 'completed'),
    [tournaments]
  );
  const activeTournamentsKey = activeTournaments.map((tournament) => tournament.id).join('|');

  useEffect(() => {
    if (loading) {
      return;
    }

    let active = true;
    void listUpcomingMatches(activeTournaments)
      .then((matches) => {
        if (active) {
          setUpcomingState({ key: activeTournamentsKey, matches });
          setUpcomingFailure(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setUpcomingFailure({
            key: activeTournamentsKey,
            message:
              loadError instanceof Error
                ? loadError.message
                : 'Não foi possível carregar os próximos jogos.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [activeTournaments, activeTournamentsKey, loading]);

  const upcomingMatches =
    upcomingState?.key === activeTournamentsKey ? upcomingState.matches : [];
  const upcomingError =
    upcomingFailure?.key === activeTournamentsKey ? upcomingFailure.message : null;
  const upcomingLoading =
    !loading &&
    activeTournaments.length > 0 &&
    upcomingState?.key !== activeTournamentsKey &&
    upcomingError === null;

  async function create() {
    if (!name.trim()) {
      setFormError('Informe o nome do torneio.');
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      await addTournament(name, format);
      setName('');
    } catch (createError) {
      setFormError(
        createError instanceof Error
          ? createError.message
          : 'Não foi possível criar o torneio.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function archiveOne(id: string) {
    setFormError(null);
    try {
      await archive(id);
    } catch (archiveError) {
      setFormError(
        archiveError instanceof Error
          ? archiveError.message
          : 'Não foi possível arquivar o torneio.'
      );
    }
  }

  async function finishOne(id: string) {
    setBusy(true);
    setFormError(null);
    try {
      await complete(id);
      setFinishConfirmId(null);
    } catch (finishError) {
      setFormError(
        finishError instanceof Error
          ? finishError.message
          : 'Não foi possível finalizar o torneio.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function logOut() {
    setFormError(null);
    try {
      await onSignOut();
    } catch (signOutError) {
      setFormError(
        signOutError instanceof Error
          ? signOutError.message
          : 'Não foi possível encerrar a sessão.'
      );
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.dashboardHeader}>
          <View style={styles.brandIcon}>
            <Text style={styles.brandIconText}>⚽</Text>
          </View>
          <View style={styles.brandIdentity}>
            <Text style={styles.eyebrow}>CENTRAL DOS TORNEIOS</Text>
            <Text numberOfLines={1} style={styles.accountEmail}>
              {email ?? 'Sua temporada esportiva'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => void logOut()}
            style={styles.signOutButton}>
            <Text style={styles.link}>Sair</Text>
          </Pressable>
        </View>

        <View style={styles.welcomeCard}>
          <View style={styles.welcomeCopy}>
            <Text style={styles.welcomeEyebrow}>
              {new Date().toLocaleDateString('pt-BR', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
              }).toUpperCase()}
            </Text>
            <Text style={styles.welcomeTitle}>Olá, {displayName}!</Text>
            <Text style={styles.welcomeSubtitle}>
              Acompanhe a temporada e deixe cada jogo contar.
            </Text>
          </View>
          <View style={styles.profileBadge}>
            <Text style={styles.profileInitial}>{displayName.charAt(0).toUpperCase()}</Text>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <SummaryCard
            label="Em andamento"
            value={activeTournaments.length}
            accent="green"
          />
          <SummaryCard
            label="Clubes"
            value={clubsLoading ? '…' : clubs.length}
            accent="blue"
          />
          <SummaryCard
            label="Próximos jogos"
            value={upcomingLoading ? '…' : upcomingMatches.length}
            accent="gold"
          />
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>EM CAMPO</Text>
            <Text style={styles.sectionTitle}>Próximos jogos</Text>
          </View>
        </View>
        {upcomingLoading ? (
          <ActivityIndicator color="#A8D96C" style={styles.listLoader} />
        ) : upcomingError ? (
          <View style={styles.emptyCard}>
            <Text style={styles.error}>{upcomingError}</Text>
          </View>
        ) : upcomingMatches.length > 0 ? (
          <View style={styles.upcomingList}>
            {upcomingMatches.map((match) => (
              <UpcomingMatchCard key={match.id} match={match} />
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {activeTournaments.length ? 'Tudo pronto para a próxima rodada' : 'A temporada começa com você'}
            </Text>
            <Text style={styles.emptyText}>
              {activeTournaments.length
                ? 'Não há partidas futuras cadastradas nos torneios ativos.'
                : 'Crie um torneio, adicione clubes e gere os confrontos para ver os próximos jogos aqui.'}
            </Text>
          </View>
        )}

        {clubsError && <StatusMessage error>{clubsError}</StatusMessage>}
        {error && <StatusMessage error>{error}</StatusMessage>}
        {formError && <StatusMessage error>{formError}</StatusMessage>}

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>SEUS CAMPEONATOS</Text>
            <Text style={styles.sectionTitle}>Em andamento</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <Text style={styles.link}>Atualizar</Text>
          </Pressable>
        </View>
        {loading ? (
          <ActivityIndicator color="#A8D96C" style={styles.listLoader} />
        ) : activeTournaments.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Nenhum torneio ativo no momento.</Text>
          </View>
        ) : (
          <View style={styles.tournamentList}>
            {activeTournaments.map((tournament) => (
              <ActiveTournamentCard
                key={tournament.id}
                tournament={tournament}
                confirmFinish={finishConfirmId === tournament.id}
                disabled={busy}
                onRequestFinish={() => setFinishConfirmId(tournament.id)}
                onCancelFinish={() => setFinishConfirmId(null)}
                onFinish={() => void finishOne(tournament.id)}
              />
            ))}
          </View>
        )}

        {draftTournaments.length > 0 && (
          <>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionEyebrow}>PREPARAÇÃO</Text>
                <Text style={styles.sectionTitle}>Rascunhos</Text>
              </View>
            </View>
            <View style={styles.tournamentList}>
              {draftTournaments.map((tournament) => (
                <DraftTournamentCard
                  key={tournament.id}
                  tournament={tournament}
                  onArchive={() => void archiveOne(tournament.id)}
                />
              ))}
            </View>
          </>
        )}

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>MEMÓRIA DA TEMPORADA</Text>
            <Text style={styles.sectionTitle}>Histórico</Text>
          </View>
        </View>
        {completedTournaments.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              Torneios finalizados aparecerão aqui, preservados para consulta.
            </Text>
          </View>
        ) : (
          <View style={styles.tournamentList}>
            {completedTournaments.map((tournament) => (
              <HistoryTournamentCard key={tournament.id} tournament={tournament} />
            ))}
          </View>
        )}

        <SectionCard
          title="Novo torneio"
          subtitle="Escolha o formato e crie uma nova temporada para organizar seus clubes e partidas.">
          <TextInput
            onChangeText={setName}
            placeholder="Nome do torneio"
            placeholderTextColor="#8293A0"
            style={styles.input}
            value={name}
          />
          <Text style={styles.fieldLabel}>FORMATO</Text>
          <View style={styles.formatList}>
            {tournamentFormats.map((item) => {
              const selected = item.value === format;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={item.value}
                  onPress={() => setFormat(item.value)}
                  style={[styles.formatOption, selected && styles.formatOptionSelected]}>
                  <Text style={[styles.formatText, selected && styles.formatTextSelected]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void create()}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
              busy && styles.disabled,
            ]}>
            {busy ? (
              <ActivityIndicator color="#071A2B" />
            ) : (
              <Text style={styles.primaryButtonText}>Criar torneio</Text>
            )}
          </Pressable>
        </SectionCard>
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent: 'green' | 'blue' | 'gold';
}) {
  return (
    <View style={styles.summaryCard}>
      <View
        style={[
          styles.summaryDot,
          accent === 'green' && styles.summaryDotGreen,
          accent === 'blue' && styles.summaryDotBlue,
          accent === 'gold' && styles.summaryDotGold,
        ]}
      />
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function UpcomingMatchCard({ match }: { match: UpcomingMatch }) {
  const scheduledAt = match.starts_at
    ? new Date(match.starts_at).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : `Rodada ${match.round_number} · horário a definir`;

  return (
    <View style={styles.matchCard}>
      <View style={styles.matchCardHeader}>
        <Text numberOfLines={1} style={styles.matchTournament}>{match.tournament_name}</Text>
        <View style={styles.scheduledBadge}>
          <Text style={styles.scheduledBadgeText}>EM BREVE</Text>
        </View>
      </View>
      <View style={styles.matchup}>
        <View style={styles.matchTeamCard}>
          <ClubCrest
            name={match.home_team.club_name_snapshot}
            path={match.home_team.crest_path_snapshot}
            size={50}
          />
          <Text numberOfLines={1} style={styles.matchTeamName}>
            {match.home_team.club_name_snapshot}
          </Text>
        </View>
        <View style={styles.versus}>
          <Text style={styles.versusText}>VS</Text>
          <View style={styles.versusLine} />
        </View>
        <View style={styles.matchTeamCard}>
          <ClubCrest
            name={match.away_team.club_name_snapshot}
            path={match.away_team.crest_path_snapshot}
            size={50}
          />
          <Text numberOfLines={1} style={styles.matchTeamName}>
            {match.away_team.club_name_snapshot}
          </Text>
        </View>
      </View>
      <Text style={styles.matchDate}>{scheduledAt}</Text>
    </View>
  );
}

function ActiveTournamentCard({
  tournament,
  confirmFinish,
  disabled,
  onRequestFinish,
  onCancelFinish,
  onFinish,
}: {
  tournament: Tournament;
  confirmFinish: boolean;
  disabled: boolean;
  onRequestFinish: () => void;
  onCancelFinish: () => void;
  onFinish: () => void;
}) {
  const formatLabel =
    tournamentFormats.find((item) => item.value === tournament.format)?.label ??
    tournament.format;

  return (
    <View style={styles.tournamentCard}>
      <View style={styles.tournamentIcon}>
        <Text style={styles.trophy}>★</Text>
      </View>
      <View style={styles.tournamentInfo}>
        <Text numberOfLines={1} style={styles.tournamentName}>{tournament.name}</Text>
        <Text style={styles.tournamentMeta}>{formatLabel} · Ativo</Text>
        <Text style={styles.shareCode}>CÓDIGO: {tournament.share_code.toUpperCase()}</Text>
        {confirmFinish ? (
          <View style={styles.finishConfirmation}>
            <Text style={styles.confirmText}>Finalizar e mover para o histórico?</Text>
            <Pressable accessibilityRole="button" disabled={disabled} onPress={onFinish}>
              <Text style={styles.finishText}>Confirmar</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onCancelFinish}>
              <Text style={styles.subtleText}>Cancelar</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable accessibilityRole="button" disabled={disabled} onPress={onRequestFinish}>
            <Text style={styles.finishText}>Finalizar temporada</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function DraftTournamentCard({
  tournament,
  onArchive,
}: {
  tournament: Tournament;
  onArchive: () => void;
}) {
  return (
    <View style={styles.tournamentCard}>
      <View style={styles.tournamentIcon}>
        <Text style={styles.trophy}>✦</Text>
      </View>
      <View style={styles.tournamentInfo}>
        <Text numberOfLines={1} style={styles.tournamentName}>{tournament.name}</Text>
        <Text style={styles.tournamentMeta}>Em preparação · Adicione clubes em Partidas</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={onArchive} style={styles.archiveButton}>
        <Text style={styles.archiveText}>Arquivar</Text>
      </Pressable>
    </View>
  );
}

function HistoryTournamentCard({ tournament }: { tournament: Tournament }) {
  const year = new Date(tournament.created_at).getFullYear();
  return (
    <View style={styles.historyCard}>
      <View style={styles.historyIcon}>
        <Text style={styles.historyIconText}>✓</Text>
      </View>
      <View style={styles.tournamentInfo}>
        <Text numberOfLines={1} style={styles.tournamentName}>{tournament.name}</Text>
        <Text style={styles.tournamentMeta}>
          {year} · {tournamentFormats.find((item) => item.value === tournament.format)?.label ?? tournament.format}
        </Text>
      </View>
      <Text style={styles.historyBadge}>FINALIZADO</Text>
    </View>
  );
}

function BrandHeader() {
  return (
    <View>
      <Text style={styles.eyebrow}>CENTRAL DOS TORNEIOS</Text>
      <Text style={styles.title}>Sua próxima temporada começa aqui.</Text>
      <Text style={styles.description}>
        Crie competições, organize clubes e acompanhe cada resultado em um só lugar.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dashboardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginBottom: 22,
  },
  brandIcon: {
    alignItems: 'center',
    backgroundColor: '#1A3A46',
    borderColor: '#355263',
    borderRadius: 16,
    borderWidth: 1,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  brandIconText: {
    fontSize: 24,
  },
  brandIdentity: {
    flex: 1,
    minWidth: 0,
  },
  signOutButton: {
    borderColor: '#294357',
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  welcomeCard: {
    alignItems: 'center',
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 164,
    overflow: 'hidden',
    padding: 22,
  },
  welcomeCopy: {
    flex: 1,
    minWidth: 0,
  },
  welcomeEyebrow: {
    color: '#A8D96C',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  welcomeTitle: {
    color: '#F6F8F3',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 13,
  },
  welcomeSubtitle: {
    color: '#B6C2CC',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
    maxWidth: 320,
  },
  profileBadge: {
    alignItems: 'center',
    backgroundColor: '#A8D96C',
    borderColor: '#D5F4AE',
    borderRadius: 30,
    borderWidth: 2,
    height: 58,
    justifyContent: 'center',
    marginLeft: 12,
    width: 58,
  },
  profileInitial: {
    color: '#071A2B',
    fontSize: 24,
    fontWeight: '800',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  summaryCard: {
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    minWidth: 0,
    padding: 13,
  },
  summaryDot: {
    borderRadius: 4,
    height: 7,
    marginBottom: 10,
    width: 7,
  },
  summaryDotGreen: {
    backgroundColor: '#A8D96C',
  },
  summaryDotBlue: {
    backgroundColor: '#7ABBDD',
  },
  summaryDotGold: {
    backgroundColor: '#F2C66D',
  },
  summaryValue: {
    color: '#F6F8F3',
    fontSize: 24,
    fontWeight: '800',
  },
  summaryLabel: {
    color: '#B6C2CC',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  upcomingList: {
    gap: 12,
  },
  matchCard: {
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  matchCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  matchTournament: {
    color: '#B6C2CC',
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    marginRight: 10,
  },
  scheduledBadge: {
    backgroundColor: '#1A3A46',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  scheduledBadgeText: {
    color: '#A8D96C',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  matchup: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  matchTeamCard: {
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  matchTeamName: {
    color: '#F6F8F3',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
    maxWidth: '100%',
  },
  versus: {
    alignItems: 'center',
    marginHorizontal: 8,
    width: 34,
  },
  versusText: {
    color: '#8293A0',
    fontSize: 12,
    fontWeight: '800',
  },
  versusLine: {
    backgroundColor: '#365265',
    height: 1,
    marginTop: 7,
    width: 24,
  },
  matchDate: {
    color: '#8293A0',
    fontSize: 11,
    marginTop: 15,
    textAlign: 'center',
  },
  finishConfirmation: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  confirmText: {
    color: '#F3B1A2',
    flexBasis: '100%',
    fontSize: 11,
  },
  finishText: {
    color: '#A8D96C',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
  },
  subtleText: {
    color: '#B6C2CC',
    fontSize: 12,
    marginTop: 8,
  },
  historyCard: {
    alignItems: 'center',
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 15,
  },
  historyIcon: {
    alignItems: 'center',
    backgroundColor: '#1A3A46',
    borderRadius: 13,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  historyIconText: {
    color: '#A8D96C',
    fontSize: 19,
    fontWeight: '800',
  },
  historyBadge: {
    color: '#A8D96C',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  safeArea: {
    backgroundColor: '#071A2B',
    flex: 1,
  },
  container: {
    alignSelf: 'center',
    maxWidth: 760,
    paddingHorizontal: 24,
    paddingBottom: 48,
    paddingTop: 28,
    width: '100%',
  },
  initializing: {
    color: '#B6C2CC',
    fontSize: 13,
    marginTop: 24,
  },
  eyebrow: {
    color: '#A8D96C',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.8,
  },
  title: {
    color: '#F6F8F3',
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 39,
    marginTop: 18,
    maxWidth: 440,
  },
  description: {
    color: '#B6C2CC',
    fontSize: 16,
    lineHeight: 24,
    marginTop: 12,
    maxWidth: 500,
  },
  accountRow: {
    alignItems: 'center',
    borderBottomColor: '#1C3A4E',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
    paddingBottom: 16,
  },
  accountEmail: {
    color: '#B6C2CC',
    flex: 1,
    fontSize: 14,
    marginRight: 12,
  },
  link: {
    color: '#A8D96C',
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeading: {
    marginBottom: 20,
    marginTop: 28,
  },
  sectionEyebrow: {
    color: '#A8D96C',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  sectionTitle: {
    color: '#F6F8F3',
    fontSize: 25,
    fontWeight: '800',
    marginTop: 6,
  },
  card: {
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
  },
  cardTitle: {
    color: '#F6F8F3',
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    backgroundColor: '#071A2B',
    borderColor: '#294357',
    borderRadius: 10,
    borderWidth: 1,
    color: '#F6F8F3',
    fontSize: 16,
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  fieldLabel: {
    color: '#B6C2CC',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 18,
  },
  formatList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  formatOption: {
    borderColor: '#365265',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  formatOptionSelected: {
    backgroundColor: '#A8D96C',
    borderColor: '#A8D96C',
  },
  formatText: {
    color: '#D5E0E6',
    fontSize: 13,
  },
  formatTextSelected: {
    color: '#071A2B',
    fontWeight: '700',
  },
  error: {
    color: '#FF8B8B',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 12,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#A8D96C',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 48,
  },
  primaryButtonText: {
    color: '#071A2B',
    fontSize: 16,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.6,
  },
  listHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    marginTop: 30,
  },
  listLoader: {
    padding: 28,
  },
  emptyCard: {
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  emptyTitle: {
    color: '#F6F8F3',
    fontSize: 17,
    fontWeight: '700',
  },
  emptyText: {
    color: '#B6C2CC',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  tournamentList: {
    gap: 12,
  },
  tournamentCard: {
    alignItems: 'center',
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 16,
  },
  tournamentIcon: {
    alignItems: 'center',
    backgroundColor: '#1A3A46',
    borderRadius: 14,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  trophy: {
    color: '#A8D96C',
    fontSize: 22,
  },
  tournamentInfo: {
    flex: 1,
    minWidth: 0,
  },
  tournamentName: {
    color: '#F6F8F3',
    fontSize: 16,
    fontWeight: '700',
  },
  tournamentMeta: {
    color: '#B6C2CC',
    fontSize: 13,
    marginTop: 3,
  },
  shareCode: {
    color: '#A8D96C',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 8,
  },
  archiveButton: {
    padding: 6,
  },
  archiveText: {
    color: '#F3B1A2',
    fontSize: 12,
  },
});
