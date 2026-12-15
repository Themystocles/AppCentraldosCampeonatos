import type { ImagePickerAsset } from 'expo-image-picker';

import { getSupabaseClient } from '@src/services/supabase/client';
import { Club } from '@src/types/club';

const clubCrestBucket = 'club-crests';
const maxCrestSize = 5 * 1024 * 1024;
const allowedCrestTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
]);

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
  rosterLimit: number,
  crestPath: string | null = null
): Promise<Club> {
  const { data, error } = await getSupabaseClient()
    .from('clubs')
    .insert({
      owner_id: ownerId,
      name: name.trim(),
      roster_limit: rosterLimit,
      crest_path: crestPath,
    })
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
  rosterLimit: number,
  crestPath: string | null
): Promise<Club> {
  const { data, error } = await getSupabaseClient()
    .from('clubs')
    .update({ name: name.trim(), roster_limit: rosterLimit, crest_path: crestPath })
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

export async function uploadClubCrest(
  ownerId: string,
  asset: ImagePickerAsset
): Promise<string> {
  const mimeType = resolveCrestType(asset);
  const extension = allowedCrestTypes.get(mimeType);
  if (!extension) {
    throw new Error('Use uma imagem PNG ou JPG para o escudo.');
  }

  const response = await fetch(asset.uri);
  const file = await response.blob();
  if (file.size === 0 || file.size > maxCrestSize) {
    throw new Error('A imagem do escudo deve ter até 5 MB.');
  }

  const filePath = `${ownerId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${extension}`;
  const { error } = await getSupabaseClient()
    .storage.from(clubCrestBucket)
    .upload(filePath, file, { contentType: mimeType, upsert: false });

  if (error) {
    throw error;
  }
  return filePath;
}

export async function removeClubCrest(filePath: string): Promise<void> {
  const { error } = await getSupabaseClient().storage.from(clubCrestBucket).remove([filePath]);
  if (error) {
    throw error;
  }
}

export function getClubCrestUrl(filePath: string): string {
  return getSupabaseClient().storage.from(clubCrestBucket).getPublicUrl(filePath).data.publicUrl;
}

function resolveCrestType(asset: ImagePickerAsset): string {
  const mimeType = asset.mimeType?.toLowerCase();
  if (mimeType && allowedCrestTypes.has(mimeType)) {
    return mimeType;
  }

  const fileName = asset.fileName?.toLowerCase() ?? asset.uri.toLowerCase();
  if (fileName.endsWith('.png')) {
    return 'image/png';
  }
  if (fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  throw new Error('Use uma imagem PNG ou JPG para o escudo.');
}
