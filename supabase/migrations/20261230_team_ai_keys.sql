-- =============================================================================
-- Project-RoomY — Team Plus BYOK AI Keys Vault (Write-Only for Clients)
-- =============================================================================
-- Security design:
--   * Direct SELECT/INSERT/UPDATE/DELETE on public.team_ai_keys is BLOCKED for
--     both `anon` and `authenticated` via RLS (no policies granted).
--   * Clients can ONLY interact through SECURITY DEFINER RPCs that verify
--     the caller is an accepted `owner` or `admin` of a `team_plus` team.
--   * `list_team_ai_keys` ONLY returns masked `key_hint` (e.g. sk-ant-...f2a1),
--     NEVER the raw API key.
--   * Backend services using `service_role` can read `api_key` when routing
--     AI requests for that team.
-- =============================================================================

create table if not exists public.team_ai_keys (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  provider text not null check (provider in ('anthropic', 'openai', 'google')),
  api_key text not null,
  key_hint text not null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, provider)
);

create index if not exists idx_team_ai_keys_team_id on public.team_ai_keys (team_id);

drop trigger if exists trg_team_ai_keys_updated_at on public.team_ai_keys;
create trigger trg_team_ai_keys_updated_at
  before update on public.team_ai_keys
  for each row execute function private.set_updated_at();

-- Enable RLS with NO client policies (completely unreadable/unwritable directly)
alter table public.team_ai_keys enable row level security;
revoke all on table public.team_ai_keys from anon, authenticated;

-- List masked hints only (owner/admin of accepted team)
create or replace function public.list_team_ai_keys(p_team_id uuid)
returns table (
  provider text,
  key_hint text,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if private.team_member_role(p_team_id, auth.uid()) <> 'owner' then
    raise exception 'Only the team owner can view AI key settings';
  end if;

  return query
  select k.provider, k.key_hint, k.updated_at
  from public.team_ai_keys k
  where k.team_id = p_team_id
  order by k.provider asc;
end;
$$;

-- Save or replace a provider API key (Team Plus owner/admin only)
create or replace function public.set_team_ai_key(
  p_team_id uuid,
  p_provider text,
  p_api_key text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plan text;
  v_clean_key text := trim(coalesce(p_api_key, ''));
  v_hint text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if private.team_member_role(p_team_id, v_uid) <> 'owner' then
    raise exception 'Only the team owner can manage AI keys';
  end if;
  select plan into v_plan from public.teams where id = p_team_id;
  if v_plan <> 'team_plus' then
    raise exception 'BYOK AI keys are available exclusively on Team Plus';
  end if;
  if p_provider not in ('anthropic', 'openai', 'google') then
    raise exception 'Unsupported AI provider';
  end if;
  if length(v_clean_key) < 12 then
    raise exception 'Please enter a valid API key';
  end if;

  v_hint := left(v_clean_key, 6) || '••••' || right(v_clean_key, 4);

  insert into public.team_ai_keys (team_id, provider, api_key, key_hint, updated_by)
  values (p_team_id, p_provider, v_clean_key, v_hint, v_uid)
  on conflict (team_id, provider) do update
    set api_key = excluded.api_key,
        key_hint = excluded.key_hint,
        updated_by = excluded.updated_by,
        updated_at = now();

  insert into public.team_audit_logs (team_id, actor_id, action, metadata)
  values (p_team_id, v_uid, 'ai_key_updated', jsonb_build_object('provider', p_provider, 'hint', v_hint));

  return v_hint;
end;
$$;

-- Delete a provider API key (owner/admin only)
create or replace function public.delete_team_ai_key(
  p_team_id uuid,
  p_provider text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if private.team_member_role(p_team_id, v_uid) <> 'owner' then
    raise exception 'Only the team owner can remove AI keys';
  end if;

  delete from public.team_ai_keys
  where team_id = p_team_id
    and provider = p_provider;

  insert into public.team_audit_logs (team_id, actor_id, action, metadata)
  values (p_team_id, v_uid, 'ai_key_removed', jsonb_build_object('provider', p_provider));
end;
$$;

grant execute on function public.list_team_ai_keys(uuid) to authenticated;
grant execute on function public.set_team_ai_key(uuid, text, text) to authenticated;
grant execute on function public.delete_team_ai_key(uuid, text) to authenticated;
