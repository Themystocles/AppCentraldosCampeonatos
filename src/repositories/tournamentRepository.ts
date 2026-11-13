import { getSupabaseClient } from '@src/services/supabase/client';
import { Tournament, TournamentFormat } from '@src/types/tournament';

export async function listTournaments(ownerId: string): Promise<Tournament[]> {
  const { data, error } = await getSupabaseClient()
    .from('tournaments')
    .select('id, name, format, status, share_code, created_at, points_win, points_draw, points_loss')
    .eq('owner_id', ownerId)
    .neq('status', 'archived')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data as Tournament[];
}

export async function createTournament(
  ownerId: string,
  name: string,
  format: TournamentFormat
): Promise<Tournament> {
  const { data, error } = await getSupabaseClient()
    .from('tournaments')
    .insert({ owner_id: ownerId, name: name.trim(), format })
    .select('id, name, format, status, share_code, created_at, points_win, points_draw, points_loss')
    .single();

  if (error) {
    throw error;
  }

  return data as Tournament;
}

export async function archiveTournament(
  ownerId: string,
  tournamentId: string
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('tournaments')
    .update({ status: 'archived' })
    .eq('id', tournamentId)
    .eq('owner_id', ownerId);

  if (error) {
    throw error;
  }
}

export async function completeTournament(tournamentId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('complete_tournament', {
    target_tournament: tournamentId,
  });
  if (error) {
    throw error;
  }
}
