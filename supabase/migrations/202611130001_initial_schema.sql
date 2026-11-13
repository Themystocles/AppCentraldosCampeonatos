create extension if not exists pgcrypto;

create type public.tournament_format as enum (
  'round_robin',
  'knockout',
  'groups_knockout'
);

create type public.tournament_status as enum (
  'draft',
  'active',
  'completed',
  'archived'
);

create type public.match_status as enum (
  'scheduled',
  'live',
  'finished'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  crest_path text,
  roster_limit smallint not null default 26 check (roster_limit between 1 and 100),
  created_at timestamptz not null default now(),
  unique (owner_id, id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  club_id uuid,
  name text not null check (char_length(trim(name)) between 1 and 100),
  birth_date date,
  position text check (position is null or char_length(position) <= 40),
  created_at timestamptz not null default now(),
  unique (owner_id, id),
  constraint players_club_owner_fk
    foreign key (owner_id, club_id)
    references public.clubs (owner_id, id)
    on delete restrict
);

create table public.player_transfers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_id uuid,
  player_name_snapshot text not null,
  from_club_id uuid,
  from_club_name_snapshot text,
  to_club_id uuid,
  to_club_name_snapshot text,
  transferred_at timestamptz not null default now(),
  unique (owner_id, id),
  check (from_club_id is distinct from to_club_id),
  constraint player_transfers_player_fk
    foreign key (owner_id, player_id)
    references public.players (owner_id, id)
    on delete set null (player_id),
  constraint player_transfers_from_club_fk
    foreign key (owner_id, from_club_id)
    references public.clubs (owner_id, id)
    on delete set null (from_club_id),
  constraint player_transfers_to_club_fk
    foreign key (owner_id, to_club_id)
    references public.clubs (owner_id, id)
    on delete set null (to_club_id)
);

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  format public.tournament_format not null,
  status public.tournament_status not null default 'draft',
  share_code text not null unique
    default lower(replace(gen_random_uuid()::text, '-', '')),
  points_win smallint not null default 3 check (points_win between 0 and 20),
  points_draw smallint not null default 1 check (points_draw between 0 and 20),
  points_loss smallint not null default 0 check (points_loss between 0 and 20),
  settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  unique (owner_id, id)
);

create table public.tournament_members (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'viewer' check (role = 'viewer'),
  joined_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

create table public.tournament_clubs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  tournament_id uuid not null,
  club_id uuid not null,
  club_name_snapshot text not null,
  crest_path_snapshot text,
  group_name text,
  unique (tournament_id, id),
  unique (tournament_id, club_id),
  constraint tournament_clubs_owner_tournament_fk
    foreign key (owner_id, tournament_id)
    references public.tournaments (owner_id, id)
    on delete cascade,
  constraint tournament_clubs_owner_club_fk
    foreign key (owner_id, club_id)
    references public.clubs (owner_id, id)
    on delete restrict
);

create table public.tournament_players (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  tournament_id uuid not null,
  team_id uuid not null,
  player_id uuid,
  player_name_snapshot text not null,
  position_snapshot text,
  unique (tournament_id, id),
  unique (tournament_id, team_id, id),
  constraint tournament_players_owner_tournament_fk
    foreign key (owner_id, tournament_id)
    references public.tournaments (owner_id, id)
    on delete cascade,
  constraint tournament_players_team_fk
    foreign key (tournament_id, team_id)
    references public.tournament_clubs (tournament_id, id)
    on delete cascade,
  constraint tournament_players_player_fk
    foreign key (owner_id, player_id)
    references public.players (owner_id, id)
    on delete set null (player_id)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  tournament_id uuid not null,
  round_number integer not null check (round_number > 0),
  group_name text,
  home_team_id uuid not null,
  away_team_id uuid not null,
  home_score integer check (home_score is null or home_score >= 0),
  away_score integer check (away_score is null or away_score >= 0),
  status public.match_status not null default 'scheduled',
  starts_at timestamptz,
  unique (tournament_id, id),
  check (home_team_id <> away_team_id),
  check (
    (status <> 'finished')
    or (home_score is not null and away_score is not null)
  ),
  constraint matches_owner_tournament_fk
    foreign key (owner_id, tournament_id)
    references public.tournaments (owner_id, id)
    on delete cascade,
  constraint matches_home_team_fk
    foreign key (tournament_id, home_team_id)
    references public.tournament_clubs (tournament_id, id)
    on delete restrict,
  constraint matches_away_team_fk
    foreign key (tournament_id, away_team_id)
    references public.tournament_clubs (tournament_id, id)
    on delete restrict
);

create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  tournament_id uuid not null,
  match_id uuid not null,
  team_id uuid not null,
  event_type text not null default 'goal'
    check (event_type in ('goal', 'own_goal', 'penalty_scored', 'penalty_missed', 'yellow_card', 'red_card')),
  tournament_player_id uuid,
  scorer_name_snapshot text,
  minute smallint not null check (minute between 0 and 150),
  created_at timestamptz not null default now(),
  constraint match_events_owner_tournament_fk
    foreign key (owner_id, tournament_id)
    references public.tournaments (owner_id, id)
    on delete cascade,
  constraint match_events_match_fk
    foreign key (tournament_id, match_id)
    references public.matches (tournament_id, id)
    on delete cascade,
  constraint match_events_team_fk
    foreign key (tournament_id, team_id)
    references public.tournament_clubs (tournament_id, id)
    on delete restrict,
  constraint match_events_player_fk
    foreign key (tournament_id, team_id, tournament_player_id)
    references public.tournament_players (tournament_id, team_id, id)
    on delete set null (tournament_player_id)
);

create index players_owner_club_idx on public.players (owner_id, club_id);
create index player_transfers_player_date_idx
  on public.player_transfers (owner_id, player_id, transferred_at desc);
create index tournaments_owner_created_idx on public.tournaments (owner_id, created_at desc);
create index tournament_members_user_idx on public.tournament_members (user_id);
create index matches_tournament_round_idx on public.matches (tournament_id, round_number);
create index match_events_match_idx on public.match_events (match_id);
create index tournament_clubs_tournament_idx
  on public.tournament_clubs (tournament_id);

create or replace function public.enforce_club_roster_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  player_limit smallint;
  player_count integer;
begin
  if new.club_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.club_id is not distinct from new.club_id then
    return new;
  end if;

  perform 1
    from public.clubs c
   where c.id = new.club_id
     and c.owner_id = new.owner_id
   for update;

  select c.roster_limit
    into player_limit
    from public.clubs c
   where c.id = new.club_id
     and c.owner_id = new.owner_id;

  if player_limit is null then
    raise exception 'Club not found or not owned by this user';
  end if;

  if tg_op = 'UPDATE' then
    select count(*) into player_count
      from public.players p
     where p.owner_id = new.owner_id
       and p.club_id = new.club_id
       and p.id <> old.id;
  else
    select count(*) into player_count
      from public.players p
     where p.owner_id = new.owner_id
       and p.club_id = new.club_id;
  end if;

  if player_count >= player_limit then
    raise exception 'Club roster limit of % players reached', player_limit;
  end if;

  return new;
end;
$$;

create trigger enforce_player_roster_limit
  before insert or update of club_id on public.players
  for each row execute function public.enforce_club_roster_limit();

create or replace function public.record_player_transfer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  from_name text;
  to_name text;
begin
  if old.club_id is not distinct from new.club_id then
    return new;
  end if;

  select c.name into from_name
    from public.clubs c
   where c.id = old.club_id
     and c.owner_id = new.owner_id;
  select c.name into to_name
    from public.clubs c
   where c.id = new.club_id
     and c.owner_id = new.owner_id;

  insert into public.player_transfers (
    owner_id,
    player_id,
    player_name_snapshot,
    from_club_id,
    from_club_name_snapshot,
    to_club_id,
    to_club_name_snapshot
  )
  values (
    new.owner_id,
    new.id,
    new.name,
    old.club_id,
    from_name,
    new.club_id,
    to_name
  );

  return new;
end;
$$;

create trigger record_player_transfer_after_club_change
  after update of club_id on public.players
  for each row execute function public.record_player_transfer();

create or replace function public.is_tournament_owner(target_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tournaments t
    where t.id = target_tournament
      and t.owner_id = (select auth.uid())
  );
$$;

create or replace function public.can_view_tournament(target_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_tournament_owner(target_tournament)
    or exists (
      select 1
      from public.tournament_members tm
      where tm.tournament_id = target_tournament
        and tm.user_id = (select auth.uid())
    );
$$;

create or replace function public.join_tournament_by_code(input_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_tournament uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select t.id
    into target_tournament
    from public.tournaments t
   where t.share_code = lower(trim(input_code));

  if target_tournament is null then
    raise exception 'Tournament code not found';
  end if;

  insert into public.tournament_members (tournament_id, user_id, role)
  values (target_tournament, auth.uid(), 'viewer')
  on conflict (tournament_id, user_id) do nothing;

  return target_tournament;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(new.email, '@', 1)
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.players enable row level security;
alter table public.player_transfers enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_members enable row level security;
alter table public.tournament_clubs enable row level security;
alter table public.tournament_players enable row level security;
alter table public.matches enable row level security;
alter table public.match_events enable row level security;

create policy "Profiles are private to their owner"
  on public.profiles for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users manage their own clubs"
  on public.clubs for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Users manage their own players"
  on public.players for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Users read their own player transfer history"
  on public.player_transfers for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Owners and viewers can read tournaments"
  on public.tournaments for select to authenticated
  using (public.can_view_tournament(id));

create policy "Users create tournaments they own"
  on public.tournaments for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Owners manage their tournaments"
  on public.tournaments for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Users see their own tournament membership"
  on public.tournament_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_tournament_owner(tournament_id)
  );

create policy "Tournament members read participating teams"
  on public.tournament_clubs for select to authenticated
  using (public.can_view_tournament(tournament_id));

create policy "Tournament owners manage participating teams"
  on public.tournament_clubs for all to authenticated
  using (public.is_tournament_owner(tournament_id))
  with check (public.is_tournament_owner(tournament_id));

create policy "Tournament members read player snapshots"
  on public.tournament_players for select to authenticated
  using (public.can_view_tournament(tournament_id));

create policy "Tournament owners manage player snapshots"
  on public.tournament_players for all to authenticated
  using (public.is_tournament_owner(tournament_id))
  with check (public.is_tournament_owner(tournament_id));

create policy "Tournament members read matches"
  on public.matches for select to authenticated
  using (public.can_view_tournament(tournament_id));

create policy "Tournament owners manage matches"
  on public.matches for all to authenticated
  using (public.is_tournament_owner(tournament_id))
  with check (public.is_tournament_owner(tournament_id));

create policy "Tournament members read match goals"
  on public.match_events for select to authenticated
  using (public.can_view_tournament(tournament_id));

create policy "Tournament owners manage match goals"
  on public.match_events for all to authenticated
  using (public.is_tournament_owner(tournament_id))
  with check (public.is_tournament_owner(tournament_id));

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.clubs,
  public.players,
  public.tournament_members,
  public.tournament_clubs,
  public.tournament_players,
  public.matches,
  public.match_events
to authenticated;
grant select on public.player_transfers to authenticated;
grant select, insert, update on public.tournaments to authenticated;
revoke execute on function public.is_tournament_owner(uuid) from public, anon;
revoke execute on function public.can_view_tournament(uuid) from public, anon;
revoke execute on function public.join_tournament_by_code(text) from public, anon;
grant execute on function public.is_tournament_owner(uuid) to authenticated;
grant execute on function public.can_view_tournament(uuid) to authenticated;
grant execute on function public.join_tournament_by_code(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'club-crests',
  'club-crests',
  true,
  5242880,
  array['image/png', 'image/jpeg']
)
on conflict (id) do nothing;

create policy "Club crests are publicly readable"
  on storage.objects for select
  using (bucket_id = 'club-crests');

create policy "Users upload their own club crests"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'club-crests'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users update their own club crests"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'club-crests'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'club-crests'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users delete their own club crests"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'club-crests'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
