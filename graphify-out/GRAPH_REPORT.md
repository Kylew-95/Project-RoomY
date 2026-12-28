# Graph Report - Project-RoomY  (2026-12-28)

## Corpus Check
- 82 files · ~53,862 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 6, .example 2, .css 1)

## Summary
- 572 nodes · 1310 edges · 37 communities (24 shown, 13 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 11 edges (avg confidence: 0.94)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9ce347e6`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- security.py
- useSceneStore.ts
- react
- main.py
- db.py
- Navbar.tsx
- pbr_generator.py
- frontend/package.json
- compilerOptions
- dependencies
- routers/billing.py
- dev.mjs
- package.json
- @supabase/ssr
- 3D Room Studio (Project-RoomY)
- scripts
- StripeService
- deploy
- tailwindcss
- next.config.mjs
- postcss.config.mjs
- room_vision.py
- react-dom@^18.3.1
- railway.json
- @radix-ui/react-slot
- get_connection
- utc_now_iso
- scene.py
- json
- route.ts
- @radix-ui/react-dropdown-menu
- @radix-ui/react-navigation-menu
- @vercel/analytics

## God Nodes (most connected - your core abstractions)
1. `react` - 31 edges
2. `useSceneStore` - 26 edges
3. `useAuth()` - 25 edges
4. `get_connection()` - 22 edges
5. `cn()` - 21 edges
6. `lucide-react` - 20 edges
7. `next` - 20 edges
8. `utc_now_iso()` - 15 edges
9. `Button` - 15 edges
10. `compilerOptions` - 15 edges

## Surprising Connections (you probably didn't know these)
- `_row_to_project()` --uses--> `SceneState`  [INFERRED]
  backend/routers/projects.py → backend/schemas/scene.py
- `create_project()` --uses--> `ProjectCreate`  [INFERRED]
  backend/routers/projects.py → backend/schemas/scene.py
- `update_project()` --uses--> `ProjectUpdate`  [INFERRED]
  backend/routers/projects.py → backend/schemas/scene.py
- `create_project()` --calls--> `utc_now_iso()`  [EXTRACTED]
  backend/routers/projects.py → backend/db.py
- `update_project()` --calls--> `utc_now_iso()`  [EXTRACTED]
  backend/routers/projects.py → backend/db.py

## Import Cycles
- None detected.

## Communities (37 total, 13 thin omitted)

### Community 0 - "security.py"
Cohesion: 0.10
Nodes (18): auth_config(), login_deprecated(), me(), _row_to_user(), signup_deprecated(), get_profile(), update_profile(), ProfileUpdate (+10 more)

### Community 1 - "useSceneStore.ts"
Cohesion: 0.07
Nodes (61): Architecture(), buildWallBlocks(), DividerMesh(), FLOOR_PLANE, HingedDoorLeaf(), OpeningShapeSpandrel(), useOptionalTexture(), WallBlock (+53 more)

### Community 2 - "react"
Cohesion: 0.08
Nodes (54): LoginPage(), SignupPage(), BillingPage(), PLANS, ActiveTab, DashboardPage(), DashboardProject, SIDEBAR_TABS (+46 more)

### Community 3 - "main.py"
Cohesion: 0.11
Nodes (15): get_tripo_task(), scrape_furniture(), ScrapeFurnitureRequest, upload_glb(), generate_glb_from_image(), get_active_3d_provider(), poll_tripo_task(), _run_meshy() (+7 more)

### Community 4 - "db.py"
Cohesion: 0.13
Nodes (6): get_db_path(), init_db(), health(), lifespan(), _format_amount(), _ts_to_iso()

### Community 5 - "Navbar.tsx"
Cohesion: 0.10
Nodes (29): inter, metadata, RootLayout(), PricingPage(), TIERS, AuthProvider(), getNavLinks(), Navbar() (+21 more)

### Community 6 - "pbr_generator.py"
Cohesion: 0.15
Nodes (8): flooring_from_source(), optimize_glb_textures(), _pad4(), _generate_normal_map(), generate_pbr_from_bytes(), generate_pbr_from_url(), _generate_roughness_map(), _make_seamless_tile()

### Community 7 - "frontend/package.json"
Cohesion: 0.15
Nodes (18): devDependencies, autoprefixer@^10.4.20, postcss@^8.4.49, @types/node@^22.10.2, @types/react@^18.3.18, @types/react-dom@^18.3.5, @types/three@^0.170.0, typescript@^5.7.2 (+10 more)

### Community 8 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+9 more)

### Community 9 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.469.0, next@14.2.21, policy-lens-workspace@file:C:/Users/yeait/.gemini/antigravi..., @radix-ui/react-dialog@^1.1.4, react@^18.3.1 (+12 more)

### Community 10 - "routers/billing.py"
Cohesion: 0.23
Nodes (11): billing_catalog(), billing_status(), create_checkout_session(), create_portal_session(), stripe_webhook(), CheckoutSessionRequest, CheckoutSessionResponse, PortalSessionResponse (+3 more)

### Community 11 - "dev.mjs"
Cohesion: 0.15
Nodes (9): args, backendDir, children, __dirname, frontendDir, prefixStream(), rootDir, startProcess() (+1 more)

### Community 12 - "package.json"
Cohesion: 0.22
Nodes (8): description, name, private, scripts, dev, dev:backend, dev:frontend, version

### Community 13 - "@supabase/ssr"
Cohesion: 0.28
Nodes (5): @supabase/ssr@0.6.1, config, middleware(), updateSession(), @supabase/ssr

### Community 14 - "3D Room Studio (Project-RoomY)"
Cohesion: 0.25
Nodes (7): 1. Supabase Auth Setup, 2. Backend, 3. Frontend, 3D Room Studio (Project-RoomY), Architecture, Notes on External AI Providers & Stripe, Quick Start

### Community 15 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, start, typecheck

### Community 16 - "StripeService"
Cohesion: 0.16
Nodes (4): Settings, _plan_key_from_price_obj(), StripeService, _sync_subscription_to_supabase()

### Community 17 - "deploy"
Cohesion: 0.25
Nodes (7): build, builder, deploy, healthcheckPath, restartPolicyType, startCommand, $schema

### Community 18 - "tailwindcss"
Cohesion: 0.50
Nodes (3): tailwindcss@^3.4.17, config, tailwindcss

### Community 22 - "room_vision.py"
Cohesion: 0.16
Nodes (6): calibrate_exact_fit(), ExactFitRequest, reconstruct_room(), compute_exact_fit_scale_factor(), estimate_metric_depth_and_scale(), segment_and_inpaint_room()

### Community 24 - "railway.json"
Cohesion: 0.25
Nodes (7): build, builder, dockerfilePath, deploy, healthcheckPath, restartPolicyType, $schema

### Community 29 - "get_connection"
Cohesion: 0.25
Nodes (10): default_empty_scene(), get_connection(), parse_json_field(), create_project(), delete_project(), get_project(), list_projects(), _row_to_project() (+2 more)

### Community 30 - "utc_now_iso"
Cohesion: 0.23
Nodes (7): utc_now_iso(), reconstruct_video(), create_job(), get_job(), run_video_reconstruction_job(), save_uploaded_video(), update_job()

### Community 31 - "scene.py"
Cohesion: 0.24
Nodes (11): get_job_status(), CalibrationReference, Divider, FlooringConfig, FurnitureItem, JobResponse, Opening, ProjectCreate (+3 more)

## Knowledge Gaps
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `dependencies`, `Navbar.tsx`, `useSceneStore.ts`, `frontend/package.json`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Should `security.py` be split into smaller, more focused modules?**
  _Cohesion score 0.1036036036036036 - nodes in this community are weakly interconnected._
- **Why does `next` connect `react` to `route.ts`, `Navbar.tsx`, `frontend/package.json`, `dependencies`, `@supabase/ssr`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `useSceneStore.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07329192546583851 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `react` to `dependencies`, `Navbar.tsx`, `frontend/package.json`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Should `react` be split into smaller, more focused modules?**
  _Cohesion score 0.0791476407914764 - nodes in this community are weakly interconnected._
- **Should `main.py` be split into smaller, more focused modules?**
  _Cohesion score 0.1051693404634581 - nodes in this community are weakly interconnected._