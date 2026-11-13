import { getSupabaseClient } from '@src/services/supabase/client';
import type { Fixture, GroupFixture } from '@src/utils/competition';
import type { Match, TournamentClub } from '@src/types/match';

const matchFields =
  'id, tournament_id, round_number, group_name, bracket_position, home_team_id, away_team_id, home_score, away_score, home_penalty_score, away_penalty_score, status, starts_at';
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

export async function assignTournamentGroups(
  tournamentId: string,
  assignments: readonly { team_id: string; group_name: string }[]
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('assign_tournament_groups', {
    target_tournament: tournamentId,
    group_assignments: assignments,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function assignTournamentGroup(
  tournamentId: string,
  teamId: string,
  groupName: string | null
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('assign_tournament_group', {
    target_tournament: tournamentId,
    target_team: teamId,
    target_group: groupName,
  });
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

export async function createKnockoutMatches(
  tournamentId: string,
  fixtures: readonly Fixture[]
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('create_knockout_matches', {
    target_tournament: tournamentId,
    fixture_rows: fixtures,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function createGroupStageMatches(
  tournamentId: string,
  fixtures: readonly GroupFixture[]
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('create_group_stage_matches', {
    target_tournament: tournamentId,
    fixture_rows: fixtures,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function createGroupKnockoutMatches(
  tournamentId: string,
  fixtures: readonly Fixture[]
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    'create_group_knockout_matches',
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

export async function advanceKnockoutRound(tournamentId: string): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('advance_knockout_round', {
    target_tournament: tournamentId,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function updateMatchScore(
  tournamentId: string,
  matchId: string,
  homeScore: number,
  awayScore: number,
  homePenaltyScore: number | null = null,
  awayPenaltyScore: number | null = null
): Promise<Match> {
  const { data, error } = await getSupabaseClient()
    .from('matches')
    .update({
      home_score: homeScore,
      away_score: awayScore,
      home_penalty_score: homePenaltyScore,
      away_penalty_score: awayPenaltyScore,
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

export async function updateMatchSchedule(
  tournamentId: string,
  matchId: string,
  startsAt: string | null
): Promise<Match> {
  const { data, error } = await getSupabaseClient()
    .from('matches')
    .update({ starts_at: startsAt })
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
