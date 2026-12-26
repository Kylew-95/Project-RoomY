# 3D Room Studio (Project-RoomY)

Full-stack AI-assisted 3D Room Studio built with Next.js (App Router, TypeScript, Tailwind CSS, shadcn/ui, React Three Fiber, Zustand, Supabase Auth) and FastAPI (Python 3.11+, Pydantic v2, SQLite).

## Architecture

- **`backend/`** — FastAPI server verifying Supabase Auth session tokens, syncing local user profiles, handling project CRUD, Stripe billing stub (deferred for later), product scraping + Image-to-3D `.glb` generation, seamless PBR flooring texture generation, 2D floorplan parsing, room photo depth/scale reconstruction & segmentation, and async walkthrough video reconstruction jobs.
- **`frontend/`** — Next.js App Router app with Landing (`/`), Pricing (`/pricing`), Supabase Auth (`/auth/login`, `/auth/signup`), Dashboard (`/dashboard`), Profile (`/profile`), and the Blank-Canvas 3D Studio (`/studio/[projectId]`).
- **`supabase/schema.sql`** — Optional RLS-protected Postgres schema if you later want to store `projects` directly in Supabase Postgres instead of local SQLite.

## Quick Start

### 1. Supabase Auth Setup

1. Create or open a project in [Supabase](https://supabase.com).
2. Copy your **Project URL** and **Publishable key** (or legacy anon key).
3. Add them to both:
   - `frontend/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
   - `backend/.env` (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`)

### 2. Backend

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env  # or cp on macOS/Linux
uvicorn main:app --reload --port 8000
```

### 3. Frontend

```bash
cd frontend
npm install
copy .env.local.example .env.local  # or cp on macOS/Linux
npm run dev
```

Open `http://localhost:3000`. The frontend connects to `http://localhost:8000` by default.

## Notes on External AI Providers & Stripe

- **Stripe billing** is intentionally stubbed for later implementation (`/api/billing/*` returns clean `not_configured` payloads until Stripe keys are added).
- **AI / 3D pipelines** (Tripo / Meshy / Rodin, Vision LLM floorplan parsing, Depth Pro / Metric3D, SAM 2.1, VGGT / MASt3R-SLAM / SpatialLM) read API keys and endpoints from `backend/.env`. Missing keys never produce fake geometry or fabricated data; endpoints return explicit availability states and actionable setup messages, while seamless PBR map generation from uploaded swatches works locally out of the box.
