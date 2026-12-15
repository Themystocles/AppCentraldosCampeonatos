import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ProtectedAdminRoute } from '@src/components/auth/ProtectedAdminRoute';
import { DateTimeField } from '@src/components/inputs/DateTimeField';
import { SectionCard, StatusMessage, useFormStyles } from '@src/components/layout/AdminPage';
import { useAppTheme } from '@src/contexts/ThemeContext';
import { useClubs } from '@src/hooks/useClubs';
import { usePlayers } from '@src/hooks/usePlayers';
import {
  listPlayerTournamentHistory,
  listPlayerTransferHistory,
  PlayerTournamentHistory,
  PlayerTransferHistory,
} from '@src/repositories/playerRepository';
import { Player } from '@src/types/club';
import { formatDateFieldValue, parseDateFieldValue } from '@src/utils/dateTime';

export default function PlayersScreen() {
  return (
    <ProtectedAdminRoute
      title="Jogadores"
      description="Cadastre atletas, acompanhe os elencos e registre transferências."
      renderContent={(ownerId) => <PlayerManager ownerId={ownerId} />}
    />
  );
}

export function PlayerManager({ ownerId }: { ownerId: string }) {
  const formStyles = useFormStyles();
  const { theme } = useAppTheme();
  const { clubs } = useClubs(ownerId);
  const { players, loading, error, addPlayer, editPlayer, removePlayer } =
    usePlayers(ownerId);
  const [name, setName] = useState('');
  const [position, setPosition] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [clubId, setClubId] = useState<string | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filterClubId, setFilterClubId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [history, setHistory] = useState<{
    playerId: string;
    tournaments: PlayerTournamentHistory[];
    transfers: PlayerTransferHistory[];
  } | null>(null);
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<{
    playerId: string;
    message: string;
  } | null>(null);

  const countsByClub = useMemo(() => {
    const counts = new Map<string, number>();
    for (const player of players) {
      if (player.club_id) {
        counts.set(player.club_id, (counts.get(player.club_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [players]);

  const visiblePlayers = useMemo(
    () =>
      filterClubId
        ? players.filter((player) => player.club_id === filterClubId)
        : players,
    [filterClubId, players]
  );

  function startEdit(player: Player) {
    setEditingPlayer(player);
    setName(player.name);
    setPosition(player.position ?? '');
    setBirthDate(player.birth_date ?? '');
    setClubId(player.club_id);
    setConfirmDeleteId(null);
    setFormError(null);
  }

  function resetForm() {
    setEditingPlayer(null);
    setName('');
    setPosition('');
    setBirthDate('');
    setClubId(null);
    setFormError(null);
  }

  async function savePlayer() {
    const trimmedName = name.trim();
    const trimmedDate = birthDate.trim();
    if (!trimmedName) {
      setFormError('Informe o nome do jogador.');
      return;
    }
    if (trimmedDate && !isValidBirthDate(trimmedDate)) {
      setFormError('Selecione uma data de nascimento válida, que não seja futura.');
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      const input = {
        name: trimmedName,
        position: position.trim() || null,
        birth_date: trimmedDate || null,
        club_id: clubId,
      };
      if (editingPlayer) {
        await editPlayer(editingPlayer.id, input);
      } else {
        await addPlayer(input);
      }
      resetForm();
    } catch (saveError) {
      setFormError(
        saveError instanceof Error
          ? saveError.message
          : 'Não foi possível salvar o jogador.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function deletePlayer(playerId: string) {
    setBusy(true);
    setFormError(null);
    try {
      await removePlayer(playerId);
      setConfirmDeleteId(null);
    } catch (deleteError) {
      setFormError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Não foi possível excluir o jogador.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleHistory(playerId: string) {
    if (history?.playerId === playerId) {
      setHistory(null);
      setHistoryError(null);
      return;
    }

    setHistoryLoadingId(playerId);
    setHistoryError(null);
    try {
      const [tournaments, transfers] = await Promise.all([
        listPlayerTournamentHistory(ownerId, playerId),
        listPlayerTransferHistory(ownerId, playerId),
      ]);
      setHistory({ playerId, tournaments, transfers });
    } catch (loadError) {
      setHistoryError({
        playerId,
        message:
          loadError instanceof Error
            ? loadError.message
            : 'Não foi possível carregar o histórico do jogador.',
      });
    } finally {
      setHistoryLoadingId(null);
    }
  }

  function selectClub(nextClubId: string | null) {
    const club = clubs.find((item) => item.id === nextClubId);
    const count = nextClubId ? countsByClub.get(nextClubId) ?? 0 : 0;
    const isFull =
      club !== undefined &&
      count >= club.roster_limit &&
      editingPlayer?.club_id !== nextClubId;

    if (isFull) {
      setFormError(`${club.name} já atingiu o limite de ${club.roster_limit} jogadores.`);
      return;
    }

    setClubId(nextClubId);
    setFormError(null);
  }

  return (
    <>
      <SectionCard
        title={editingPlayer ? 'Editar jogador' : 'Novo jogador'}
        subtitle="Trocar o clube atualiza o elenco. Os dados já copiados para torneios anteriores não mudam.">
        <TextInput
          autoCapitalize="words"
          onChangeText={setName}
          placeholder="Nome completo"
          placeholderTextColor={theme.mutedText}
          style={formStyles.input}
          value={name}
        />
        <View style={styles.twoFields}>
          <TextInput
            autoCapitalize="words"
            onChangeText={setPosition}
            placeholder="Posição"
            placeholderTextColor={theme.mutedText}
            style={[formStyles.input, styles.field]}
            value={position}
          />
          <View style={styles.field}>
            <DateTimeField
              label="Nascimento"
              mode="date"
              value={birthDate || null}
              onChange={(value) => setBirthDate(value ?? '')}
              maximumDate={new Date()}
              disabled={busy}
            />
          </View>
        </View>
        <Text style={styles.fieldLabel}>CLUBE ATUAL</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: clubId === null }}
            onPress={() => selectClub(null)}
            style={[formStyles.chip, clubId === null && formStyles.selectedChip]}>
            <Text
              style={[
                formStyles.chipText,
                clubId === null && formStyles.selectedChipText,
              ]}>
              Sem clube
            </Text>
          </Pressable>
          {clubs.map((club) => {
            const count = countsByClub.get(club.id) ?? 0;
            const selected = clubId === club.id;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                key={club.id}
                onPress={() => selectClub(club.id)}
                style={[formStyles.chip, selected && formStyles.selectedChip]}>
                <Text
                  style={[
                    formStyles.chipText,
                    selected && formStyles.selectedChipText,
                  ]}>
                  {club.name} {count}/{club.roster_limit}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {formError && <StatusMessage error>{formError}</StatusMessage>}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void savePlayer()}
          style={({ pressed }) => [
            formStyles.primaryButton,
            pressed && formStyles.pressed,
            busy && formStyles.disabled,
          ]}>
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={formStyles.primaryButtonText}>
              {editingPlayer ? 'Salvar alterações' : 'Cadastrar jogador'}
            </Text>
          )}
        </Pressable>
        {editingPlayer && (
          <Pressable
            accessibilityRole="button"
            onPress={resetForm}
            style={formStyles.subtleButton}>
            <Text style={formStyles.subtleText}>Cancelar edição</Text>
          </Pressable>
        )}
      </SectionCard>

      <SectionCard title={`Elenco · ${visiblePlayers.length}`}>
        {(error || formError) && <StatusMessage error>{error ?? formError}</StatusMessage>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setFilterClubId(null)}
            style={[formStyles.chip, filterClubId === null && formStyles.selectedChip]}>
            <Text
              style={[
                formStyles.chipText,
                filterClubId === null && formStyles.selectedChipText,
              ]}>
              Todos
            </Text>
          </Pressable>
          {clubs.map((club) => (
            <Pressable
              accessibilityRole="button"
              key={club.id}
              onPress={() => setFilterClubId(club.id)}
              style={[
                formStyles.chip,
                filterClubId === club.id && formStyles.selectedChip,
              ]}>
              <Text
                style={[
                  formStyles.chipText,
                  filterClubId === club.id && formStyles.selectedChipText,
                ]}>
                {club.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        {loading ? (
          <ActivityIndicator color={theme.accent} style={styles.loader} />
        ) : visiblePlayers.length === 0 ? (
          <StatusMessage>Nenhum jogador nesta lista ainda.</StatusMessage>
        ) : (
          visiblePlayers.map((player) => {
            const clubName = clubs.find((club) => club.id === player.club_id)?.name;
            return (
              <View key={player.id}>
                <View style={formStyles.row}>
                  <View style={formStyles.avatar}>
                    <Text style={formStyles.avatarText}>
                      {player.name.trim().charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={formStyles.rowInfo}>
                    <Text numberOfLines={1} style={formStyles.rowTitle}>{player.name}</Text>
                    <Text style={formStyles.rowMeta}>
                      {[
                        player.position,
                        clubName ?? 'Sem clube',
                        formatDateFieldValue(player.birth_date, 'date'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: history?.playerId === player.id }}
                      onPress={() => void toggleHistory(player.id)}
                      style={styles.historyToggle}>
                      {historyLoadingId === player.id ? (
                        <ActivityIndicator color={theme.accent} size="small" />
                      ) : (
                        <Text style={styles.historyToggleText}>
                          {history?.playerId === player.id ? 'Ocultar histórico' : 'Ver histórico'}
                        </Text>
                      )}
                    </Pressable>
                    {confirmDeleteId === player.id && (
                      <Text style={styles.confirmText}>Confirmar exclusão do jogador?</Text>
                    )}
                  </View>
                  {confirmDeleteId === player.id ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void deletePlayer(player.id)}
                        style={formStyles.dangerButton}>
                        <Text style={formStyles.dangerText}>Confirmar</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDeleteId(null)}
                        style={formStyles.subtleButton}>
                        <Text style={formStyles.subtleText}>Cancelar</Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => startEdit(player)}
                        style={formStyles.subtleButton}>
                        <Text style={formStyles.subtleText}>Editar</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDeleteId(player.id)}
                        style={formStyles.dangerButton}>
                        <Text style={formStyles.dangerText}>Excluir</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              {history?.playerId === player.id && (
                <View style={styles.historyBox}>
                  <Text style={styles.historyHeading}>Participações em torneios</Text>
                  {history.tournaments.length === 0 ? (
                    <Text style={styles.historyEmpty}>Nenhuma participação registrada.</Text>
                  ) : (
                    history.tournaments.map((entry) => (
                      <View key={entry.tournament_id} style={styles.historyEntry}>
                        <Text style={styles.historyName}>{entry.tournament_name}</Text>
                        <Text style={styles.historyDetails}>
                          {entry.club_name}
                          {entry.position ? ` · ${entry.position}` : ''}
                          {' · '}
                          {entry.goals} gols · {entry.assists} assistências ·{' '}
                          {entry.substitutions} substituições · {entry.yellow_cards} amarelos ·{' '}
                          {entry.red_cards} vermelhos
                          {' · '}
                          {entry.tournament_status === 'completed'
                            ? 'Finalizado'
                            : entry.tournament_status === 'active'
                              ? 'Em andamento'
                              : 'Em preparação'}
                        </Text>
                      </View>
                    ))
                  )}
                  <Text style={styles.historyHeading}>Transferências</Text>
                  {history.transfers.length === 0 ? (
                    <Text style={styles.historyEmpty}>Nenhuma transferência registrada.</Text>
                  ) : (
                    history.transfers.map((transfer) => (
                      <View key={transfer.id} style={styles.historyEntry}>
                        <Text style={styles.historyName}>
                          {transfer.from_club_name_snapshot ?? 'Sem clube'}
                          {' → '}
                          {transfer.to_club_name_snapshot ?? 'Sem clube'}
                        </Text>
                        <Text style={styles.historyDetails}>
                          {new Date(transfer.transferred_at).toLocaleDateString('pt-BR')}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              )}
              {historyError?.playerId === player.id && (
                <StatusMessage error>{historyError.message}</StatusMessage>
              )}
              </View>
            );
          })
        )}
      </SectionCard>
    </>
  );
}

function isValidBirthDate(value: string): boolean {
  const date = parseDateFieldValue(value, 'date');
  if (!date) {
    return false;
  }
  const today = new Date();
  return date <= new Date(today.getFullYear(), today.getMonth(), today.getDate());
}

const styles = StyleSheet.create({
  twoFields: {
    flexDirection: 'row',
    gap: 10,
  },
  field: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    color: '#66736A',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 18,
  },
  loader: {
    marginTop: 22,
  },
  confirmText: {
    color: '#B83E3E',
    fontSize: 12,
    marginTop: 6,
  },
  historyToggle: {
    alignSelf: 'flex-start',
    marginTop: 7,
    minHeight: 24,
  },
  historyToggleText: {
    color: '#21834D',
    fontSize: 11,
    fontWeight: '700',
  },
  historyBox: {
    backgroundColor: '#0B2030',
    borderColor: '#DDE5DE',
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
    padding: 14,
  },
  historyHeading: {
    color: '#21834D',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 6,
  },
  historyEntry: {
    borderTopColor: '#DDE5DE',
    borderTopWidth: 1,
    paddingVertical: 9,
  },
  historyName: {
    color: '#17221A',
    fontSize: 13,
    fontWeight: '600',
  },
  historyDetails: {
    color: '#66736A',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  historyEmpty: {
    color: '#7B877F',
    fontSize: 12,
    marginBottom: 8,
  },
});
