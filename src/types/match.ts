export type MatchStatus = 'scheduled' | 'live' | 'finished';

export type TournamentClub = {
  id: string;
  tournament_id: string;
  club_id: string;
  club_name_snapshot: string;
  crest_path_snapshot: string | null;
  group_name: string | null;
};

export type Match = {
  id: string;
  tournament_id: string;
  round_number: number;
  home_team_id: string;
  away_team_id: string;
  group_name: string | null;
  bracket_position: number | null;
  home_score: number | null;
  away_score: number | null;
  home_penalty_score: number | null;
  away_penalty_score: number | null;
  status: MatchStatus;
  starts_at: string | null;
};

export type Standing = {
  team_id: string;
  team_name: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
};
