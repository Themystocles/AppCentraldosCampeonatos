export type TournamentFormat = 'round_robin' | 'knockout' | 'groups_knockout';

export type TournamentStatus = 'draft' | 'active' | 'completed' | 'archived';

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
};

export const tournamentFormats: readonly {
  value: TournamentFormat;
  label: string;
}[] = [
  { value: 'round_robin', label: 'Pontos corridos' },
  { value: 'knockout', label: 'Mata-mata' },
  { value: 'groups_knockout', label: 'Grupos + mata-mata' },
];
