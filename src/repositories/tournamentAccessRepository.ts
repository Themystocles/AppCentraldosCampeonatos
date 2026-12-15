import { getSupabaseClient } from '@src/services/supabase/client';
import type { TournamentFormat, TournamentStatus } from '@src/types/tournament';

export type TournamentVisibility = 'public' | 'private';

export type PublicTournament = {
  id: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  created_at: string;
};

export type OwnedTournamentAccess = {
  id: string;
  name: string;
  visibility: TournamentVisibility | null;
};

export async function searchPublicTournaments(
  searchTerm: string
): Promise<PublicTournament[]> {
  const { data, error } = await getSupabaseClient().rpc('search_public_tournaments', {
    search_term: searchTerm.trim(),
    result_limit: 25,
  });

  if (error) {
    throw error;
  }

  return data as PublicTournament[];
}

export async function joinTournamentById(tournamentId: string): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('join_tournament_by_id', {
    target_tournament: tournamentId,
    input_password: null,
  });

  if (error) {
    throw error;
  }
  if (typeof data !== 'string' || !data) {
    throw new Error('O Supabase não retornou o campeonato vinculado.');
  }
  return data;
}

export async function joinTournamentByCodeWithPassword(
  code: string,
  password: string
): Promise<string> {
  const normalizedCode = code.trim();
  if (!normalizedCode) {
    throw new Error('Informe o código do campeonato.');
  }
  if (!password) {
    throw new Error('Informe a senha do campeonato privado.');
  }

  const { data, error } = await getSupabaseClient().rpc(
    'join_tournament_by_code_with_password',
    {
      input_code: normalizedCode,
      input_password: password,
    }
  );

  if (error) {
    throw error;
  }
  if (typeof data !== 'string' || !data) {
    throw new Error('O Supabase não retornou o campeonato vinculado.');
  }
  return data;
}

export async function leaveTournament(tournamentId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('leave_tournament', {
    target_tournament: tournamentId,
  });
  if (error) {
    throw error;
  }
}

export async function listOwnedTournamentAccess(
  ownerId: string
): Promise<OwnedTournamentAccess[]> {
  const { data, error } = await getSupabaseClient()
    .from('tournaments')
    .select('id, name, visibility')
    .eq('owner_id', ownerId)
    .neq('status', 'archived')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }
  return data as OwnedTournamentAccess[];
}

export async function setTournamentAccess(
  tournamentId: string,
  visibility: TournamentVisibility,
  password: string | null
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('set_tournament_access', {
    target_tournament: tournamentId,
    target_visibility: visibility,
    target_password: password,
  });
  if (error) {
    throw error;
  }
}
