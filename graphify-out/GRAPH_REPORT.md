# Graph Report - Project-RoomY  (2026-12-26)

## Corpus Check
- 66 files · ~19,806 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 4, .example 2, .css 1)

## Summary
- 462 nodes · 1095 edges · 29 communities (17 shown, 12 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 11 edges (avg confidence: 0.94)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7db80603`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- projects.py
- useSceneStore.ts
- Button
- main.py
- security.py
- Navbar.tsx
- pbr_generator.py
- frontend/package.json
- compilerOptions
- dependencies
- routers/billing.py
- dev.mjs
- package.json
- StripeService
- 3D Room Studio (Project-RoomY)
- scripts
- Settings
- @radix-ui/react-dropdown-menu
- tailwindcss
- next.config.mjs
- postcss.config.mjs
- policy-lens-workspace@file:C:/Users/yeait/.gemini/antigravi...
- react-dom@^18.3.1
- @react-three/drei
- tailwind-merge

## God Nodes (most connected - your core abstractions)
1. `Button` - 25 edges
2. `react` - 23 edges
3. `useSceneStore` - 22 edges
4. `cn()` - 21 edges
5. `get_connection()` - 19 edges
6. `compilerOptions` - 15 edges
7. `Card` - 14 edges
8. `CardHeader` - 14 edges
9. `CardTitle` - 14 edges
10. `CardDescription` - 14 edges

## Surprising Connections (you probably didn't know these)
- `update_profile()` --calls--> `utc_now_iso()`  [EXTRACTED]
  backend/routers/users.py → backend/db.py
- `_sync_local_user_profile()` --calls--> `utc_now_iso()`  [EXTRACTED]
  backend/security.py → backend/db.py
- `update_profile()` --calls--> `get_connection()`  [EXTRACTED]
  backend/routers/users.py → backend/db.py
- `_sync_local_user_profile()` --calls--> `get_connection()`  [EXTRACTED]
  backend/security.py → backend/db.py
- `me()` --uses--> `UserResponse`  [INFERRED]
  backend/routers/auth.py → backend/schemas/user.py

## Import Cycles
- None detected.

## Communities (29 total, 12 thin omitted)

### Community 0 - "projects.py"
Cohesion: 0.06
Nodes (35): default_empty_scene(), get_connection(), get_db_path(), parse_json_field(), utc_now_iso(), create_project(), delete_project(), get_project() (+27 more)

### Community 1 - "useSceneStore.ts"
Cohesion: 0.08
Nodes (53): three@^0.170.0, SceneCanvas, StudioPage(), Architecture(), buildWallBlocks(), DividerMesh(), WallBlock, WallMesh() (+45 more)

### Community 2 - "Button"
Cohesion: 0.17
Nodes (35): LoginPage(), SignupPage(), DashboardPage(), FEATURES, HomePage(), PricingPage(), TIERS, ProfilePage() (+27 more)

### Community 3 - "main.py"
Cohesion: 0.08
Nodes (16): init_db(), health(), lifespan(), parse_floorplan(), scrape_furniture(), ScrapeFurnitureRequest, upload_glb(), generate_glb_from_image() (+8 more)

### Community 4 - "security.py"
Cohesion: 0.10
Nodes (18): auth_config(), login_deprecated(), me(), _row_to_user(), signup_deprecated(), get_profile(), update_profile(), ProfileUpdate (+10 more)

### Community 5 - "Navbar.tsx"
Cohesion: 0.15
Nodes (14): inter, metadata, RootLayout(), AuthProvider(), fallbackProfileFromSupabase(), NAV_LINKS, Navbar(), DropdownMenuContent (+6 more)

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
Nodes (17): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.469.0, next@14.2.21, @radix-ui/react-dialog@^1.1.4, @radix-ui/react-slot@^1.1.1, react@^18.3.1 (+9 more)

### Community 10 - "routers/billing.py"
Cohesion: 0.29
Nodes (9): billing_status(), create_checkout_session(), create_portal_session(), stripe_webhook(), CheckoutSessionRequest, CheckoutSessionResponse, PortalSessionResponse, SubscriptionStatusResponse (+1 more)

### Community 11 - "dev.mjs"
Cohesion: 0.15
Nodes (9): args, backendDir, children, __dirname, frontendDir, prefixStream(), rootDir, startProcess() (+1 more)

### Community 12 - "package.json"
Cohesion: 0.22
Nodes (8): description, name, private, scripts, dev, dev:backend, dev:frontend, version

### Community 14 - "3D Room Studio (Project-RoomY)"
Cohesion: 0.25
Nodes (7): 1. Supabase Auth Setup, 2. Backend, 3. Frontend, 3D Room Studio (Project-RoomY), Architecture, Notes on External AI Providers & Stripe, Quick Start

### Community 15 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, start, typecheck

### Community 17 - "@radix-ui/react-dropdown-menu"
Cohesion: 0.33
Nodes (4): @radix-ui/react-dropdown-menu@^2.1.4, @radix-ui/react-navigation-menu@^1.2.3, @radix-ui/react-dropdown-menu, @radix-ui/react-navigation-menu

### Community 18 - "tailwindcss"
Cohesion: 0.50
Nodes (3): tailwindcss@^3.4.17, config, tailwindcss

## Knowledge Gaps
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Button` to `dependencies`, `Navbar.tsx`, `useSceneStore.ts`, `frontend/package.json`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `projects.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06293965198074787 - nodes in this community are weakly interconnected._
- **Why does `next` connect `Button` to `dependencies`, `Navbar.tsx`, `useSceneStore.ts`, `frontend/package.json`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Should `useSceneStore.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08346134152585766 - nodes in this community are weakly interconnected._
- **Why does `StripeService` connect `StripeService` to `projects.py`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Should `main.py` be split into smaller, more focused modules?**
  _Cohesion score 0.07505285412262157 - nodes in this community are weakly interconnected._
- **Should `security.py` be split into smaller, more focused modules?**
  _Cohesion score 0.1036036036036036 - nodes in this community are weakly interconnected._