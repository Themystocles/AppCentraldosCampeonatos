import { getSupabaseClient } from '@src/services/supabase/client';
import type { Fixture } from '@src/utils/competition';
import type { Match, TournamentClub } from '@src/types/match';

const matchFields =
  'id, tournament_id, round_number, home_team_id, away_team_id, home_score, away_score, status, starts_at';
const tournamentClubFields =
  'id, tournament_id, club_id, club_name_snapshot, crest_path_snapshot, group_name';

export async function listTournamentClubs(
  tournamentId: string
): Promise<TournamentClub[]> {
  const { data, error } = await getSupabaseClient()
    .from('tournament_clubs')
    .select(tournamentClubFields)
    .eq('tournament_id', tournamentId)
    .order('club_name_snapshot');

  if (error) {
    throw error;
  }

  return data as TournamentClub[];
}

export async function addTournamentClub(
  tournamentId: string,
  clubId: string
): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('add_tournament_club', {
    target_tournament: tournamentId,
    target_club: clubId,
    target_group_name: null,
  });

  if (error) {
    throw error;
  }

  return data;
}

export async function removeTournamentClub(
  tournamentId: string,
  tournamentClubId: string
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('tournament_clubs')
    .delete()
    .eq('tournament_id', tournamentId)
    .eq('id', tournamentClubId);

  if (error) {
    throw error;
  }
}

export async function listTournamentMatches(tournamentId: string): Promise<Match[]> {
  const { data, error } = await getSupabaseClient()
    .from('matches')
    .select(matchFields)
    .eq('tournament_id', tournamentId)
    .order('round_number')
    .order('starts_at');

  if (error) {
    throw error;
  }

  return data as Match[];
}

export async function createRoundRobinMatches(
  tournamentId: string,
  fixtures: readonly Fixture[]
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    'create_round_robin_matches',
    {
      target_tournament: tournamentId,
      fixture_rows: fixtures,
    }
  );

  if (error) {
    throw error;
  }

  return data;
}

export async function updateMatchScore(
  tournamentId: string,
  matchId: string,
  homeScore: number,
  awayScore: number
): Promise<Match> {
  const { data, error } = await getSupabaseClient()
    .from('matches')
    .update({
      home_score: homeScore,
      away_score: awayScore,
      status: 'finished',
    })
    .eq('tournament_id', tournamentId)
    .eq('id', matchId)
    .select(matchFields)
    .single();

  if (error) {
    throw error;
  }

  return data as Match;
}

export async function listTournamentScoring(
  tournamentId: string
): Promise<{ points_win: number; points_draw: number; points_loss: number }> {
  const { data, error } = await getSupabaseClient()
    .from('tournaments')
    .select('points_win, points_draw, points_loss')
    .eq('id', tournamentId)
    .single();

  if (error) {
    throw error;
  }

  return data;
}
