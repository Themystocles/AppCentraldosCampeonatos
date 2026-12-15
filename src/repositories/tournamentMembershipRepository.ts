import { getSupabaseClient } from '@src/services/supabase/client';
import type { Tournament } from '@src/types/tournament';

const tournamentFields =
  'id, name, format, status, share_code, created_at, points_win, points_draw, points_loss, settings';

export async function listJoinedTournaments(userId: string): Promise<Tournament[]> {
  const supabase = getSupabaseClient();
  const { data: memberships, error: membershipError } = await supabase
    .from('tournament_members')
    .select('tournament_id')
    .eq('user_id', userId);

  if (membershipError) {
    throw membershipError;
  }

  const tournamentIds = memberships.map((membership) => membership.tournament_id);
  if (tournamentIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from('tournaments')
    .select(tournamentFields)
    .in('id', tournamentIds)
    .neq('status', 'archived')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data as Tournament[];
}

export async function joinTournamentByCode(code: string): Promise<string> {
  const normalizedCode = code.trim();
  if (!normalizedCode) {
    throw new Error('Informe o código do campeonato.');
  }

  const { data, error } = await getSupabaseClient().rpc('join_tournament_by_code', {
    input_code: normalizedCode,
  });

  if (error) {
    throw error;
  }
  if (typeof data !== 'string' || !data) {
    throw new Error('O Supabase não retornou o campeonato vinculado ao código.');
  }

  return data;
}
