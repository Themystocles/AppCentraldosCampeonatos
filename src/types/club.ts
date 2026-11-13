export type Club = {
  id: string;
  owner_id: string;
  name: string;
  crest_path: string | null;
  roster_limit: number;
  created_at: string;
};

export type Player = {
  id: string;
  owner_id: string;
  club_id: string | null;
  name: string;
  birth_date: string | null;
  position: string | null;
  created_at: string;
};
