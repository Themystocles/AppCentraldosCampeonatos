import { getSupabaseClient } from '@src/services/supabase/client';
import { Player } from '@src/types/club';
import type { TournamentStatus } from '@src/types/tournament';

export type PlayerTournamentHistory = {
  tournament_id: string;
  tournament_name: string;
  tournament_status: TournamentStatus;
  club_name: string;
  position: string | null;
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
    .select('tournament_id, team_id, position_snapshot')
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
  const [{ data: tournaments, error: tournamentsError }, { data: teams, error: teamsError }] =
    await Promise.all([
      supabase
        .from('tournaments')
        .select('id, name, status')
        .in('id', tournamentIds),
      supabase
        .from('tournament_clubs')
        .select('id, club_name_snapshot')
        .in('id', teamIds),
    ]);

  if (tournamentsError) {
    throw tournamentsError;
  }
  if (teamsError) {
    throw teamsError;
  }

  const tournamentById = new Map(tournaments.map((tournament) => [tournament.id, tournament]));
  const teamById = new Map(teams.map((team) => [team.id, team]));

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
