# Project RoomY — Team Collaboration, Shared Library & Offboarding Spec

> **Status:** Draft / Design Approved (not yet implemented)  
> **Scope:** Team Workspaces, Invite & Acceptance Flow, Personal vs. Team Asset Libraries, Member Leave/Removal, Cross-Team Sharing, and Real-Time Co-Editing.

---

## 1. Objectives & Positioning

Project RoomY's team model is **company-funded, individual-identity**:
- A **company** purchases a **Team Studio** or **Team Plus** subscription with a fixed seat count (`1` owner + `N - 1` assignable seats).
- **Employees & collaborators** keep their own normal RoomY accounts (free personal tier). When invited and **accepted**, they unlock the **Team Workspace** while keeping their personal workspace completely separate.
- **Clients** (mobile app / share links) view and review projects for free, paywalled by the **project owner's / team's plan** rather than their own.

### What Teams Unlock
| Capability | Personal (`Free`/`Pro`/`Studio`) | `Team Studio` | `Team Plus` |
|---|---|---|---|
| Personal Workspace & `My Library` | Yes | Yes | Yes |
| Company Workspace & RBAC | — | Yes | Yes |
| Seat Invites & Explicit Acceptance | — | Yes | Yes |
| Shared Team Library (materials & 3D assets) | — | Yes | Yes |
| Live Presence, Camera Follow & Co-Editing | — | Yes | Yes |
| 3D Pinned Comments & Version History | — | Yes | Yes |
| Reusable Room Templates | — | Yes | Yes |
| Pooled Bonus AI Credits | — | — | 100 pooled credits |
| Cross-Team Project Sharing | — | Optional | Yes |
| Shared BYOK AI Keys (Claude / OpenAI / Gemini, Owner-only) | — | — | Yes |

---

## 2. Seat & Invite Lifecycle

```mermaid
flowchart LR
  A["Owner/Admin invites email"] --> B["pending (seat reserved)"]
  B -->|Teammate accepts| C["accepted (active seat)"]
  B -->|Teammate declines| D["declined (seat freed)"]
  B -->|7 days elapsed| E["expired (seat freed)"]
  B -->|Admin revokes| F["revoked (seat freed)"]
  C -->|Member leaves| G["left (seat freed)"]
  C -->|Admin/Owner removes| H["removed (seat freed)"]
```

### Rules
1. **No accidental overage billing:** Invites can only be sent when `active_seats + pending_invites < purchased_seats`. If full, show an inline *"Add seats"* CTA linking to `/billing`.
2. **Explicit acceptance required:** Invited users log in normally to their personal RoomY account. Until they click **Accept** on the in-app banner/email invite, they remain on their personal tier and **cannot** view any team projects or team assets.
3. **Instant seat release:** `declined`, `expired`, `revoked`, `left`, and `removed` immediately return `+1` seat to the team pool without altering the Stripe subscription.

---

## 3. Roles & Permissions Matrix

| Action | `Owner` | `Admin` | `Editor` | `Viewer` | `Client` *(share link / mobile)* |
|---|:---:|:---:|:---:|:---:|:---:|
| Manage billing, seats & delete team | Yes | — | — | — | — |
| Transfer team ownership | Yes | — | — | — | — |
| Invite / revoke `pending` invites | Yes | Yes | — | — | — |
| Remove `Editor` / `Viewer` | Yes | Yes | — | — | — |
| Remove another `Admin` | Yes | — | — | — | — |
| Leave team voluntarily | After transfer | Yes | Yes | Yes | Yes |
| Create / edit / delete team projects | Yes | Yes | Yes | — | — |
| Upload / share to **Team Library** | Yes | Yes | Yes | — | — |
| Pin *"Brand Standard"* / delete any team asset | Yes | Yes | Own only | — | — |
| View 3D scene & add pinned comments | Yes | Yes | Yes | Yes | Yes |

---

## 4. Personal vs. Team Library Separation

Users must **never** confuse personal uploads with company-owned assets.

### UI Requirements
- **Workspace Switcher** in the header/dashboard: **`Personal`** vs **`<Company Name>`**.
- **Explicit Library Tabs** in Dashboard → Assets, Studio Upload Panel, and Inspector Material Picker:
  - **`My Library`** — neutral white/grey styling; private to `auth.uid()`.
  - **`Team · <Company Name>`** — distinct **lime/blue team badge + users/building icon**; visible only to `accepted` members.
- **Badge on every card** whenever both libraries appear in search: **`Personal`** vs **`Team`**.

### "Share to Team" Semantics (Copy-on-Share)
- Clicking **"Share to Team"** on a personal material or `.glb` asset creates a **team-owned copy** (`team_id = <team>`, `shared_by = auth.uid()`).
- The original remains in the user's `My Library`.
- Because the team record is owned by `team_id`, **the company retains every shared asset permanently** even if the contributor later leaves or is removed.

---

## 5. Leave & Removal (Offboarding) Workflow

### Triggered by:
- **Member leaves voluntarily** (`Settings → Team → Leave Team`).
  - *Guard:* An `Owner` must transfer ownership to another `Admin` or `Editor` (or delete the workspace) before leaving.
- **Admin / Owner removes member** (e.g. employee leaves the company).
  - Optional toggle: *"Prevent re-invite for this email"*.

### Immediate Effects
1. **Access cut off immediately:** `team_members.status` flips to `left` or `removed`. Row-Level Security immediately blocks team projects, Team Library, and any active Team Plus BYOK keys. Any active Supabase Realtime session for that user in team rooms is disconnected.
2. **Seat returns to pool:** `+1` seat becomes available for a new invite right away.
3. **Personal account stays intact:** The user reverts to their personal plan (e.g. `Free`). All personal projects and `My Library` files remain untouched.
4. **Company data stays safe:** All team projects, comments, and shared assets stay owned by the team (`created_by` / `shared_by` retained for audit history).
5. **Confirmation UX:** Both actions show a clear summary modal: *"Personal projects stay private; team projects and shared assets stay with `<Company Name>`."*
6. **Audit log entry:** Records actor, target, action (`member_left` / `member_removed`), and timestamp.

---

## 6. Real-Time Collaboration & 3D Co-Editing

Use **Supabase Realtime (Presence + Broadcast)** rather than raw WebRTC P2P so collaboration works reliably behind corporate firewalls/NATs and scales cleanly without extra server infrastructure:

- **Live Presence & 3-Avatar Stack:** Show up to **3 active collaborator avatars** in the header/navigation bar. If more than 3 users are in the session, display a clickable **`+N` overflow pill** that opens a popover listing everyone currently in the room.
- **Multi-User Live Cursors:** Broadcast lightweight colored cursor coordinates + name tags simultaneously over **Supabase Realtime Broadcast**.
- **Per-User Local View State (Never Shared):** Level visibility (e.g. User A hides Level 2 while User B keeps Level 2 open), camera position, 2D/3D mode, panel collapse state, and grid/snap toggles remain **strictly local to each user** — only actual room geometry/material edits sync across the session.
- **Per-User Scoped Undo/Redo:** Each user's undo stack records **inverse patches of only their own edits** (`{ objectId, before, after }`) rather than whole-scene snapshots, so pressing **Undo** never reverts another teammate's work.
- **Follow Mode (Camera Sharing):** Click a teammate's avatar to mirror their camera walkthrough in real time (ideal for client reviews).
- **Soft Object Selection Locks:** Broadcast `{ objectId, userId, name, color }` while dragging/editing so collaborators see a colored outline + name tag instead of overwriting each other.
- **Live Transform Patches:** Broadcast lightweight `updateFurniture` / `updateWall` / material patches over Broadcast while persisting debounced snapshots to PostgreSQL.
- **3D Pinned Comments:** Comments anchored at `[x, y, z]` world coordinates with threaded replies and resolve toggles.
- **Version History / Checkpoints:** Named snapshots (`v1 Draft`, `v2 Final`) with one-click restore.

*(Reserve WebRTC P2P only if live in-room voice/video calling is added later.)*

---

## 7. Multi-Team & Mobile Client Extension (Future)

- **Multi-team project sharing:** A `project_shares` table links a project to external teams (`team_id`, `role`) or client invite tokens so e.g. *Architects* and *Interior Designers* can collaborate on one project with independent permissions.
- **Mobile client app (Expo / React Native):** Redirect mobile web studio routes to an *"Open in RoomY App"* prompt while keeping landing, pricing, and share-link previews accessible on mobile web. Clients join for free under the host team's plan (no in-app Stripe checkout needed on iOS/Android).

---

## 8. Proposed Supabase Schema Outline

```sql
-- 1. Teams
teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id),
  plan text not null check (plan in ('team', 'team_plus')),
  seat_limit int not null default 1,
  stripe_subscription_id text,
  created_at timestamptz default now()
);

-- 2. Memberships & Invites
team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  user_id uuid references auth.users(id),
  invited_email text not null,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  status text not null check (status in ('pending', 'accepted', 'declined', 'expired', 'revoked', 'left', 'removed')),
  blocked_reinvite boolean default false,
  invited_by uuid references auth.users(id),
  expires_at timestamptz default (now() + interval '7 days'),
  joined_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz default now()
);

-- 3. Audit Log
team_audit_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  actor_id uuid references auth.users(id),
  action text not null,
  target_email text,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

-- 4. Existing tables (add nullable columns)
-- projects:           team_id uuid references teams(id)
-- furniture_assets:   team_id uuid references teams(id), shared_by uuid references auth.users(id), is_brand_standard boolean default false
-- flooring_materials: team_id uuid references teams(id), shared_by uuid references auth.users(id), is_brand_standard boolean default false
```

### RLS Baseline
- **Personal records:** `team_id IS NULL AND user_id = auth.uid()`
- **Team records:** `team_id IS NOT NULL AND EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = table.team_id AND m.user_id = auth.uid() AND m.status = 'accepted')`

---

## 9. Recommended Implementation Phases

1. **Phase 1 — Foundation (DB + Invites + Offboarding):** Add `teams`, `team_members`, `team_audit_logs`, RLS policies, email/in-app invite banner with **Accept / Decline**, **Leave Team**, and **Remove Member**.
2. **Phase 2 — Workspace Switcher & Team Library:** Header switcher (`Personal` vs `<Company>`), separate `My Library` / `Team Library` tabs with distinct badges, and one-click **"Share to Team"**.
3. **Phase 3 — Real-Time 3D Co-Editing:** Supabase Realtime Presence avatars, soft selection locks, live transform broadcasts, and camera Follow Mode.
4. **Phase 4 — Review & Multi-Team:** 3D pinned comments, version checkpoints, cross-team `project_shares`, and mobile companion app handoff.
