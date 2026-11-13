create unique index if not exists matches_round_fixture_unique
  on public.matches (tournament_id, round_number, home_team_id, away_team_id);

create or replace function public.add_tournament_club(
  target_tournament uuid,
  target_club uuid,
  target_group_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
  source_club public.clubs%rowtype;
  new_team_id uuid;
  normalized_group_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select t.owner_id, t.status
    into tournament_owner, tournament_state
    from public.tournaments t
   where t.id = target_tournament;

  if not found or tournament_owner <> auth.uid() then
    raise exception 'Tournament not found or not owned by this user';
  end if;
  if tournament_state <> 'draft' then
    raise exception 'Participants can only be changed before the tournament starts';
  end if;

  select c.*
    into source_club
    from public.clubs c
   where c.id = target_club
     and c.owner_id = auth.uid();

  if not found then
    raise exception 'Club not found or not owned by this user';
  end if;

  normalized_group_name := nullif(trim(target_group_name), '');
  if normalized_group_name is not null and char_length(normalized_group_name) > 40 then
    raise exception 'Group name cannot exceed 40 characters';
  end if;

  insert into public.tournament_clubs (
    owner_id,
    tournament_id,
    club_id,
    club_name_snapshot,
    crest_path_snapshot,
    group_name
  )
  values (
    auth.uid(),
    target_tournament,
    source_club.id,
    source_club.name,
    source_club.crest_path,
    normalized_group_name
  )
  returning id into new_team_id;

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
    new_team_id,
    p.id,
    p.name,
    p.position
  from public.players p
  where p.owner_id = auth.uid()
    and p.club_id = target_club;

  return new_team_id;
end;
$$;

create or replace function public.create_round_robin_matches(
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
  team_count integer;
  expected_match_count integer;
  expected_round_count integer;
  leg_count integer;
  fixture_count integer;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select t.owner_id, t.status, t.format
    into tournament_owner, tournament_state, tournament_kind
    from public.tournaments t
   where t.id = target_tournament
   for update;

  if not found or tournament_owner <> auth.uid() then
    raise exception 'Tournament not found or not owned by this user';
  end if;
  if tournament_state <> 'draft' then
    raise exception 'Fixtures can only be generated for a draft tournament';
  end if;
  if tournament_kind <> 'round_robin' then
    raise exception 'Automatic fixtures are currently available for round-robin tournaments only';
  end if;
  if fixture_rows is null or jsonb_typeof(fixture_rows) <> 'array' then
    raise exception 'Fixture data must be a JSON array';
  end if;
  if jsonb_array_length(fixture_rows) = 0 then
    raise exception 'At least one fixture is required';
  end if;
  if exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
  ) then
    raise exception 'Fixtures have already been generated';
  end if;

  select count(*)
    into team_count
    from public.tournament_clubs tc
   where tc.tournament_id = target_tournament;

  if team_count < 2 then
    raise exception 'At least two clubs are required';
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

  expected_match_count := team_count * (team_count - 1) / 2;
  fixture_count := jsonb_array_length(fixture_rows);
  if fixture_count not in (expected_match_count, expected_match_count * 2) then
    raise exception 'Fixture count does not match a single or double round-robin schedule';
  end if;
  leg_count := case when fixture_count = expected_match_count then 1 else 2 end;
  expected_round_count :=
    (case when mod(team_count, 2) = 0 then team_count - 1 else team_count end)
    * leg_count;

  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     where f.round_number is null
        or f.round_number < 1
        or f.home_team_id is null
        or f.away_team_id is null
        or f.home_team_id = f.away_team_id
        or not exists (
          select 1
            from public.tournament_clubs tc
           where tc.tournament_id = target_tournament
             and tc.id = f.home_team_id
        )
        or not exists (
          select 1
            from public.tournament_clubs tc
           where tc.tournament_id = target_tournament
             and tc.id = f.away_team_id
        )
  ) then
    raise exception 'A fixture contains invalid participants or round data';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     group by f.round_number, f.home_team_id, f.away_team_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate fixtures are not allowed';
  end if;

  if (
    select count(distinct f.round_number)
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
  ) <> expected_round_count
  or (
    select min(f.round_number)
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
  ) <> 1
  or (
    select max(f.round_number)
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
  ) <> expected_round_count
  then
    raise exception 'Fixture rounds are incomplete or out of range';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(fixture_rows) as f(
        round_number integer,
        home_team_id uuid,
        away_team_id uuid
      )
     group by f.round_number
    having count(*) <> team_count / 2
  ) then
    raise exception 'Each round must contain the expected number of fixtures';
  end if;

  if exists (
    with fixture_data as (
      select f.round_number, f.home_team_id, f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ),
    appearances as (
      select fd.round_number, fd.home_team_id as team_id from fixture_data fd
      union all
      select fd.round_number, fd.away_team_id as team_id from fixture_data fd
    )
    select 1
      from appearances a
     group by a.round_number, a.team_id
    having count(*) > 1
  ) then
    raise exception 'A club cannot play more than once in a round';
  end if;

  if exists (
    with fixture_data as (
      select f.home_team_id, f.away_team_id
        from jsonb_to_recordset(fixture_rows) as f(
          round_number integer,
          home_team_id uuid,
          away_team_id uuid
        )
    ),
    pair_counts as (
      select
        least(fd.home_team_id, fd.away_team_id) as first_team,
        greatest(fd.home_team_id, fd.away_team_id) as second_team,
        count(*) as meetings,
        count(*) filter (
          where fd.home_team_id = least(fd.home_team_id, fd.away_team_id)
        ) as first_team_home,
        count(*) filter (
          where fd.home_team_id = greatest(fd.home_team_id, fd.away_team_id)
        ) as second_team_home
      from fixture_data fd
      group by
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
    raise exception 'Every pair must meet once per leg with reversed home advantage';
  end if;

  insert into public.matches (
    owner_id,
    tournament_id,
    round_number,
    home_team_id,
    away_team_id
  )
  select
    auth.uid(),
    target_tournament,
    f.round_number,
    f.home_team_id,
    f.away_team_id
  from jsonb_to_recordset(fixture_rows) as f(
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

create or replace function public.complete_tournament(target_tournament uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_owner uuid;
  tournament_state public.tournament_status;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select t.owner_id, t.status
    into tournament_owner, tournament_state
    from public.tournaments t
   where t.id = target_tournament
   for update;

  if not found or tournament_owner <> auth.uid() then
    raise exception 'Tournament not found or not owned by this user';
  end if;
  if tournament_state <> 'active' then
    raise exception 'Only an active tournament can be completed';
  end if;
  if not exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
  ) then
    raise exception 'Generate matches before completing the tournament';
  end if;
  if exists (
    select 1
      from public.matches m
     where m.tournament_id = target_tournament
       and m.status <> 'finished'
  ) then
    raise exception 'Finish every match before completing the tournament';
  end if;

  update public.tournaments
     set status = 'completed'
   where id = target_tournament;
end;
$$;

create or replace function public.guard_tournament_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'New tournaments must start as drafts';
    end if;
    return new;
  end if;

  if old.status = 'completed' then
    raise exception 'Completed tournament history cannot be changed';
  end if;

  if old.status = 'archived' and new.status <> 'archived' then
    raise exception 'An archived tournament cannot be reopened';
  end if;

  if old.status = 'active' and new.status = 'archived' then
    raise exception 'An active tournament cannot be archived';
  end if;

  if new.status = 'archived' and old.status <> 'draft' then
    raise exception 'Only a draft tournament can be archived';
  end if;

  if new.status = 'active' and old.status = 'draft' and not exists (
    select 1
      from public.matches m
     where m.tournament_id = new.id
  ) then
    raise exception 'Generate matches before starting the tournament';
  end if;

  if new.status = 'completed' and old.status <> 'completed' then
    if old.status <> 'active' then
      raise exception 'Only an active tournament can be completed';
    end if;
    if not exists (
      select 1
        from public.matches m
       where m.tournament_id = new.id
    ) then
      raise exception 'Generate matches before completing the tournament';
    end if;
    if exists (
      select 1
        from public.matches m
       where m.tournament_id = new.id
         and m.status <> 'finished'
    ) then
      raise exception 'Finish every match before completing the tournament';
    end if;
  end if;

  return new;
end;
$$;

create trigger guard_tournament_state_and_history_before_change
  before insert or update on public.tournaments
  for each row execute function public.guard_tournament_completion();

create or replace function public.guard_match_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_tournament uuid;
  tournament_state public.tournament_status;
begin
  if tg_op = 'DELETE' then
    target_tournament := old.tournament_id;
  else
    target_tournament := new.tournament_id;
  end if;

  select t.status
    into tournament_state
    from public.tournaments t
   where t.id = target_tournament;

  if tournament_state = 'completed'
     or (tg_op = 'DELETE' and tournament_state <> 'draft') then
    raise exception 'Matches in a started or completed tournament cannot be deleted or changed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_match_history_before_change
  before update or delete on public.matches
  for each row execute function public.guard_match_history();

create or replace function public.guard_tournament_team_snapshots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_tournament uuid;
  tournament_state public.tournament_status;
begin
  if tg_op = 'DELETE' then
    target_tournament := old.tournament_id;
  else
    target_tournament := new.tournament_id;
  end if;

  select t.status
    into tournament_state
    from public.tournaments t
   where t.id = target_tournament;

  if tournament_state is not null and tournament_state <> 'draft' then
    raise exception 'Tournament team snapshots are locked after the tournament starts';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_tournament_club_snapshot_before_change
  before insert or update or delete on public.tournament_clubs
  for each row execute function public.guard_tournament_team_snapshots();

create or replace function public.guard_tournament_player_snapshots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_tournament uuid;
  tournament_state public.tournament_status;
begin
  if tg_op = 'DELETE' then
    target_tournament := old.tournament_id;
  else
    target_tournament := new.tournament_id;
  end if;

  select t.status
    into tournament_state
    from public.tournaments t
   where t.id = target_tournament;

  if tournament_state is null or tournament_state = 'draft' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.player_id is not null
     and new.player_id is null
     and old.owner_id is not distinct from new.owner_id
     and old.tournament_id is not distinct from new.tournament_id
     and old.team_id is not distinct from new.team_id
     and old.player_name_snapshot is not distinct from new.player_name_snapshot
     and old.position_snapshot is not distinct from new.position_snapshot then
    return new;
  end if;

  raise exception 'Tournament player snapshots are locked after the tournament starts';
end;
$$;

create trigger guard_tournament_player_snapshot_before_change
  before insert or update or delete on public.tournament_players
  for each row execute function public.guard_tournament_player_snapshots();

create or replace function public.guard_match_event_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_tournament uuid;
  tournament_state public.tournament_status;
begin
  if tg_op = 'DELETE' then
    target_tournament := old.tournament_id;
  else
    target_tournament := new.tournament_id;
  end if;

  select t.status
    into tournament_state
    from public.tournaments t
   where t.id = target_tournament;

  if tournament_state = 'completed' then
    raise exception 'Events in a completed tournament cannot be changed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_match_event_history_before_change
  before insert or update or delete on public.match_events
  for each row execute function public.guard_match_event_history();

revoke execute on function public.add_tournament_club(uuid, uuid, text) from public, anon;
revoke execute on function public.create_round_robin_matches(uuid, jsonb) from public, anon;
revoke execute on function public.complete_tournament(uuid) from public, anon;
grant execute on function public.add_tournament_club(uuid, uuid, text) to authenticated;
grant execute on function public.create_round_robin_matches(uuid, jsonb) to authenticated;
grant execute on function public.complete_tournament(uuid) to authenticated;
