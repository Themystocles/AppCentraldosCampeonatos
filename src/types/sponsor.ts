export type Sponsor = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  website_url: string | null;
  image_path: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type SponsorInput = Pick<
  Sponsor,
  'name' | 'description' | 'website_url' | 'image_path' | 'is_active'
>;
