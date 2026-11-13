import { getSupabaseClient } from '@src/services/supabase/client';
import type { Match, TournamentClub } from '@src/types/match';
import type { Tournament } from '@src/types/tournament';

export type UpcomingMatch = Match & {
  tournament_name: string;
  home_team: TournamentClub;
  away_team: TournamentClub;
};

const matchFields =
  'id, tournament_id, round_number, home_team_id, away_team_id, home_score, away_score, status, starts_at';
const teamFields =
  'id, tournament_id, club_id, club_name_snapshot, crest_path_snapshot, group_name';

export async function listUpcomingMatches(
  tournaments: readonly Tournament[]
): Promise<UpcomingMatch[]> {
  const activeTournaments = tournaments.filter(
    (tournament) => tournament.status === 'active'
  );
  if (activeTournaments.length === 0) {
    return [];
  }

  const scheduledByTournament = await Promise.all(
    activeTournaments.map(async (tournament) => {
      const { data, error } = await getSupabaseClient()
        .from('matches')
        .select(matchFields)
        .eq('tournament_id', tournament.id)
        .eq('status', 'scheduled')
        .order('round_number', { ascending: true })
        .order('starts_at', { ascending: true, nullsFirst: false })
        .limit(3);

      if (error) {
        throw error;
      }

      return {
        tournament,
        matches: data as Match[],
      };
    })
  );

  const candidates = scheduledByTournament.flatMap(({ tournament, matches }) =>
    matches.map((match) => ({ tournament, match }))
  );
  const teamIds = [...new Set(
    candidates.flatMap(({ match }) => [match.home_team_id, match.away_team_id])
  )];
  if (teamIds.length === 0) {
    return [];
  }

  const { data, error } = await getSupabaseClient()
    .from('tournament_clubs')
    .select(teamFields)
    .in('id', teamIds);

  if (error) {
    throw error;
  }

  const teams = new Map(
    (data as TournamentClub[]).map((team) => [team.id, team])
  );

  return candidates.map(({ tournament, match }) => {
    const homeTeam = teams.get(match.home_team_id);
    const awayTeam = teams.get(match.away_team_id);
    if (!homeTeam || !awayTeam) {
      throw new Error('Uma partida não possui os retratos históricos dos clubes.');
    }

    return {
      ...match,
      tournament_name: tournament.name,
      home_team: homeTeam,
      away_team: awayTeam,
    };
  });
}
