import { useState } from 'react';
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
import { usePlayers } from '@src/hooks/usePlayers';
import { Club } from '@src/types/club';

export default function ClubsScreen() {
  return (
    <ProtectedAdminRoute
      title="Clubes"
      description="Monte sua biblioteca de clubes e mantenha os elencos organizados."
      renderContent={(ownerId) => <ClubManager ownerId={ownerId} />}
    />
  );
}

function ClubManager({ ownerId }: { ownerId: string }) {
  const formStyles = useFormStyles();
  const { clubs, loading, error, addClub, editClub, removeClub } = useClubs(ownerId);
  const { players } = usePlayers(ownerId);
  const [name, setName] = useState('');
  const [rosterLimit, setRosterLimit] = useState('26');
  const [editingClub, setEditingClub] = useState<Club | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function startEdit(club: Club) {
    setEditingClub(club);
    setName(club.name);
    setRosterLimit(String(club.roster_limit));
    setConfirmDeleteId(null);
    setFormError(null);
  }

  function resetForm() {
    setEditingClub(null);
    setName('');
    setRosterLimit('26');
    setFormError(null);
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
    try {
      if (editingClub) {
        await editClub(editingClub.id, trimmedName, parsedLimit);
      } else {
        await addClub(trimmedName, parsedLimit);
      }
      resetForm();
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar o clube.');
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
        subtitle="O limite do elenco começa em 26 jogadores e pode ser ajustado por clube.">
        <TextInput
          autoCapitalize="words"
          onChangeText={setName}
          placeholder="Nome do clube"
          placeholderTextColor="#8293A0"
          style={formStyles.input}
          value={name}
        />
        <TextInput
          keyboardType="number-pad"
          onChangeText={setRosterLimit}
          placeholder="Limite do elenco (26)"
          placeholderTextColor="#8293A0"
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
            <ActivityIndicator color="#071A2B" />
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
          <ActivityIndicator color="#A8D96C" style={styles.loader} />
        ) : clubs.length === 0 ? (
          <StatusMessage>Nenhum clube cadastrado. Crie o primeiro acima.</StatusMessage>
        ) : (
          clubs.map((club) => {
            const playerCount = players.filter((player) => player.club_id === club.id).length;
            const initials = club.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part.charAt(0))
              .join('')
              .toUpperCase();
            return (
              <View key={club.id} style={formStyles.row}>
                <View style={formStyles.avatar}>
                  <Text style={formStyles.avatarText}>{initials}</Text>
                </View>
                <View style={formStyles.rowInfo}>
                  <Text numberOfLines={1} style={formStyles.rowTitle}>{club.name}</Text>
                  <Text style={formStyles.rowMeta}>
                    {playerCount}/{club.roster_limit} jogadores
                  </Text>
                  {confirmDeleteId === club.id && (
                    <Text style={styles.confirmText}>
                      Confirmar exclusão? Clubes usados em torneios não podem ser removidos.
                    </Text>
                  )}
                </View>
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
            );
          })
        )}
      </SectionCard>
    </>
  );
}

const styles = StyleSheet.create({
  loader: {
    marginTop: 22,
  },
  confirmText: {
    color: '#F3B1A2',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
});
