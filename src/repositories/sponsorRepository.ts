import type { ImagePickerAsset } from 'expo-image-picker';

import { getSupabaseClient } from '@src/services/supabase/client';
import type { Sponsor, SponsorInput } from '@src/types/sponsor';

const sponsorFields =
  'id, owner_id, name, description, website_url, image_path, sort_order, is_active, created_at';
const sponsorBucket = 'sponsor-images';
const maxImageSize = 5 * 1024 * 1024;
const allowedImageTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export async function listSponsors(ownerId: string): Promise<Sponsor[]> {
  const { data, error } = await getSupabaseClient()
    .from('sponsors')
    .select(sponsorFields)
    .eq('owner_id', ownerId)
    .order('sort_order')
    .order('created_at');

  if (error) {
    throw error;
  }
  return data as Sponsor[];
}

export async function listActiveSponsors(ownerId: string): Promise<Sponsor[]> {
  const { data, error } = await getSupabaseClient()
    .from('sponsors')
    .select(sponsorFields)
    .eq('owner_id', ownerId)
    .eq('is_active', true)
    .order('sort_order')
    .order('created_at');

  if (error) {
    throw error;
  }
  return data as Sponsor[];
}

export async function createSponsor(
  ownerId: string,
  input: SponsorInput
): Promise<Sponsor> {
  const { data, error } = await getSupabaseClient()
    .from('sponsors')
    .insert({ ...input, owner_id: ownerId })
    .select(sponsorFields)
    .single();

  if (error) {
    throw error;
  }
  return data as Sponsor;
}

export async function updateSponsor(
  ownerId: string,
  sponsorId: string,
  input: SponsorInput
): Promise<Sponsor> {
  const { data, error } = await getSupabaseClient()
    .from('sponsors')
    .update(input)
    .eq('owner_id', ownerId)
    .eq('id', sponsorId)
    .select(sponsorFields)
    .single();

  if (error) {
    throw error;
  }
  return data as Sponsor;
}

export async function deleteSponsor(
  ownerId: string,
  sponsor: Sponsor
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('sponsors')
    .delete()
    .eq('owner_id', ownerId)
    .eq('id', sponsor.id);

  if (error) {
    throw error;
  }

  const { error: storageError } = await getSupabaseClient()
    .storage.from(sponsorBucket)
    .remove([sponsor.image_path]);

  if (storageError) {
    throw storageError;
  }
}

export async function uploadSponsorImage(
  ownerId: string,
  asset: ImagePickerAsset
): Promise<string> {
  const mimeType = resolveImageType(asset);
  const extension = allowedImageTypes.get(mimeType);
  if (!extension) {
    throw new Error('Use uma imagem PNG, JPG ou WebP para o patrocinador.');
  }

  const response = await fetch(asset.uri);
  const file = await response.blob();
  if (file.size === 0 || file.size > maxImageSize) {
    throw new Error('A imagem deve ter até 5 MB.');
  }

  const filePath = `${ownerId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${extension}`;
  const { error } = await getSupabaseClient()
    .storage.from(sponsorBucket)
    .upload(filePath, file, { contentType: mimeType, upsert: false });

  if (error) {
    throw error;
  }
  return filePath;
}

export async function removeSponsorImage(filePath: string): Promise<void> {
  const { error } = await getSupabaseClient().storage.from(sponsorBucket).remove([filePath]);
  if (error) {
    throw error;
  }
}

export function getSponsorImageUrl(filePath: string): string {
  return getSupabaseClient().storage.from(sponsorBucket).getPublicUrl(filePath).data.publicUrl;
}

function resolveImageType(asset: ImagePickerAsset): string {
  const mimeType = asset.mimeType?.toLowerCase();
  if (mimeType && allowedImageTypes.has(mimeType)) {
    return mimeType;
  }

  const fileName = asset.fileName?.toLowerCase() ?? asset.uri.toLowerCase();
  if (fileName.endsWith('.png')) {
    return 'image/png';
  }
  if (fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (fileName.endsWith('.webp')) {
    return 'image/webp';
  }
  throw new Error('Use uma imagem PNG, JPG ou WebP para o patrocinador.');
}
