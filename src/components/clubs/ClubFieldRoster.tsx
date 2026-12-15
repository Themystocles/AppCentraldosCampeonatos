import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { StatusMessage } from '@src/components/layout/AdminPage';
import { useAppTheme } from '@src/contexts/ThemeContext';
import type { Club, Player } from '@src/types/club';
import { getErrorMessage } from '@src/utils/errors';

const fieldRows = [
  [
    { key: 'left-wing', label: 'PE', position: 'Ponta esquerda' },
    { key: 'striker', label: 'CA', position: 'Centroavante' },
    { key: 'right-wing', label: 'PD', position: 'Ponta direita' },
  ],
  [
    { key: 'left-mid', label: 'ME', position: 'Meia esquerda' },
    { key: 'center-mid', label: 'MC', position: 'Meio-campista central' },
    { key: 'right-mid', label: 'MD', position: 'Meia direita' },
  ],
  [
    { key: 'left-back', label: 'LE', position: 'Lateral esquerdo' },
    { key: 'left-center-back', label: 'ZAG', position: 'Zagueiro esquerdo' },
    { key: 'right-center-back', label: 'ZAG', position: 'Zagueiro direito' },
    { key: 'right-back', label: 'LD', position: 'Lateral direito' },
  ],
  [{ key: 'goalkeeper', label: 'GOL', position: 'Goleiro' }],
] as const;

const fieldPositions = fieldRows.flat();

function PlayerSilhouette({ color }: { color: string }) {
  return (
    <View style={styles.silhouette}>
      <View style={[styles.silhouetteHead, { backgroundColor: color }]} />
      <View style={[styles.silhouetteBody, { backgroundColor: color }]} />
      <View style={[styles.silhouetteArms, { backgroundColor: color }]} />
      <View style={[styles.silhouetteLeftLeg, { backgroundColor: color }]} />
      <View style={[styles.silhouetteRightLeg, { backgroundColor: color }]} />
    </View>
  );
}

export function ClubFieldRoster({
  club,
  clubs,
  players,
  onAssignPlayer,
  disabled,
}: {
  club: Club;
  clubs: Club[];
  players: Player[];
  onAssignPlayer: (player: Player, position: string | null) => Promise<void>;
  disabled: boolean;
}) {
  const { theme } = useAppTheme();
  const [activePositionKey, setActivePositionKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTransferPlayerId, setPendingTransferPlayerId] = useState<string | null>(null);

  const clubPlayers = useMemo(
    () => players.filter((player) => player.club_id === club.id),
    [club.id, players]
  );
  const pendingTransferPlayer =
    players.find((player) => player.id === pendingTransferPlayerId) ?? null;
  const activePosition = fieldPositions.find(({ key }) => key === activePositionKey) ?? null;
  const currentPlayer = activePosition
    ? clubPlayers.find((player) => player.position === activePosition.position) ?? null
    : null;
  const playersWithoutFieldPosition = clubPlayers.filter(
    (player) => !fieldPositions.some(({ position }) => player.position === position)
  );

  async function assignPlayer(player: Player, position: string | null) {
    if (player.club_id !== club.id && clubPlayers.length >= club.roster_limit) {
      setError(`O elenco atingiu o limite de ${club.roster_limit} jogadores.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onAssignPlayer(player, position);
      setActivePositionKey(null);
      setPendingTransferPlayerId(null);
    } catch (assignError) {
      setError(getErrorMessage(assignError, 'Não foi possível atualizar o elenco.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.container, { borderColor: theme.border, backgroundColor: theme.raisedSurface }]}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: theme.text }]}>Elenco no campo</Text>
          <Text style={[styles.subtitle, { color: theme.mutedText }]}>
            Toque em uma posição e escolha um jogador cadastrado.
          </Text>
        </View>
        <Text style={[styles.rosterCount, { color: theme.mutedText }]}>
          {clubPlayers.length}/{club.roster_limit}
        </Text>
      </View>

      <View style={styles.pitch}>
        <View pointerEvents="none" style={styles.centerLine} />
        <View pointerEvents="none" style={styles.centerCircle} />
        <View pointerEvents="none" style={[styles.penaltyArea, styles.penaltyAreaTop]} />
        <View pointerEvents="none" style={[styles.goalArea, styles.goalAreaTop]} />
        <View pointerEvents="none" style={[styles.penaltyArea, styles.penaltyAreaBottom]} />
        <View pointerEvents="none" style={[styles.goalArea, styles.goalAreaBottom]} />
        <View style={styles.pitchRows}>
          {fieldRows.map((row) => (
            <View
              key={row[0].key}
              style={[styles.fieldRow, row.length === 4 && styles.defenseFieldRow]}>
              {row.map((fieldPosition) => {
                const player =
                  clubPlayers.find((item) => item.position === fieldPosition.position) ?? null;
                const selected = activePositionKey === fieldPosition.key;
                return (
                  <Pressable
                    accessibilityLabel={`${fieldPosition.position}: ${player?.name ?? 'Escolher jogador'}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: disabled || saving }}
                    disabled={disabled || saving}
                    key={fieldPosition.key}
                    onPress={() => {
                      setPendingTransferPlayerId(null);
                      setActivePositionKey((current) =>
                        current === fieldPosition.key ? null : fieldPosition.key
                      );
                    }}
                    style={[
                      styles.fieldSlot,
                      row.length === 4 && styles.defenseFieldSlot,
                      selected && styles.selectedFieldSlot,
                    ]}>
                    <View
                      style={[
                        styles.playerMarker,
                        {
                          backgroundColor: player ? '#F4F8F4' : 'rgba(255,255,255,0.18)',
                          borderColor: selected ? '#FFFFFF' : 'rgba(255,255,255,0.55)',
                          borderWidth: selected ? 2 : 1,
                        },
                      ]}>
                      <PlayerSilhouette color={player ? '#21834D' : '#FFFFFF'} />
                    </View>
                    <Text
                      style={[
                        styles.positionLabel,
                        { color: '#FFFFFF' },
                      ]}>
                      {fieldPosition.label}
                    </Text>
                    {player && (
                      <Text numberOfLines={2} style={styles.slotPlayerName}>
                        {player.name}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {activePosition && (
        <View style={[styles.playerChoices, { borderTopColor: theme.border }]}>
          <Text style={[styles.choiceTitle, { color: theme.text }]}>
            Jogadores para {activePosition.position}
          </Text>
          {players.length === 0 ? (
            <StatusMessage>
              Nenhum jogador cadastrado. Cadastre jogadores para escolher quem entra no clube.
            </StatusMessage>
          ) : (
            <View style={styles.choiceList}>
              {players.map((player) => {
                const currentClub = clubs.find((item) => item.id === player.club_id);
                const transferRequired = Boolean(player.club_id && player.club_id !== club.id);
                return (
                  <Pressable
                    accessibilityRole="button"
                    disabled={disabled || saving}
                    key={player.id}
                    onPress={() => {
                      if (transferRequired) {
                        setPendingTransferPlayerId(player.id);
                      } else {
                        void assignPlayer(player, activePosition.position);
                      }
                    }}
                    style={[styles.playerChoice, { borderBottomColor: theme.border }]}>
                    <View style={[styles.choiceMarker, { backgroundColor: theme.raisedSurface }]}>
                      <PlayerSilhouette color={theme.accent} />
                    </View>
                    <View style={styles.playerChoiceInfo}>
                      <Text style={[styles.choiceName, { color: theme.text }]}>{player.name}</Text>
                      <Text style={[styles.choiceMeta, { color: theme.mutedText }]}>
                        {transferRequired
                          ? `Transferir de ${currentClub?.name ?? 'outro clube'}`
                          : player.club_id === club.id
                            ? player.position ?? 'No elenco · sem posição'
                            : 'Sem clube'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
              {currentPlayer && (
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled || saving}
                  onPress={() => void assignPlayer(currentPlayer, null)}
                  style={styles.clearPosition}>
                  <Text style={[styles.clearPositionText, { color: theme.mutedText }]}>
                    Limpar posição
                  </Text>
                </Pressable>
              )}
            </View>
          )}
          {pendingTransferPlayer && (
            <View style={[styles.transferConfirm, { backgroundColor: theme.surface }]}>
              <Text style={[styles.transferText, { color: theme.text }]}>
                {pendingTransferPlayer.name} será transferido de{' '}
                {clubs.find((item) => item.id === pendingTransferPlayer.club_id)?.name ??
                  'outro clube'}{' '}
                para {club.name}.
              </Text>
              <View style={styles.transferActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled || saving}
                  onPress={() =>
                    void assignPlayer(pendingTransferPlayer, activePosition.position)
                  }
                  style={[styles.transferButton, { backgroundColor: theme.accent }]}>
                  <Text style={[styles.transferButtonText, { color: theme.accentText }]}>
                    Confirmar transferência
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setPendingTransferPlayerId(null)}
                  style={[styles.cancelTransferButton, { borderColor: theme.border }]}>
                  <Text style={[styles.cancelTransferText, { color: theme.mutedText }]}>
                    Cancelar
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}

      {playersWithoutFieldPosition.length > 0 && (
        <Text style={[styles.unpositioned, { color: theme.mutedText }]}>
          Sem posição no campo: {playersWithoutFieldPosition.map((player) => player.name).join(', ')}
        </Text>
      )}
      {saving && <ActivityIndicator color={theme.accent} style={styles.loader} />}
      {error && <StatusMessage error>{error}</StatusMessage>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    padding: 12,
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  headingCopy: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  rosterCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  pitch: {
    backgroundColor: '#21834D',
    borderColor: '#64A77B',
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 12,
    minHeight: 330,
    overflow: 'hidden',
    padding: 8,
    position: 'relative',
  },
  centerLine: {
    backgroundColor: 'rgba(255,255,255,0.4)',
    height: 1,
    left: 0,
    position: 'absolute',
    right: 0,
    top: '50%',
  },
  centerCircle: {
    alignSelf: 'center',
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 28,
    borderWidth: 1,
    height: 56,
    marginTop: -28,
    position: 'absolute',
    top: '50%',
    width: 56,
  },
  penaltyArea: {
    borderColor: 'rgba(255,255,255,0.42)',
    borderWidth: 1,
    height: 42,
    left: '18%',
    position: 'absolute',
    width: '64%',
  },
  penaltyAreaTop: {
    top: 0,
  },
  goalArea: {
    borderColor: 'rgba(255,255,255,0.42)',
    borderWidth: 1,
    height: 18,
    left: '36%',
    position: 'absolute',
    width: '28%',
  },
  goalAreaTop: {
    top: 0,
  },
  penaltyAreaBottom: {
    bottom: 0,
  },
  goalAreaBottom: {
    bottom: 0,
  },
  pitchRows: {
    flex: 1,
    justifyContent: 'space-between',
    minHeight: 312,
  },
  fieldRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  defenseFieldRow: {
    paddingHorizontal: 2,
  },
  fieldSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 70,
    paddingHorizontal: 1,
    paddingVertical: 3,
    width: 68,
  },
  defenseFieldSlot: {
    width: 54,
  },
  selectedFieldSlot: {
    opacity: 0.9,
  },
  playerMarker: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  silhouette: {
    height: 28,
    position: 'relative',
    width: 24,
  },
  silhouetteHead: {
    borderRadius: 5,
    height: 9,
    left: 8,
    position: 'absolute',
    top: 0,
    width: 9,
  },
  silhouetteBody: {
    borderRadius: 4,
    height: 11,
    left: 9,
    position: 'absolute',
    top: 8,
    width: 7,
  },
  silhouetteArms: {
    borderRadius: 3,
    height: 4,
    left: 2,
    position: 'absolute',
    top: 11,
    width: 21,
  },
  silhouetteLeftLeg: {
    borderRadius: 2,
    height: 10,
    left: 7,
    position: 'absolute',
    top: 18,
    transform: [{ rotate: '10deg' }],
    width: 4,
  },
  silhouetteRightLeg: {
    borderRadius: 2,
    height: 10,
    left: 14,
    position: 'absolute',
    top: 18,
    transform: [{ rotate: '-10deg' }],
    width: 4,
  },
  positionLabel: {
    fontSize: 9,
    fontWeight: '900',
    marginTop: 2,
  },
  slotPlayerName: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'center',
    width: '100%',
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 2,
  },
  playerChoices: {
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 10,
  },
  choiceTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  choiceList: {
    marginTop: 4,
  },
  playerChoice: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 9,
    minHeight: 54,
    paddingVertical: 6,
  },
  choiceMarker: {
    alignItems: 'center',
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  playerChoiceInfo: {
    flex: 1,
  },
  choiceName: {
    fontSize: 12,
    fontWeight: '700',
  },
  choiceMeta: {
    fontSize: 10,
    marginTop: 2,
  },
  transferConfirm: {
    borderRadius: 10,
    marginTop: 10,
    padding: 10,
  },
  transferText: {
    fontSize: 12,
    lineHeight: 17,
  },
  transferActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 9,
  },
  transferButton: {
    alignItems: 'center',
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 10,
  },
  transferButtonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cancelTransferButton: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 10,
  },
  cancelTransferText: {
    fontSize: 11,
    fontWeight: '700',
  },
  clearPosition: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 2,
  },
  clearPositionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  unpositioned: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 10,
  },
  loader: {
    marginTop: 12,
  },
});
