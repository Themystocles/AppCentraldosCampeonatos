import { getSupabaseClient } from '@src/services/supabase/client';
import { Player } from '@src/types/club';
import type { TournamentStatus } from '@src/types/tournament';

export type PlayerTournamentHistory = {
  tournament_id: string;
  tournament_name: string;
  tournament_status: TournamentStatus;
  club_name: string;
  position: string | null;
  goals: number;
  assists: number;
  substitutions: number;
  yellow_cards: number;
  red_cards: number;
};

export type PlayerTransferHistory = {
  id: string;
  player_name_snapshot: string;
  from_club_name_snapshot: string | null;
  to_club_name_snapshot: string | null;
  transferred_at: string;
};

type PlayerInput = Pick<Player, 'name' | 'club_id' | 'birth_date' | 'position'>;

const playerFields = 'id, owner_id, club_id, name, birth_date, position, created_at';

export async function listPlayers(ownerId: string): Promise<Player[]> {
  const { data, error } = await getSupabaseClient()
    .from('players')
    .select(playerFields)
    .eq('owner_id', ownerId)
    .order('name');

  if (error) {
    throw error;
  }

  return data as Player[];
}

export async function createPlayer(ownerId: string, input: PlayerInput): Promise<Player> {
  const { data, error } = await getSupabaseClient()
    .from('players')
    .insert({ ...input, owner_id: ownerId })
    .select(playerFields)
    .single();

  if (error) {
    throw error;
  }

  return data as Player;
}

export async function updatePlayer(
  ownerId: string,
  playerId: string,
  input: PlayerInput
): Promise<Player> {
  const { data, error } = await getSupabaseClient()
    .from('players')
    .update(input)
    .eq('id', playerId)
    .eq('owner_id', ownerId)
    .select(playerFields)
    .single();

  if (error) {
    throw error;
  }

  return data as Player;
}

export async function deletePlayer(ownerId: string, playerId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('players')
    .delete()
    .eq('id', playerId)
    .eq('owner_id', ownerId);

  if (error) {
    throw error;
  }
}

export async function listPlayerTournamentHistory(
  ownerId: string,
  playerId: string
): Promise<PlayerTournamentHistory[]> {
  const supabase = getSupabaseClient();
  const { data: snapshots, error: snapshotError } = await supabase
    .from('tournament_players')
    .select('id, tournament_id, team_id, position_snapshot')
    .eq('owner_id', ownerId)
    .eq('player_id', playerId);

  if (snapshotError) {
    throw snapshotError;
  }
  if (!snapshots.length) {
    return [];
  }

  const tournamentIds = [...new Set(snapshots.map((snapshot) => snapshot.tournament_id))];
  const teamIds = [...new Set(snapshots.map((snapshot) => snapshot.team_id))];
  const snapshotIds = snapshots.map((snapshot) => snapshot.id);
  const [
    { data: tournaments, error: tournamentsError },
    { data: teams, error: teamsError },
    { data: events, error: eventsError },
  ] =
    await Promise.all([
      supabase
        .from('tournaments')
        .select('id, name, status')
        .in('id', tournamentIds),
      supabase
        .from('tournament_clubs')
        .select('id, club_name_snapshot')
        .in('id', teamIds),
      supabase
        .from('match_events')
        .select('tournament_player_id, event_type')
        .in('tournament_player_id', snapshotIds),
    ]);

  if (tournamentsError) {
    throw tournamentsError;
  }
  if (teamsError) {
    throw teamsError;
  }
  if (eventsError) {
    throw eventsError;
  }

  const tournamentById = new Map(tournaments.map((tournament) => [tournament.id, tournament]));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const statsBySnapshotId = new Map<
    string,
    { goals: number; assists: number; substitutions: number; yellow_cards: number; red_cards: number }
  >();
  for (const event of events) {
    if (!event.tournament_player_id) {
      continue;
    }
    const stats = statsBySnapshotId.get(event.tournament_player_id) ?? {
      goals: 0,
      assists: 0,
      substitutions: 0,
      yellow_cards: 0,
      red_cards: 0,
    };
    if (event.event_type === 'goal' || event.event_type === 'penalty_scored') {
      stats.goals += 1;
    } else if (event.event_type === 'assist') {
      stats.assists += 1;
    } else if (event.event_type === 'substitution') {
      stats.substitutions += 1;
    } else if (event.event_type === 'yellow_card') {
      stats.yellow_cards += 1;
    } else if (event.event_type === 'red_card') {
      stats.red_cards += 1;
    }
    statsBySnapshotId.set(event.tournament_player_id, stats);
  }

  return snapshots.map((snapshot) => {
    const tournament = tournamentById.get(snapshot.tournament_id);
    const team = teamById.get(snapshot.team_id);
    if (!tournament || !team) {
      throw new Error('O histórico do jogador está incompleto no banco de dados.');
    }
    return {
      tournament_id: tournament.id,
      tournament_name: tournament.name,
      tournament_status: tournament.status as TournamentStatus,
      club_name: team.club_name_snapshot,
      position: snapshot.position_snapshot,
      goals: statsBySnapshotId.get(snapshot.id)?.goals ?? 0,
      assists: statsBySnapshotId.get(snapshot.id)?.assists ?? 0,
      substitutions: statsBySnapshotId.get(snapshot.id)?.substitutions ?? 0,
      yellow_cards: statsBySnapshotId.get(snapshot.id)?.yellow_cards ?? 0,
      red_cards: statsBySnapshotId.get(snapshot.id)?.red_cards ?? 0,
    };
  });
}

export async function listPlayerTransferHistory(
  ownerId: string,
  playerId: string
): Promise<PlayerTransferHistory[]> {
  const { data, error } = await getSupabaseClient()
    .from('player_transfers')
    .select(
      'id, player_name_snapshot, from_club_name_snapshot, to_club_name_snapshot, transferred_at'
    )
    .eq('owner_id', ownerId)
    .eq('player_id', playerId)
    .order('transferred_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data as PlayerTransferHistory[];
}
