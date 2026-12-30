-- =============================================================================
-- Admin Testing Helper — Toggle kylejordanwilliams@gmail.com Account Tier
-- =============================================================================
-- Run ONLY the block you want in Supabase Dashboard -> SQL Editor.
-- Prerequisite: run supabase/migrations/20261230_team_workspaces_phase1.sql first.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- OPTION A: Promote to TEAM PLUS (active, 25 seats) + ensure Admin Test Team
-- -----------------------------------------------------------------------------
do $$
declare
  v_email text := 'kylejordanwilliams@gmail.com';
  v_uid uuid;
  v_team_id uuid;
begin
  select id into v_uid from auth.users where lower(email) = lower(v_email) limit 1;
  if v_uid is null then
    raise exception 'User % not found in auth.users. Sign up/in once first.', v_email;
  end if;

  -- 1. Set subscription to Team Plus (active)
  insert into public.subscriptions (user_id, plan, status)
  values (v_uid, 'team_plus', 'active')
  on conflict (user_id) do update
    set plan = 'team_plus',
        status = 'active',
        updated_at = now();

  -- 2. Create or restore a test team owned by Kyle (25 seats)
  select id into v_team_id
  from public.teams
  where owner_id = v_uid
  order by created_at asc
  limit 1;

  if v_team_id is null then
    insert into public.teams (name, owner_id, plan, seat_limit)
    values ('RoomY Admin Test Team', v_uid, 'team_plus', 25)
    returning id into v_team_id;
  else
    update public.teams
    set plan = 'team_plus',
        seat_limit = 25,
        updated_at = now()
    where id = v_team_id;
  end if;

  -- 3. Ensure Kyle is an accepted owner in team_members
  if not exists (
    select 1 from public.team_members
    where team_id = v_team_id and user_id = v_uid and status = 'accepted'
  ) then
    insert into public.team_members (team_id, user_id, invited_email, role, status, invited_by, joined_at)
    values (v_team_id, v_uid, lower(v_email), 'owner', 'accepted', v_uid, now());
  else
    update public.team_members
    set role = 'owner',
        status = 'accepted',
        ended_at = null
    where team_id = v_team_id and user_id = v_uid;
  end if;

  raise notice 'Promoted % (%) to team_plus with team % (25 seats).', v_email, v_uid, v_team_id;
end $$;


-- -----------------------------------------------------------------------------
-- OPTION B: Quick Plan Switcher (uncomment ONE line & run)
-- -----------------------------------------------------------------------------
-- update public.subscriptions set plan = 'team',      status = 'active'   where user_id = (select id from auth.users where lower(email) = 'kylejordanwilliams@gmail.com');
-- update public.subscriptions set plan = 'team_plus', status = 'active'   where user_id = (select id from auth.users where lower(email) = 'kylejordanwilliams@gmail.com');
-- update public.subscriptions set plan = 'studio',    status = 'active'   where user_id = (select id from auth.users where lower(email) = 'kylejordanwilliams@gmail.com');
-- update public.subscriptions set plan = 'pro',       status = 'active'   where user_id = (select id from auth.users where lower(email) = 'kylejordanwilliams@gmail.com');
-- update public.subscriptions set plan = 'free',      status = 'inactive' where user_id = (select id from auth.users where lower(email) = 'kylejordanwilliams@gmail.com');


-- -----------------------------------------------------------------------------
-- OPTION C: Quick Inspect (see current plan, teams, roster & audit log)
-- -----------------------------------------------------------------------------
-- select u.email, s.plan, s.status
-- from auth.users u
-- left join public.subscriptions s on s.user_id = u.id
-- where lower(u.email) = 'kylejordanwilliams@gmail.com';
--
-- select t.name, t.plan, t.seat_limit, m.invited_email, m.role, m.status, m.blocked_reinvite
-- from public.teams t
-- join public.team_members m on m.team_id = t.id
-- order by t.created_at desc, m.created_at asc;
