import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { AuthForm } from '@src/components/auth/AuthForm';
import { ClubCrest } from '@src/components/clubs/ClubCrest';
import { SectionCard, StatusMessage } from '@src/components/layout/AdminPage';
import { useAuth } from '@src/contexts/AuthContext';
import { availableThemes, useAppTheme } from '@src/contexts/ThemeContext';
import { useTournaments } from '@src/hooks/useTournaments';
import {
  listRecentMatches,
  listTodayMatches,
  UpcomingMatch,
} from '@src/repositories/dashboardRepository';
import { getSupabaseConfigurationError } from '@src/services/supabase/client';
import {
  Tournament,
  TournamentSettings,
  tournamentFormats,
  TournamentFormat,
} from '@src/types/tournament';
import { getErrorMessage } from '@src/utils/errors';

export default function TournamentsScreen() {
  const { session, loading: authLoading, error: authError, signOut } = useAuth();
  const { theme } = useAppTheme();

  if (authError && !session) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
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
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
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
  const router = useRouter();
  const { theme, selectTheme, error: themeError, clearError } = useAppTheme();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { tournaments, loading, error, refresh, addTournament, archive, complete, update } =
    useTournaments(userId);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('round_robin');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [finishConfirmId, setFinishConfirmId] = useState<string | null>(null);
  const [editingTournament, setEditingTournament] = useState<Tournament | null>(null);
  const [upcomingState, setUpcomingState] = useState<{
    key: string;
    matches: UpcomingMatch[];
  } | null>(null);
  const [upcomingFailure, setUpcomingFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [recentState, setRecentState] = useState<{
    key: string;
    matches: UpcomingMatch[];
  } | null>(null);
  const [recentFailure, setRecentFailure] = useState<{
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
  const recentTournaments = useMemo(
    () =>
      tournaments.filter(
        (tournament) =>
          tournament.status === 'active' || tournament.status === 'completed'
      ),
    [tournaments]
  );
  const recentTournamentsKey = recentTournaments
    .map((tournament) => `${tournament.id}:${tournament.status}`)
    .join('|');

  useEffect(() => {
    if (loading) {
      return;
    }

    let active = true;
    void listTodayMatches(activeTournaments)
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
                : 'Não foi possível carregar os jogos de hoje.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [activeTournaments, activeTournamentsKey, loading]);

  useEffect(() => {
    if (loading) {
      return;
    }

    let active = true;
    void listRecentMatches(recentTournaments)
      .then((matches) => {
        if (active) {
          setRecentState({ key: recentTournamentsKey, matches });
          setRecentFailure(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setRecentFailure({
            key: recentTournamentsKey,
            message: getErrorMessage(loadError, 'Não foi possível carregar as partidas recentes.'),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [loading, recentTournaments, recentTournamentsKey]);

  const upcomingMatches =
    upcomingState?.key === activeTournamentsKey ? upcomingState.matches : [];
  const upcomingError =
    upcomingFailure?.key === activeTournamentsKey ? upcomingFailure.message : null;
  const upcomingLoading =
    !loading &&
    activeTournaments.length > 0 &&
    upcomingState?.key !== activeTournamentsKey &&
    upcomingError === null;
  const recentMatches =
    recentState?.key === recentTournamentsKey ? recentState.matches : [];
  const recentError =
    recentFailure?.key === recentTournamentsKey ? recentFailure.message : null;
  const recentLoading =
    !loading &&
    recentTournaments.length > 0 &&
    recentState?.key !== recentTournamentsKey &&
    recentError === null;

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
      router.push('/matches');
    } catch (createError) {
      setFormError(getErrorMessage(createError, 'Não foi possível criar o torneio.'));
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
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.dashboardHeader}>
          <View
            style={[
              styles.brandIcon,
              { backgroundColor: theme.accentSoft, borderColor: theme.border },
            ]}>
            <Text style={styles.brandIconText}>⚽</Text>
          </View>
          <View style={styles.brandIdentity}>
            <Text style={[styles.eyebrow, { color: theme.accent }]}>
              COPA FÁCIL
            </Text>
            <Text numberOfLines={1} style={[styles.accountEmail, { color: theme.mutedText }]}>
              {email ?? 'Sua temporada esportiva'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir menu da conta"
            onPress={() => setAccountMenuOpen(true)}
            style={[
              styles.profileBadge,
              styles.profileBadgeSmall,
              { backgroundColor: theme.accent, borderColor: theme.raisedSurface },
            ]}>
            <Text style={[styles.profileInitial, { color: theme.accentText }]}>
              {displayName.charAt(0).toUpperCase()}
            </Text>
          </Pressable>
        </View>

        <SectionCard
          title="Novo campeonato"
          subtitle="Comece pelo nome e pelo formato. Depois, cadastre os clubes e monte as partidas.">
          <TextInput
            onChangeText={setName}
            placeholder="Nome do campeonato"
            placeholderTextColor={theme.mutedText}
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
                  style={[
                    styles.formatOption,
                    { borderColor: theme.border },
                    selected && { backgroundColor: theme.accent, borderColor: theme.accent },
                  ]}>
                  <Text
                    style={[
                      styles.formatText,
                      { color: theme.mutedText },
                      selected && { color: theme.accentText, fontWeight: '700' },
                    ]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.formatHint, { color: theme.mutedText }]}>
            {format === 'round_robin'
              ? 'Todos se enfrentam e a classificação é por pontos.'
              : format === 'knockout'
                ? 'Eliminatórias: quem perde sai da disputa.'
                : 'Os clubes jogam em grupos antes da fase eliminatória.'}
          </Text>
          {formError && <StatusMessage error>{formError}</StatusMessage>}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void create()}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: theme.accent },
              pressed && styles.pressed,
              busy && styles.disabled,
            ]}>
            {busy ? (
              <ActivityIndicator color={theme.accentText} />
            ) : (
              <Text style={[styles.primaryButtonText, { color: theme.accentText }]}>
                Criar e configurar
              </Text>
            )}
          </Pressable>
        </SectionCard>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>EM CAMPO</Text>
            <Text style={styles.sectionTitle}>Jogos de hoje</Text>
          </View>
        </View>
        {upcomingLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.listLoader} />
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
        ) : activeTournaments.length > 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Sem partidas marcadas para hoje</Text>
            <Text style={styles.emptyText}>
              As partidas programadas para hoje aparecerão aqui, com horários e escudos.
            </Text>
          </View>
        ) : null}

        {recentTournaments.length > 0 && (
          <>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionEyebrow}>RESULTADOS</Text>
                <Text style={styles.sectionTitle}>Partidas recentes</Text>
              </View>
              <Text style={[styles.recentCount, { color: theme.mutedText }]}>
                ÚLTIMAS 3
              </Text>
            </View>
            {recentLoading ? (
              <ActivityIndicator color={theme.accent} style={styles.listLoader} />
            ) : recentError ? (
              <View style={styles.emptyCard}>
                <Text style={styles.error}>{recentError}</Text>
              </View>
            ) : recentMatches.length > 0 ? (
              <View style={styles.upcomingList}>
                {recentMatches.map((match) => (
                  <UpcomingMatchCard key={match.id} match={match} />
                ))}
              </View>
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Os resultados aparecerão aqui</Text>
                <Text style={styles.emptyText}>
                  Finalize ou inicie partidas para acompanhar os três resultados mais recentes.
                </Text>
              </View>
            )}
          </>
        )}

        {error && <StatusMessage error>{error}</StatusMessage>}

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>SEUS CAMPEONATOS</Text>
            <Text style={styles.sectionTitle}>Em andamento</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <Text style={[styles.link, { color: theme.accent }]}>Atualizar</Text>
          </Pressable>
        </View>
        {loading ? (
          <ActivityIndicator color={theme.accent} style={styles.listLoader} />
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
                onEdit={() => setEditingTournament(tournament)}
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
                  onEdit={() => setEditingTournament(tournament)}
                />
              ))}
            </View>
          </>
        )}

        {completedTournaments.length > 0 && (
          <>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionEyebrow}>MEMÓRIA DA TEMPORADA</Text>
                <Text style={styles.sectionTitle}>Histórico</Text>
              </View>
            </View>
            <View style={styles.tournamentList}>
              {completedTournaments.map((tournament) => (
                <HistoryTournamentCard key={tournament.id} tournament={tournament} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
      <Modal
        animationType="fade"
        transparent
        visible={accountMenuOpen}
        onRequestClose={() => {
          setAccountMenuOpen(false);
          clearError();
        }}>
        <View style={styles.accountModal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar menu da conta"
            onPress={() => {
              setAccountMenuOpen(false);
              clearError();
            }}
            style={styles.modalBackdrop}
          />
          <View
            style={[
              styles.accountMenu,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}>
            <Text style={[styles.menuTitle, { color: theme.text }]}>Olá, {displayName}</Text>
            <Text numberOfLines={1} style={[styles.menuEmail, { color: theme.mutedText }]}>
              {email ?? 'Sua conta'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setAccountMenuOpen(false);
                router.push('./sponsors');
              }}
              style={[styles.menuAction, { borderColor: theme.border }]}>
              <Text style={[styles.menuActionText, { color: theme.text }]}>
                Patrocinadores
              </Text>
              <Text style={[styles.menuChevron, { color: theme.accent }]}>›</Text>
            </Pressable>
            <Text style={[styles.themeLabel, { color: theme.mutedText }]}>
              TEMA DO APLICATIVO
            </Text>
            <View style={styles.themeOptions}>
              {availableThemes.map((option) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: option.name === theme.name }}
                  key={option.name}
                  onPress={() =>
                    void selectTheme(option.name).catch(() => undefined)
                  }
                  style={[
                    styles.themeOption,
                    {
                      backgroundColor: option.surface,
                      borderColor:
                        option.name === theme.name ? theme.accent : option.border,
                    },
                  ]}>
                  <View
                    style={[styles.themeSwatch, { backgroundColor: option.accent }]}
                  />
                  <Text style={[styles.themeOptionText, { color: option.text }]}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {themeError && (
              <Pressable onPress={clearError}>
                <StatusMessage error>{themeError}</StatusMessage>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setAccountMenuOpen(false);
                void logOut();
              }}
              style={[
                styles.menuAction,
                styles.logoutAction,
                { borderColor: theme.border },
              ]}>
              <Text style={[styles.menuActionText, { color: theme.danger }]}>
                Sair da conta
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <TournamentEditorModal
        key={editingTournament?.id ?? 'tournament-editor'}
        tournament={editingTournament}
        busy={busy}
        onClose={() => setEditingTournament(null)}
        onSave={async (input) => {
          setBusy(true);
          setFormError(null);
          try {
            if (!editingTournament) {
              return;
            }
            await update(editingTournament.id, input);
            setEditingTournament(null);
          } finally {
            setBusy(false);
          }
        }}
      />
    </SafeAreaView>
  );
}

function TournamentEditorModal({
  tournament,
  busy,
  onClose,
  onSave,
}: {
  tournament: Tournament | null;
  busy: boolean;
  onClose: () => void;
  onSave: (input: {
    name: string;
    points_win: number;
    points_draw: number;
    points_loss: number;
    settings: TournamentSettings;
  }) => Promise<void>;
}) {
  const { theme } = useAppTheme();
  const initialSettings = tournament?.settings ?? {};
  const [name, setName] = useState(tournament?.name ?? '');
  const [customFormatName, setCustomFormatName] = useState(
    initialSettings.custom_format_name ?? ''
  );
  const [rules, setRules] = useState(initialSettings.rules ?? '');
  const [pointsWin, setPointsWin] = useState(String(tournament?.points_win ?? 3));
  const [pointsDraw, setPointsDraw] = useState(String(tournament?.points_draw ?? 1));
  const [pointsLoss, setPointsLoss] = useState(String(tournament?.points_loss ?? 0));
  const [groupCount, setGroupCount] = useState(String(initialSettings.group_count ?? 2));
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState(
    String(initialSettings.qualifiers_per_group ?? 2)
  );
  const [returnLeg, setReturnLeg] = useState(initialSettings.return_leg ?? false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const activeTournament = tournament;
  if (!activeTournament) {
    return null;
  }

  const canEditCompetitionSettings = activeTournament.status === 'draft';

  async function save() {
    if (!tournament) {
      return;
    }
    const currentTournament = tournament;
    const parsedPoints = [pointsWin, pointsDraw, pointsLoss].map(Number);
    if (!name.trim()) {
      setSaveError('Informe o nome do torneio.');
      return;
    }
    if (
      parsedPoints.some(
        (value) => !Number.isInteger(value) || value < 0 || value > 20
      )
    ) {
      setSaveError('Cada pontuação deve ser um número inteiro entre 0 e 20.');
      return;
    }
    if (customFormatName.trim().length > 60 || rules.trim().length > 1000) {
      setSaveError('O nome personalizado deve ter até 60 caracteres e as regras até 1.000.');
      return;
    }

    const parsedGroups = Number(groupCount);
    const parsedQualifiers = Number(qualifiersPerGroup);
    if (
      currentTournament.format === 'groups_knockout' &&
      canEditCompetitionSettings &&
      (!Number.isInteger(parsedGroups) ||
        parsedGroups < 2 ||
        parsedGroups > 32 ||
        !Number.isInteger(parsedQualifiers) ||
        parsedQualifiers < 1 ||
        parsedQualifiers > 32)
    ) {
      setSaveError('Informe de 2 a 32 grupos e de 1 a 32 classificados por grupo.');
      return;
    }

    const settings: TournamentSettings = {
      ...currentTournament.settings,
      custom_format_name: customFormatName.trim() || undefined,
      rules: rules.trim() || undefined,
      ...(canEditCompetitionSettings
        ? {
            return_leg: returnLeg,
            ...(currentTournament.format === 'groups_knockout'
              ? {
                  group_count: parsedGroups,
                  qualifiers_per_group: parsedQualifiers,
                }
              : {}),
          }
        : {}),
    };

    setSaveError(null);
    try {
      await onSave({
        name: name.trim(),
        points_win: parsedPoints[0],
        points_draw: parsedPoints[1],
        points_loss: parsedPoints[2],
        settings,
      });
    } catch (error) {
      setSaveError(getErrorMessage(error, 'Não foi possível salvar as configurações.'));
    }
  }

  return (
    <Modal
      animationType="slide"
      transparent
      visible
      onRequestClose={onClose}>
      <View style={styles.editorModal}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar edição de torneio"
          onPress={onClose}
          style={styles.editorBackdrop}
        />
        <View
          style={[
            styles.editorCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={[styles.menuTitle, { color: theme.text }]}>Editar torneio</Text>
            <Text style={[styles.menuEmail, { color: theme.mutedText }]}>
              {canEditCompetitionSettings
                ? 'Personalize o formato, a pontuação e as regras antes de iniciar.'
                : 'A temporada já começou. Só é possível alterar nome e regras.'}
            </Text>
            <TextInput
              accessibilityLabel="Nome do torneio"
              editable={!busy}
              onChangeText={setName}
              placeholder="Nome do torneio"
              placeholderTextColor={theme.mutedText}
              style={[styles.editorInput, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
              value={name}
            />
            <TextInput
              accessibilityLabel="Nome personalizado do formato"
              editable={!busy}
              onChangeText={setCustomFormatName}
              placeholder="Nome personalizado do formato (opcional)"
              placeholderTextColor={theme.mutedText}
              style={[styles.editorInput, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
              value={customFormatName}
            />
            <TextInput
              accessibilityLabel="Regras do torneio"
              editable={!busy}
              multiline
              onChangeText={setRules}
              placeholder="Regras e observações (opcional)"
              placeholderTextColor={theme.mutedText}
              style={[
                styles.editorInput,
                styles.editorRulesInput,
                { backgroundColor: theme.input, borderColor: theme.border, color: theme.text },
              ]}
              value={rules}
            />
            {canEditCompetitionSettings && (
              <>
                <Text style={[styles.editorSectionLabel, { color: theme.accent }]}>
                  PONTUAÇÃO · PADRÃO 3 / 1 / 0
                </Text>
                <View style={styles.editorScoreRow}>
                  <EditorNumberField label="Vitória" value={pointsWin} onChange={setPointsWin} theme={theme} />
                  <EditorNumberField label="Empate" value={pointsDraw} onChange={setPointsDraw} theme={theme} />
                  <EditorNumberField label="Derrota" value={pointsLoss} onChange={setPointsLoss} theme={theme} />
                </View>
                {tournament.format === 'groups_knockout' && (
                  <>
                    <Text style={[styles.editorSectionLabel, { color: theme.accent }]}>
                      FASE DE GRUPOS
                    </Text>
                    <View style={styles.editorScoreRow}>
                      <EditorNumberField label="Grupos" value={groupCount} onChange={setGroupCount} theme={theme} />
                      <EditorNumberField
                        label="Classificados por grupo"
                        value={qualifiersPerGroup}
                        onChange={setQualifiersPerGroup}
                        theme={theme}
                      />
                    </View>
                  </>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: returnLeg }}
                  onPress={() => setReturnLeg((current) => !current)}
                  style={[
                    styles.editorToggle,
                    { backgroundColor: theme.accentSoft, borderColor: theme.border },
                  ]}>
                  <Text style={[styles.editorToggleText, { color: theme.text }]}>
                    {returnLeg ? '✓ ' : ''}Turno e returno nas fases de grupos
                  </Text>
                </Pressable>
              </>
            )}
            {saveError && <Text style={[styles.editorError, { color: theme.danger }]}>{saveError}</Text>}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void save()}
              style={[styles.editorSaveButton, { backgroundColor: theme.accent }, busy && styles.disabled]}>
              {busy ? (
                <ActivityIndicator color={theme.accentText} />
              ) : (
                <Text style={[styles.editorSaveText, { color: theme.accentText }]}>
                  Salvar alterações
                </Text>
              )}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.editorCancelButton}>
              <Text style={[styles.link, { color: theme.accent }]}>Cancelar</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function EditorNumberField({
  label,
  value,
  onChange,
  theme,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  theme: ReturnType<typeof useAppTheme>['theme'];
}) {
  return (
    <View style={styles.editorNumberField}>
      <Text style={[styles.editorNumberLabel, { color: theme.mutedText }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType="number-pad"
        onChangeText={onChange}
        style={[styles.editorInput, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
        value={value}
      />
    </View>
  );
}

function UpcomingMatchCard({ match }: { match: UpcomingMatch }) {
  const { theme } = useAppTheme();
  const scheduledAt = match.starts_at
    ? new Date(match.starts_at).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : `Rodada ${match.round_number} · horário a definir`;

  return (
    <View style={[styles.matchCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.matchCardHeader}>
        <Text numberOfLines={1} style={[styles.matchTournament, { color: theme.mutedText }]}>
          {match.tournament_name}
        </Text>
        <View style={styles.scheduledBadge}>
          <Text style={styles.scheduledBadgeText}>
            {match.status === 'live' ? 'AO VIVO' : match.status === 'finished' ? 'ENCERRADO' : 'HOJE'}
          </Text>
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
          <Text style={[styles.versusText, { color: theme.accent }]}>
            {match.status === 'scheduled'
              ? 'VS'
              : `${match.home_score ?? 0} : ${match.away_score ?? 0}`}
          </Text>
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
      <Text style={[styles.matchDate, { color: theme.mutedText }]}>{scheduledAt}</Text>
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
  onEdit,
}: {
  tournament: Tournament;
  confirmFinish: boolean;
  disabled: boolean;
  onRequestFinish: () => void;
  onCancelFinish: () => void;
  onFinish: () => void;
  onEdit: () => void;
}) {
  const { theme } = useAppTheme();
  const formatLabel =
    tournamentFormats.find((item) => item.value === tournament.format)?.label ??
    tournament.format;

  return (
    <View style={[styles.tournamentCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.tournamentIcon, { backgroundColor: theme.accentSoft }]}>
        <Text style={[styles.trophy, { color: theme.accent }]}>★</Text>
      </View>
      <View style={styles.tournamentInfo}>
        <Text numberOfLines={1} style={[styles.tournamentName, { color: theme.text }]}>{tournament.name}</Text>
        <Text style={[styles.tournamentMeta, { color: theme.mutedText }]}>{formatLabel} · Ativo</Text>
        <Text style={[styles.shareCode, { color: theme.accent }]}>CÓDIGO: {tournament.share_code.toUpperCase()}</Text>
        <Pressable accessibilityRole="button" disabled={disabled} onPress={onEdit}>
          <Text style={[styles.finishText, { color: theme.accent }]}>Editar torneio</Text>
        </Pressable>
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
  onEdit,
}: {
  tournament: Tournament;
  onArchive: () => void;
  onEdit: () => void;
}) {
  const { theme } = useAppTheme();

  return (
    <View style={[styles.tournamentCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.tournamentIcon, { backgroundColor: theme.accentSoft }]}>
        <Text style={[styles.trophy, { color: theme.accent }]}>✦</Text>
      </View>
      <View style={styles.tournamentInfo}>
        <Text numberOfLines={1} style={[styles.tournamentName, { color: theme.text }]}>{tournament.name}</Text>
        <Text style={[styles.tournamentMeta, { color: theme.mutedText }]}>Em preparação · Adicione clubes em Partidas</Text>
        <Pressable accessibilityRole="button" onPress={onEdit}>
          <Text style={[styles.finishText, { color: theme.accent }]}>Editar torneio</Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={onArchive} style={styles.archiveButton}>
        <Text style={styles.archiveText}>Arquivar</Text>
      </Pressable>
    </View>
  );
}

function HistoryTournamentCard({ tournament }: { tournament: Tournament }) {
  const { theme } = useAppTheme();
  const year = new Date(tournament.created_at).getFullYear();
  return (
    <View style={[styles.historyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.historyIcon, { backgroundColor: theme.accentSoft }]}>
        <Text style={[styles.historyIconText, { color: theme.accent }]}>✓</Text>
      </View>
      <View style={styles.tournamentInfo}>
        <Text numberOfLines={1} style={[styles.tournamentName, { color: theme.text }]}>{tournament.name}</Text>
        <Text style={[styles.tournamentMeta, { color: theme.mutedText }]}>
          {year} · {tournamentFormats.find((item) => item.value === tournament.format)?.label ?? tournament.format}
        </Text>
      </View>
      <Text style={[styles.historyBadge, { color: theme.accent }]}>FINALIZADO</Text>
    </View>
  );
}

function BrandHeader() {
  const { theme } = useAppTheme();

  return (
    <View>
      <Text style={[styles.eyebrow, { color: theme.accent }]}>COPA FÁCIL</Text>
      <Text style={[styles.title, { color: theme.text }]}>Seu campeonato, sem complicação.</Text>
      <Text style={[styles.description, { color: theme.mutedText }]}>
        Crie a competição, monte os jogos e acompanhe os resultados.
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
    backgroundColor: '#E8F3EB',
    borderColor: '#CDD8D0',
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
    borderColor: '#DDE5DE',
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  welcomeCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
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
    color: '#21834D',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  welcomeTitle: {
    color: '#17221A',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 13,
  },
  welcomeSubtitle: {
    color: '#66736A',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
    maxWidth: 320,
  },
  profileBadge: {
    alignItems: 'center',
    backgroundColor: '#21834D',
    borderColor: '#D4E9D7',
    borderRadius: 30,
    borderWidth: 2,
    height: 58,
    justifyContent: 'center',
    marginLeft: 12,
    width: 58,
  },
  profileBadgeSmall: {
    height: 44,
    marginLeft: 0,
    width: 44,
  },
  profileInitial: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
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
    backgroundColor: '#21834D',
  },
  summaryDotBlue: {
    backgroundColor: '#4D8DAA',
  },
  summaryDotGold: {
    backgroundColor: '#F2C66D',
  },
  summaryValue: {
    color: '#17221A',
    fontSize: 24,
    fontWeight: '800',
  },
  summaryLabel: {
    color: '#66736A',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  upcomingList: {
    gap: 12,
  },
  matchCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  matchCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  matchTournament: {
    color: '#66736A',
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    marginRight: 10,
  },
  scheduledBadge: {
    backgroundColor: '#E8F3EB',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  scheduledBadgeText: {
    color: '#21834D',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  matchup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'space-between',
    marginTop: 18,
  },
  matchTeamCard: {
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  matchTeamName: {
    color: '#17221A',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
    maxWidth: '100%',
  },
  versus: {
    alignItems: 'center',
    flexShrink: 0,
    width: 48,
  },
  versusText: {
    color: '#7B877F',
    fontSize: 12,
    fontWeight: '800',
  },
  versusLine: {
    backgroundColor: '#CDD8D0',
    height: 1,
    marginTop: 7,
    width: 24,
  },
  matchDate: {
    color: '#7B877F',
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
    color: '#B83E3E',
    flexBasis: '100%',
    fontSize: 11,
  },
  finishText: {
    color: '#21834D',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
  },
  subtleText: {
    color: '#66736A',
    fontSize: 12,
    marginTop: 8,
  },
  historyCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 15,
  },
  historyIcon: {
    alignItems: 'center',
    backgroundColor: '#E8F3EB',
    borderRadius: 13,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  historyIconText: {
    color: '#21834D',
    fontSize: 19,
    fontWeight: '800',
  },
  historyBadge: {
    color: '#21834D',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  safeArea: {
    backgroundColor: '#FFFFFF',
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
    color: '#66736A',
    fontSize: 13,
    marginTop: 24,
  },
  eyebrow: {
    color: '#21834D',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.8,
  },
  title: {
    color: '#17221A',
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 39,
    marginTop: 18,
    maxWidth: 440,
  },
  description: {
    color: '#66736A',
    fontSize: 16,
    lineHeight: 24,
    marginTop: 12,
    maxWidth: 500,
  },
  accountRow: {
    alignItems: 'center',
    borderBottomColor: '#DDE5DE',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
    paddingBottom: 16,
  },
  accountEmail: {
    color: '#66736A',
    flex: 1,
    fontSize: 14,
    marginRight: 12,
  },
  link: {
    color: '#21834D',
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    marginTop: 28,
  },
  sectionEyebrow: {
    color: '#21834D',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  sectionTitle: {
    color: '#17221A',
    fontSize: 25,
    fontWeight: '800',
    marginTop: 6,
  },
  recentCount: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
  },
  cardTitle: {
    color: '#17221A',
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
    borderRadius: 10,
    borderWidth: 1,
    color: '#17221A',
    fontSize: 16,
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  fieldLabel: {
    color: '#66736A',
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
    borderColor: '#CDD8D0',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  formatOptionSelected: {
    backgroundColor: '#21834D',
    borderColor: '#21834D',
  },
  formatText: {
    color: '#38463D',
    fontSize: 13,
  },
  formatHint: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  formatTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  error: {
    color: '#B83E3E',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 12,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#21834D',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 48,
  },
  primaryButtonText: {
    color: '#FFFFFF',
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
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  emptyTitle: {
    color: '#17221A',
    fontSize: 17,
    fontWeight: '700',
  },
  emptyText: {
    color: '#66736A',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  tournamentList: {
    gap: 12,
  },
  tournamentCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE5DE',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 16,
  },
  tournamentIcon: {
    alignItems: 'center',
    backgroundColor: '#E8F3EB',
    borderRadius: 14,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  trophy: {
    color: '#21834D',
    fontSize: 22,
  },
  tournamentInfo: {
    flex: 1,
    minWidth: 0,
  },
  tournamentName: {
    color: '#17221A',
    fontSize: 16,
    fontWeight: '700',
  },
  tournamentMeta: {
    color: '#66736A',
    fontSize: 13,
    marginTop: 3,
  },
  shareCode: {
    color: '#21834D',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 8,
  },
  archiveButton: {
    padding: 6,
  },
  archiveText: {
    color: '#B83E3E',
    fontSize: 12,
  },
  accountModal: {
    flex: 1,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  accountMenu: {
    alignSelf: 'flex-end',
    borderRadius: 18,
    borderWidth: 1,
    marginRight: 18,
    marginTop: 62,
    maxWidth: 380,
    padding: 18,
    width: '92%',
  },
  menuTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  menuEmail: {
    fontSize: 12,
    marginTop: 3,
  },
  menuAction: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 15,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  menuActionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  menuChevron: {
    fontSize: 23,
    lineHeight: 24,
  },
  themeLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 18,
  },
  themeOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 9,
  },
  themeOption: {
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    minHeight: 38,
    paddingHorizontal: 9,
  },
  themeSwatch: {
    borderRadius: 5,
    height: 10,
    width: 10,
  },
  themeOptionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  logoutAction: {
    justifyContent: 'center',
  },
  editorModal: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
  },
  editorBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  editorCard: {
    alignSelf: 'center',
    borderRadius: 20,
    borderWidth: 1,
    maxHeight: '90%',
    maxWidth: 540,
    padding: 20,
    width: '100%',
  },
  editorInput: {
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
    marginTop: 12,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  editorRulesInput: {
    minHeight: 88,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  editorSectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginTop: 18,
  },
  editorScoreRow: {
    flexDirection: 'row',
    gap: 8,
  },
  editorNumberField: {
    flex: 1,
    minWidth: 0,
  },
  editorNumberLabel: {
    fontSize: 11,
    marginTop: 8,
  },
  editorToggle: {
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 14,
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  editorToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  editorError: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },
  editorSaveButton: {
    alignItems: 'center',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 46,
  },
  editorSaveText: {
    fontSize: 14,
    fontWeight: '800',
  },
  editorCancelButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
  },
});
