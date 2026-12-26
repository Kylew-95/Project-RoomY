-- Optional Supabase Postgres schema (run in Supabase SQL Editor if migrating from local SQLite)
-- Follows Supabase RLS best practices:
--   * RLS enabled on every table in public
--   * Explicit TO authenticated role + (select auth.uid()) ownership checks
--   * Both USING and WITH CHECK on UPDATE policies

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text not null default '',
  scene_json jsonb not null default '{"walls":[],"dividers":[],"furniture":[],"flooring":null,"scale_mode":"design","scale_confidence_margin_pct":null,"calibration_references":[]}'::jsonb,
  thumbnail_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_user_id on public.projects (user_id);

alter table public.projects enable row level security;

create policy "Users can view their own projects"
  on public.projects for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can create their own projects"
  on public.projects for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update their own projects"
  on public.projects for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own projects"
  on public.projects for delete
  to authenticated
  using ( (select auth.uid()) = user_id );
