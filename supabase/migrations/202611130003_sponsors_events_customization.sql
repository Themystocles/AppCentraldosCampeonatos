create or replace function public.create_tournament(
  target_name text,
  target_format public.tournament_format
)
returns table (
  id uuid,
  name text,
  format public.tournament_format,
  status public.tournament_status,
  share_code text,
  created_at timestamptz,
  points_win smallint,
  points_draw smallint,
  points_loss smallint,
  settings jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária para criar um torneio';
  end if;

  if target_name is null or char_length(trim(target_name)) not between 1 and 100 then
    raise exception 'O nome do torneio deve ter entre 1 e 100 caracteres';
  end if;

  return query
    insert into public.tournaments as created (owner_id, name, format)
    values (auth.uid(), trim(target_name), target_format)
    returning
      created.id,
      created.name,
      created.format,
      created.status,
      created.share_code,
      created.created_at,
      created.points_win,
      created.points_draw,
      created.points_loss,
      created.settings;
end;
$$;

revoke execute on function public.create_tournament(text, public.tournament_format)
  from public, anon;
grant execute on function public.create_tournament(text, public.tournament_format)
  to authenticated;

alter table public.matches
  add column if not exists bracket_position integer,
  add column if not exists home_penalty_score smallint,
  add column if not exists away_penalty_score smallint,
  add constraint matches_bracket_position_positive
    check (bracket_position is null or bracket_position > 0),
  add constraint matches_home_penalty_score_nonnegative
    check (home_penalty_score is null or home_penalty_score >= 0),
  add constraint matches_away_penalty_score_nonnegative
    check (away_penalty_score is null or away_penalty_score >= 0),
  add constraint matches_penalty_scores_valid
    check (
      (home_penalty_score is null and away_penalty_score is null)
      or (
        home_penalty_score is not null
        and away_penalty_score is not null
        and home_score is not null
        and away_score is not null
        and home_score = away_score
        and home_penalty_score <> away_penalty_score
      )
    );

create unique index matches_tournament_round_bracket_position_unique
  on public.matches (tournament_id, round_number, bracket_position)
  where bracket_position is not null;

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  description text check (description is null or char_length(description) <= 500),
  website_url text check (website_url is null or char_length(website_url) <= 2048),
  image_path text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, id)
);

create index sponsors_owner_order_idx
  on public.sponsors (owner_id, is_active, sort_order, created_at);

alter table public.sponsors enable row level security;

create policy "Users manage their own sponsors"
  on public.sponsors for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and image_path like owner_id::text || '/%'
  );

grant select, insert, update, delete on public.sponsors to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sponsor-images',
  'sponsor-images',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

create policy "Sponsor images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'sponsor-images');

create policy "Users upload their own sponsor images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sponsor-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users update their own sponsor images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'sponsor-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'sponsor-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users delete their own sponsor images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sponsor-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

alter table public.match_events
  add column client_event_id text;

create unique index match_events_client_event_id_unique
  on public.match_events (client_event_id);

create or replace function public.record_match_event(
  target_match uuid,
  target_team uuid,
  target_player uuid,
  target_event_type text,
  target_minute smallint,
  target_client_event_id text
)
returns table (
  event_id uuid,
  home_score integer,
  away_score integer,
  match_status public.match_status
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  match_row public.matches%rowtype;
  tournament_state public.tournament_status;
  player_name text;
  created_event_id uuid;
  existing_event public.match_events%rowtype;
  home_delta integer := 0;
  away_delta integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária para registrar eventos';
  end if;

  if target_client_event_id is null or char_length(trim(target_client_event_id)) not between 1 and 100 then
    raise exception 'Identificador do evento inválido';
  end if;

  select m.*
    into match_row
    from public.matches m
    join public.tournaments t on t.id = m.tournament_id
   where m.id = target_match
     and t.owner_id = auth.uid()
   for update of m;

  if not found then
    raise exception 'Partida não encontrada ou não pertence ao usuário';
  end if;

  select t.status
    into tournament_state
    from public.tournaments t
   where t.id = match_row.tournament_id;

  if tournament_state <> 'active' then
    raise exception 'Só é possível registrar eventos em torneios ativos';
  end if;
  if match_row.status = 'finished' then
    raise exception 'A partida já foi finalizada';
  end if;
  if target_team not in (match_row.home_team_id, match_row.away_team_id) then
    raise exception 'O clube selecionado não participa desta partida';
  end if;
  if target_event_type not in ('goal', 'own_goal', 'yellow_card', 'red_card') then
    raise exception 'Tipo de evento inválido';
  end if;
  if target_minute is null or target_minute not between 0 and 150 then
    raise exception 'O minuto deve estar entre 0 e 150';
  end if;

  select tp.player_name_snapshot
    into player_name
    from public.tournament_players tp
   where tp.id = target_player
     and tp.tournament_id = match_row.tournament_id
     and tp.team_id = target_team
     and tp.owner_id = auth.uid();

  if not found then
    raise exception 'O jogador selecionado não pertence ao clube neste torneio';
  end if;

  select me.*
    into existing_event
    from public.match_events me
   where me.client_event_id = target_client_event_id;

  if found then
    if existing_event.match_id is distinct from target_match
       or existing_event.team_id is distinct from target_team
       or existing_event.tournament_player_id is distinct from target_player
       or existing_event.event_type is distinct from target_event_type
       or existing_event.minute is distinct from target_minute then
      raise exception 'Identificador de evento já utilizado com outros dados';
    end if;

    return query
      select existing_event.id, m.home_score, m.away_score, m.status
        from public.matches m
       where m.id = target_match;
    return;
  end if;

  insert into public.match_events (
    owner_id,
    tournament_id,
    match_id,
    team_id,
    event_type,
    tournament_player_id,
    scorer_name_snapshot,
    minute,
    client_event_id
  )
  values (
    auth.uid(),
    match_row.tournament_id,
    target_match,
    target_team,
    target_event_type,
    target_player,
    player_name,
    target_minute,
    target_client_event_id
  )
  on conflict (client_event_id) do nothing
  returning id into created_event_id;

  if created_event_id is null then
    select me.*
      into existing_event
      from public.match_events me
     where me.client_event_id = target_client_event_id;

    if not found
       or existing_event.match_id is distinct from target_match
       or existing_event.team_id is distinct from target_team
       or existing_event.tournament_player_id is distinct from target_player
       or existing_event.event_type is distinct from target_event_type
       or existing_event.minute is distinct from target_minute then
      raise exception 'Identificador de evento já utilizado com outros dados';
    end if;
    created_event_id := existing_event.id;

    return query
      select created_event_id, m.home_score, m.away_score, m.status
        from public.matches m
       where m.id = target_match;
    return;
  end if;

  if target_event_type = 'goal' then
    if target_team = match_row.home_team_id then
      home_delta := 1;
    else
      away_delta := 1;
    end if;
  elsif target_event_type = 'own_goal' then
    if target_team = match_row.home_team_id then
      away_delta := 1;
    else
      home_delta := 1;
    end if;
  end if;

  update public.matches m
     set home_score = coalesce(m.home_score, 0) + home_delta,
         away_score = coalesce(m.away_score, 0) + away_delta,
         status = 'live'
   where m.id = target_match
  returning m.home_score, m.away_score, m.status
       into home_score, away_score, match_status;

  event_id := created_event_id;
  return next;
end;
$$;

revoke execute on function public.record_match_event(
  uuid, uuid, uuid, text, smallint, text
) from public, anon;
grant execute on function public.record_match_event(
  uuid, uuid, uuid, text, smallint, text
) to authenticated;

create or replace function public.guard_tournament_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  group_count integer;
  qualifiers_per_group integer;
begin
  if jsonb_typeof(new.settings) <> 'object' then
    raise exception 'As configurações do torneio devem ser um objeto JSON';
  end if;

  if new.settings ? 'group_count' then
    if new.settings ->> 'group_count' !~ '^[0-9]+$' then
      raise exception 'A quantidade de grupos deve ser um número inteiro';
    end if;
    group_count := (new.settings ->> 'group_count')::integer;
    if group_count not between 2 and 32 then
      raise exception 'A quantidade de grupos deve estar entre 2 e 32';
    end if;
  end if;

  if new.settings ? 'qualifiers_per_group' then
    if new.settings ->> 'qualifiers_per_group' !~ '^[0-9]+$' then
      raise exception 'A quantidade de classificados deve ser um número inteiro';
    end if;
    qualifiers_per_group := (new.settings ->> 'qualifiers_per_group')::integer;
    if qualifiers_per_group not between 1 and 32 then
      raise exception 'A quantidade de classificados por grupo deve estar entre 1 e 32';
    end if;
  end if;

  if new.settings ? 'custom_format_name'
     and char_length(new.settings ->> 'custom_format_name') > 60 then
    raise exception 'O nome personalizado do formato não pode exceder 60 caracteres';
  end if;
  if new.settings ? 'rules'
     and char_length(new.settings ->> 'rules') > 1000 then
    raise exception 'As regras do torneio não podem exceder 1000 caracteres';
  end if;
  if new.settings ? 'return_leg'
     and jsonb_typeof(new.settings -> 'return_leg') <> 'boolean' then
    raise exception 'A configuração de returno deve ser verdadeira ou falsa';
  end if;

  if old.status <> 'draft'
     and (
       new.points_win is distinct from old.points_win
       or new.points_draw is distinct from old.points_draw
       or new.points_loss is distinct from old.points_loss
       or (new.settings -> 'group_count') is distinct from (old.settings -> 'group_count')
       or (new.settings -> 'qualifiers_per_group') is distinct from (old.settings -> 'qualifiers_per_group')
       or (new.settings -> 'return_leg') is distinct from (old.settings -> 'return_leg')
     ) then
    raise exception 'Regras de competição não podem ser alteradas após o início';
  end if;

  return new;
end;
$$;

create trigger guard_tournament_settings_before_change
  before insert or update of settings, points_win, points_draw, points_loss
  on public.tournaments
  for each row execute function public.guard_tournament_settings();

create or replace function public.guard_tournament_club_group()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  tournament_state public.tournament_status;
begin
  if new.group_name is not distinct from old.group_name then
    return new;
  end if;

  select t.status
    into tournament_state
    from public.tournaments t
   where t.id = new.tournament_id
     and t.owner_id = new.owner_id;
  if tournament_state <> 'draft' then
    raise exception 'As chaves só podem ser alteradas antes do início do torneio';
  end if;
  if new.group_name is not null
     and char_length(trim(new.group_name)) not between 1 and 40 then
    raise exception 'O nome da chave deve ter entre 1 e 40 caracteres';
  end if;

  return new;
end;
$$;

create trigger guard_tournament_club_group_before_change
  before update of group_name on public.tournament_clubs
  for each row execute function public.guard_tournament_club_group();

create or replace function public.create_group_stage_matches(
  target_tournament uuid,
  fixture_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  tournament_kind public.tournament_format;
  tournament_settings jsonb;
  group_total integer;
  team_total integer;
  expected_match_count integer;
  expected_round_count integer;
  leg_count integer;
  fixture_count integer;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária';
  end if;

  select t.owner_id, t.status, t.format, t.settings
    into tournament_owner, tournament_state, tournament_kind, tournament_settings
    from public.tournaments t
   where t.id = target_tournament
   for update;

  if not found or tournament_owner <> auth.uid() then
    raise exception 'Torneio não encontrado ou não pertence ao usuário';
  end if;
  if tournament_state <> 'draft' then
    raise exception 'As partidas só podem ser geradas antes do início';
  end if;
  if tournament_kind <> 'groups_knockout' then
    raise exception 'O torneio não usa o formato grupos e mata-mata';
  end if;
  if fixture_rows is null or jsonb_typeof(fixture_rows) <> 'array'
     or jsonb_array_length(fixture_rows) = 0 then
    raise exception 'Informe as partidas da fase de grupos';
  end if;
  if exists (
    select 1 from public.matches m where m.tournament_id = target_tournament
  ) then
    raise exception 'As partidas deste torneio já foram geradas';
  end if;

  select count(*), count(distinct tc.group_name)
    into team_total, group_total
    from public.tournament_clubs tc
   where tc.tournament_id = target_tournament;
  if team_total < 4 or group_total < 2 then
    raise exception 'Adicione ao menos quatro clubes distribuídos em dois grupos';
  end if;
  if exists (
    select 1
      from public.tournament_clubs tc
     where tc.tournament_id = target_tournament
       and tc.group_name is null
  ) then
    raise exception 'Todos os clubes devem ser associados a um grupo';
  end if;
  if exists (
    select 1
      from public.tournament_clubs tc
     where tc.tournament_id = target_tournament
     group by tc.group_name
    having count(*) < 2
  ) then
    raise exception 'Cada grupo precisa ter ao menos dois clubes';
  end if;
  if tournament_settings ? 'group_count'
     and group_total <> (tournament_settings ->> 'group_count')::integer then
    raise exception 'A quantidade de grupos não corresponde às configurações do torneio';
  end if;

  leg_count := case
    when coalesce((tournament_settings ->> 'return_leg')::boolean, false) then 2
    else 1
  end;
  select coalesce(
    sum((group_size * (group_size - 1) / 2)::integer),
    0
  ) * leg_count
    into expected_match_count
    from (
      select count(*)::integer as group_size
        from public.tournament_clubs tc
       where tc.tournament_id = target_tournament
       group by tc.group_name
    ) groups_data;

  fixture_count := jsonb_array_length(fixture_rows);
  if fixture_count <> expected_match_count then
    raise exception 'A quantidade de partidas não corresponde aos grupos';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        group_name text,
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     where f.group_name is null
        or char_length(trim(f.group_name)) not between 1 and 40
        or f.round_number is null
        or f.round_number < 1
        or f.home_team_id is null
        or f.away_team_id is null
        or f.home_team_id = f.away_team_id
        or not exists (
          select 1
            from public.tournament_clubs tc
           where tc.tournament_id = target_tournament
             and tc.id = f.home_team_id
             and tc.group_name = f.group_name
        )
        or not exists (
          select 1
            from public.tournament_clubs tc
           where tc.tournament_id = target_tournament
             and tc.id = f.away_team_id
             and tc.group_name = f.group_name
        )
  ) then
    raise exception 'Uma partida contém grupo, clube ou rodada inválidos';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        group_name text,
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     group by f.group_name, f.round_number, f.home_team_id, f.away_team_id
    having count(*) > 1
  ) then
    raise exception 'A fase de grupos contém partidas duplicadas';
  end if;

  if exists (
    select 1
      from public.tournament_clubs tc
     where tc.tournament_id = target_tournament
     group by tc.group_name
    having not exists (
      select 1
        from jsonb_to_recordset(fixture_rows) as f(
          group_name text,
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
       where f.group_name = tc.group_name
    )
  ) then
    raise exception 'Um grupo não possui partidas';
  end if;

  if exists (
    with fixture_data as (
      select f.group_name, f.round_number, f.home_team_id, f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          group_name text,
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ),
    group_sizes as (
      select tc.group_name, count(*)::integer as team_count
        from public.tournament_clubs tc
       where tc.tournament_id = target_tournament
       group by tc.group_name
    ),
    rounds as (
      select
        fd.group_name,
        count(distinct fd.round_number)::integer as round_count,
        min(fd.round_number) as first_round,
        max(fd.round_number) as last_round,
        gs.team_count
      from fixture_data fd
      join group_sizes gs on gs.group_name = fd.group_name
      group by fd.group_name, gs.team_count
    )
    select 1
      from rounds r
     where r.first_round <> 1
        or r.last_round <> (
          case when mod(r.team_count, 2) = 0 then r.team_count - 1 else r.team_count end
        ) * leg_count
        or r.round_count <> (
          case when mod(r.team_count, 2) = 0 then r.team_count - 1 else r.team_count end
        ) * leg_count
  ) then
    raise exception 'As rodadas da fase de grupos estão incompletas';
  end if;

  if exists (
    with fixture_data as (
      select f.group_name, f.round_number, f.home_team_id, f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          group_name text,
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ),
    appearances as (
      select fd.group_name, fd.round_number, fd.home_team_id as team_id from fixture_data fd
      union all
      select fd.group_name, fd.round_number, fd.away_team_id as team_id from fixture_data fd
    )
    select 1
      from appearances a
     group by a.group_name, a.round_number, a.team_id
    having count(*) > 1
  ) then
    raise exception 'Um clube não pode jogar duas vezes na mesma rodada';
  end if;

  if exists (
    with fixture_data as (
      select f.group_name, f.round_number, f.home_team_id, f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          group_name text,
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ),
    group_sizes as (
      select tc.group_name, count(*)::integer as team_count
        from public.tournament_clubs tc
       where tc.tournament_id = target_tournament
       group by tc.group_name
    )
    select 1
      from fixture_data fd
      join group_sizes gs on gs.group_name = fd.group_name
     group by fd.group_name, fd.round_number, gs.team_count
    having count(*) <> gs.team_count / 2
  ) then
    raise exception 'Cada rodada precisa conter o número correto de partidas por grupo';
  end if;

  if exists (
    with fixture_data as (
      select f.group_name, f.home_team_id, f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          group_name text,
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ),
    pair_counts as (
      select
        fd.group_name,
        least(fd.home_team_id, fd.away_team_id) as first_team,
        greatest(fd.home_team_id, fd.away_team_id) as second_team,
        count(*)::integer as meetings,
        count(*) filter (
          where fd.home_team_id = least(fd.home_team_id, fd.away_team_id)
        )::integer as first_team_home,
        count(*) filter (
          where fd.home_team_id = greatest(fd.home_team_id, fd.away_team_id)
        )::integer as second_team_home
      from fixture_data fd
      group by
        fd.group_name,
        least(fd.home_team_id, fd.away_team_id),
        greatest(fd.home_team_id, fd.away_team_id)
    )
    select 1
      from pair_counts pc
     where pc.meetings <> leg_count
        or (
          leg_count = 2
          and (pc.first_team_home <> 1 or pc.second_team_home <> 1)
        )
  ) then
    raise exception 'Cada par deve se enfrentar uma vez por turno com mando invertido no returno';
  end if;

  delete from public.tournament_players tp
   where tp.tournament_id = target_tournament;

  insert into public.tournament_players (
    owner_id,
    tournament_id,
    team_id,
    player_id,
    player_name_snapshot,
    position_snapshot
  )
  select
    auth.uid(),
    target_tournament,
    tc.id,
    p.id,
    p.name,
    p.position
  from public.tournament_clubs tc
  join public.players p
    on p.owner_id = tc.owner_id
   and p.club_id = tc.club_id
  where tc.tournament_id = target_tournament;

  insert into public.matches (
    owner_id,
    tournament_id,
    round_number,
    group_name,
    home_team_id,
    away_team_id
  )
  select
    auth.uid(),
    target_tournament,
    f.round_number,
    f.group_name,
    f.home_team_id,
    f.away_team_id
  from jsonb_to_recordset(fixture_rows) as f(
    group_name text,
    round_number integer,
    home_team_id uuid,
    away_team_id uuid
  );
  get diagnostics inserted_count = row_count;

  update public.tournaments
     set status = 'active'
   where id = target_tournament;

  return inserted_count;
end;
$$;

revoke execute on function public.create_group_stage_matches(uuid, jsonb)
  from public, anon;
grant execute on function public.create_group_stage_matches(uuid, jsonb)
  to authenticated;

create or replace function public.assign_tournament_group(
  target_tournament uuid,
  target_team uuid,
  target_group text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  normalized_group text;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária';
  end if;

  select t.owner_id, t.status
    into tournament_owner, tournament_state
    from public.tournaments t
   where t.id = target_tournament
   for update;
  if not found or tournament_owner <> auth.uid() then
    raise exception 'Torneio não encontrado ou não pertence ao usuário';
  end if;
  if tournament_state <> 'draft' then
    raise exception 'As chaves só podem ser alteradas antes do início';
  end if;

  normalized_group := nullif(trim(target_group), '');
  if normalized_group is not null
     and char_length(normalized_group) not between 1 and 40 then
    raise exception 'O nome da chave deve ter entre 1 e 40 caracteres';
  end if;

  update public.tournament_clubs tc
     set group_name = normalized_group
   where tc.id = target_team
     and tc.tournament_id = target_tournament
     and tc.owner_id = auth.uid();
  if not found then
    raise exception 'Clube não encontrado neste torneio';
  end if;
end;
$$;

revoke execute on function public.assign_tournament_group(uuid, uuid, text)
  from public, anon;
grant execute on function public.assign_tournament_group(uuid, uuid, text)
  to authenticated;

create or replace function public.assign_tournament_groups(
  target_tournament uuid,
  group_assignments jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  tournament_kind public.tournament_format;
  expected_team_count integer;
  assignment_count integer;
  group_total integer;
  updated_count integer;
  configured_group_count integer;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária';
  end if;
  select t.owner_id, t.status, t.format,
         nullif(t.settings ->> 'group_count', '')::integer
    into tournament_owner, tournament_state, tournament_kind, configured_group_count
    from public.tournaments t
   where t.id = target_tournament
   for update;
  if not found or tournament_owner <> auth.uid() then
    raise exception 'Torneio não encontrado ou não pertence ao usuário';
  end if;
  if tournament_state <> 'draft' or tournament_kind <> 'groups_knockout' then
    raise exception 'Os grupos só podem ser configurados antes do início de um torneio de grupos';
  end if;
  if group_assignments is null or jsonb_typeof(group_assignments) <> 'array' then
    raise exception 'A distribuição deve ser enviada como uma lista';
  end if;

  select count(*) into expected_team_count
    from public.tournament_clubs tc
   where tc.tournament_id = target_tournament;
  select count(*), count(distinct f.group_name)
    into assignment_count, group_total
    from jsonb_to_recordset(group_assignments) as f(
      team_id uuid,
      group_name text
    );
  if expected_team_count < 4 or assignment_count <> expected_team_count then
    raise exception 'Atribua todos os clubes; são necessários ao menos quatro clubes';
  end if;
  if group_total < 2 or (configured_group_count is not null and group_total <> configured_group_count) then
    raise exception 'A quantidade de chaves deve corresponder à configuração do torneio';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(group_assignments) as f(
        team_id uuid,
        group_name text
      )
     where f.team_id is null
        or f.group_name is null
        or char_length(trim(f.group_name)) not between 1 and 40
  ) then
    raise exception 'Cada clube precisa de uma chave válida';
  end if;
  if exists (
    select f.team_id
      from jsonb_to_recordset(group_assignments) as f(
        team_id uuid,
        group_name text
      )
     group by f.team_id
    having count(*) <> 1
  ) then
    raise exception 'Um clube não pode ser atribuído mais de uma vez';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(group_assignments) as f(
        team_id uuid,
        group_name text
      )
     where not exists (
       select 1
         from public.tournament_clubs tc
        where tc.tournament_id = target_tournament
          and tc.id = f.team_id
          and tc.owner_id = auth.uid()
     )
  ) then
    raise exception 'A lista contém um clube que não participa deste torneio';
  end if;
  if exists (
    select f.group_name
      from jsonb_to_recordset(group_assignments) as f(
        team_id uuid,
        group_name text
      )
     group by f.group_name
    having count(*) < 2
  ) then
    raise exception 'Cada chave precisa ter ao menos dois clubes';
  end if;

  update public.tournament_clubs tc
     set group_name = f.group_name
    from jsonb_to_recordset(group_assignments) as f(
      team_id uuid,
      group_name text
    )
   where tc.id = f.team_id
     and tc.tournament_id = target_tournament
     and tc.owner_id = auth.uid();
  get diagnostics updated_count = row_count;
  if updated_count <> expected_team_count then
    raise exception 'Não foi possível salvar a distribuição completa dos grupos';
  end if;
  return updated_count;
end;
$$;

revoke execute on function public.assign_tournament_groups(uuid, jsonb)
  from public, anon;
grant execute on function public.assign_tournament_groups(uuid, jsonb)
  to authenticated;

create or replace function public.create_knockout_matches(
  target_tournament uuid,
  fixture_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  tournament_kind public.tournament_format;
  team_total integer;
  fixture_total integer;
  distinct_team_total integer;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária';
  end if;
  select t.owner_id, t.status, t.format
    into tournament_owner, tournament_state, tournament_kind
    from public.tournaments t
   where t.id = target_tournament
   for update;
  if not found or tournament_owner <> auth.uid() then
    raise exception 'Torneio não encontrado ou não pertence ao usuário';
  end if;
  if tournament_state <> 'draft' or tournament_kind <> 'knockout' then
    raise exception 'Os confrontos iniciais só podem ser gerados em um mata-mata em preparação';
  end if;
  if fixture_rows is null or jsonb_typeof(fixture_rows) <> 'array' then
    raise exception 'Informe os confrontos iniciais';
  end if;
  if exists (
    select 1 from public.matches m where m.tournament_id = target_tournament
  ) then
    raise exception 'Os confrontos deste torneio já foram gerados';
  end if;

  select count(*) into team_total
    from public.tournament_clubs tc
   where tc.tournament_id = target_tournament;
  if team_total < 2 or (team_total & (team_total - 1)) <> 0 then
    raise exception 'O mata-mata precisa de 2 ou mais clubes em quantidade de potência de 2';
  end if;
  fixture_total := jsonb_array_length(fixture_rows);
  if fixture_total <> team_total / 2 then
    raise exception 'A quantidade de confrontos não corresponde ao número de clubes';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     where f.round_number <> 1
        or f.home_team_id is null
        or f.away_team_id is null
        or f.home_team_id = f.away_team_id
        or not exists (
          select 1 from public.tournament_clubs tc
           where tc.tournament_id = target_tournament and tc.id = f.home_team_id
        )
        or not exists (
          select 1 from public.tournament_clubs tc
           where tc.tournament_id = target_tournament and tc.id = f.away_team_id
        )
  ) then
    raise exception 'Um confronto contém clubes ou dados inválidos';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     group by f.home_team_id, f.away_team_id
    having count(*) > 1
  ) then
    raise exception 'Há confrontos duplicados';
  end if;
  select count(*) into distinct_team_total
    from (
      select f.home_team_id as team_id
        from jsonb_to_recordset(fixture_rows) as f(
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
      union
      select f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ) participants;
  if distinct_team_total <> team_total then
    raise exception 'Cada clube deve participar de exatamente um confronto';
  end if;

  delete from public.tournament_players tp
   where tp.tournament_id = target_tournament;
  insert into public.tournament_players (
    owner_id, tournament_id, team_id, player_id, player_name_snapshot, position_snapshot
  )
  select auth.uid(), target_tournament, tc.id, p.id, p.name, p.position
    from public.tournament_clubs tc
    join public.players p on p.owner_id = tc.owner_id and p.club_id = tc.club_id
   where tc.tournament_id = target_tournament;

  insert into public.matches (
    owner_id, tournament_id, round_number, home_team_id, away_team_id, bracket_position
  )
  select
    auth.uid(),
    target_tournament,
    1,
    f.home_team_id,
    f.away_team_id,
    f.position::integer
  from jsonb_array_elements(fixture_rows) with ordinality as item(value, position)
  cross join lateral jsonb_to_record(item.value) as f(
    home_team_id uuid,
    away_team_id uuid
  );
  get diagnostics inserted_count = row_count;

  update public.tournaments set status = 'active' where id = target_tournament;
  return inserted_count;
end;
$$;

revoke execute on function public.create_knockout_matches(uuid, jsonb)
  from public, anon;
grant execute on function public.create_knockout_matches(uuid, jsonb)
  to authenticated;

create or replace function public.create_group_knockout_matches(
  target_tournament uuid,
  fixture_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  tournament_kind public.tournament_format;
  tournament_settings jsonb;
  points_win smallint;
  points_draw smallint;
  points_loss smallint;
  qualifiers_per_group integer;
  group_total integer;
  last_group_round integer;
  expected_round integer;
  qualified_team_ids uuid[];
  qualified_count integer;
  fixture_count integer;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária';
  end if;
  select t.owner_id, t.status, t.format, t.settings,
         t.points_win, t.points_draw, t.points_loss
    into tournament_owner, tournament_state, tournament_kind, tournament_settings,
         points_win, points_draw, points_loss
    from public.tournaments t
   where t.id = target_tournament
   for update;
  if not found or tournament_owner <> auth.uid() then
    raise exception 'Torneio não encontrado ou não pertence ao usuário';
  end if;
  if tournament_state <> 'active' or tournament_kind <> 'groups_knockout' then
    raise exception 'A fase eliminatória exige um torneio ativo de grupos e mata-mata';
  end if;
  if fixture_rows is null or jsonb_typeof(fixture_rows) <> 'array' then
    raise exception 'Informe os confrontos da fase eliminatória';
  end if;
  if exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
       and m.group_name is null
  ) then
    raise exception 'A fase eliminatória já foi gerada';
  end if;
  if not exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
  ) or exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
       and (m.group_name is null or m.status <> 'finished')
  ) then
    raise exception 'Finalize todas as partidas da fase de grupos antes de avançar';
  end if;

  qualifiers_per_group :=
    coalesce((tournament_settings ->> 'qualifiers_per_group')::integer, 2);
  select count(distinct tc.group_name), max(m.round_number)
    into group_total, last_group_round
    from public.tournament_clubs tc
    join public.matches m
      on m.tournament_id = tc.tournament_id
     and m.group_name = tc.group_name
   where tc.tournament_id = target_tournament;
  if group_total < 2 or qualifiers_per_group < 1 then
    raise exception 'Configure grupos e classificados válidos antes de avançar';
  end if;
  if exists (
    select 1
      from public.tournament_clubs tc
     where tc.tournament_id = target_tournament
     group by tc.group_name
    having count(*) < qualifiers_per_group
  ) then
    raise exception 'Um grupo tem menos clubes que a quantidade de classificados configurada';
  end if;

  with group_standings as (
    select
      tc.id as team_id,
      tc.group_name,
      tc.club_name_snapshot,
      coalesce(sum(
        case
          when m.status <> 'finished' or m.id is null then 0
          when m.home_score = m.away_score then points_draw
          when (m.home_team_id = tc.id and m.home_score > m.away_score)
            or (m.away_team_id = tc.id and m.away_score > m.home_score)
            then points_win
          else points_loss
        end
      ), 0)::integer as points,
      coalesce(sum(
        case
          when m.status = 'finished'
           and (
             (m.home_team_id = tc.id and m.home_score > m.away_score)
             or (m.away_team_id = tc.id and m.away_score > m.home_score)
           )
          then 1 else 0
        end
      ), 0)::integer as wins,
      coalesce(sum(
        case when m.home_team_id = tc.id then m.home_score else m.away_score end
      ), 0)::integer as goals_for,
      coalesce(sum(
        case when m.home_team_id = tc.id then m.away_score else m.home_score end
      ), 0)::integer as goals_against
    from public.tournament_clubs tc
    left join public.matches m
      on m.tournament_id = tc.tournament_id
     and m.group_name = tc.group_name
     and m.status = 'finished'
     and tc.id in (m.home_team_id, m.away_team_id)
    where tc.tournament_id = target_tournament
    group by tc.id, tc.group_name, tc.club_name_snapshot
  ),
  ranked as (
    select
      gs.team_id,
      gs.group_name,
      row_number() over (
        partition by gs.group_name
        order by
          gs.points desc,
          gs.wins desc,
          (gs.goals_for - gs.goals_against) desc,
          gs.goals_for desc,
          gs.club_name_snapshot
      ) as group_position
    from group_standings gs
  )
  select array_agg(r.team_id order by r.group_name, r.group_position)
    into qualified_team_ids
    from ranked r
   where r.group_position <= qualifiers_per_group;

  qualified_count := coalesce(array_length(qualified_team_ids, 1), 0);
  if qualified_count <> group_total * qualifiers_per_group
     or qualified_count < 2
     or (qualified_count & (qualified_count - 1)) <> 0 then
    raise exception 'A quantidade de classificados precisa formar um mata-mata de tamanho potência de 2';
  end if;

  select max(m.round_number) + 1
    into expected_round
    from public.matches m
   where m.tournament_id = target_tournament;
  fixture_count := jsonb_array_length(fixture_rows);
  if fixture_count <> qualified_count / 2 then
    raise exception 'A quantidade de confrontos não corresponde aos classificados';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     where f.round_number <> expected_round
        or f.home_team_id is null
        or f.away_team_id is null
        or f.home_team_id = f.away_team_id
        or not f.home_team_id = any(qualified_team_ids)
        or not f.away_team_id = any(qualified_team_ids)
  ) then
    raise exception 'Um confronto contém clubes não classificados ou rodada inválida';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     group by f.home_team_id, f.away_team_id
    having count(*) > 1
  ) then
    raise exception 'Há confrontos eliminatórios duplicados';
  end if;
  if (
    select count(*)
      from (
        select f.home_team_id as team_id
          from jsonb_to_recordset(fixture_rows) as f(
            round_number integer,
            home_team_id uuid,
            away_team_id uuid
          )
        union
        select f.away_team_id
          from jsonb_to_recordset(fixture_rows) as f(
            round_number integer,
            home_team_id uuid,
            away_team_id uuid
          )
      ) fixture_teams
  ) <> qualified_count then
    raise exception 'Cada classificado deve participar de exatamente um confronto';
  end if;

  insert into public.matches (
    owner_id, tournament_id, round_number, home_team_id, away_team_id, bracket_position
  )
  select
    auth.uid(),
    target_tournament,
    expected_round,
    f.home_team_id,
    f.away_team_id,
    f.position::integer
  from jsonb_array_elements(fixture_rows) with ordinality as item(value, position)
  cross join lateral jsonb_to_record(item.value) as f(
    home_team_id uuid,
    away_team_id uuid
  );
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke execute on function public.create_group_knockout_matches(uuid, jsonb)
  from public, anon;
grant execute on function public.create_group_knockout_matches(uuid, jsonb)
  to authenticated;

create or replace function public.advance_knockout_round(
  target_tournament uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  tournament_kind public.tournament_format;
  last_knockout_round integer;
  match_count integer;
  winners uuid[];
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária';
  end if;
  select t.owner_id, t.status, t.format
    into tournament_owner, tournament_state, tournament_kind
    from public.tournaments t
   where t.id = target_tournament
   for update;
  if not found or tournament_owner <> auth.uid() then
    raise exception 'Torneio não encontrado ou não pertence ao usuário';
  end if;
  if tournament_state <> 'active'
     or tournament_kind not in ('knockout', 'groups_knockout') then
    raise exception 'O avanço exige um torneio eliminatório ativo';
  end if;
  if tournament_kind = 'groups_knockout'
     and not exists (
       select 1
         from public.matches m
        where m.tournament_id = target_tournament
          and m.group_name is null
     ) then
    raise exception 'Gere a fase eliminatória após finalizar os grupos';
  end if;

  select max(m.round_number)
    into last_knockout_round
    from public.matches m
   where m.tournament_id = target_tournament
     and m.group_name is null;
  if last_knockout_round is null then
    raise exception 'Nenhuma fase eliminatória foi gerada';
  end if;

  select count(*)
    into match_count
    from public.matches m
   where m.tournament_id = target_tournament
     and m.group_name is null
     and m.round_number = last_knockout_round;
  if match_count < 1 then
    raise exception 'A fase atual não possui partidas';
  end if;
  if exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
       and m.group_name is null
       and m.round_number = last_knockout_round
       and (
         m.status <> 'finished'
         or m.home_score is null
         or m.away_score is null
         or (
           m.home_score = m.away_score
           and (
             m.home_penalty_score is null
             or m.away_penalty_score is null
             or m.home_penalty_score = m.away_penalty_score
           )
         )
       )
  ) then
    raise exception 'Finalize todas as partidas e resolva os empates nos pênaltis antes de avançar';
  end if;
  if match_count = 1 then
    raise exception 'A final já foi disputada; o mata-mata está concluído';
  end if;

  select array_agg(
    case
      when m.home_score > m.away_score then m.home_team_id
      when m.away_score > m.home_score then m.away_team_id
      when m.home_penalty_score > m.away_penalty_score then m.home_team_id
      else m.away_team_id
    end
    order by m.bracket_position
  )
    into winners
    from public.matches m
   where m.tournament_id = target_tournament
     and m.group_name is null
     and m.round_number = last_knockout_round;

  if array_length(winners, 1) is null
     or array_length(winners, 1) < 2
     or mod(array_length(winners, 1), 2) <> 0 then
    raise exception 'Não há quantidade válida de vencedores para gerar a próxima fase';
  end if;

  insert into public.matches (
    owner_id, tournament_id, round_number, home_team_id, away_team_id, bracket_position
  )
  select
    auth.uid(),
    target_tournament,
    last_knockout_round + 1,
    winners[position],
    winners[position + 1],
    ((position + 1) / 2)::integer
  from generate_series(1, array_length(winners, 1), 2) as position;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke execute on function public.advance_knockout_round(uuid)
  from public, anon;
grant execute on function public.advance_knockout_round(uuid)
  to authenticated;
