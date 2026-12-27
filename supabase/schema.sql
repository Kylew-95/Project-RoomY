-- =============================================================================
-- Project-RoomY (3D Room Studio) — Full Supabase Postgres Schema
-- =============================================================================
-- Run in Supabase Dashboard -> SQL Editor for project: lkeneojpobwuktrjtgjb
--
-- Security & Best Practices applied:
--   * RLS enabled on every table in `public`
--   * Explicit `TO authenticated` + `(select auth.uid())` ownership checks
--   * Both `USING` and `WITH CHECK` on every `UPDATE` policy
--   * Billing/plan state isolated in `subscriptions` (read-only to users;
--     writable only by server/Stripe webhooks via service_role)
--   * `auth.users` signup trigger function lives in non-exposed `private` schema
--   * Indexes on all FK and RLS filter columns
-- =============================================================================

create schema if not exists private;

-- -----------------------------------------------------------------------------
-- Utility: automatic `updated_at` timestamp trigger
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. User Profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  avatar_url text,
  unit_system text not null default 'metric' check (unit_system in ('metric', 'imperial')),
  default_scale_mode text not null default 'design' check (default_scale_mode in ('design', 'exact')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using ( (select auth.uid()) = id );

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ( (select auth.uid()) = id )
  with check ( (select auth.uid()) = id );

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Subscriptions & Billing (read-only to clients; updated only by backend)
-- -----------------------------------------------------------------------------
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'studio')),
  status text not null default 'inactive'
    check (status in ('inactive', 'trialing', 'active', 'past_due', 'cancelled')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

-- Users can read their own plan/status, but CANNOT insert/update/delete it
create policy "Users can view their own subscription"
  on public.subscriptions for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function private.set_updated_at();

-- Auto-provision profile + free subscription row on Supabase signup
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.subscriptions (user_id, plan, status)
  values (new.id, 'free', 'inactive')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. Room Projects (lightweight metadata for fast dashboard queries)
-- -----------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text not null default '',
  thumbnail_url text,
  scale_mode text not null default 'design' check (scale_mode in ('design', 'exact')),
  scale_confidence_margin_pct numeric(5,2),
  -- Workflow progress & soft-delete recovery
  status text not null default 'in_progress'
    check (status in ('draft', 'in_progress', 'ready', 'exported', 'archived')),
  current_step text not null default 'architecture'
    check (current_step in ('setup', 'architecture', 'flooring', 'furniture', 'calibration', 'export')),
  completion_pct integer not null default 0 check (completion_pct between 0 and 100),
  last_opened_at timestamptz,
  is_archived boolean not null default false,
  deleted_at timestamptz, -- soft-delete so users can recover trashed projects
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade existing minimal `projects` tables cleanly if already created
alter table public.projects add column if not exists scale_mode text not null default 'design';
alter table public.projects add column if not exists scale_confidence_margin_pct numeric(5,2);
alter table public.projects add column if not exists status text not null default 'in_progress';
alter table public.projects add column if not exists current_step text not null default 'architecture';
alter table public.projects add column if not exists completion_pct integer not null default 0;
alter table public.projects add column if not exists last_opened_at timestamptz;
alter table public.projects add column if not exists is_archived boolean not null default false;
alter table public.projects add column if not exists deleted_at timestamptz;

create index if not exists idx_projects_user_id on public.projects (user_id);
create index if not exists idx_projects_user_updated on public.projects (user_id, updated_at desc);
create index if not exists idx_projects_user_deleted on public.projects (user_id, deleted_at);

alter table public.projects enable row level security;

drop policy if exists "Users can view their own projects" on public.projects;
create policy "Users can view their own projects"
  on public.projects for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "Users can create their own projects" on public.projects;
create policy "Users can create their own projects"
  on public.projects for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

drop policy if exists "Users can update their own projects" on public.projects;
create policy "Users can update their own projects"
  on public.projects for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

drop policy if exists "Users can delete their own projects" on public.projects;
create policy "Users can delete their own projects"
  on public.projects for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Room Scene Versions (3D geometry snapshots + version history)
-- -----------------------------------------------------------------------------
create table if not exists public.room_scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version integer not null default 1,
  label text not null default 'Current',
  is_current boolean not null default true,
  is_autosave boolean not null default false,
  restored_from_id uuid references public.room_scenes (id) on delete set null,
  scene_json jsonb not null default '{"walls":[],"dividers":[],"furniture":[],"flooring":null,"scale_mode":"design","scale_confidence_margin_pct":null,"calibration_references":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, version)
);

create index if not exists idx_room_scenes_project_id on public.room_scenes (project_id);
create index if not exists idx_room_scenes_user_id on public.room_scenes (user_id);

alter table public.room_scenes enable row level security;

create policy "Users can view their own room scenes"
  on public.room_scenes for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can create their own room scenes"
  on public.room_scenes for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can update their own room scenes"
  on public.room_scenes for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own room scenes"
  on public.room_scenes for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

create trigger trg_room_scenes_updated_at
  before update on public.room_scenes
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Furniture Assets Library (reusable scraped/uploaded .glb items)
-- -----------------------------------------------------------------------------
create table if not exists public.furniture_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null default 'furniture',
  source_url text,
  image_url text,
  model_url text,
  price numeric(12,2),
  currency text,
  width_m numeric(6,3) not null check (width_m > 0),
  depth_m numeric(6,3) not null check (depth_m > 0),
  height_m numeric(6,3) not null check (height_m > 0),
  color text not null default '#7c8e94',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_furniture_assets_user_id on public.furniture_assets (user_id);

alter table public.furniture_assets enable row level security;

create policy "Users can view their own furniture assets"
  on public.furniture_assets for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own furniture assets"
  on public.furniture_assets for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update their own furniture assets"
  on public.furniture_assets for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own furniture assets"
  on public.furniture_assets for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

create trigger trg_furniture_assets_updated_at
  before update on public.furniture_assets
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Flooring Materials Library (saved seamless PBR swatches)
-- -----------------------------------------------------------------------------
create table if not exists public.flooring_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  source_url text,
  pattern text not null default 'straight'
    check (pattern in ('straight', 'herringbone', 'chevron', 'grid', 'brick')),
  plank_width_m numeric(6,3) not null default 0.18 check (plank_width_m > 0),
  plank_length_m numeric(6,3) not null default 1.2 check (plank_length_m > 0),
  grout_width_m numeric(6,4) not null default 0.004 check (grout_width_m >= 0),
  grout_color text not null default '#5b554c',
  base_color text not null default '#b8956a',
  albedo_url text,
  normal_url text,
  roughness_url text,
  roughness numeric(3,2) not null default 0.65 check (roughness between 0 and 1),
  metalness numeric(3,2) not null default 0.00 check (metalness between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_flooring_materials_user_id on public.flooring_materials (user_id);

alter table public.flooring_materials enable row level security;

create policy "Users can view their own flooring materials"
  on public.flooring_materials for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own flooring materials"
  on public.flooring_materials for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update their own flooring materials"
  on public.flooring_materials for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own flooring materials"
  on public.flooring_materials for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

create trigger trg_flooring_materials_updated_at
  before update on public.flooring_materials
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Calibration References (Design Mode -> Exact Fit locks)
-- -----------------------------------------------------------------------------
create table if not exists public.calibration_references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null,
  measured_m numeric(8,4) not null check (measured_m > 0),
  estimated_m numeric(8,4) check (estimated_m > 0),
  source text not null default 'user_manual'
    check (source in ('auto_door', 'auto_socket', 'auto_counter', 'user_manual')),
  created_at timestamptz not null default now()
);

create index if not exists idx_calibration_refs_project_id on public.calibration_references (project_id);
create index if not exists idx_calibration_refs_user_id on public.calibration_references (user_id);

alter table public.calibration_references enable row level security;

create policy "Users can view their own calibration references"
  on public.calibration_references for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own calibration references"
  on public.calibration_references for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can update their own calibration references"
  on public.calibration_references for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own calibration references"
  on public.calibration_references for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- -----------------------------------------------------------------------------
-- 8. AI Reconstruction Jobs (floorplan, photo depth/SAM, walkthrough video)
-- -----------------------------------------------------------------------------
create table if not exists public.reconstruction_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  job_type text not null
    check (job_type in ('floorplan_parse', 'photo_reconstruct', 'video_reconstruct', 'image_to_3d')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'unavailable')),
  progress integer not null default 0 check (progress between 0 and 100),
  message text not null default '',
  input_file_url text,
  result_json jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recon_jobs_user_id on public.reconstruction_jobs (user_id);
create index if not exists idx_recon_jobs_project_id on public.reconstruction_jobs (project_id);
create index if not exists idx_recon_jobs_status on public.reconstruction_jobs (status);

alter table public.reconstruction_jobs enable row level security;

create policy "Users can view their own reconstruction jobs"
  on public.reconstruction_jobs for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can create their own reconstruction jobs"
  on public.reconstruction_jobs for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update their own reconstruction jobs"
  on public.reconstruction_jobs for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create trigger trg_recon_jobs_updated_at
  before update on public.reconstruction_jobs
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. Project Settings (per-room studio state, snapping, camera & lighting)
-- -----------------------------------------------------------------------------
create table if not exists public.project_settings (
  project_id uuid primary key references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  snap_grid boolean not null default true,
  snap_grid_m numeric(5,3) not null default 0.05 check (snap_grid_m > 0),
  snap_objects boolean not null default true,
  snap_walls boolean not null default true,
  snap_rotation boolean not null default true,
  view_mode text not null default 'perspective' check (view_mode in ('perspective', 'top', 'front')),
  hdri_preset text not null default 'apartment',
  background_color text not null default '#f4f1ec',
  camera_position jsonb, -- e.g. [6.5, 5.2, 6.5]
  camera_target jsonb,   -- e.g. [0, 0.8, 0]
  default_wall_height_m numeric(4,2) not null default 2.70 check (default_wall_height_m > 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_settings_user_id on public.project_settings (user_id);

alter table public.project_settings enable row level security;

create policy "Users can view their own project settings"
  on public.project_settings for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can upsert their own project settings"
  on public.project_settings for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can update their own project settings"
  on public.project_settings for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create trigger trg_project_settings_updated_at
  before update on public.project_settings
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 10. Project Progress Checklist (what's done vs. what's left per project)
-- -----------------------------------------------------------------------------
create table if not exists public.project_progress (
  project_id uuid primary key references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  has_walls boolean not null default false,
  has_openings boolean not null default false,
  has_flooring boolean not null default false,
  has_furniture boolean not null default false,
  has_calibration boolean not null default false,
  has_exported boolean not null default false,
  last_saved_at timestamptz,
  last_exported_at timestamptz,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_progress_user_id on public.project_progress (user_id);

alter table public.project_progress enable row level security;

create policy "Users can view their own project progress"
  on public.project_progress for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own project progress"
  on public.project_progress for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can update their own project progress"
  on public.project_progress for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create trigger trg_project_progress_updated_at
  before update on public.project_progress
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 11. Project Activity Log (audit trail for saves, restores, milestones)
-- -----------------------------------------------------------------------------
create table if not exists public.project_activity (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null
    check (action in (
      'created', 'saved', 'auto_saved', 'restored', 'renamed',
      'architecture_updated', 'flooring_updated', 'furniture_updated',
      'calibrated', 'exported', 'archived', 'trashed', 'recovered'
    )),
  summary text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_activity_project_created
  on public.project_activity (project_id, created_at desc);
create index if not exists idx_project_activity_user_id
  on public.project_activity (user_id);

alter table public.project_activity enable row level security;

create policy "Users can view their own project activity"
  on public.project_activity for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own project activity"
  on public.project_activity for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 12. Media Files Metadata (photos, floorplans, videos, swatches, .glb meshes)
--     Store binary/encrypted blobs in PRIVATE Supabase Storage buckets, NOT as
--     base64 inside Postgres rows (base64 bloats size by ~33% & slows queries).
-- -----------------------------------------------------------------------------
create table if not exists public.media_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  bucket_id text not null check (bucket_id in ('room-media', 'room-models')),
  storage_path text not null, -- convention: {user_id}/{project_id}/{filename}
  media_type text not null
    check (media_type in ('room_photo', 'floorplan', 'walkthrough_video', 'flooring_swatch', 'furniture_image', 'model_glb', 'thumbnail')),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  sha256_checksum text,
  -- Optional app-level/client-side encryption metadata (never store raw keys here)
  is_encrypted boolean not null default false,
  encryption_alg text, -- e.g. 'AES-256-GCM'
  iv_b64 text,         -- base64 nonce/IV only
  key_id text,         -- reference to user/KMS key id
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, storage_path)
);

create index if not exists idx_media_files_user_id on public.media_files (user_id);
create index if not exists idx_media_files_project_id on public.media_files (project_id);

alter table public.media_files enable row level security;

create policy "Users can view their own media files"
  on public.media_files for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own media files"
  on public.media_files for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update their own media files"
  on public.media_files for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own media files"
  on public.media_files for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

create trigger trg_media_files_updated_at
  before update on public.media_files
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 13. Private Supabase Storage Buckets & Folder-Scoped RLS Policies
--     Files are encrypted at rest by Supabase (AES-256) and accessed only via
--     short-lived signed URLs. Object path MUST start with {auth.uid()}/...
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('room-media', 'room-media', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('room-models', 'room-models', false)
on conflict (id) do nothing;

-- Note: INSERT + SELECT + UPDATE are all required for Storage upsert support.
create policy "Users can view own room storage objects"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('room-media', 'room-models')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can upload own room storage objects"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('room-media', 'room-models')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can update own room storage objects"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('room-media', 'room-models')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('room-media', 'room-models')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete own room storage objects"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('room-media', 'room-models')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
