export type TournamentFormat = 'round_robin' | 'knockout' | 'groups_knockout';

export type TournamentStatus = 'draft' | 'active' | 'completed' | 'archived';

export type TournamentSettings = {
  custom_format_name?: string;
  rules?: string;
  group_count?: number;
  qualifiers_per_group?: number;
  return_leg?: boolean;
};

export type Tournament = {
  id: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  share_code: string;
  created_at: string;
  points_win: number;
  points_draw: number;
  points_loss: number;
  settings?: TournamentSettings;
};

export const tournamentFormats: readonly {
  value: TournamentFormat;
  label: string;
}[] = [
  { value: 'round_robin', label: 'Pontos corridos' },
  { value: 'knockout', label: 'Mata-mata' },
  { value: 'groups_knockout', label: 'Grupos + mata-mata' },
];
