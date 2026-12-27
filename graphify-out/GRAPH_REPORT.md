# Graph Report - Project-RoomY  (2026-12-27)

## Corpus Check
- 77 files · ~32,718 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 6, .example 2, .css 1)

## Summary
- 516 nodes · 1146 edges · 31 communities (20 shown, 11 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 11 edges (avg confidence: 0.94)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bd310bf1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- projects.py
- useSceneStore.ts
- react
- main.py
- auth.py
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
- Settings
- deploy
- tailwindcss
- next.config.mjs
- postcss.config.mjs
- policy-lens-workspace@file:C:/Users/yeait/.gemini/antigravi...
- react-dom@^18.3.1
- railway.json
- class-variance-authority
- clsx
- @radix-ui/react-dialog

## God Nodes (most connected - your core abstractions)
1. `react` - 28 edges
2. `useSceneStore` - 25 edges
3. `useAuth()` - 21 edges
4. `cn()` - 21 edges
5. `get_connection()` - 19 edges
6. `next` - 19 edges
7. `lucide-react` - 17 edges
8. `Button` - 15 edges
9. `compilerOptions` - 15 edges
10. `generate_pbr_from_bytes()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `update_profile()` --uses--> `ProfileUpdate`  [INFERRED]
  backend/routers/users.py → backend/schemas/user.py
- `me()` --uses--> `UserResponse`  [INFERRED]
  backend/routers/auth.py → backend/schemas/user.py
- `create_checkout_session()` --uses--> `CheckoutSessionRequest`  [INFERRED]
  backend/routers/billing.py → backend/schemas/billing.py
- `_row_to_project()` --uses--> `SceneState`  [INFERRED]
  backend/routers/projects.py → backend/schemas/scene.py
- `list_projects()` --uses--> `ProjectResponse`  [INFERRED]
  backend/routers/projects.py → backend/schemas/scene.py

## Import Cycles
- None detected.

## Communities (31 total, 11 thin omitted)

### Community 0 - "projects.py"
Cohesion: 0.05
Nodes (40): default_empty_scene(), get_connection(), get_db_path(), init_db(), parse_json_field(), utc_now_iso(), health(), lifespan() (+32 more)

### Community 1 - "useSceneStore.ts"
Cohesion: 0.07
Nodes (62): computeCompletion(), SceneCanvas, StudioPage(), Architecture(), buildWallBlocks(), DividerMesh(), FLOOR_PLANE, WallBlock (+54 more)

### Community 2 - "react"
Cohesion: 0.10
Nodes (37): LoginPage(), SignupPage(), BillingPage(), PLANS, ActiveTab, DashboardPage(), DashboardProject, SIDEBAR_TABS (+29 more)

### Community 3 - "main.py"
Cohesion: 0.07
Nodes (18): scrape_furniture(), ScrapeFurnitureRequest, upload_glb(), calibrate_exact_fit(), ExactFitRequest, reconstruct_room(), compute_exact_fit_scale_factor(), estimate_metric_depth_and_scale() (+10 more)

### Community 4 - "auth.py"
Cohesion: 0.18
Nodes (11): auth_config(), login_deprecated(), me(), _row_to_user(), signup_deprecated(), get_profile(), ProfileUpdate, TokenResponse (+3 more)

### Community 5 - "Navbar.tsx"
Cohesion: 0.12
Nodes (25): PricingPage(), TIERS, getNavLinks(), Navbar(), Button, ButtonProps, buttonVariants, Card (+17 more)

### Community 6 - "pbr_generator.py"
Cohesion: 0.18
Nodes (6): flooring_from_source(), _generate_normal_map(), generate_pbr_from_bytes(), generate_pbr_from_url(), _generate_roughness_map(), _make_seamless_tile()

### Community 7 - "frontend/package.json"
Cohesion: 0.15
Nodes (18): devDependencies, autoprefixer@^10.4.20, postcss@^8.4.49, @types/node@^22.10.2, @types/react@^18.3.18, @types/react-dom@^18.3.5, @types/three@^0.170.0, typescript@^5.7.2 (+10 more)

### Community 8 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+9 more)

### Community 9 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, lucide-react@^0.469.0, next@14.2.21, @radix-ui/react-dropdown-menu@^2.1.4, @radix-ui/react-navigation-menu@^1.2.3, react@^18.3.1, @react-three/drei@^9.120.4, @react-three/fiber@^8.17.10 (+8 more)

### Community 10 - "routers/billing.py"
Cohesion: 0.16
Nodes (10): billing_status(), create_checkout_session(), create_portal_session(), stripe_webhook(), CheckoutSessionRequest, CheckoutSessionResponse, PortalSessionResponse, SubscriptionStatusResponse (+2 more)

### Community 11 - "dev.mjs"
Cohesion: 0.15
Nodes (9): args, backendDir, children, __dirname, frontendDir, prefixStream(), rootDir, startProcess() (+1 more)

### Community 12 - "package.json"
Cohesion: 0.22
Nodes (8): description, name, private, scripts, dev, dev:backend, dev:frontend, version

### Community 13 - "@supabase/ssr"
Cohesion: 0.21
Nodes (7): @supabase/ssr@0.6.1, GET(), config, middleware(), updateSession(), createClient(), @supabase/ssr

### Community 14 - "3D Room Studio (Project-RoomY)"
Cohesion: 0.25
Nodes (7): 1. Supabase Auth Setup, 2. Backend, 3. Frontend, 3D Room Studio (Project-RoomY), Architecture, Notes on External AI Providers & Stripe, Quick Start

### Community 15 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, start, typecheck

### Community 17 - "deploy"
Cohesion: 0.25
Nodes (7): build, builder, deploy, healthcheckPath, restartPolicyType, startCommand, $schema

### Community 18 - "tailwindcss"
Cohesion: 0.50
Nodes (3): tailwindcss@^3.4.17, config, tailwindcss

### Community 24 - "railway.json"
Cohesion: 0.25
Nodes (7): build, builder, dockerfilePath, deploy, healthcheckPath, restartPolicyType, $schema

### Community 25 - "class-variance-authority"
Cohesion: 0.33
Nodes (4): class-variance-authority@^0.7.1, @radix-ui/react-slot@^1.1.1, class-variance-authority, @radix-ui/react-slot

## Knowledge Gaps
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `dependencies`, `Navbar.tsx`, `useSceneStore.ts`, `frontend/package.json`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `projects.py` be split into smaller, more focused modules?**
  _Cohesion score 0.05343320848938826 - nodes in this community are weakly interconnected._
- **Why does `next` connect `react` to `useSceneStore.ts`, `Navbar.tsx`, `frontend/package.json`, `dependencies`, `@supabase/ssr`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `useSceneStore.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07441688263606072 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `react` to `dependencies`, `Navbar.tsx`, `useSceneStore.ts`, `frontend/package.json`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Should `react` be split into smaller, more focused modules?**
  _Cohesion score 0.10448979591836735 - nodes in this community are weakly interconnected._
- **Should `main.py` be split into smaller, more focused modules?**
  _Cohesion score 0.0707070707070707 - nodes in this community are weakly interconnected._