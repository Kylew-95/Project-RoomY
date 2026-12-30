-- =============================================================================
-- Project-RoomY — Phase 1: Team Workspaces, Invites, RBAC & Offboarding
-- =============================================================================
-- Safe to run multiple times (idempotent) in Supabase Dashboard -> SQL Editor.
-- Implements docs/TEAM_COLLAB_SPEC.md Phase 1:
--   * Allows 'team' and 'team_plus' in public.subscriptions.plan
--   * Creates public.teams, public.team_members, public.team_audit_logs
--   * Adds nullable team_id / shared_by columns to projects, furniture_assets,
--     and flooring_materials (ready for Phase 2 Team Library UI)
--   * Strict RLS using SECURITY DEFINER helpers (no recursive policy loops)
--   * Atomic RPCs for create, invite, accept, decline, revoke, leave, remove,
--     and ownership transfer — with automatic seat enforcement and audit logs
-- =============================================================================

create schema if not exists private;

-- -----------------------------------------------------------------------------
-- 1. Allow 'team' and 'team_plus' plans in public.subscriptions
-- -----------------------------------------------------------------------------
do $$
declare
  c_name text;
begin
  select con.conname into c_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'subscriptions'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) like '%plan%';

  if c_name is not null then
    execute format('alter table public.subscriptions drop constraint %I', c_name);
  end if;
end $$;

alter table public.subscriptions
  add constraint subscriptions_plan_check
  check (plan in ('free', 'pro', 'studio', 'team', 'team_plus'));

-- -----------------------------------------------------------------------------
-- 2. Teams Table
-- -----------------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  plan text not null default 'team' check (plan in ('team', 'team_plus')),
  seat_limit integer not null default 5 check (seat_limit >= 1),
  stripe_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_teams_owner_id on public.teams (owner_id);

drop trigger if exists trg_teams_updated_at on public.teams;
create trigger trg_teams_updated_at
  before update on public.teams
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Team Members & Invites Table
-- -----------------------------------------------------------------------------
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  invited_email text not null,
  role text not null default 'editor' check (role in ('owner', 'admin', 'editor', 'viewer')),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'expired', 'revoked', 'left', 'removed')),
  blocked_reinvite boolean not null default false,
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  joined_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_team_members_team_id on public.team_members (team_id);
create index if not exists idx_team_members_user_id on public.team_members (user_id);
create index if not exists idx_team_members_invited_email on public.team_members (lower(invited_email));
create index if not exists idx_team_members_team_status on public.team_members (team_id, status);

drop trigger if exists trg_team_members_updated_at on public.team_members;
create trigger trg_team_members_updated_at
  before update on public.team_members
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Team Audit Logs
-- -----------------------------------------------------------------------------
create table if not exists public.team_audit_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_email text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_team_audit_logs_team_created
  on public.team_audit_logs (team_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. Prepare Existing Tables for Phase 2 Team Ownership & Shared Libraries
-- -----------------------------------------------------------------------------
alter table public.projects
  add column if not exists team_id uuid references public.teams (id) on delete set null;
create index if not exists idx_projects_team_id on public.projects (team_id);

alter table public.furniture_assets
  add column if not exists team_id uuid references public.teams (id) on delete set null,
  add column if not exists shared_by uuid references auth.users (id) on delete set null,
  add column if not exists is_brand_standard boolean not null default false;
create index if not exists idx_furniture_assets_team_id on public.furniture_assets (team_id);

alter table public.flooring_materials
  add column if not exists team_id uuid references public.teams (id) on delete set null,
  add column if not exists shared_by uuid references auth.users (id) on delete set null,
  add column if not exists is_brand_standard boolean not null default false;
create index if not exists idx_flooring_materials_team_id on public.flooring_materials (team_id);

-- -----------------------------------------------------------------------------
-- 6. SECURITY DEFINER RLS Helpers (avoid recursive policy evaluation)
-- -----------------------------------------------------------------------------
create or replace function private.is_accepted_team_member(p_team_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members m
    where m.team_id = p_team_id
      and m.user_id = p_user_id
      and m.status = 'accepted'
  );
$$;

create or replace function private.team_member_role(p_team_id uuid, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.team_members m
  where m.team_id = p_team_id
    and m.user_id = p_user_id
    and m.status = 'accepted'
  limit 1;
$$;

create or replace function private.current_user_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(coalesce(u.email, ''))
  from auth.users u
  where u.id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 7. Row-Level Security Policies
-- -----------------------------------------------------------------------------
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_audit_logs enable row level security;

-- teams: accepted members & owner can read; mutations go through RPCs
drop policy if exists "Accepted members can view their teams" on public.teams;
create policy "Accepted members can view their teams"
  on public.teams for select
  to authenticated
  using (
    owner_id = (select auth.uid())
    or private.is_accepted_team_member(id, (select auth.uid()))
  );

-- team_members: accepted members see roster; invited users see their own pending row
drop policy if exists "Members and invitees can view team_members" on public.team_members;
create policy "Members and invitees can view team_members"
  on public.team_members for select
  to authenticated
  using (
    private.is_accepted_team_member(team_id, (select auth.uid()))
    or user_id = (select auth.uid())
    or lower(invited_email) = private.current_user_email()
  );

-- team_audit_logs: only owner/admin of accepted team can read
drop policy if exists "Admins can view team audit logs" on public.team_audit_logs;
create policy "Admins can view team audit logs"
  on public.team_audit_logs for select
  to authenticated
  using (
    private.team_member_role(team_id, (select auth.uid())) in ('owner', 'admin')
  );

-- -----------------------------------------------------------------------------
-- 8. Atomic RPC Functions (all mutations enforced server-side in Postgres)
-- -----------------------------------------------------------------------------

-- 8a. Create a team workspace (auto-adds caller as accepted 'owner')
create or replace function public.create_team(
  p_name text,
  p_plan text default 'team',
  p_seat_limit integer default 5
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_team_id uuid;
  v_clean_name text := trim(coalesce(p_name, ''));
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if v_clean_name = '' then
    raise exception 'Team name is required';
  end if;
  if p_plan not in ('team', 'team_plus') then
    raise exception 'Invalid team plan';
  end if;
  if p_seat_limit < 1 then
    raise exception 'Seat limit must be at least 1';
  end if;

  select lower(coalesce(email, '')) into v_email from auth.users where id = v_uid;

  insert into public.teams (name, owner_id, plan, seat_limit)
  values (v_clean_name, v_uid, p_plan, p_seat_limit)
  returning id into v_team_id;

  insert into public.team_members (
    team_id, user_id, invited_email, role, status, invited_by, joined_at
  )
  values (
    v_team_id, v_uid, v_email, 'owner', 'accepted', v_uid, now()
  );

  insert into public.team_audit_logs (team_id, actor_id, action, target_email, metadata)
  values (v_team_id, v_uid, 'team_created', v_email, jsonb_build_object('name', v_clean_name, 'plan', p_plan, 'seat_limit', p_seat_limit));

  return v_team_id;
end;
$$;

-- 8b. List pending invites for the signed-in user (includes team name & plan)
create or replace function public.my_pending_team_invites()
returns table (
  membership_id uuid,
  team_id uuid,
  team_name text,
  team_plan text,
  role text,
  expires_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.id as membership_id,
    t.id as team_id,
    t.name as team_name,
    t.plan as team_plan,
    m.role,
    m.expires_at,
    m.created_at
  from public.team_members m
  join public.teams t on t.id = m.team_id
  where m.status = 'pending'
    and m.expires_at > now()
    and (
      m.user_id = auth.uid()
      or lower(m.invited_email) = private.current_user_email()
    )
  order by m.created_at desc;
$$;

-- 8c. Invite a teammate by email (checks role, blocklist & seat limit)
create or replace function public.invite_team_member(
  p_team_id uuid,
  p_email text,
  p_role text default 'editor'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_role text;
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_seat_limit integer;
  v_used_seats integer;
  v_existing_user_id uuid;
  v_membership_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  v_actor_role := private.team_member_role(p_team_id, v_uid);
  if v_actor_role not in ('owner', 'admin') then
    raise exception 'Only team owners and admins can invite members';
  end if;
  if v_clean_email = '' or position('@' in v_clean_email) = 0 then
    raise exception 'Please enter a valid email address';
  end if;
  if p_role not in ('admin', 'editor', 'viewer') then
    raise exception 'Invalid role';
  end if;
  if p_role = 'admin' and v_actor_role <> 'owner' then
    raise exception 'Only the team owner can invite admins';
  end if;

  if exists (
    select 1 from public.team_members
    where team_id = p_team_id
      and lower(invited_email) = v_clean_email
      and blocked_reinvite = true
  ) then
    raise exception 'This email is blocked from re-joining this team';
  end if;

  if exists (
    select 1 from public.team_members
    where team_id = p_team_id
      and lower(invited_email) = v_clean_email
      and (status = 'accepted' or (status = 'pending' and expires_at > now()))
  ) then
    raise exception 'This user is already a member or has a pending invite';
  end if;

  select seat_limit into v_seat_limit from public.teams where id = p_team_id;
  select count(*) into v_used_seats
  from public.team_members
  where team_id = p_team_id
    and (status = 'accepted' or (status = 'pending' and expires_at > now()));

  if v_used_seats >= coalesce(v_seat_limit, 0) then
    raise exception 'No seats available (% / % used). Add more seats in Billing first.', v_used_seats, v_seat_limit;
  end if;

  select id into v_existing_user_id from auth.users where lower(email) = v_clean_email limit 1;

  insert into public.team_members (
    team_id, user_id, invited_email, role, status, invited_by, expires_at
  )
  values (
    p_team_id, v_existing_user_id, v_clean_email, p_role, 'pending', v_uid, now() + interval '7 days'
  )
  returning id into v_membership_id;

  insert into public.team_audit_logs (team_id, actor_id, action, target_email, metadata)
  values (p_team_id, v_uid, 'member_invited', v_clean_email, jsonb_build_object('role', p_role));

  return v_membership_id;
end;
$$;

-- 8d. Accept a pending invite
create or replace function public.accept_team_invite(p_membership_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := private.current_user_email();
  v_row public.team_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select * into v_row from public.team_members where id = p_membership_id;
  if not found then
    raise exception 'Invite not found';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'This invite is no longer active';
  end if;
  if v_row.expires_at <= now() then
    update public.team_members set status = 'expired', ended_at = now() where id = p_membership_id;
    raise exception 'This invite has expired';
  end if;
  if v_row.user_id <> v_uid and lower(v_row.invited_email) <> v_email then
    raise exception 'This invite belongs to a different email address';
  end if;

  update public.team_members
  set user_id = v_uid,
      status = 'accepted',
      joined_at = now(),
      ended_at = null
  where id = p_membership_id;

  insert into public.team_audit_logs (team_id, actor_id, action, target_email, metadata)
  values (v_row.team_id, v_uid, 'invite_accepted', v_row.invited_email, jsonb_build_object('role', v_row.role));
end;
$$;

-- 8e. Decline a pending invite
create or replace function public.decline_team_invite(p_membership_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := private.current_user_email();
  v_row public.team_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select * into v_row from public.team_members where id = p_membership_id;
  if not found or v_row.status <> 'pending' then
    raise exception 'Invite not found or no longer pending';
  end if;
  if v_row.user_id <> v_uid and lower(v_row.invited_email) <> v_email then
    raise exception 'Not authorized to decline this invite';
  end if;

  update public.team_members
  set status = 'declined',
      ended_at = now()
  where id = p_membership_id;

  insert into public.team_audit_logs (team_id, actor_id, action, target_email)
  values (v_row.team_id, v_uid, 'invite_declined', v_row.invited_email);
end;
$$;

-- 8f. Revoke a pending invite (owner/admin)
create or replace function public.revoke_team_invite(p_membership_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.team_members%rowtype;
  v_actor_role text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select * into v_row from public.team_members where id = p_membership_id;
  if not found or v_row.status <> 'pending' then
    raise exception 'Pending invite not found';
  end if;
  v_actor_role := private.team_member_role(v_row.team_id, v_uid);
  if v_actor_role not in ('owner', 'admin') then
    raise exception 'Only owners and admins can revoke invites';
  end if;

  update public.team_members
  set status = 'revoked',
      ended_at = now()
  where id = p_membership_id;

  insert into public.team_audit_logs (team_id, actor_id, action, target_email)
  values (v_row.team_id, v_uid, 'invite_revoked', v_row.invited_email);
end;
$$;

-- 8g. Leave a team voluntarily (owner must transfer ownership first)
create or replace function public.leave_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.team_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select * into v_row
  from public.team_members
  where team_id = p_team_id
    and user_id = v_uid
    and status = 'accepted'
  limit 1;
  if not found then
    raise exception 'You are not an active member of this team';
  end if;
  if v_row.role = 'owner' then
    raise exception 'Transfer ownership to another member before leaving the team';
  end if;

  update public.team_members
  set status = 'left',
      ended_at = now()
  where id = v_row.id;

  insert into public.team_audit_logs (team_id, actor_id, action, target_email, metadata)
  values (p_team_id, v_uid, 'member_left', v_row.invited_email, jsonb_build_object('role', v_row.role));
end;
$$;

-- 8h. Remove (kick) a member (owner can remove admins/editors/viewers; admin can remove editors/viewers)
create or replace function public.remove_team_member(
  p_membership_id uuid,
  p_block_reinvite boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.team_members%rowtype;
  v_actor_role text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select * into v_row from public.team_members where id = p_membership_id;
  if not found or v_row.status <> 'accepted' then
    raise exception 'Active team member not found';
  end if;
  if v_row.role = 'owner' then
    raise exception 'The team owner cannot be removed';
  end if;

  v_actor_role := private.team_member_role(v_row.team_id, v_uid);
  if v_actor_role not in ('owner', 'admin') then
    raise exception 'Only owners and admins can remove members';
  end if;
  if v_row.role = 'admin' and v_actor_role <> 'owner' then
    raise exception 'Only the team owner can remove another admin';
  end if;

  update public.team_members
  set status = 'removed',
      blocked_reinvite = coalesce(p_block_reinvite, false),
      ended_at = now()
  where id = p_membership_id;

  insert into public.team_audit_logs (team_id, actor_id, action, target_email, metadata)
  values (
    v_row.team_id,
    v_uid,
    'member_removed',
    v_row.invited_email,
    jsonb_build_object('role', v_row.role, 'blocked_reinvite', coalesce(p_block_reinvite, false))
  );
end;
$$;

-- 8i. Transfer team ownership (current owner only)
create or replace function public.transfer_team_ownership(
  p_team_id uuid,
  p_new_owner_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target_email text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if private.team_member_role(p_team_id, v_uid) <> 'owner' then
    raise exception 'Only the current owner can transfer ownership';
  end if;
  if p_new_owner_user_id = v_uid then
    raise exception 'You are already the owner';
  end if;

  select invited_email into v_target_email
  from public.team_members
  where team_id = p_team_id
    and user_id = p_new_owner_user_id
    and status = 'accepted'
  limit 1;
  if v_target_email is null then
    raise exception 'New owner must be an accepted team member';
  end if;

  update public.teams set owner_id = p_new_owner_user_id where id = p_team_id;
  update public.team_members set role = 'admin' where team_id = p_team_id and user_id = v_uid and status = 'accepted';
  update public.team_members set role = 'owner' where team_id = p_team_id and user_id = p_new_owner_user_id and status = 'accepted';

  insert into public.team_audit_logs (team_id, actor_id, action, target_email)
  values (p_team_id, v_uid, 'ownership_transferred', v_target_email);
end;
$$;

-- Grant execute only to authenticated users
grant execute on function public.create_team(text, text, integer) to authenticated;
grant execute on function public.my_pending_team_invites() to authenticated;
grant execute on function public.invite_team_member(uuid, text, text) to authenticated;
grant execute on function public.accept_team_invite(uuid) to authenticated;
grant execute on function public.decline_team_invite(uuid) to authenticated;
grant execute on function public.revoke_team_invite(uuid) to authenticated;
grant execute on function public.leave_team(uuid) to authenticated;
grant execute on function public.remove_team_member(uuid, boolean) to authenticated;
grant execute on function public.transfer_team_ownership(uuid, uuid) to authenticated;
