import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { ImagePickerAsset } from 'expo-image-picker';

import { ProtectedAdminRoute } from '@src/components/auth/ProtectedAdminRoute';
import { ClubCrest } from '@src/components/clubs/ClubCrest';
import { ClubFieldRoster } from '@src/components/clubs/ClubFieldRoster';
import { SectionCard, StatusMessage, useFormStyles } from '@src/components/layout/AdminPage';
import { useAppTheme } from '@src/contexts/ThemeContext';
import { useClubs } from '@src/hooks/useClubs';
import { usePlayers } from '@src/hooks/usePlayers';
import { PlayerManager } from '@src/screens/PlayersScreen';
import { removeClubCrest, uploadClubCrest } from '@src/repositories/clubRepository';
import { Club, Player } from '@src/types/club';
import { getErrorMessage } from '@src/utils/errors';

type DirectorySection = 'clubs' | 'players';

export default function ClubsScreen() {
  return (
    <ProtectedAdminRoute
      title="Cadastros"
      description="Organize clubes, escudos e jogadores em um só lugar."
      renderContent={(ownerId) => <DirectoryManager ownerId={ownerId} />}
    />
  );
}

function DirectoryManager({ ownerId }: { ownerId: string }) {
  const { theme } = useAppTheme();
  const formStyles = useFormStyles();
  const [section, setSection] = useState<DirectorySection>('clubs');

  return (
    <>
      <View style={styles.sectionPicker}>
        {([
          ['clubs', 'Clubes e escudos'],
          ['players', 'Jogadores'],
        ] as const).map(([value, label]) => {
          const selected = section === value;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={value}
              onPress={() => setSection(value)}
              style={[
                formStyles.chip,
                selected && formStyles.selectedChip,
                { borderColor: selected ? theme.accent : theme.border },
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
      {section === 'clubs' ? (
        <ClubManager ownerId={ownerId} />
      ) : (
        <PlayerManager ownerId={ownerId} />
      )}
    </>
  );
}

export function ClubManager({ ownerId }: { ownerId: string }) {
  const formStyles = useFormStyles();
  const { theme } = useAppTheme();
  const { clubs, loading, error, addClub, editClub, removeClub } = useClubs(ownerId);
  const { players, addPlayer, editPlayer } = usePlayers(ownerId);
  const [name, setName] = useState('');
  const [rosterLimit, setRosterLimit] = useState('26');
  const [crestAsset, setCrestAsset] = useState<ImagePickerAsset | null>(null);
  const [removeExistingCrest, setRemoveExistingCrest] = useState(false);
  const [editingClub, setEditingClub] = useState<Club | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedRosterClubId, setExpandedRosterClubId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function startEdit(club: Club) {
    setEditingClub(club);
    setName(club.name);
    setRosterLimit(String(club.roster_limit));
    setCrestAsset(null);
    setRemoveExistingCrest(false);
    setConfirmDeleteId(null);
    setFormError(null);
  }

  function resetForm() {
    setEditingClub(null);
    setName('');
    setRosterLimit('26');
    setCrestAsset(null);
    setRemoveExistingCrest(false);
    setFormError(null);
  }

  async function chooseCrest() {
    setFormError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!result.canceled) {
        setCrestAsset(result.assets[0]);
        setRemoveExistingCrest(false);
      }
    } catch (pickerError) {
      setFormError(getErrorMessage(pickerError, 'Não foi possível abrir suas fotos.'));
    }
  }

  async function saveClub() {
    const trimmedName = name.trim();
    const parsedLimit = Number(rosterLimit);
    if (!trimmedName) {
      setFormError('Informe o nome do clube.');
      return;
    }
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      setFormError('O limite do elenco deve ser um número entre 1 e 100.');
      return;
    }

    setBusy(true);
    setFormError(null);
    let uploadedPath: string | null = null;
    try {
      if (crestAsset) {
        uploadedPath = await uploadClubCrest(ownerId, crestAsset);
      }
      const crestPath =
        uploadedPath ?? (removeExistingCrest ? null : editingClub?.crest_path ?? null);
      if (editingClub) {
        await editClub(editingClub.id, trimmedName, parsedLimit, crestPath);
      } else {
        await addClub(trimmedName, parsedLimit, crestPath);
      }
      resetForm();
    } catch (saveError) {
      if (uploadedPath) {
        try {
          await removeClubCrest(uploadedPath);
        } catch (cleanupError) {
          setFormError(
            `${getErrorMessage(saveError, 'Não foi possível salvar o clube.')} A imagem enviada não pôde ser removida: ${getErrorMessage(cleanupError, 'erro desconhecido')}`
          );
          return;
        }
      }
      setFormError(getErrorMessage(saveError, 'Não foi possível salvar o clube.'));
    } finally {
      setBusy(false);
    }
  }

  async function deleteClub(clubId: string) {
    setBusy(true);
    setFormError(null);
    try {
      await removeClub(clubId);
      setConfirmDeleteId(null);
    } catch (deleteError) {
      setFormError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Não foi possível excluir o clube. Ele pode estar em uso.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionCard
        title={editingClub ? 'Editar clube' : 'Novo clube'}
        subtitle="Use PNG ou JPG até 5 MB. Se não tiver imagem, o app mostra um escudo genérico.">
        <View style={styles.crestPicker}>
          {crestAsset ? (
            <Image
              accessibilityLabel="Prévia do escudo do clube"
              resizeMode="contain"
              source={{ uri: crestAsset.uri }}
              style={[styles.crestPreview, { borderColor: theme.border }]}
            />
          ) : (
            <ClubCrest
              name={name || editingClub?.name || 'Clube'}
              path={removeExistingCrest ? null : editingClub?.crest_path ?? null}
              size={64}
            />
          )}
          <View style={styles.crestActions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void chooseCrest()}
              style={formStyles.subtleButton}>
              <Text style={formStyles.subtleText}>
                {crestAsset || editingClub?.crest_path ? 'Alterar escudo' : 'Escolher escudo'}
              </Text>
            </Pressable>
            {(crestAsset || (editingClub?.crest_path && !removeExistingCrest)) && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  setCrestAsset(null);
                  setRemoveExistingCrest(true);
                }}
                style={formStyles.subtleButton}>
                <Text style={formStyles.dangerText}>Usar escudo genérico</Text>
              </Pressable>
            )}
          </View>
        </View>
        <TextInput
          autoCapitalize="words"
          onChangeText={setName}
          placeholder="Nome do clube"
          placeholderTextColor={theme.mutedText}
          style={formStyles.input}
          value={name}
        />
        <TextInput
          keyboardType="number-pad"
          onChangeText={setRosterLimit}
          placeholder="Limite do elenco (26)"
          placeholderTextColor={theme.mutedText}
          style={formStyles.input}
          value={rosterLimit}
        />
        {formError && <StatusMessage error>{formError}</StatusMessage>}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void saveClub()}
          style={({ pressed }) => [
            formStyles.primaryButton,
            pressed && formStyles.pressed,
            busy && formStyles.disabled,
          ]}>
          {busy ? (
            <ActivityIndicator color={theme.accentText} />
          ) : (
            <Text style={formStyles.primaryButtonText}>
              {editingClub ? 'Salvar alterações' : 'Cadastrar clube'}
            </Text>
          )}
        </Pressable>
        {editingClub && (
          <Pressable
            accessibilityRole="button"
            onPress={resetForm}
            style={formStyles.subtleButton}>
            <Text style={formStyles.subtleText}>Cancelar edição</Text>
          </Pressable>
        )}
      </SectionCard>

      <SectionCard title={`Clubes cadastrados · ${clubs.length}`}>
        {(error || formError) && <StatusMessage error>{error ?? formError}</StatusMessage>}
        {loading ? (
          <ActivityIndicator color={theme.accent} style={styles.loader} />
        ) : clubs.length === 0 ? (
          <StatusMessage>Nenhum clube cadastrado. Crie o primeiro acima.</StatusMessage>
        ) : (
          clubs.map((club) => {
            const playerCount = players.filter((player) => player.club_id === club.id).length;
            return (
              <View key={club.id}>
                <View style={[formStyles.row, styles.clubIdentityRow]}>
                  <ClubCrest name={club.name} path={club.crest_path} size={46} />
                  <View style={formStyles.rowInfo}>
                    <Text numberOfLines={1} style={formStyles.rowTitle}>{club.name}</Text>
                    <Text style={formStyles.rowMeta}>
                      {playerCount}/{club.roster_limit} jogadores
                    </Text>
                  </View>
                </View>
                {confirmDeleteId === club.id && (
                  <Text style={[styles.confirmText, { color: theme.danger }]}>
                    Confirmar exclusão? Clubes usados em torneios não podem ser removidos.
                  </Text>
                )}
                <View style={styles.clubActions}>
                  {confirmDeleteId === club.id ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void deleteClub(club.id)}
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
                        accessibilityState={{ expanded: expandedRosterClubId === club.id }}
                        onPress={() =>
                          setExpandedRosterClubId((current) =>
                            current === club.id ? null : club.id
                          )
                        }
                        style={formStyles.subtleButton}>
                        <Text style={formStyles.subtleText}>
                          {expandedRosterClubId === club.id ? 'Fechar elenco' : 'Elenco'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => startEdit(club)}
                        style={formStyles.subtleButton}>
                        <Text style={formStyles.subtleText}>Editar</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDeleteId(club.id)}
                        style={formStyles.dangerButton}>
                        <Text style={formStyles.dangerText}>Excluir</Text>
                      </Pressable>
                    </>
                  )}
                </View>
                {expandedRosterClubId === club.id && (
                  <ClubRosterEditor
                    club={club}
                    clubs={clubs}
                    players={players}
                    onAddPlayer={addPlayer}
                    onAssignPlayer={(player, position) =>
                      editPlayer(player.id, {
                        name: player.name,
                        birth_date: player.birth_date,
                        club_id: club.id,
                        position,
                      })
                    }
                    disabled={busy}
                  />
                )}
              </View>
            );
          })
        )}
      </SectionCard>
    </>
  );
}

function ClubRosterEditor({
  club,
  clubs,
  players,
  onAddPlayer,
  onAssignPlayer,
  disabled,
}: {
  club: Club;
  clubs: Club[];
  players: Player[];
  onAddPlayer: (input: Pick<Player, 'name' | 'position' | 'birth_date' | 'club_id'>) => Promise<void>;
  onAssignPlayer: (player: Player, position: string | null) => Promise<void>;
  disabled: boolean;
}) {
  const formStyles = useFormStyles();
  const { theme } = useAppTheme();
  const [name, setName] = useState('');
  const [position, setPosition] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const rosterPlayers = players.filter((player) => player.club_id === club.id);

  async function addPlayer() {
    if (!name.trim()) {
      setError('Informe o nome do jogador.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onAddPlayer({
        name: name.trim(),
        position: position.trim() || null,
        birth_date: null,
        club_id: club.id,
      });
      setName('');
      setPosition('');
    } catch (addError) {
      setError(getErrorMessage(addError, 'Não foi possível cadastrar o jogador.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.clubRosterPanel}>
      <ClubFieldRoster
        club={club}
        clubs={clubs}
        players={players}
        onAssignPlayer={onAssignPlayer}
        disabled={disabled || busy}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showAddForm }}
        onPress={() => setShowAddForm((current) => !current)}
        style={formStyles.subtleButton}>
        <Text style={formStyles.subtleText}>
          {showAddForm ? 'Fechar cadastro' : 'Cadastrar jogador novo'}
        </Text>
      </Pressable>
      {showAddForm && (
        <>
          <View style={[styles.inlinePlayerForm, styles.newPlayerForm]}>
            <TextInput
              accessibilityLabel={`Nome do jogador do ${club.name}`}
              autoCapitalize="words"
              editable={!disabled && !busy}
              onChangeText={setName}
              placeholder="Nome do jogador"
              placeholderTextColor={theme.mutedText}
              style={[formStyles.input, styles.inlinePlayerName]}
              value={name}
            />
            <TextInput
              accessibilityLabel={`Posição do jogador do ${club.name}`}
              autoCapitalize="words"
              editable={!disabled && !busy}
              onChangeText={setPosition}
              placeholder="Posição (opcional)"
              placeholderTextColor={theme.mutedText}
              style={[formStyles.input, styles.inlinePlayerPosition]}
              value={position}
            />
          </View>
          {error && <StatusMessage error>{error}</StatusMessage>}
          <Pressable
            accessibilityRole="button"
            disabled={disabled || busy || rosterPlayers.length >= club.roster_limit}
            onPress={() => void addPlayer()}
            style={[
              styles.inlineAddPlayerButton,
              { backgroundColor: theme.accent },
              (disabled || busy || rosterPlayers.length >= club.roster_limit) &&
                styles.disabledButton,
            ]}>
            {busy ? (
              <ActivityIndicator color={theme.accentText} />
            ) : (
              <Text style={[styles.inlineAddPlayerText, { color: theme.accentText }]}>
                Adicionar ao elenco
              </Text>
            )}
          </Pressable>
        </>
      )}
      {rosterPlayers.length >= club.roster_limit && (
        <StatusMessage>O elenco atingiu o limite de {club.roster_limit} jogadores.</StatusMessage>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 16,
  },
  loader: {
    marginTop: 22,
  },
  confirmText: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  clubRosterPanel: {
    marginBottom: 8,
    marginLeft: 0,
    paddingBottom: 12,
  },
  clubIdentityRow: {
    marginBottom: 0,
    paddingBottom: 8,
  },
  clubActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginLeft: 54,
    marginTop: 2,
  },
  inlinePlayerForm: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  newPlayerForm: {
    marginTop: 10,
  },
  inlinePlayerName: {
    flex: 2,
    minWidth: 150,
  },
  inlinePlayerPosition: {
    flex: 1,
    minWidth: 100,
  },
  inlineAddPlayerButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 9,
    justifyContent: 'center',
    marginTop: 9,
    minHeight: 38,
    paddingHorizontal: 13,
  },
  inlineAddPlayerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.55,
  },
  crestPicker: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  crestPreview: {
    borderRadius: 14,
    borderWidth: 1,
    height: 64,
    width: 64,
  },
  crestActions: {
    alignItems: 'flex-start',
  },
});
