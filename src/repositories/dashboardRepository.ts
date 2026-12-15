import { getSupabaseClient } from '@src/services/supabase/client';
import type { Match, TournamentClub } from '@src/types/match';
import type { Tournament } from '@src/types/tournament';

export type UpcomingMatch = Match & {
  tournament_name: string;
  home_team: TournamentClub;
  away_team: TournamentClub;
};

const matchFields =
  'id, tournament_id, round_number, group_name, bracket_position, home_team_id, away_team_id, home_score, away_score, home_penalty_score, away_penalty_score, status, starts_at';
const teamFields =
  'id, tournament_id, club_id, club_name_snapshot, crest_path_snapshot, group_name';

export async function listTodayMatches(
  tournaments: readonly Tournament[]
): Promise<UpcomingMatch[]> {
  const activeTournaments = tournaments.filter(
    (tournament) => tournament.status === 'active'
  );
  if (activeTournaments.length === 0) {
    return [];
  }

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const tournamentById = new Map(
    activeTournaments.map((tournament) => [tournament.id, tournament])
  );
  const { data: matchData, error: matchError } = await getSupabaseClient()
    .from('matches')
    .select(matchFields)
    .in('tournament_id', [...tournamentById.keys()])
    .gte('starts_at', dayStart.toISOString())
    .lt('starts_at', dayEnd.toISOString())
    .in('status', ['scheduled', 'live', 'finished'])
    .order('starts_at', { ascending: true });

  if (matchError) {
    throw matchError;
  }

  const candidates = (matchData as Match[]).flatMap((match) => {
    const tournament = tournamentById.get(match.tournament_id);
    return tournament ? [{ tournament, match }] : [];
  });
  const teamIds = [...new Set(
    candidates.flatMap(({ match }) => [match.home_team_id, match.away_team_id])
  )];
  if (teamIds.length === 0) {
    return [];
  }

  const { data: teamData, error: teamError } = await getSupabaseClient()
    .from('tournament_clubs')
    .select(teamFields)
    .in('id', teamIds);

  if (teamError) {
    throw teamError;
  }

  const teams = new Map(
    (teamData as TournamentClub[]).map((team) => [team.id, team])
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

export async function listRecentMatches(
  tournaments: readonly Tournament[],
  limit = 3
): Promise<UpcomingMatch[]> {
  const eligibleTournaments = tournaments.filter(
    (tournament) => tournament.status === 'active' || tournament.status === 'completed'
  );
  if (eligibleTournaments.length === 0) {
    return [];
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new Error('A quantidade de partidas recentes solicitada é inválida.');
  }

  const tournamentById = new Map(
    eligibleTournaments.map((tournament) => [tournament.id, tournament])
  );
  const { data: matchData, error: matchError } = await getSupabaseClient()
    .from('matches')
    .select(matchFields)
    .in('tournament_id', [...tournamentById.keys()])
    .in('status', ['live', 'finished'])
    .order('starts_at', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (matchError) {
    throw matchError;
  }

  const candidates = (matchData as Match[]).flatMap((match) => {
    const tournament = tournamentById.get(match.tournament_id);
    return tournament ? [{ tournament, match }] : [];
  });
  const teamIds = [...new Set(
    candidates.flatMap(({ match }) => [match.home_team_id, match.away_team_id])
  )];
  if (teamIds.length === 0) {
    return [];
  }

  const { data: teamData, error: teamError } = await getSupabaseClient()
    .from('tournament_clubs')
    .select(teamFields)
    .in('id', teamIds);

  if (teamError) {
    throw teamError;
  }

  const teams = new Map((teamData as TournamentClub[]).map((team) => [team.id, team]));
  return candidates.map(({ tournament, match }) => {
    const homeTeam = teams.get(match.home_team_id);
    const awayTeam = teams.get(match.away_team_id);
    if (!homeTeam || !awayTeam) {
      throw new Error('Uma partida recente não possui os retratos históricos dos clubes.');
    }

    return {
      ...match,
      tournament_name: tournament.name,
      home_team: homeTeam,
      away_team: awayTeam,
    };
  });
}
