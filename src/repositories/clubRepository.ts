import { getSupabaseClient } from '@src/services/supabase/client';
import { Club } from '@src/types/club';

export async function listClubs(ownerId: string): Promise<Club[]> {
  const { data, error } = await getSupabaseClient()
    .from('clubs')
    .select('id, owner_id, name, crest_path, roster_limit, created_at')
    .eq('owner_id', ownerId)
    .order('name');

  if (error) {
    throw error;
  }

  return data as Club[];
}

export async function createClub(
  ownerId: string,
  name: string,
  rosterLimit: number
): Promise<Club> {
  const { data, error } = await getSupabaseClient()
    .from('clubs')
    .insert({ owner_id: ownerId, name: name.trim(), roster_limit: rosterLimit })
    .select('id, owner_id, name, crest_path, roster_limit, created_at')
    .single();

  if (error) {
    throw error;
  }

  return data as Club;
}

export async function updateClub(
  ownerId: string,
  clubId: string,
  name: string,
  rosterLimit: number
): Promise<Club> {
  const { data, error } = await getSupabaseClient()
    .from('clubs')
    .update({ name: name.trim(), roster_limit: rosterLimit })
    .eq('id', clubId)
    .eq('owner_id', ownerId)
    .select('id, owner_id, name, crest_path, roster_limit, created_at')
    .single();

  if (error) {
    throw error;
  }

  return data as Club;
}

export async function deleteClub(ownerId: string, clubId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('clubs')
    .delete()
    .eq('id', clubId)
    .eq('owner_id', ownerId);

  if (error) {
    throw error;
  }
}
