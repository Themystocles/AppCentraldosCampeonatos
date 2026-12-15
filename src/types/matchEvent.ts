import type { MatchStatus } from '@src/types/match';

export type MatchEventType =
  | 'goal'
  | 'own_goal'
  | 'assist'
  | 'substitution'
  | 'yellow_card'
  | 'red_card';

export type TournamentPlayer = {
  id: string;
  tournament_id: string;
  team_id: string;
  player_id: string | null;
  player_name_snapshot: string;
  position_snapshot: string | null;
};

export type MatchEvent = {
  id: string;
  tournament_id: string;
  match_id: string;
  team_id: string;
  event_type: MatchEventType;
  tournament_player_id: string | null;
  scorer_name_snapshot: string | null;
  minute: number;
  created_at: string;
};

export type RecordedMatchEvent = {
  event_id: string;
  home_score: number;
  away_score: number;
  match_status: MatchStatus;
};
