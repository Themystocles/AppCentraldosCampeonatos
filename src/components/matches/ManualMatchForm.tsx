import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ClubCrest } from '@src/components/clubs/ClubCrest';
import { DateTimeField } from '@src/components/inputs/DateTimeField';
import { StatusMessage, useFormStyles } from '@src/components/layout/AdminPage';
import { useAppTheme } from '@src/contexts/ThemeContext';
import type { Match, TournamentClub } from '@src/types/match';

export type ManualMatchInput = {
  roundNumber: number;
  groupName: string | null;
  homeTeamId: string;
  awayTeamId: string;
  startsAt: string | null;
};

type ManualMatchFormProps = {
  participants: TournamentClub[];
  matches: Match[];
  groupNames: string[];
  grouped: boolean;
  disabled: boolean;
  onCreate: (input: ManualMatchInput) => Promise<boolean>;
};

export function ManualMatchForm({
  participants,
  matches,
  groupNames,
  grouped,
  disabled,
  onCreate,
}: ManualMatchFormProps) {
  const formStyles = useFormStyles();
  const { theme } = useAppTheme();
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [roundChoice, setRoundChoice] = useState<number | null>(null);
  const [homeTeamId, setHomeTeamId] = useState<string | null>(null);
  const [awayTeamId, setAwayTeamId] = useState<string | null>(null);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roundMatches = matches.filter((match) => match.group_name === selectedGroup);
  const latestRound = Math.max(0, ...roundMatches.map((match) => match.round_number));
  const nextRound = latestRound + 1;
  const roundNumber = roundChoice ?? nextRound;
  const roundOptions = useMemo(
    () => Array.from({ length: nextRound }, (_, index) => index + 1),
    [nextRound]
  );
  const availableTeams = participants.filter(
    (team) => selectedGroup === null || team.group_name === selectedGroup
  );
  const canCreate =
    homeTeamId !== null &&
    awayTeamId !== null &&
    homeTeamId !== awayTeamId &&
    availableTeams.length >= 2 &&
    !busy &&
    !disabled;

  async function submit() {
    if (!canCreate || !homeTeamId || !awayTeamId) {
      setError('Escolha dois clubes diferentes para criar a partida.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const created = await onCreate({
        roundNumber,
        groupName: selectedGroup,
        homeTeamId,
        awayTeamId,
        startsAt,
      });
      if (created) {
        setHomeTeamId(null);
        setAwayTeamId(null);
        setStartsAt(null);
        setRoundChoice(null);
      }
    } finally {
      setBusy(false);
    }
  }

  function selectHome(teamId: string) {
    setHomeTeamId(teamId);
    if (awayTeamId === teamId) {
      setAwayTeamId(null);
    }
  }

  function selectAway(teamId: string) {
    setAwayTeamId(teamId);
    if (homeTeamId === teamId) {
      setHomeTeamId(null);
    }
  }

  return (
    <View style={[styles.container, { borderColor: theme.border }]}>
      <Text style={[styles.title, { color: theme.text }]}>Montar partida manualmente</Text>
      <Text style={[styles.subtitle, { color: theme.mutedText }]}>
        Selecione a rodada, os dois clubes e quando o jogo será disputado.
      </Text>

      {grouped && (
        <>
          <Text style={styles.sectionLabel}>FASE OU CHAVE</Text>
          <View style={styles.chipList}>
            <SelectionChip
              label="Mata-mata"
              selected={selectedGroup === null}
              disabled={disabled || busy}
              onPress={() => {
                setSelectedGroup(null);
                setRoundChoice(null);
                setHomeTeamId(null);
                setAwayTeamId(null);
              }}
            />
            {groupNames.map((groupName) => (
              <SelectionChip
                key={groupName}
                label={groupName}
                selected={selectedGroup === groupName}
                disabled={disabled || busy}
                onPress={() => {
                  setSelectedGroup(groupName);
                  setRoundChoice(null);
                  setHomeTeamId(null);
                  setAwayTeamId(null);
                }}
              />
            ))}
          </View>
        </>
      )}

      <Text style={styles.sectionLabel}>RODADA</Text>
      <View style={styles.chipList}>
        {roundOptions.map((round) => (
          <SelectionChip
            key={round}
            label={`Rodada ${round}`}
            selected={roundNumber === round}
            disabled={disabled || busy}
            onPress={() => setRoundChoice(round)}
          />
        ))}
      </View>

      <TeamSelector
        label="MANDANTE"
        teams={availableTeams.filter((team) => team.id !== awayTeamId)}
        selectedTeamId={homeTeamId}
        disabled={disabled || busy}
        onSelect={selectHome}
      />
      <Text style={[styles.vsLabel, { color: theme.mutedText }]}>CONTRA</Text>
      <TeamSelector
        label="VISITANTE"
        teams={availableTeams.filter((team) => team.id !== homeTeamId)}
        selectedTeamId={awayTeamId}
        disabled={disabled || busy}
        onSelect={selectAway}
      />

      {availableTeams.length < 2 && (
        <StatusMessage>
          Para esta chave, são necessários pelo menos dois clubes participantes.
        </StatusMessage>
      )}

      <View style={styles.dateField}>
        <DateTimeField
          label="Data e hora do jogo"
          mode="datetime"
          value={startsAt}
          onChange={setStartsAt}
          clearable
          disabled={disabled || busy}
        />
      </View>

      {error && <StatusMessage error>{error}</StatusMessage>}
      <Pressable
        accessibilityRole="button"
        disabled={!canCreate}
        onPress={() => void submit()}
        style={[
          formStyles.primaryButton,
          (!canCreate || busy) && formStyles.disabled,
        ]}>
        {busy ? (
          <ActivityIndicator color={theme.accentText} />
        ) : (
          <Text style={formStyles.primaryButtonText}>Adicionar partida à rodada</Text>
        )}
      </Pressable>
      {matches.length === 0 && (
        <Text style={[styles.note, { color: theme.mutedText }]}>
          Você também pode gerar a tabela automaticamente. Escolha um dos dois caminhos antes de criar a primeira partida.
        </Text>
      )}
    </View>
  );
}

function SelectionChip({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const formStyles = useFormStyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[formStyles.chip, selected && formStyles.selectedChip, disabled && formStyles.disabled]}>
      <Text style={[formStyles.chipText, selected && formStyles.selectedChipText]}>{label}</Text>
    </Pressable>
  );
}

function TeamSelector({
  label,
  teams,
  selectedTeamId,
  disabled,
  onSelect,
}: {
  label: string;
  teams: TournamentClub[];
  selectedTeamId: string | null;
  disabled: boolean;
  onSelect: (teamId: string) => void;
}) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.teamSelector}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.teamList}>
        {teams.map((team) => {
          const selected = team.id === selectedTeamId;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              key={team.id}
              onPress={() => onSelect(team.id)}
              style={[
                styles.teamOption,
                {
                  backgroundColor: selected ? theme.accentSoft : theme.surface,
                  borderColor: selected ? theme.accent : theme.border,
                },
                disabled && styles.disabledOption,
              ]}>
              <ClubCrest
                name={team.club_name_snapshot}
                path={team.crest_path_snapshot}
                size={28}
              />
              <Text numberOfLines={1} style={[styles.teamName, { color: theme.text }]}>
                {team.club_name_snapshot}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
    padding: 14,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  sectionLabel: {
    color: '#66736A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginTop: 14,
    marginBottom: 6,
  },
  chipList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  teamSelector: {
    marginTop: 3,
  },
  teamList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  teamOption: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    maxWidth: '100%',
    minHeight: 44,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  teamName: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  vsLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 9,
  },
  dateField: {
    marginTop: 14,
  },
  note: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 9,
  },
  disabledOption: {
    opacity: 0.5,
  },
});
