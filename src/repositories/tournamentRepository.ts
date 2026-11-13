import { getSupabaseClient } from '@src/services/supabase/client';
import { Tournament, TournamentFormat, TournamentSettings } from '@src/types/tournament';

const tournamentFields =
  'id, name, format, status, share_code, created_at, points_win, points_draw, points_loss, settings';

export async function listTournaments(ownerId: string): Promise<Tournament[]> {
  const { data, error } = await getSupabaseClient()
    .from('tournaments')
    .select(tournamentFields)
    .eq('owner_id', ownerId)
    .neq('status', 'archived')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data as Tournament[];
}

export async function createTournament(
  name: string,
  format: TournamentFormat
): Promise<Tournament> {
  const { data, error } = await getSupabaseClient().rpc('create_tournament', {
    target_name: name.trim(),
    target_format: format,
  });

  if (error) {
    throw error;
  }

  const result: unknown = Array.isArray(data) ? data[0] : data;
  if (
    !result ||
    typeof result !== 'object' ||
    !('id' in result) ||
    !('name' in result) ||
    !('format' in result) ||
    !('status' in result) ||
    !('share_code' in result) ||
    !('created_at' in result) ||
    !('points_win' in result) ||
    !('points_draw' in result) ||
    !('points_loss' in result)
  ) {
    throw new Error('O Supabase não retornou os dados do torneio criado.');
  }

  return result as Tournament;
}

export async function updateTournament(
  ownerId: string,
  tournamentId: string,
  input: {
    name: string;
    points_win: number;
    points_draw: number;
    points_loss: number;
    settings: TournamentSettings;
  }
): Promise<Tournament> {
  const { data, error } = await getSupabaseClient()
    .from('tournaments')
    .update({
      name: input.name.trim(),
      points_win: input.points_win,
      points_draw: input.points_draw,
      points_loss: input.points_loss,
      settings: input.settings,
    })
    .eq('id', tournamentId)
    .eq('owner_id', ownerId)
    .select(tournamentFields)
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
