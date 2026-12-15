import { getSupabaseClient } from '@src/services/supabase/client';
import type {
  MatchEvent,
  MatchEventType,
  RecordedMatchEvent,
  TournamentPlayer,
} from '@src/types/matchEvent';

const eventFields =
  'id, tournament_id, match_id, team_id, event_type, tournament_player_id, scorer_name_snapshot, minute, created_at';
const playerFields =
  'id, tournament_id, team_id, player_id, player_name_snapshot, position_snapshot';

export async function listTournamentPlayers(
  tournamentId: string
): Promise<TournamentPlayer[]> {
  const { data, error } = await getSupabaseClient()
    .from('tournament_players')
    .select(playerFields)
    .eq('tournament_id', tournamentId)
    .order('player_name_snapshot');

  if (error) {
    throw error;
  }
  return data as TournamentPlayer[];
}

export async function syncActiveTournamentPlayers(
  tournamentId: string
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    'sync_active_tournament_players',
    { target_tournament: tournamentId }
  );
  if (error) {
    throw error;
  }
  if (typeof data !== 'number' || !Number.isInteger(data) || data < 0) {
    throw new Error('O Supabase não retornou quantos jogadores foram sincronizados.');
  }
  return data;
}

export async function listTournamentMatchEvents(
  tournamentId: string
): Promise<MatchEvent[]> {
  const { data, error } = await getSupabaseClient()
    .from('match_events')
    .select(eventFields)
    .eq('tournament_id', tournamentId)
    .order('minute')
    .order('created_at');

  if (error) {
    throw error;
  }
  return data as MatchEvent[];
}

export async function recordMatchEvent(input: {
  matchId: string;
  teamId: string;
  playerId: string;
  eventType: MatchEventType;
  minute: number;
  clientEventId: string;
}): Promise<RecordedMatchEvent | null> {
  if (input.eventType === 'assist') {
    const { error } = await getSupabaseClient().rpc('record_match_assist', {
      target_match: input.matchId,
      target_team: input.teamId,
      target_player: input.playerId,
      target_minute: input.minute,
      target_client_event_id: input.clientEventId,
    });

    if (error) {
      throw error;
    }
    return null;
  }

  if (input.eventType === 'substitution') {
    const { error } = await getSupabaseClient().rpc('record_match_substitution', {
      target_match: input.matchId,
      target_team: input.teamId,
      target_player: input.playerId,
      target_minute: input.minute,
      target_client_event_id: input.clientEventId,
    });

    if (error) {
      throw error;
    }
    return null;
  }

  const { data, error } = await getSupabaseClient().rpc('record_match_event', {
    target_match: input.matchId,
    target_team: input.teamId,
    target_player: input.playerId,
    target_event_type: input.eventType,
    target_minute: input.minute,
    target_client_event_id: input.clientEventId,
  });

  if (error) {
    throw error;
  }
  const result: unknown = Array.isArray(data) ? data[0] : data;
  if (
    !result ||
    typeof result !== 'object' ||
    !('event_id' in result) ||
    !('home_score' in result) ||
    !('away_score' in result) ||
    !('match_status' in result)
  ) {
    throw new Error('O Supabase não retornou o resultado do evento da partida.');
  }
  return result as RecordedMatchEvent;
}

export async function removeMatchEvent(matchId: string, eventId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('remove_match_event', {
    target_match: matchId,
    target_event: eventId,
  });

  if (error) {
    throw error;
  }
}

export function createClientEventId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}
