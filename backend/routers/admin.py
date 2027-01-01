"""Protected Admin Dashboard API router.

Objective:
  Exposes read/write endpoints for platform operators to monitor user/usage
  metrics, search customers, adjust bonus AI credits, override plans or update
  Stripe subscription seat quantities, and inspect PII-redacted security audit
  logs. Every route requires a verified Supabase JWT whose email is listed in
  ``ADMIN_EMAILS``.
"""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, Field

from config import settings
from db import get_connection, parse_json_field, utc_now_iso
from routers.projects import ensure_deleted_projects_table
from security import get_current_user
from services.audit import log_security_event

router = APIRouter(prefix="/api/admin", tags=["admin"])
console_router = APIRouter(tags=["admin-console"])


def _ensure_subadmins_table() -> None:
    """Create the sub_admins and admin_user_overrides tables if they do not yet exist."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admin_subadmins (
                email TEXT PRIMARY KEY,
                added_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admin_user_overrides (
                user_id TEXT PRIMARY KEY,
                custom_seats INTEGER,
                custom_price_gbp REAL,
                custom_uploads_limit INTEGER,
                updated_by TEXT,
                updated_at TEXT
            )
            """
        )
        # Ensure custom_uploads_limit exists on older SQLite DBs created before this upgrade
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(admin_user_overrides)").fetchall()]
        if "custom_uploads_limit" not in cols:
            conn.execute("ALTER TABLE admin_user_overrides ADD COLUMN custom_uploads_limit INTEGER")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admin_settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_by TEXT,
                updated_at TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admin_activity_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action TEXT NOT NULL,
                actor_email TEXT,
                actor_role TEXT,
                target_email TEXT,
                metadata_json TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def _log_admin_event(
    *,
    action: str,
    actor_email: str | None = None,
    actor_role: str | None = None,
    target_email: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Record an unmasked admin/access event strictly for the protected Owner/Admin console."""
    import json

    _ensure_subadmins_table()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO admin_activity_logs (action, actor_email, actor_role, target_email, metadata_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                action,
                (actor_email or "").strip().lower() or None,
                actor_role,
                (target_email or "").strip().lower() or None,
                json.dumps(metadata or {}),
                utc_now_iso(),
            ),
        )
        conn.commit()


def _get_overrides_map() -> dict[str, dict[str, Any]]:
    """Return custom seat/price/upload overrides keyed by user_id."""
    _ensure_subadmins_table()
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT user_id, custom_seats, custom_price_gbp, custom_uploads_limit, updated_by, updated_at FROM admin_user_overrides"
        ).fetchall()
    return {str(r["user_id"]): dict(r) for r in rows}


def _list_subadmin_emails() -> list[dict[str, str]]:
    """Return all active sub-admin records ordered newest first."""
    _ensure_subadmins_table()
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT email, added_by, created_at FROM admin_subadmins ORDER BY created_at DESC"
        ).fetchall()
    return [dict(r) for r in rows]


def _get_admin_role(email: str) -> str | None:
    """Return 'owner' for ADMIN_EMAILS, 'sub_admin' for active sub-admins, or None."""
    clean = email.strip().lower()
    if not clean or not clean.endswith("@gmail.com"):
        return None
    if clean in settings.admin_email_list:
        return "owner"
    _ensure_subadmins_table()
    with get_connection() as conn:
        row = conn.execute("SELECT email FROM admin_subadmins WHERE LOWER(email) = ?", (clean,)).fetchone()
    return "sub_admin" if row else None


class AdminLoginRequest(BaseModel):
    """Credentials payload for direct standalone admin console sign-in."""

    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class AddSubAdminRequest(BaseModel):
    """Payload for the Owner Admin to grant sub-admin access."""

    email: str = Field(min_length=5, max_length=254)


@router.get("/auth-config")
def admin_auth_config() -> dict[str, Any]:
    """Expose non-secret Supabase Auth URL so the standalone console can launch Google OAuth."""
    return {
        "supabase_url": settings.supabase_url.rstrip("/"),
        "google_oauth_enabled": bool(settings.supabase_url.strip()),
    }


@router.post("/login")
def admin_login(payload: AdminLoginRequest) -> dict[str, Any]:
    """Authenticate an allowlisted operator directly via Supabase Auth password grant.

    Keeps the standalone admin console completely decoupled from the consumer
    website while strictly enforcing the ``ADMIN_EMAILS`` allowlist.
    """
    allowlist = settings.admin_email_list
    email = payload.email.strip().lower()
    if not allowlist:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin Dashboard is disabled. Set ADMIN_EMAILS in your backend environment variables.",
        )
    if not email.endswith("@gmail.com"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Gmail accounts are allowed to sign in to the Admin Console.",
        )
    role = _get_admin_role(email)
    if not role:
        log_security_event(
            user_id=None,
            action="admin_login_denied",
            metadata={"email": email},
        )
        _log_admin_event(action="admin_login_denied", actor_email=email, metadata={"reason": "not_allowlisted"})
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This email is not authorized to access the Admin Console.",
        )
    if not settings.supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on this backend.",
        )

    token_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/token?grant_type=password"
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                token_url,
                headers={
                    "apikey": settings.supabase_public_key,
                    "Content-Type": "application/json",
                },
                json={"email": email, "password": payload.password},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not reach authentication provider: {exc}",
        ) from exc

    if resp.status_code != 200:
        log_security_event(
            user_id=None,
            action="admin_login_failed",
            metadata={"email": email},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    data = resp.json()
    access_token = data.get("access_token")
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Authentication provider did not return an access token.",
        )

    log_security_event(
        user_id=(data.get("user") or {}).get("id"),
        action="admin_login_success",
        metadata={"email": email},
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "expires_in": data.get("expires_in"),
        "email": email,
    }


_ADMIN_CONSOLE_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>RoomY Admin Console</title>
  <style>
    :root {
      --bg:#050505; --sidebar:#080808; --panel:#0d0d0d; --panel2:#141414;
      --border:rgba(255,255,255,.10); --text:#f5f5f5; --muted:rgba(255,255,255,.52);
      --accent:#7ee85a; --accent-soft:rgba(126,232,90,.12); --danger:#f87171;
    }
    * { box-sizing:border-box; }
    body { margin:0; font-family:Inter,system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); min-height:100vh; }
    button, input, select { font:inherit; }
    button { cursor:pointer; }
    .hidden { display:none !important; }
    .muted { color:var(--muted); font-size:12px; }
    .shell { display:grid; grid-template-columns:232px 1fr; min-height:100vh; }
    @media (max-width:860px) { .shell { grid-template-columns:1fr; } .sidebar { border-right:none; border-bottom:1px solid var(--border); } }
    .sidebar { background:var(--sidebar); border-right:1px solid var(--border); padding:20px 14px; display:flex; flex-direction:column; gap:20px; }
    .brand { padding:0 8px; display:flex; align-items:center; justify-content:space-between; }
    .brand-title { font-size:12px; font-weight:800; letter-spacing:.22em; color:var(--accent); }
    .brand-badge { font-size:10px; padding:2px 7px; border-radius:999px; background:var(--accent-soft); color:var(--accent); font-weight:600; }
    .nav { display:grid; gap:4px; }
    .nav-btn { display:flex; align-items:center; justify-content:space-between; width:100%; text-align:left; height:36px; padding:0 12px; border-radius:8px; border:1px solid transparent; background:transparent; color:var(--muted); font-size:13px; font-weight:500; transition:.15s; }
    .nav-btn:hover { color:var(--text); background:rgba(255,255,255,.05); }
    .nav-btn.active { color:var(--accent); background:var(--accent-soft); border-color:rgba(126,232,90,.28); }
    .side-foot { margin-top:auto; padding:12px 8px 0; border-top:1px solid var(--border); display:grid; gap:8px; }
    .topbar { height:58px; display:flex; align-items:center; justify-content:space-between; padding:0 24px; border-bottom:1px solid var(--border); background:#080808; }
    .page-title { font-size:15px; font-weight:650; }
    .content { padding:24px; display:grid; gap:20px; max-width:1280px; }
    .card { background:var(--panel); border:1px solid var(--border); border-radius:14px; padding:20px; }
    .btn { height:32px; padding:0 12px; border-radius:7px; border:1px solid var(--border); background:rgba(255,255,255,.06); color:var(--text); font-size:12px; font-weight:500; }
    .btn:hover { background:rgba(255,255,255,.12); }
    .btn-primary { background:var(--accent); color:#050505; border-color:var(--accent); font-weight:700; }
    .btn-primary:hover { filter:brightness(1.06); }
    .btn-sm { height:26px; padding:0 8px; font-size:11px; border-radius:6px; border:1px solid rgba(126,232,90,.35); background:var(--accent-soft); color:var(--accent); font-weight:600; }
    .btn-sm:hover { background:var(--accent); color:#050505; }
    .btn-neg { border-color:rgba(248,113,113,.35); background:rgba(248,113,113,.1); color:#fca5a5; }
    .btn-neg:hover { background:#f87171; color:#050505; }
    input, select { height:32px; border-radius:7px; border:1px solid var(--border); background:var(--panel2); color:var(--text); padding:0 10px; font-size:12px; outline:none; }
    input:focus, select:focus { border-color:var(--accent); }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:14px; }
    .kpi-label { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); }
    .kpi-val { font-size:30px; font-weight:750; margin-top:8px; letter-spacing:-.02em; }
    .kpi-sub { font-size:11px; color:var(--muted); margin-top:4px; }
    .row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .pills { display:flex; flex-wrap:wrap; gap:6px; }
    .filter-pill { height:28px; padding:0 11px; border-radius:999px; border:1px solid var(--border); background:transparent; color:var(--muted); font-size:11px; text-transform:capitalize; }
    .filter-pill.active { background:var(--accent); color:#050505; border-color:var(--accent); font-weight:700; }
    table { width:100%; border-collapse:collapse; font-size:12px; }
    th { text-align:left; font-size:10px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); padding:8px 10px 10px 0; border-bottom:1px solid var(--border); }
    td { padding:12px 10px 12px 0; border-bottom:1px solid rgba(255,255,255,.06); vertical-align:middle; }
    .avatar { width:30px; height:30px; border-radius:999px; background:var(--accent-soft); color:var(--accent); display:inline-flex; align-items:center; justify-content:center; font-size:11px; font-weight:700; flex-shrink:0; }
    .plan-badge { display:inline-block; padding:2px 8px; border-radius:999px; background:rgba(255,255,255,.1); font-size:10px; font-weight:600; text-transform:capitalize; }
    .plan-badge.paid { background:var(--accent-soft); color:var(--accent); }
    .bar-track { height:7px; border-radius:999px; background:rgba(255,255,255,.08); overflow:hidden; flex:1; }
    .bar-fill { height:100%; background:var(--accent); border-radius:999px; }
    .toast { padding:10px 14px; border-radius:9px; border:1px solid rgba(126,232,90,.4); background:var(--accent-soft); color:var(--accent); font-size:12px; }
    .err { padding:10px 14px; border-radius:9px; border:1px solid rgba(248,113,113,.45); background:rgba(127,29,29,.22); color:#fecaca; font-size:12px; }
    .log-list { display:grid; gap:8px; }
    .log-item { display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; padding:10px 12px; border-radius:9px; border:1px solid rgba(255,255,255,.07); background:var(--panel2); font-size:11px; }
    .code { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--accent); background:var(--accent-soft); padding:2px 7px; border-radius:5px; font-size:10px; }
    .status-dot { width:8px; height:8px; border-radius:999px; display:inline-block; margin-right:6px; }
    .ok { background:var(--accent); } .off { background:#f87171; }
    .login-wrap { max-width:410px; margin:14vh auto; text-align:center; }
    .sys-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; }
  </style>
</head>
<body>
  <section id="loginView" class="login-wrap card">
    <div class="brand-title" style="margin-bottom:8px;">ROOMY ADMIN</div>
    <h1 style="margin:0 0 6px;font-size:20px;">Operator Console</h1>
    <p class="muted" style="margin:0 0 22px;">Gmail-only access for allowlisted operators.</p>
    <div id="loginError" class="err hidden" style="margin-bottom:14px;text-align:left;"></div>
    <button class="btn btn-primary" type="button" id="googleBtn" style="width:100%;height:42px;font-size:13px;">
      Continue with Google (Gmail)
    </button>
  </section>

  <div id="appView" class="shell hidden">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-title">ROOMY</span>
        <span class="brand-badge">ADMIN</span>
      </div>
      <nav class="nav">
        <button class="nav-btn active" data-tab="overview" type="button">Overview</button>
        <button class="nav-btn" data-tab="customers" type="button"><span>Customers</span><span id="navCustCount" class="muted"></span></button>
        <button class="nav-btn" data-tab="teams" type="button"><span>Teams</span><span id="navTeamCount" class="muted"></span></button>
        <button class="nav-btn" data-tab="recovery" type="button"><span>Recovery</span><span id="navRecCount" class="muted"></span></button>
        <button class="nav-btn hidden" id="navCoupons" data-tab="coupons" type="button">Coupons</button>
        <button class="nav-btn hidden" id="navBanner" data-tab="banner" type="button">Banner</button>
        <button class="nav-btn hidden" id="navSubAdmins" data-tab="subadmins" type="button"><span>Sub-Admins</span><span id="navSubCount" class="muted"></span></button>
        <button class="nav-btn" data-tab="logs" type="button">Audit Logs</button>
        <button class="nav-btn" data-tab="system" type="button">System Status</button>
      </nav>
      <div class="side-foot">
        <div id="whoami" class="muted" style="word-break:break-all;"></div>
        <button id="logoutBtn" class="btn" type="button">Sign out</button>
      </div>
    </aside>

    <div>
      <header class="topbar">
        <div id="pageTitle" class="page-title">Overview</div>
        <div class="row">
          <button id="refreshBtn" class="btn" type="button">Refresh</button>
        </div>
      </header>

      <main class="content">
        <div id="toast" class="toast hidden"></div>
        <div id="appError" class="err hidden"></div>

        <!-- OVERVIEW TAB -->
        <section id="tab-overview" style="display:grid;gap:20px;">
          <div class="kpis">
            <div class="card"><div class="kpi-label">Customers</div><div id="kpiUsers" class="kpi-val">—</div><div class="kpi-sub">Admin accounts excluded</div></div>
            <div class="card"><div class="kpi-label">Active Paid</div><div id="kpiPaid" class="kpi-val">—</div><div class="kpi-sub">Active / trialing subscriptions</div></div>
            <div class="card"><div class="kpi-label">Teams</div><div id="kpiTeams" class="kpi-val">—</div><div id="kpiTeamMembers" class="kpi-sub">Active team workspaces</div></div>
            <div class="card"><div class="kpi-label">AI Credits Used</div><div id="kpiCredits" class="kpi-val">—</div><div id="kpiBonus" class="kpi-sub">0 bonus granted</div></div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;">
            <div class="card">
              <h2 style="margin:0 0 14px;font-size:14px;">Customers by Plan</h2>
              <div id="planBars" style="display:grid;gap:10px;"></div>
            </div>
            <div class="card">
              <div class="row" style="margin-bottom:12px;">
                <h2 style="margin:0;font-size:14px;">Latest Activity</h2>
                <button class="btn" type="button" onclick="switchTab('logs')" style="height:26px;font-size:11px;">View all</button>
              </div>
              <div id="recentLogs" class="log-list"></div>
            </div>
          </div>
        </section>

        <!-- CUSTOMERS TAB -->
        <section id="tab-customers" class="card hidden" style="display:grid;gap:14px;">
          <div class="row">
            <div class="pills" id="planFilterPills"></div>
            <form id="searchForm" class="row">
              <input id="searchInput" type="text" placeholder="Search email or name..." style="width:210px;" />
              <button class="btn btn-primary" type="submit">Search</button>
              <button class="btn" type="button" id="exportUsersBtn">Export CSV</button>
            </form>
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Plan / Status</th>
                  <th>AI Credits</th>
                  <th>Adjust Bonus</th>
                  <th>Plan, Seats &amp; Delete</th>
                </tr>
              </thead>
              <tbody id="usersBody"></tbody>
            </table>
          </div>
          <div class="muted">Admin accounts in <code class="code">ADMIN_EMAILS</code> are automatically hidden from this customer list.</div>
        </section>

        <!-- TEAMS TAB -->
        <section id="tab-teams" class="card hidden" style="display:grid;gap:14px;">
          <h2 style="margin:0;font-size:15px;">Teams &amp; Memberships (Supabase)</h2>
          <div id="teamsList" style="display:grid;gap:12px;"></div>
        </section>

        <!-- RECOVERY TAB (7-day soft-delete archive) -->
        <section id="tab-recovery" class="card hidden" style="display:grid;gap:14px;">
          <div class="row">
            <div>
              <h2 style="margin:0;font-size:15px;">Project Recovery (7-day retention)</h2>
              <p class="muted" style="margin:4px 0 0;">Deleted projects stay here for 7 days before automatic permanent purge.</p>
            </div>
          </div>
          <div id="recoveryList" class="log-list"></div>
        </section>

        <!-- COUPONS TAB (Owner Admin only) -->
        <section id="tab-coupons" class="card hidden" style="display:grid;gap:14px;">
          <h2 style="margin:0;font-size:15px;">Stripe Promo Codes &amp; Coupons</h2>
          <form id="createCouponForm" class="row" style="justify-content:flex-start;">
            <input id="couponCode" type="text" placeholder="CODE (e.g. LAUNCH20)" required style="width:170px;" />
            <input id="couponPct" type="number" min="1" max="100" step="1" placeholder="% off" required style="width:86px;" />
            <select id="couponDuration">
              <option value="once">once</option>
              <option value="repeating">repeating (3 mo)</option>
              <option value="forever">forever</option>
            </select>
            <button class="btn btn-primary" type="submit">Create Coupon</button>
          </form>
          <div id="couponsList" class="log-list"></div>
        </section>

        <!-- ANNOUNCEMENT BANNER TAB (Owner Admin only) -->
        <section id="tab-banner" class="card hidden" style="display:grid;gap:14px;">
          <h2 style="margin:0;font-size:15px;">Live System Announcement Banner</h2>
          <p class="muted" style="margin:0;">Push a live banner message to RoomY Studio without redeploying the frontend.</p>
          <form id="bannerForm" style="display:grid;gap:10px;max-width:560px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;">
              <input id="bannerEnabled" type="checkbox" style="width:16px;height:16px;" />
              Enable live banner
            </label>
            <input id="bannerMsg" type="text" placeholder="e.g. Scheduled maintenance tonight at 11 PM UTC..." maxlength="280" />
            <textarea id="bannerDesc" rows="3" maxlength="1000" placeholder="Optional extra description or details..." style="border-radius:7px;border:1px solid var(--border);background:var(--panel2);color:var(--text);padding:8px 10px;font:inherit;font-size:12px;resize:vertical;outline:none;"></textarea>
            <select id="bannerTone" style="width:160px;">
              <option value="info">info</option>
              <option value="success">success</option>
              <option value="warning">warning</option>
            </select>
            <div class="row" style="justify-content:flex-start;">
              <button class="btn btn-primary" type="submit" title="Push this message live on the site right now">Save Banner</button>
              <input id="bannerPresetName" type="text" placeholder="Preset name (optional)" style="width:190px;" />
              <button class="btn" type="button" id="savePresetBtn" title="Save as a reusable draft without changing the live banner">Save as Preset</button>
            </div>
          </form>
          <div style="margin-top:8px;">
            <div class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px;">Saved Banner Presets</div>
            <div id="bannerPresetsList" class="log-list"></div>
          </div>
        </section>

        <!-- SUB-ADMINS TAB (Owner Admin only) -->
        <section id="tab-subadmins" class="card hidden" style="display:grid;gap:16px;">
          <div class="row">
            <div>
              <h2 style="margin:0;font-size:15px;">Sub-Admins</h2>
              <p class="muted" style="margin:4px 0 0;">Sub-admins can adjust customer credits, plans &amp; seats. Only you (Owner Admin) can add/kick sub-admins or delete accounts.</p>
            </div>
          </div>
          <form id="addSubAdminForm" class="row" style="justify-content:flex-start;">
            <input id="subAdminEmailInput" type="email" placeholder="name@gmail.com" required style="width:260px;" />
            <button class="btn btn-primary" type="submit">Make Sub-Admin</button>
          </form>
          <div id="subAdminsList" class="log-list"></div>
        </section>

        <!-- AUDIT LOGS TAB -->
        <section id="tab-logs" class="card hidden" style="display:grid;gap:12px;">
          <div class="row">
            <h2 style="margin:0;font-size:15px;">Security &amp; Admin Audit Logs</h2>
            <div class="row">
              <input id="logFilterInput" type="text" placeholder="Filter action or email..." style="width:200px;" />
              <button class="btn" type="button" id="exportLogsBtn">Export CSV</button>
            </div>
          </div>
          <div id="logsList" class="log-list"></div>
        </section>

        <!-- SYSTEM TAB -->
        <section id="tab-system" class="card hidden" style="display:grid;gap:14px;">
          <h2 style="margin:0;font-size:15px;">Environment &amp; Integration Health</h2>
          <div id="sysGrid" class="sys-grid"></div>
        </section>
      </main>
    </div>
  </div>

  <script>
    const TOKEN_KEY = "roomy_admin_console_token";
    const EMAIL_KEY = "roomy_admin_console_email";
    const PLANS = ["free", "pro", "studio", "team", "team_plus", "enterprise"];
    const STATUSES = ["active", "trialing", "past_due", "paused", "canceled", "inactive"];
    const TAB_TITLES = { overview:"Overview", customers:"Customers, Seats & Credits", teams:"Teams & Memberships", recovery:"Project Recovery", coupons:"Stripe Coupons", banner:"System Banner", subadmins:"Sub-Admins", logs:"Audit Logs", system:"System Status" };
    const el = (id) => document.getElementById(id);

    let state = { tab: "overview", role: "sub_admin", planFilter: "all", query: "", logs: [], system: {}, subAdmins: [], teams: [], loadedPresetId: null };

    function startPolling() {}
    function stopPolling() {}

    function showToast(msg) {
      el("toast").textContent = msg;
      el("toast").classList.remove("hidden");
      setTimeout(() => el("toast").classList.add("hidden"), 3800);
    }

    function switchTab(tab) {
      if (state.tab === "banner" && tab !== "banner") {
        if (el("bannerMsg")) el("bannerMsg").value = "";
        if (el("bannerDesc")) el("bannerDesc").value = "";
        if (el("bannerPresetName")) el("bannerPresetName").value = "";
        state.loadedPresetId = null;
        if (el("savePresetBtn")) el("savePresetBtn").textContent = "Save as Preset";
      }
      state.tab = tab;
      el("pageTitle").textContent = TAB_TITLES[tab] || tab;
      async function downloadCsv(path, filename) {
      try {
        const token = sessionStorage.getItem(TOKEN_KEY);
        const res = await fetch(path, { headers: token ? { Authorization: "Bearer " + token } : {} });
        if (!res.ok) throw new Error("Export failed.");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) { showToast(err.message); }
    }

    async function loadRecovery() {
      try {
        const rows = await apiFetch("/api/admin/recovery");
        el("navRecCount").textContent = rows.length || "";
        const box = el("recoveryList");
        box.innerHTML = "";
        if (!rows.length) {
          box.innerHTML = '<div class="muted">No deleted projects waiting for recovery.</div>';
          return;
        }
        for (const p of rows) {
          const div = document.createElement("div");
          div.className = "log-item";
          const left = document.createElement("div");
          left.innerHTML = '<div style="font-weight:600;color:#fff;"></div><div class="muted"></div>';
          left.children[0].textContent = p.name + " (" + (p.owner_email || p.user_id) + ")";
          left.children[1].textContent = "Purges " + new Date(p.purge_at).toLocaleString();
          const right = document.createElement("div");
          right.style.cssText = "display:flex;gap:6px;";
          const resBtn = document.createElement("button");
          resBtn.type = "button";
          resBtn.className = "btn-sm";
          resBtn.textContent = "Restore";
          resBtn.onclick = async () => {
            try {
              await apiFetch("/api/admin/recovery/" + encodeURIComponent(p.id) + "/restore", { method: "POST" });
              showToast("Restored project " + p.name + ".");
              loadRecovery();
            } catch (err) { showToast(err.message); }
          };
          right.append(resBtn);
          if (state.role === "owner") {
            const purgeBtn = document.createElement("button");
            purgeBtn.type = "button";
            purgeBtn.className = "btn-sm btn-neg";
            purgeBtn.textContent = "Purge Now";
            purgeBtn.onclick = async () => {
              if (!window.confirm("Permanently purge " + p.name + " right now?")) return;
              try {
                await apiFetch("/api/admin/recovery/" + encodeURIComponent(p.id), { method: "DELETE" });
                showToast("Purged " + p.name + ".");
                loadRecovery();
              } catch (err) { showToast(err.message); }
            };
            right.append(purgeBtn);
          }
          div.append(left, right);
          box.append(div);
        }
      } catch {}
    }

    async function loadCoupons() {
      try {
        const list = await apiFetch("/api/admin/coupons");
        const box = el("couponsList");
        box.innerHTML = "";
        if (!list.length) {
          box.innerHTML = '<div class="muted">No Stripe coupons found.</div>';
          return;
        }
        for (const c of list) {
          const div = document.createElement("div");
          div.className = "log-item";
          const left = document.createElement("div");
          left.textContent = c.id + " · " + (c.percent_off || 0) + "% off · " + c.duration + " · " + c.times_redeemed + " used";
          const del = document.createElement("button");
          del.type = "button";
          del.className = "btn-sm btn-neg";
          del.textContent = "Delete";
          del.onclick = async () => {
            if (!window.confirm("Delete Stripe coupon " + c.id + "?")) return;
            try {
              await apiFetch("/api/admin/coupons/" + encodeURIComponent(c.id), { method: "DELETE" });
              showToast("Deleted coupon " + c.id + ".");
              loadCoupons();
            } catch (err) { showToast(err.message); }
          };
          div.append(left, del);
          box.append(div);
        }
      } catch {}
    }

    async function loadBanner() {
      try {
        const b = await fetch("/api/admin/announcement").then((r) => r.json());
        el("bannerEnabled").checked = Boolean(b.enabled);
        el("bannerMsg").value = b.message || "";
        el("bannerDesc").value = b.description || "";
        el("bannerTone").value = b.tone || "info";
        await loadBannerPresets();
      } catch {}
    }

    async function loadBannerPresets() {
      const box = el("bannerPresetsList");
      if (!box) return;
      try {
        const list = await apiFetch("/api/admin/announcement/presets");
        box.innerHTML = "";
        if (!list.length) {
          box.innerHTML = '<div class="muted">No saved banner presets yet.</div>';
          return;
        }
        for (const p of list) {
          const div = document.createElement("div");
          div.className = "log-item";
          const left = document.createElement("div");
          left.innerHTML = '<div style="font-weight:600;color:#fff;"></div><div class="muted"></div>';
          left.children[0].textContent = p.name + " [" + p.tone + "]";
          left.children[1].textContent = p.message + (p.description ? " — " + p.description : "");
          const right = document.createElement("div");
          right.style.cssText = "display:flex;gap:6px;";
          const enableBtn = document.createElement("button");
          enableBtn.type = "button";
          enableBtn.className = "btn-sm";
          enableBtn.style.cssText = "background:var(--accent);color:#050505;font-weight:700;";
          enableBtn.textContent = "Enable";
          enableBtn.onclick = async () => {
            try {
              await apiFetch("/api/admin/announcement", {
                method: "POST",
                body: JSON.stringify({
                  enabled: true,
                  message: p.message || "",
                  description: p.description || "",
                  tone: p.tone || "info",
                }),
              });
              el("bannerEnabled").checked = true;
              el("bannerMsg").value = p.message || "";
              el("bannerDesc").value = p.description || "";
              el("bannerTone").value = p.tone || "info";
              showToast("Banner enabled live: " + p.name);
            } catch (err) { showToast(err.message); }
          };
          const loadBtn = document.createElement("button");
          loadBtn.type = "button";
          loadBtn.className = "btn-sm";
          loadBtn.textContent = "Load";
          loadBtn.onclick = () => {
            el("bannerPresetName").value = p.name || "";
            el("bannerMsg").value = p.message || "";
            el("bannerDesc").value = p.description || "";
            el("bannerTone").value = p.tone || "info";
            state.loadedPresetId = p.id;
            el("savePresetBtn").textContent = "Update Preset";
            showToast("Loaded preset: " + p.name);
          };
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-sm btn-neg";
          delBtn.textContent = "Delete";
          delBtn.onclick = async () => {
            try {
              await apiFetch("/api/admin/announcement/presets/" + encodeURIComponent(p.id), { method: "DELETE" });
              showToast("Deleted preset: " + p.name);
              loadBannerPresets();
            } catch (err) { showToast(err.message); }
          };
          right.append(enableBtn, loadBtn, delBtn);
          div.append(left, right);
          box.append(div);
        }
      } catch {}
    }

    el("savePresetBtn").onclick = async () => {
      const name = el("bannerPresetName").value.trim() || el("bannerMsg").value.trim().slice(0, 40);
      const message = el("bannerMsg").value.trim();
      if (!message) { showToast("Enter a banner message first."); return; }
      const editingId = state.loadedPresetId || null;
      try {
        await apiFetch("/api/admin/announcement/presets", {
          method: "POST",
          body: JSON.stringify({
            id: editingId,
            name,
            message,
            description: el("bannerDesc").value.trim(),
            tone: el("bannerTone").value,
          }),
        });
        el("bannerPresetName").value = "";
        state.loadedPresetId = null;
        el("savePresetBtn").textContent = "Save as Preset";
        showToast((editingId ? "Updated preset: " : "Saved banner preset: ") + name);
        loadBannerPresets();
      } catch (err) { showToast(err.message); }
    };

    el("exportUsersBtn").onclick = () => downloadCsv("/api/admin/export/users.csv", "roomy-customers.csv");
    el("exportLogsBtn").onclick = () => downloadCsv("/api/admin/export/logs.csv", "roomy-audit-logs.csv");
    el("createCouponForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/admin/coupons", {
          method: "POST",
          body: JSON.stringify({
            code: el("couponCode").value.trim().toUpperCase(),
            percent_off: Number(el("couponPct").value),
            duration: el("couponDuration").value,
          }),
        });
        el("couponCode").value = "";
        el("couponPct").value = "";
        showToast("Created Stripe coupon.");
        loadCoupons();
      } catch (err) { showToast(err.message); }
    };
    el("bannerForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/admin/announcement", {
          method: "POST",
          body: JSON.stringify({
            enabled: el("bannerEnabled").checked,
            message: el("bannerMsg").value.trim(),
            description: el("bannerDesc").value.trim(),
            tone: el("bannerTone").value,
          }),
        });
        showToast("Saved live announcement banner.");
      } catch (err) { showToast(err.message); }
    };

    for (const b of document.querySelectorAll(".nav-btn")) {
        b.classList.toggle("active", b.dataset.tab === tab);
      }
      for (const t of ["overview", "customers", "teams", "recovery", "coupons", "banner", "subadmins", "logs", "system"]) {
        el("tab-" + t).classList.toggle("hidden", t !== tab);
      }
    }

    function setAuthed(token, email) {
      if (token) {
        sessionStorage.setItem(TOKEN_KEY, token);
        sessionStorage.setItem(EMAIL_KEY, email || "");
        // Keep the entire admin dashboard hidden until /api/admin/overview authorizes this session.
        el("loginView").classList.add("hidden");
        el("loginError").classList.add("hidden");
        el("appView").classList.add("hidden");
        loadData(false, true);
      } else {
        stopPolling();
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(EMAIL_KEY);
        el("loginView").classList.remove("hidden");
        el("appView").classList.add("hidden");
        el("whoami").textContent = "";
      }
    }

    function denyAndLockOut(message) {
      stopPolling();
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(EMAIL_KEY);
      el("appView").classList.add("hidden");
      el("loginView").classList.remove("hidden");
      el("loginError").textContent = message || "Access denied. This account is not authorized.";
      el("loginError").classList.remove("hidden");
      el("whoami").textContent = "";
    }

    async function apiFetch(path, opts = {}) {
      const token = sessionStorage.getItem(TOKEN_KEY);
      const res = await fetch(path, {
        ...opts,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(opts.headers || {}),
        },
      });
      if (res.status === 401) {
        denyAndLockOut("Session expired. Please sign in with an authorized Google account.");
        throw new Error("Session expired.");
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        denyAndLockOut(data.detail || "Access denied. This account is not authorized.");
        throw new Error(data.detail || "Access denied.");
      }
      if (!res.ok) throw new Error(data.detail || "Request failed.");
      return data;
    }

    function buildPlanPills() {
      const box = el("planFilterPills");
      box.innerHTML = "";
      for (const p of ["all", ...PLANS]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "filter-pill" + (state.planFilter === p ? " active" : "");
        b.textContent = p.replace("_", " ");
        b.onclick = () => {
          state.planFilter = p;
          buildPlanPills();
          loadUsers();
        };
        box.append(b);
      }
    }

    async function loadData(silent = false, initialAuthCheck = false) {
      if (!silent) el("appError").classList.add("hidden");
      try {
        const overview = await apiFetch("/api/admin/overview");
        if (initialAuthCheck || el("appView").classList.contains("hidden")) {
          el("loginView").classList.add("hidden");
          el("appView").classList.remove("hidden");
          buildPlanPills();
          startPolling();
        }
        el("kpiUsers").textContent = overview.metrics.total_users;
        el("navCustCount").textContent = overview.metrics.total_users;
        el("kpiPaid").textContent = overview.metrics.active_paid;
        el("kpiTeams").textContent = (overview.teams || []).length;
        const totalTeamMembers = (overview.teams || []).reduce((acc, t) => acc + ((t.members || []).length), 0);
        el("kpiTeamMembers").textContent = totalTeamMembers + " total members";
        el("kpiCredits").textContent = overview.metrics.total_ai_credits_used;
        el("kpiBonus").textContent = overview.metrics.total_bonus_credits + " bonus credits granted";
        state.logs = overview.audit_logs || [];
        state.system = overview.system || {};
        state.role = (overview.current_admin && overview.current_admin.role) || "sub_admin";
        state.subAdmins = overview.sub_admins || [];
        state.teams = overview.teams || [];
        el("navSubAdmins").classList.toggle("hidden", state.role !== "owner");
        el("navCoupons").classList.toggle("hidden", state.role !== "owner");
        el("navBanner").classList.toggle("hidden", state.role !== "owner");
        el("navSubCount").textContent = state.subAdmins.length || "";
        el("navTeamCount").textContent = state.teams.length || "";
        el("whoami").textContent = ((overview.current_admin && overview.current_admin.email) || "") + (state.role === "owner" ? " (Owner)" : " (Sub-Admin)");
        renderTeams(state.teams);
        renderSubAdmins(state.subAdmins);
        loadRecovery();
        if (state.role === "owner") {
          loadCoupons();
          if (!silent) loadBanner();
        }
        renderPlanBars(overview.plan_breakdown || {}, overview.metrics.total_users || 0);
        renderLogs(el("recentLogs"), state.logs.slice(0, 6));
        renderLogs(el("logsList"), filterLogs(el("logFilterInput").value));
        renderSystem(state.system);
        await loadUsers();
      } catch (err) {
        if (!silent) {
          el("appError").textContent = err.message;
          el("appError").classList.remove("hidden");
        }
      }
    }

    async function loadUsers() {
      const params = new URLSearchParams();
      if (state.query) params.set("q", state.query);
      if (state.planFilter && state.planFilter !== "all") params.set("plan", state.planFilter);
      const users = await apiFetch("/api/admin/users?" + params.toString());
      renderUsers(users);
    }

    function renderPlanBars(breakdown, total) {
      const box = el("planBars");
      box.innerHTML = "";
      const denom = Math.max(1, total);
      const entries = PLANS.map((p) => [p, breakdown[p] || 0]);
      for (const [plan, count] of entries) {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;gap:10px;font-size:12px;";
        const lbl = document.createElement("span");
        lbl.style.cssText = "width:78px;text-transform:capitalize;color:rgba(255,255,255,.78);";
        lbl.textContent = plan.replace("_", " ");
        const track = document.createElement("div");
        track.className = "bar-track";
        const fill = document.createElement("div");
        fill.className = "bar-fill";
        fill.style.width = Math.round((count / denom) * 100) + "%";
        track.append(fill);
        const val = document.createElement("span");
        val.className = "muted";
        val.style.width = "32px";
        val.style.textAlign = "right";
        val.textContent = count;
        row.append(lbl, track, val);
        box.append(row);
      }
    }

    function renderUsers(users) {
      const body = el("usersBody");
      body.innerHTML = "";
      if (!users.length) {
        body.innerHTML = '<tr><td colspan="5" class="muted" style="text-align:center;padding:28px;">No matching customer accounts found.</td></tr>';
        return;
      }
      for (const u of users) {
        const tr = document.createElement("tr");

        const tdUser = document.createElement("td");
        const wrap = document.createElement("div");
        wrap.style.cssText = "display:flex;align-items:center;gap:10px;";
        const av = document.createElement("div");
        av.className = "avatar";
        av.textContent = (u.full_name || u.email || "?").slice(0, 2).toUpperCase();
        const txt = document.createElement("div");
        const name = document.createElement("div");
        name.style.fontWeight = "600";
        name.textContent = u.full_name || "Member";
        const mail = document.createElement("div");
        mail.className = "muted";
        mail.textContent = u.email;
        txt.append(name, mail);
        if (u.teams && u.teams.length) {
          const tags = document.createElement("div");
          tags.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;";
          for (const tm of (u.teams || [])) {
            const tb = document.createElement("span");
            tb.className = "plan-badge paid";
            tb.textContent = tm.name + " (" + tm.role + ")";
            tags.append(tb);
          }
          txt.append(tags);
        }
        wrap.append(av, txt);
        tdUser.append(wrap);

        const tdPlan = document.createElement("td");
        const pill = document.createElement("span");
        pill.className = "plan-badge" + (u.plan !== "free" ? " paid" : "");
        pill.textContent = u.plan.replace("_", " ");
        const st = document.createElement("div");
        st.className = "muted";
        st.style.marginTop = "4px";
        const metaParts = [u.subscription_status || "inactive"];
        const liveSeats = u.custom_seats != null ? u.custom_seats : u.stripe_seats_live;
        if (liveSeats) metaParts.push(liveSeats + " seats");
        const livePrice = u.custom_price_gbp != null ? u.custom_price_gbp : u.stripe_amount_gbp;
        if (livePrice != null) metaParts.push("£" + Number(livePrice).toLocaleString("en-GB") + "/mo");
        st.textContent = metaParts.join(" · ");
        tdPlan.append(pill, st);

        const tdCred = document.createElement("td");
        const usedEl = document.createElement("div");
        usedEl.textContent = u.ai_credits_used + " used";
        const bonusEl = document.createElement("div");
        bonusEl.style.cssText = "font-size:11px;color:var(--accent);font-weight:600;margin-top:2px;";
        bonusEl.textContent = u.bonus_ai_credits + " bonus";
        tdCred.append(usedEl, bonusEl);

        const tdAdj = document.createElement("td");
        const adjWrap = document.createElement("div");
        adjWrap.style.cssText = "display:flex;align-items:center;gap:4px;flex-wrap:wrap;";
        const customInput = document.createElement("input");
        customInput.type = "number";
        customInput.placeholder = "+/-";
        customInput.style.cssText = "width:68px;height:26px;font-size:11px;padding:0 6px;";
        for (const amt of [-50, -10, 10, 50, 100]) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "btn-sm" + (amt < 0 ? " btn-neg" : "");
          b.textContent = (amt > 0 ? "+" : "") + amt;
          b.onclick = () => {
            const current = Math.round(Number(customInput.value || 0)) || 0;
            const next = current + amt;
            customInput.value = String(next);
          };
          adjWrap.append(b);
        }
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "btn-sm btn-neg";
        resetBtn.textContent = "Reset 0";
        resetBtn.onclick = async () => {
          try {
            const r = await apiFetch("/api/admin/users/" + encodeURIComponent(u.id) + "/credits/reset", {
              method: "POST",
              body: JSON.stringify({ email: u.email }),
            });
            bonusEl.textContent = r.bonus_ai_credits + " bonus";
            customInput.value = "";
            showToast("Reset " + u.email + " bonus credits to 0.");
          } catch (err) { showToast(err.message); }
        };
        const applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "btn-sm";
        applyBtn.textContent = "Apply";
        applyBtn.onclick = async () => {
          const delta = Math.round(Number(customInput.value));
          if (!Number.isFinite(delta) || delta === 0) return;
          try {
            const r = await apiFetch("/api/admin/users/" + encodeURIComponent(u.id) + "/credits", {
              method: "POST",
              body: JSON.stringify({ delta, email: u.email }),
            });
            bonusEl.textContent = r.bonus_ai_credits + " bonus";
            customInput.value = "";
            showToast("Updated " + u.email + " bonus credits to " + r.bonus_ai_credits + ".");
            loadData(true);
          } catch (err) { showToast(err.message); }
        };
        adjWrap.append(customInput, applyBtn, resetBtn);
        tdAdj.append(adjWrap);

        const tdSeats = document.createElement("td");
        const sWrap = document.createElement("div");
        sWrap.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";
        const seatsInput = document.createElement("input");
        seatsInput.type = "number";
        seatsInput.min = "1";
        seatsInput.max = "500";
        seatsInput.placeholder = "Seats";
        if (u.custom_seats) seatsInput.value = String(u.custom_seats);
        seatsInput.style.width = "64px";
        seatsInput.style.height = "28px";

        const priceInput = document.createElement("input");
        priceInput.type = "number";
        priceInput.min = "0";
        priceInput.step = "0.01";
        priceInput.placeholder = "£/mo";
        if (u.custom_price_gbp != null) priceInput.value = String(u.custom_price_gbp);
        priceInput.style.width = "70px";
        priceInput.style.height = "28px";

        const uploadsInput = document.createElement("input");
        uploadsInput.type = "number";
        uploadsInput.min = "0";
        uploadsInput.max = "100000";
        uploadsInput.placeholder = "Upl";
        uploadsInput.title = "Custom uploads/month limit";
        if (u.custom_uploads_limit != null) uploadsInput.value = String(u.custom_uploads_limit);
        uploadsInput.style.width = "58px";
        uploadsInput.style.height = "28px";

        const statusSel = document.createElement("select");
        statusSel.style.height = "28px";
        for (const sVal of STATUSES) {
          const opt = document.createElement("option");
          opt.value = sVal;
          opt.textContent = sVal;
          if (sVal === (u.subscription_status || "inactive")) opt.selected = true;
          statusSel.append(opt);
        }

        const sel = document.createElement("select");
        sel.style.height = "28px";
        for (const p of PLANS) {
          const opt = document.createElement("option");
          opt.value = p;
          opt.textContent = p.replace("_", " ");
          if (p === u.plan) opt.selected = true;
          sel.append(opt);
        }
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn-sm";
        saveBtn.style.height = "28px";
        saveBtn.textContent = "Save";
        saveBtn.onclick = async () => {
          try {
            const rawSeats = seatsInput.value.trim();
            const parsedSeats = rawSeats ? Math.max(1, Math.min(500, Math.round(Number(rawSeats)))) : null;
            const rawPrice = priceInput.value.trim();
            const parsedPrice = rawPrice !== "" ? Math.max(0, Number(rawPrice)) : null;
            const rawUpl = uploadsInput.value.trim();
            const parsedUpl = rawUpl !== "" ? Math.max(0, Math.round(Number(rawUpl))) : null;
            const r = await apiFetch("/api/admin/users/" + encodeURIComponent(u.id) + "/plan", {
              method: "POST",
              body: JSON.stringify({
                plan: sel.value,
                subscription_status: statusSel.value,
                stripe_seats: parsedSeats,
                custom_price_gbp: parsedPrice,
                custom_uploads_limit: parsedUpl,
                email: u.email,
              }),
            });
            pill.textContent = r.plan.replace("_", " ");
            pill.className = "plan-badge" + (r.plan !== "free" ? " paid" : "");
            const nextParts = [r.subscription_status];
            if (r.stripe_seats) nextParts.push(r.stripe_seats + " seats");
            if (r.custom_price_gbp != null) nextParts.push("£" + Number(r.custom_price_gbp).toLocaleString("en-GB") + "/mo");
            st.textContent = nextParts.join(" · ");
            showToast(r.message || "Plan updated.");
            loadData(true);
          } catch (err) { showToast(err.message); }
        };
        if (state.role === "owner") {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-sm btn-neg";
          delBtn.style.height = "28px";
          delBtn.textContent = "Delete";
          delBtn.onclick = async () => {
            if (!window.confirm("Permanently delete account " + u.email + " and their projects?")) return;
            try {
              const r = await apiFetch("/api/admin/users/" + encodeURIComponent(u.id), {
                method: "DELETE",
              });
              showToast(r.message || "Deleted " + u.email + ".");
              loadData();
            } catch (err) { showToast(err.message); }
          };
          sWrap.append(seatsInput, priceInput, uploadsInput, statusSel, sel, saveBtn, delBtn);
        } else {
          sWrap.append(seatsInput, priceInput, uploadsInput, statusSel, sel, saveBtn);
        }
        tdSeats.append(sWrap);

        tr.append(tdUser, tdPlan, tdCred, tdAdj, tdSeats);
        body.append(tr);
      }
    }

    function renderTeams(teams) {
      const box = el("teamsList");
      if (!box) return;
      box.innerHTML = "";
      if (!teams.length) {
        box.innerHTML = '<div class="muted">No Supabase teams loaded yet. Ensure SUPABASE_SERVICE_ROLE_KEY is deployed on Railway.</div>';
        return;
      }
      const roleRank = { owner: 0, admin: 1, editor: 2, designer: 3, member: 4, viewer: 5 };
      for (const t of teams) {
        const card = document.createElement("div");
        card.className = "card";
        card.style.cssText = "padding:16px;background:var(--panel2);display:grid;gap:12px;";
        const top = document.createElement("div");
        top.className = "row";
        const title = document.createElement("div");
        title.style.cssText = "font-weight:700;font-size:14px;";
        title.textContent = t.name;
        const badge = document.createElement("span");
        badge.className = "plan-badge paid";
        badge.textContent = t.plan.replace("_", " ") + " · " + (t.members || []).length + " / " + t.seat_limit + " seats";
        top.append(title, badge);
        card.append(top);

        const sorted = [...(t.members || [])].sort((a, b) => (roleRank[a.role] ?? 9) - (roleRank[b.role] ?? 9));
        const owners = sorted.filter((m) => m.role === "owner");
        const under = sorted.filter((m) => m.role !== "owner");

        const ownerSection = document.createElement("div");
        ownerSection.style.cssText = "display:grid;gap:6px;";
        const ownerLbl = document.createElement("div");
        ownerLbl.className = "muted";
        ownerLbl.style.cssText = "font-size:10px;text-transform:uppercase;letter-spacing:.08em;";
        ownerLbl.textContent = "Team Owner";
        ownerSection.append(ownerLbl);
        for (const o of owners) {
          const row = document.createElement("div");
          row.className = "log-item";
          row.style.cssText = "background:var(--accent-soft);border-color:rgba(126,232,90,.35);";
          const left = document.createElement("span");
          left.style.fontWeight = "600";
          left.textContent = (o.full_name ? o.full_name + " · " : "") + o.email;
          const right = document.createElement("span");
          right.className = "plan-badge paid";
          right.textContent = "owner · " + o.status;
          row.append(left, right);
          ownerSection.append(row);
        }
        card.append(ownerSection);

        const membersSection = document.createElement("div");
        membersSection.style.cssText = "display:grid;gap:6px;padding-left:18px;border-left:2px solid rgba(126,232,90,.28);margin-left:8px;";
        const memLbl = document.createElement("div");
        memLbl.className = "muted";
        memLbl.style.cssText = "font-size:10px;text-transform:uppercase;letter-spacing:.08em;";
        memLbl.textContent = "Members under owner (" + under.length + ")";
        membersSection.append(memLbl);
        if (!under.length) {
          const empty = document.createElement("div");
          empty.className = "muted";
          empty.textContent = "No additional team members yet.";
          membersSection.append(empty);
        } else {
          for (const m of under) {
            const row = document.createElement("div");
            row.className = "log-item";
            row.style.background = "var(--panel)";
            const left = document.createElement("span");
            left.textContent = (m.full_name ? m.full_name + " · " : "") + m.email;
            const right = document.createElement("span");
            right.className = "plan-badge";
            right.textContent = m.role + " · " + m.status;
            row.append(left, right);
            membersSection.append(row);
          }
        }
        card.append(membersSection);
        box.append(card);
      }
    }

    function renderSubAdmins(list) {
      const box = el("subAdminsList");
      if (!box) return;
      box.innerHTML = "";
      if (!list.length) {
        box.innerHTML = '<div class="muted">No sub-admins added yet. Add a @gmail.com address above to delegate account adjustments.</div>';
        return;
      }
      for (const s of list) {
        const div = document.createElement("div");
        div.className = "log-item";
        const left = document.createElement("div");
        left.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;";
        const mail = document.createElement("span");
        mail.style.cssText = "font-weight:600;color:#fff;";
        mail.textContent = s.email;
        const meta = document.createElement("span");
        meta.className = "muted";
        meta.textContent = "added by " + s.added_by + " · " + new Date(s.created_at).toLocaleDateString();
        left.append(mail, meta);
        const kickBtn = document.createElement("button");
        kickBtn.type = "button";
        kickBtn.className = "btn-sm btn-neg";
        kickBtn.textContent = "Kick";
        kickBtn.onclick = async () => {
          if (!window.confirm("Revoke sub-admin access for " + s.email + "?")) return;
          try {
            await apiFetch("/api/admin/sub-admins/" + encodeURIComponent(s.email), { method: "DELETE" });
            showToast("Kicked sub-admin " + s.email + ".");
            loadData(true);
          } catch (err) { showToast(err.message); }
        };
        div.append(left, kickBtn);
        box.append(div);
      }
    }

    el("addSubAdminForm").onsubmit = async (e) => {
      e.preventDefault();
      const email = el("subAdminEmailInput").value.trim().toLowerCase();
      if (!email) return;
      try {
        await apiFetch("/api/admin/sub-admins", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        el("subAdminEmailInput").value = "";
        showToast("Added sub-admin " + email + ".");
        loadData(true);
      } catch (err) { showToast(err.message); }
    };

    function filterLogs(term) {
      const q = (term || "").trim().toLowerCase();
      if (!q) return state.logs;
      return state.logs.filter((l) =>
        (l.action || "").toLowerCase().includes(q) ||
        (l.actor || "").toLowerCase().includes(q) ||
        (l.target || "").toLowerCase().includes(q) ||
        JSON.stringify(l.metadata || {}).toLowerCase().includes(q)
      );
    }

    function renderLogs(box, logs) {
      box.innerHTML = "";
      if (!logs.length) {
        box.innerHTML = '<div class="muted">No matching audit events.</div>';
        return;
      }
      for (const l of logs) {
        const div = document.createElement("div");
        div.className = "log-item";
        const left = document.createElement("div");
        left.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;";
        const actor = document.createElement("span");
        actor.style.cssText = "font-weight:600;color:#fff;";
        actor.textContent = l.actor || "system";
        const code = document.createElement("span");
        code.className = "code";
        code.textContent = l.action;
        left.append(actor, code);
        if (l.target && l.target !== l.actor) {
          const tgt = document.createElement("span");
          tgt.style.cssText = "color:rgba(255,255,255,.78);";
          tgt.textContent = "→ " + l.target;
          left.append(tgt);
        }
        const meta = document.createElement("span");
        meta.className = "muted";
        meta.textContent = JSON.stringify(l.metadata || {});
        left.append(meta);
        const right = document.createElement("span");
        right.className = "muted";
        right.textContent = new Date(l.created_at).toLocaleString();
        div.append(left, right);
        box.append(div);
      }
    }

    function renderSystem(sys) {
      const items = [
        ["Allowlisted Admins", sys.admin_count > 0, (sys.admin_count || 0) + " configured"],
        ["Supabase Auth", Boolean(sys.supabase_configured), sys.supabase_configured ? "Connected" : "Missing env"],
        ["Supabase Live Sync", Boolean(sys.supabase_synced), sys.supabase_synced ? "Profiles, teams & subs synced" : "Set SUPABASE_SERVICE_ROLE_KEY"],
        ["Stripe Live Sync", Boolean(sys.stripe_synced), sys.stripe_synced ? "Customers & subs synced" : (sys.stripe_enabled ? "Key set, 0 customers yet" : "Set STRIPE_SECRET_KEY")],
        ["Supabase Service Role", Boolean(sys.service_role_configured), sys.service_role_configured ? "Configured" : "Not set (needed for Auth deletion)"],
      ];
      const box = el("sysGrid");
      box.innerHTML = "";
      for (const [title, ok, note] of items) {
        const card = document.createElement("div");
        card.className = "card";
        card.style.padding = "16px";
        const top = document.createElement("div");
        top.style.cssText = "display:flex;align-items:center;font-weight:600;font-size:13px;";
        const dot = document.createElement("span");
        dot.className = "status-dot " + (ok ? "ok" : "off");
        top.append(dot, document.createTextNode(title));
        const sub = document.createElement("div");
        sub.className = "muted";
        sub.style.marginTop = "6px";
        sub.textContent = note;
        card.append(top, sub);
        box.append(card);
      }
    }

    async function downloadCsv(path, filename) {
      try {
        const token = sessionStorage.getItem(TOKEN_KEY);
        const res = await fetch(path, { headers: token ? { Authorization: "Bearer " + token } : {} });
        if (!res.ok) throw new Error("Export failed.");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) { showToast(err.message); }
    }

    async function loadRecovery() {
      try {
        const rows = await apiFetch("/api/admin/recovery");
        el("navRecCount").textContent = rows.length || "";
        const box = el("recoveryList");
        box.innerHTML = "";
        if (!rows.length) {
          box.innerHTML = '<div class="muted">No deleted projects waiting for recovery.</div>';
          return;
        }
        for (const p of rows) {
          const div = document.createElement("div");
          div.className = "log-item";
          const left = document.createElement("div");
          left.innerHTML = '<div style="font-weight:600;color:#fff;"></div><div class="muted"></div>';
          left.children[0].textContent = p.name + " (" + (p.owner_email || p.user_id) + ")";
          left.children[1].textContent = "Purges " + new Date(p.purge_at).toLocaleString();
          const right = document.createElement("div");
          right.style.cssText = "display:flex;gap:6px;";
          const resBtn = document.createElement("button");
          resBtn.type = "button";
          resBtn.className = "btn-sm";
          resBtn.textContent = "Restore";
          resBtn.onclick = async () => {
            try {
              await apiFetch("/api/admin/recovery/" + encodeURIComponent(p.id) + "/restore", { method: "POST" });
              showToast("Restored project " + p.name + ".");
              loadRecovery();
            } catch (err) { showToast(err.message); }
          };
          right.append(resBtn);
          if (state.role === "owner") {
            const purgeBtn = document.createElement("button");
            purgeBtn.type = "button";
            purgeBtn.className = "btn-sm btn-neg";
            purgeBtn.textContent = "Purge Now";
            purgeBtn.onclick = async () => {
              if (!window.confirm("Permanently purge " + p.name + " right now?")) return;
              try {
                await apiFetch("/api/admin/recovery/" + encodeURIComponent(p.id), { method: "DELETE" });
                showToast("Purged " + p.name + ".");
                loadRecovery();
              } catch (err) { showToast(err.message); }
            };
            right.append(purgeBtn);
          }
          div.append(left, right);
          box.append(div);
        }
      } catch {}
    }

    async function loadCoupons() {
      try {
        const list = await apiFetch("/api/admin/coupons");
        const box = el("couponsList");
        box.innerHTML = "";
        if (!list.length) {
          box.innerHTML = '<div class="muted">No Stripe coupons found.</div>';
          return;
        }
        for (const c of list) {
          const div = document.createElement("div");
          div.className = "log-item";
          const left = document.createElement("div");
          left.textContent = c.id + " · " + (c.percent_off || 0) + "% off · " + c.duration + " · " + c.times_redeemed + " used";
          const del = document.createElement("button");
          del.type = "button";
          del.className = "btn-sm btn-neg";
          del.textContent = "Delete";
          del.onclick = async () => {
            if (!window.confirm("Delete Stripe coupon " + c.id + "?")) return;
            try {
              await apiFetch("/api/admin/coupons/" + encodeURIComponent(c.id), { method: "DELETE" });
              showToast("Deleted coupon " + c.id + ".");
              loadCoupons();
            } catch (err) { showToast(err.message); }
          };
          div.append(left, del);
          box.append(div);
        }
      } catch {}
    }

    async function loadBanner() {
      try {
        const b = await fetch("/api/admin/announcement").then((r) => r.json());
        el("bannerEnabled").checked = Boolean(b.enabled);
        el("bannerMsg").value = b.message || "";
        el("bannerDesc").value = b.description || "";
        el("bannerTone").value = b.tone || "info";
        await loadBannerPresets();
      } catch {}
    }

    async function loadBannerPresets() {
      const box = el("bannerPresetsList");
      if (!box) return;
      try {
        const list = await apiFetch("/api/admin/announcement/presets");
        box.innerHTML = "";
        if (!list.length) {
          box.innerHTML = '<div class="muted">No saved banner presets yet.</div>';
          return;
        }
        for (const p of list) {
          const div = document.createElement("div");
          div.className = "log-item";
          const left = document.createElement("div");
          left.innerHTML = '<div style="font-weight:600;color:#fff;"></div><div class="muted"></div>';
          left.children[0].textContent = p.name + " [" + p.tone + "]";
          left.children[1].textContent = p.message + (p.description ? " — " + p.description : "");
          const right = document.createElement("div");
          right.style.cssText = "display:flex;gap:6px;";
          const enableBtn = document.createElement("button");
          enableBtn.type = "button";
          enableBtn.className = "btn-sm";
          enableBtn.style.cssText = "background:var(--accent);color:#050505;font-weight:700;";
          enableBtn.textContent = "Enable";
          enableBtn.onclick = async () => {
            try {
              await apiFetch("/api/admin/announcement", {
                method: "POST",
                body: JSON.stringify({
                  enabled: true,
                  message: p.message || "",
                  description: p.description || "",
                  tone: p.tone || "info",
                }),
              });
              el("bannerEnabled").checked = true;
              el("bannerMsg").value = p.message || "";
              el("bannerDesc").value = p.description || "";
              el("bannerTone").value = p.tone || "info";
              showToast("Banner enabled live: " + p.name);
            } catch (err) { showToast(err.message); }
          };
          const loadBtn = document.createElement("button");
          loadBtn.type = "button";
          loadBtn.className = "btn-sm";
          loadBtn.textContent = "Load";
          loadBtn.onclick = () => {
            el("bannerPresetName").value = p.name || "";
            el("bannerMsg").value = p.message || "";
            el("bannerDesc").value = p.description || "";
            el("bannerTone").value = p.tone || "info";
            state.loadedPresetId = p.id;
            el("savePresetBtn").textContent = "Update Preset";
            showToast("Loaded preset: " + p.name);
          };
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-sm btn-neg";
          delBtn.textContent = "Delete";
          delBtn.onclick = async () => {
            try {
              await apiFetch("/api/admin/announcement/presets/" + encodeURIComponent(p.id), { method: "DELETE" });
              showToast("Deleted preset: " + p.name);
              loadBannerPresets();
            } catch (err) { showToast(err.message); }
          };
          right.append(enableBtn, loadBtn, delBtn);
          div.append(left, right);
          box.append(div);
        }
      } catch {}
    }

    el("savePresetBtn").onclick = async () => {
      const name = el("bannerPresetName").value.trim() || el("bannerMsg").value.trim().slice(0, 40);
      const message = el("bannerMsg").value.trim();
      if (!message) { showToast("Enter a banner message first."); return; }
      const editingId = state.loadedPresetId || null;
      try {
        await apiFetch("/api/admin/announcement/presets", {
          method: "POST",
          body: JSON.stringify({
            id: editingId,
            name,
            message,
            description: el("bannerDesc").value.trim(),
            tone: el("bannerTone").value,
          }),
        });
        el("bannerPresetName").value = "";
        state.loadedPresetId = null;
        el("savePresetBtn").textContent = "Save as Preset";
        showToast((editingId ? "Updated preset: " : "Saved banner preset: ") + name);
        loadBannerPresets();
      } catch (err) { showToast(err.message); }
    };

    el("exportUsersBtn").onclick = () => downloadCsv("/api/admin/export/users.csv", "roomy-customers.csv");
    el("exportLogsBtn").onclick = () => downloadCsv("/api/admin/export/logs.csv", "roomy-audit-logs.csv");
    el("createCouponForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/admin/coupons", {
          method: "POST",
          body: JSON.stringify({
            code: el("couponCode").value.trim().toUpperCase(),
            percent_off: Number(el("couponPct").value),
            duration: el("couponDuration").value,
          }),
        });
        el("couponCode").value = "";
        el("couponPct").value = "";
        showToast("Created Stripe coupon.");
        loadCoupons();
      } catch (err) { showToast(err.message); }
    };
    el("bannerForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/admin/announcement", {
          method: "POST",
          body: JSON.stringify({
            enabled: el("bannerEnabled").checked,
            message: el("bannerMsg").value.trim(),
            description: el("bannerDesc").value.trim(),
            tone: el("bannerTone").value,
          }),
        });
        showToast("Saved live announcement banner.");
      } catch (err) { showToast(err.message); }
    };

    for (const b of document.querySelectorAll(".nav-btn")) {
      b.onclick = () => switchTab(b.dataset.tab);
    }
    el("searchForm").onsubmit = (e) => {
      e.preventDefault();
      state.query = el("searchInput").value.trim();
      loadUsers();
    };
    el("logFilterInput").oninput = () => renderLogs(el("logsList"), filterLogs(el("logFilterInput").value));
    el("refreshBtn").onclick = () => loadData();
    el("logoutBtn").onclick = () => setAuthed(null, null);

    el("googleBtn").onclick = async () => {
      el("loginError").classList.add("hidden");
      try {
        const res = await fetch("/api/admin/auth-config");
        const cfg = await res.json().catch(() => ({}));
        if (!cfg.supabase_url) throw new Error("Google sign-in is not configured on this backend.");
        const redirectTo = window.location.origin + "/admin";
        window.location.href = cfg.supabase_url + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(redirectTo);
      } catch (err) {
        el("loginError").textContent = err.message;
        el("loginError").classList.remove("hidden");
      }
    };

    if (window.location.hash && window.location.hash.includes("access_token=")) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const hashToken = params.get("access_token");
      history.replaceState(null, "", window.location.pathname);
      if (hashToken) {
        let email = "";
        try {
          const payload = JSON.parse(atob(hashToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
          email = payload.email || "";
        } catch {}
        setAuthed(hashToken, email);
      }
    } else {
      const existing = sessionStorage.getItem(TOKEN_KEY);
      if (existing) setAuthed(existing, sessionStorage.getItem(EMAIL_KEY));
    }
  </script>
</body>
</html>
"""


@console_router.get("/admin", response_class=HTMLResponse, include_in_schema=False)
def standalone_admin_console() -> HTMLResponse:
    """Serve the standalone RoomY Admin Console directly from the backend host."""
    return HTMLResponse(content=_ADMIN_CONSOLE_HTML)


def require_admin(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Verify the authenticated user is the Owner Admin or an active Sub-Admin."""
    allowlist = settings.admin_email_list
    email = str(current_user.get("email") or "").strip().lower()
    if not allowlist:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin Dashboard is disabled. Set ADMIN_EMAILS in your backend environment variables.",
        )
    role = _get_admin_role(email)
    if not role:
        log_security_event(
            user_id=current_user.get("id"),
            action="admin_access_denied",
            metadata={"email": email},
        )
        _log_admin_event(action="admin_access_denied", actor_email=email, metadata={"reason": "unauthorized_gmail_or_email"})
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access the Admin Dashboard.",
        )
    enriched = dict(current_user)
    enriched["_admin_role"] = role
    return enriched


def require_owner_admin(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    """Restrict sensitive actions (sub-admin management & account deletion) to the Owner Admin only."""
    if admin.get("_admin_role") != "owner":
        log_security_event(
            user_id=admin.get("id"),
            action="admin_owner_required_denied",
            metadata={"email": admin.get("email")},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the Owner Admin can perform this action.",
        )
    return admin


@router.get("/announcement")
def get_announcement() -> dict[str, Any]:
    """Return the active system announcement banner (public read for Studio)."""
    import json

    _ensure_subadmins_table()
    with get_connection() as conn:
        row = conn.execute("SELECT value_json, updated_at FROM admin_settings WHERE key = 'announcement'").fetchone()
    if not row:
        return {"enabled": False, "message": "", "description": "", "tone": "info", "updated_at": None}
    data = json.loads(row["value_json"] or "{}")
    return {
        "enabled": bool(data.get("enabled")),
        "message": str(data.get("message") or ""),
        "description": str(data.get("description") or ""),
        "tone": str(data.get("tone") or "info"),
        "updated_at": row["updated_at"],
    }


@router.post("/announcement")
def set_announcement(
    payload: AnnouncementRequest,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Update the live system announcement banner (Owner Admin only)."""
    import json

    _ensure_subadmins_table()
    now_iso = utc_now_iso()
    value = {
        "enabled": payload.enabled,
        "message": payload.message.strip(),
        "description": payload.description.strip(),
        "tone": payload.tone,
    }
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO admin_settings (key, value_json, updated_by, updated_at)
            VALUES ('announcement', ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at
            """,
            (json.dumps(value), str(owner.get("email") or ""), now_iso),
        )
        conn.commit()
    _log_admin_event(
        action="admin_announcement_updated",
        actor_email=owner.get("email"),
        actor_role="owner",
        metadata=value,
    )
    return {**value, "updated_at": now_iso}


class BannerPresetRequest(BaseModel):
    """Saved reusable banner preset payload."""

    id: str | None = Field(default=None, max_length=40)
    name: str = Field(min_length=1, max_length=80)
    message: str = Field(min_length=1, max_length=280)
    description: str = Field(default="", max_length=1000)
    tone: str = Field(default="info", pattern="^(info|success|warning)$")


@router.get("/announcement/presets")
def list_banner_presets(_: dict[str, Any] = Depends(require_owner_admin)) -> list[dict[str, Any]]:
    """Return saved reusable announcement banner presets (Owner Admin only)."""
    import json

    _ensure_subadmins_table()
    with get_connection() as conn:
        row = conn.execute("SELECT value_json FROM admin_settings WHERE key = 'announcement_presets'").fetchone()
    if not row:
        return []
    return json.loads(row["value_json"] or "[]")


@router.post("/announcement/presets")
def save_banner_preset(
    payload: BannerPresetRequest,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> list[dict[str, Any]]:
    """Save a reusable announcement banner preset (Owner Admin only)."""
    import json
    import uuid

    _ensure_subadmins_table()
    presets = list_banner_presets(_=owner)
    updated = False
    if payload.id:
        for p in presets:
            if str(p.get("id")) == payload.id:
                p["name"] = payload.name.strip()
                p["message"] = payload.message.strip()
                p["description"] = payload.description.strip()
                p["tone"] = payload.tone
                p["updated_at"] = utc_now_iso()
                updated = True
                break
    if not updated:
        preset = {
            "id": uuid.uuid4().hex[:10],
            "name": payload.name.strip(),
            "message": payload.message.strip(),
            "description": payload.description.strip(),
            "tone": payload.tone,
            "created_at": utc_now_iso(),
        }
        presets.insert(0, preset)
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO admin_settings (key, value_json, updated_by, updated_at)
            VALUES ('announcement_presets', ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at
            """,
            (json.dumps(presets[:50]), str(owner.get("email") or ""), utc_now_iso()),
        )
        conn.commit()
    return presets[:50]


@router.delete("/announcement/presets/{preset_id}")
def delete_banner_preset(
    preset_id: str,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> list[dict[str, Any]]:
    """Delete a saved banner preset (Owner Admin only)."""
    import json

    _ensure_subadmins_table()
    presets = [p for p in list_banner_presets(_=owner) if str(p.get("id")) != preset_id]
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO admin_settings (key, value_json, updated_by, updated_at)
            VALUES ('announcement_presets', ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at
            """,
            (json.dumps(presets), str(owner.get("email") or ""), utc_now_iso()),
        )
        conn.commit()
    return presets


@router.get("/recovery")
def admin_list_deleted_projects(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
    """List soft-deleted projects inside their 7-day recovery window (auto-purging expired rows)."""
    ensure_deleted_projects_table()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, user_id, owner_email, name, description, deleted_at, purge_at
            FROM deleted_projects
            ORDER BY deleted_at DESC
            LIMIT 200
            """
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/recovery/{project_id}/restore")
def admin_restore_project(
    project_id: str,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Restore a soft-deleted project back into the user's active projects table."""
    ensure_deleted_projects_table()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM deleted_projects WHERE id = ?", (project_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Deleted project not found or already purged.")
        conn.execute(
            """
            INSERT OR REPLACE INTO projects (
                id, user_id, name, description, scene_json, thumbnail_url, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                row["id"],
                row["user_id"],
                row["name"],
                row["description"],
                row["scene_json"],
                row["thumbnail_url"],
                row["created_at"],
                utc_now_iso(),
            ),
        )
        conn.execute("DELETE FROM deleted_projects WHERE id = ?", (project_id,))
        conn.commit()
    _log_admin_event(
        action="project_restored",
        actor_email=admin.get("email"),
        actor_role=admin.get("_admin_role"),
        target_email=row["owner_email"],
        metadata={"project_id": project_id, "project_name": row["name"]},
    )
    return {"restored": True, "id": project_id, "name": row["name"]}


@router.delete("/recovery/{project_id}")
def admin_purge_project(
    project_id: str,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Permanently purge a soft-deleted project immediately (Owner Admin only)."""
    ensure_deleted_projects_table()
    with get_connection() as conn:
        row = conn.execute("SELECT id, name, owner_email FROM deleted_projects WHERE id = ?", (project_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Deleted project not found.")
        conn.execute("DELETE FROM deleted_projects WHERE id = ?", (project_id,))
        conn.commit()
    _log_admin_event(
        action="project_purged",
        actor_email=owner.get("email"),
        actor_role="owner",
        target_email=row["owner_email"],
        metadata={"project_id": project_id, "project_name": row["name"]},
    )
    return {"purged": True, "id": project_id}


@router.get("/coupons")
def admin_list_coupons(_: dict[str, Any] = Depends(require_owner_admin)) -> list[dict[str, Any]]:
    """List Stripe coupons (Owner Admin only)."""
    if not settings.stripe_secret_key.strip():
        return []
    try:
        import stripe

        stripe.api_key = settings.stripe_secret_key
        res = stripe.Coupon.list(limit=50)
        return [
            {
                "id": c.id,
                "name": getattr(c, "name", None) or c.id,
                "percent_off": getattr(c, "percent_off", None),
                "duration": getattr(c, "duration", "once"),
                "duration_in_months": getattr(c, "duration_in_months", None),
                "times_redeemed": int(getattr(c, "times_redeemed", 0) or 0),
                "valid": bool(getattr(c, "valid", True)),
            }
            for c in res.data
        ]
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Stripe coupon lookup failed: {exc}") from exc


@router.post("/coupons")
def admin_create_coupon(
    payload: CreateCouponRequest,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Create a Stripe percentage coupon (Owner Admin only)."""
    if not settings.stripe_secret_key.strip():
        raise HTTPException(status_code=400, detail="STRIPE_SECRET_KEY is not configured.")
    try:
        import stripe

        stripe.api_key = settings.stripe_secret_key
        params: dict[str, Any] = {
            "id": payload.code.strip().upper(),
            "name": payload.code.strip().upper(),
            "percent_off": payload.percent_off,
            "duration": payload.duration,
        }
        if payload.duration == "repeating":
            params["duration_in_months"] = payload.duration_in_months or 3
        c = stripe.Coupon.create(**params)
        _log_admin_event(
            action="stripe_coupon_created",
            actor_email=owner.get("email"),
            actor_role="owner",
            metadata={"code": c.id, "percent_off": payload.percent_off, "duration": payload.duration},
        )
        return {"id": c.id, "percent_off": c.percent_off, "duration": c.duration}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not create coupon: {exc}") from exc


@router.delete("/coupons/{coupon_id}")
def admin_delete_coupon(
    coupon_id: str,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Delete a Stripe coupon (Owner Admin only)."""
    if not settings.stripe_secret_key.strip():
        raise HTTPException(status_code=400, detail="STRIPE_SECRET_KEY is not configured.")
    try:
        import stripe

        stripe.api_key = settings.stripe_secret_key
        stripe.Coupon.delete(coupon_id)
        _log_admin_event(
            action="stripe_coupon_deleted",
            actor_email=owner.get("email"),
            actor_role="owner",
            metadata={"code": coupon_id},
        )
        return {"deleted": True, "id": coupon_id}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not delete coupon: {exc}") from exc


@router.get("/export/users.csv")
def admin_export_users_csv(_: dict[str, Any] = Depends(require_admin)) -> Response:
    """Export unified customer records as a downloadable CSV file."""
    import csv
    import io

    users = admin_list_users(q="", plan="", include_admins=False, _=_)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["email", "full_name", "plan", "status", "ai_credits_used", "bonus_ai_credits", "uploads_used", "custom_uploads_limit", "custom_seats", "custom_price_gbp", "sources", "teams"])
    for u in users:
        writer.writerow([
            u.get("email", ""),
            u.get("full_name", ""),
            u.get("plan", ""),
            u.get("subscription_status", ""),
            u.get("ai_credits_used", 0),
            u.get("bonus_ai_credits", 0),
            u.get("uploads_used", 0),
            u.get("custom_uploads_limit", ""),
            u.get("custom_seats", ""),
            u.get("custom_price_gbp", ""),
            ",".join(u.get("sources") or []),
            ",".join(f"{t['name']}({t['role']})" for t in (u.get("teams") or [])),
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=roomy-customers.csv"},
    )


@router.get("/export/logs.csv")
def admin_export_logs_csv(admin: dict[str, Any] = Depends(require_admin)) -> Response:
    """Export admin activity and audit logs as a downloadable CSV file."""
    import csv
    import io
    import json

    overview = admin_overview(admin=admin)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["created_at", "action", "actor", "target", "metadata"])
    for l in overview.get("audit_logs") or []:
        writer.writerow([l.get("created_at", ""), l.get("action", ""), l.get("actor", ""), l.get("target", ""), json.dumps(l.get("metadata") or {})])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=roomy-audit-logs.csv"},
    )


@router.get("/sub-admins")
def admin_list_sub_admins(_: dict[str, Any] = Depends(require_owner_admin)) -> list[dict[str, str]]:
    """Return all active sub-admins (Owner Admin only)."""
    return _list_subadmin_emails()


@router.post("/sub-admins")
def admin_add_sub_admin(
    payload: AddSubAdminRequest,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Grant sub-admin access to a Gmail address (Owner Admin only)."""
    email = payload.email.strip().lower()
    if not email.endswith("@gmail.com"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sub-admins must use a @gmail.com address for Google sign-in.",
        )
    if email in settings.admin_email_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That email is already the Owner Admin.",
        )
    _ensure_subadmins_table()
    now = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO admin_subadmins (email, added_by, created_at)
            VALUES (?, ?, ?)
            ON CONFLICT(email) DO NOTHING
            """,
            (email, str(owner.get("email") or ""), now),
        )
        conn.commit()
    log_security_event(
        user_id=None,
        action="sub_admin_added",
        metadata={"admin_email": owner.get("email"), "target_email": email, "actor_role": "owner"},
    )
    return {"email": email, "added_by": owner.get("email"), "created_at": now}


@router.delete("/sub-admins/{email}")
def admin_kick_sub_admin(
    email: str,
    owner: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Revoke sub-admin access immediately (Owner Admin only)."""
    clean = email.strip().lower()
    if clean in settings.admin_email_list:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot remove the Owner Admin.")
    _ensure_subadmins_table()
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM admin_subadmins WHERE LOWER(email) = ?", (clean,))
        conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sub-admin not found.")
    log_security_event(
        user_id=None,
        action="sub_admin_kicked",
        metadata={"admin_email": owner.get("email"), "target_email": clean, "actor_role": "owner"},
    )
    return {"removed": True, "email": clean}


class AdjustCreditsRequest(BaseModel):
    delta: int = Field(ge=-10000, le=10000)
    email: str | None = Field(default=None, max_length=254)


class ResetCreditsRequest(BaseModel):
    email: str | None = Field(default=None, max_length=254)


class UpdatePlanRequest(BaseModel):
    plan: str = Field(min_length=2, max_length=32)
    subscription_status: str = Field(default="active", min_length=2, max_length=32)
    stripe_seats: int | None = Field(default=None, ge=1, le=500)
    custom_price_gbp: float | None = Field(default=None, ge=0, le=100000)
    custom_uploads_limit: int | None = Field(default=None, ge=0, le=100000)
    email: str | None = Field(default=None, max_length=254)


class AnnouncementRequest(BaseModel):
    """Live system announcement banner payload."""

    enabled: bool = False
    message: str = Field(default="", max_length=280)
    description: str = Field(default="", max_length=1000)
    tone: str = Field(default="info", pattern="^(info|success|warning)$")


class CreateCouponRequest(BaseModel):
    """Stripe coupon creation payload."""

    code: str = Field(min_length=2, max_length=40)
    percent_off: float = Field(gt=0, le=100)
    duration: str = Field(default="once", pattern="^(once|repeating|forever)$")
    duration_in_months: int | None = Field(default=None, ge=1, le=36)


def _resolve_or_sync_sqlite_user(user_id: str, email_hint: str | None = None) -> dict[str, Any] | None:
    """Find a user in SQLite by id/email, or auto-create from Supabase/Stripe so admin actions never 404."""
    clean_email = (email_hint or "").strip().lower()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row and clean_email:
            row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
        if row:
            return dict(row)

    # Pull from Supabase / Stripe and materialize locally so credits/plan/overrides persist cleanly
    sb_map, _ = _fetch_supabase_state()
    sb_match = sb_map.get(clean_email) if clean_email else None
    if not sb_match:
        for info in sb_map.values():
            if str(info.get("supabase_id") or "") == user_id:
                sb_match = info
                break

    if sb_match:
        email = str(sb_match.get("email") or clean_email).strip().lower()
        uid = str(sb_match.get("supabase_id") or user_id)
        now = utc_now_iso()
        with get_connection() as conn:
            conn.execute(
                """
                INSERT INTO users (
                    id, email, full_name, password_hash, plan, subscription_status,
                    stripe_customer_id, stripe_subscription_id,
                    ai_credits_used, bonus_ai_credits, uploads_used, created_at, updated_at
                )
                VALUES (?, ?, ?, '', ?, ?, ?, ?, 0, 0, 0, ?, ?)
                ON CONFLICT(email) DO NOTHING
                """,
                (
                    uid,
                    email,
                    str(sb_match.get("full_name") or ""),
                    str(sb_match.get("plan") or "free"),
                    str(sb_match.get("subscription_status") or "inactive"),
                    sb_match.get("stripe_customer_id"),
                    sb_match.get("stripe_subscription_id"),
                    now,
                    now,
                ),
            )
            conn.commit()
            created = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (email,)).fetchone()
            if created:
                return dict(created)

    if clean_email:
        now = utc_now_iso()
        with get_connection() as conn:
            conn.execute(
                """
                INSERT INTO users (
                    id, email, full_name, password_hash, plan, subscription_status,
                    ai_credits_used, bonus_ai_credits, uploads_used, created_at, updated_at
                )
                VALUES (?, ?, '', '', 'free', 'inactive', 0, 0, 0, ?, ?)
                ON CONFLICT(email) DO NOTHING
                """,
                (user_id, clean_email, now, now),
            )
            conn.commit()
            created = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
            if created:
                return dict(created)
    return None


def _supabase_admin_headers() -> dict[str, str]:
    """Build admin headers compatible with both new sb_secret_ keys and legacy JWT service_role keys."""
    key = settings.supabase_service_role_key.strip()
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


def _fetch_supabase_state() -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Fetch live profiles, subscriptions, teams, and team_members from Supabase when service role key is set."""
    if not (settings.supabase_url.strip() and settings.supabase_service_role_key.strip()):
        return {}, []
    base = settings.supabase_url.rstrip("/")
    users_by_email: dict[str, dict[str, Any]] = {}
    users_by_id: dict[str, dict[str, Any]] = {}
    teams_out: list[dict[str, Any]] = []
    try:
        with httpx.Client(timeout=10.0) as client:
            headers = _supabase_admin_headers()
            prof_res = client.get(f"{base}/rest/v1/profiles?select=id,email,full_name,is_admin,created_at", headers=headers)
            sub_res = client.get(
                f"{base}/rest/v1/subscriptions?select=user_id,plan,status,stripe_customer_id,stripe_subscription_id",
                headers=headers,
            )
            teams_res = client.get(
                f"{base}/rest/v1/teams?select=id,name,owner_id,plan,seat_limit,stripe_subscription_id,created_at",
                headers=headers,
            )
            tm_res = client.get(
                f"{base}/rest/v1/team_members?select=id,team_id,user_id,invited_email,role,status",
                headers=headers,
            )
            if prof_res.status_code == 200:
                for p in prof_res.json():
                    email = str(p.get("email") or "").strip().lower()
                    uid = str(p.get("id") or "")
                    if not email:
                        continue
                    entry = {
                        "supabase_id": uid,
                        "email": email,
                        "full_name": p.get("full_name") or "",
                        "is_admin": bool(p.get("is_admin")),
                        "created_at": p.get("created_at") or utc_now_iso(),
                        "teams": [],
                    }
                    users_by_email[email] = entry
                    if uid:
                        users_by_id[uid] = entry
            if sub_res.status_code == 200:
                for s in sub_res.json():
                    entry = users_by_id.get(str(s.get("user_id") or ""))
                    if entry:
                        entry["plan"] = s.get("plan")
                        entry["subscription_status"] = s.get("status")
                        entry["stripe_customer_id"] = s.get("stripe_customer_id")
                        entry["stripe_subscription_id"] = s.get("stripe_subscription_id")

            teams_by_id: dict[str, dict[str, Any]] = {}
            if teams_res.status_code == 200:
                for t in teams_res.json():
                    tid = str(t.get("id") or "")
                    team_obj = {
                        "id": tid,
                        "name": t.get("name") or "Team",
                        "owner_id": t.get("owner_id"),
                        "plan": t.get("plan") or "team",
                        "seat_limit": int(t.get("seat_limit") or 0),
                        "stripe_subscription_id": t.get("stripe_subscription_id"),
                        "created_at": t.get("created_at") or "",
                        "members": [],
                    }
                    teams_by_id[tid] = team_obj
                    teams_out.append(team_obj)

            if tm_res.status_code == 200:
                for m in tm_res.json():
                    tid = str(m.get("team_id") or "")
                    team_obj = teams_by_id.get(tid)
                    m_email = str(m.get("invited_email") or "").strip().lower()
                    m_uid = str(m.get("user_id") or "")
                    user_entry = users_by_id.get(m_uid) or users_by_email.get(m_email)
                    member_info = {
                        "email": m_email or (user_entry.get("email") if user_entry else ""),
                        "full_name": (user_entry.get("full_name") if user_entry else "") or "",
                        "role": m.get("role") or "member",
                        "status": m.get("status") or "pending",
                    }
                    if team_obj is not None:
                        team_obj["members"].append(member_info)
                        if user_entry is not None:
                            user_entry["teams"].append({
                                "id": tid,
                                "name": team_obj["name"],
                                "plan": team_obj["plan"],
                                "seat_limit": team_obj["seat_limit"],
                                "role": member_info["role"],
                                "status": member_info["status"],
                            })
    except httpx.HTTPError:
        return {}, []
    return users_by_email, teams_out


def _fetch_stripe_map() -> dict[str, dict[str, Any]]:
    """Fetch live customers and subscriptions from Stripe keyed by lowercase email."""
    if not settings.stripe_secret_key.strip():
        return {}
    out: dict[str, dict[str, Any]] = {}
    try:
        import stripe

        stripe.api_key = settings.stripe_secret_key
        custs = stripe.Customer.list(limit=100)
        cust_by_id: dict[str, dict[str, Any]] = {}
        for c in custs.auto_paging_iter():
            email = str(getattr(c, "email", None) or "").strip().lower()
            cid = str(getattr(c, "id", "") or "")
            if not email:
                continue
            entry = {
                "stripe_customer_id": cid,
                "stripe_name": getattr(c, "name", None) or "",
                "stripe_subscription_id": None,
                "stripe_status": None,
                "stripe_seats": None,
                "stripe_amount_gbp": None,
            }
            out[email] = entry
            if cid:
                cust_by_id[cid] = entry
        subs = stripe.Subscription.list(status="all", limit=100)
        for s in subs.auto_paging_iter():
            cid = str(getattr(s, "customer", "") or "")
            entry = cust_by_id.get(cid)
            if not entry:
                continue
            entry["stripe_subscription_id"] = str(getattr(s, "id", "") or "")
            entry["stripe_status"] = str(getattr(s, "status", "") or "")
            items = ((s.get("items") or {}).get("data")) or []
            total_qty = 0
            total_minor = 0
            for it in items:
                qty = int(it.get("quantity") or 1)
                price = it.get("price") or {}
                unit_amt = int(price.get("unit_amount") or 0)
                total_qty += qty
                total_minor += unit_amt * qty
            if total_qty:
                entry["stripe_seats"] = total_qty
            if total_minor:
                entry["stripe_amount_gbp"] = round(total_minor / 100.0, 2)
    except Exception:
        return {}
    return out


def _build_unified_users(
    sqlite_rows: list[dict[str, Any]],
    sb_map: dict[str, dict[str, Any]],
    stripe_map: dict[str, dict[str, Any]],
    overrides: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Merge SQLite users, Supabase profiles/subscriptions/teams, and Stripe customers by email."""
    by_email: dict[str, dict[str, Any]] = {}

    for row in sqlite_rows:
        item = dict(row)
        email = str(item.get("email") or "").strip().lower()
        if not email:
            continue
        item["sources"] = ["db"]
        item["teams"] = []
        item["is_admin"] = False
        by_email[email] = item

    for email, sb in sb_map.items():
        if email in by_email:
            item = by_email[email]
            item["sources"].append("supabase")
        else:
            item = {
                "id": sb.get("supabase_id") or email,
                "email": email,
                "full_name": sb.get("full_name") or "",
                "plan": sb.get("plan") or "free",
                "subscription_status": sb.get("subscription_status") or "inactive",
                "stripe_customer_id": sb.get("stripe_customer_id"),
                "stripe_subscription_id": sb.get("stripe_subscription_id"),
                "ai_credits_used": 0,
                "bonus_ai_credits": 0,
                "uploads_used": 0,
                "created_at": sb.get("created_at") or "",
                "updated_at": sb.get("created_at") or "",
                "sources": ["supabase"],
                "teams": [],
                "is_admin": bool(sb.get("is_admin")),
            }
            by_email[email] = item
        if sb.get("plan"):
            item["plan"] = sb["plan"]
        if sb.get("subscription_status"):
            item["subscription_status"] = sb["subscription_status"]
        if sb.get("stripe_customer_id"):
            item["stripe_customer_id"] = sb["stripe_customer_id"]
        if sb.get("stripe_subscription_id"):
            item["stripe_subscription_id"] = sb["stripe_subscription_id"]
        if sb.get("full_name") and not item.get("full_name"):
            item["full_name"] = sb["full_name"]
        item["is_admin"] = bool(sb.get("is_admin"))
        item["supabase_id"] = sb.get("supabase_id")
        item["teams"] = sb.get("teams") or []

    for email, st in stripe_map.items():
        if email in by_email:
            item = by_email[email]
            item["sources"].append("stripe")
        else:
            item = {
                "id": st.get("stripe_customer_id") or email,
                "email": email,
                "full_name": st.get("stripe_name") or "",
                "plan": "free",
                "subscription_status": st.get("stripe_status") or "inactive",
                "stripe_customer_id": st.get("stripe_customer_id"),
                "stripe_subscription_id": st.get("stripe_subscription_id"),
                "ai_credits_used": 0,
                "bonus_ai_credits": 0,
                "uploads_used": 0,
                "created_at": "",
                "updated_at": "",
                "sources": ["stripe"],
                "teams": [],
                "is_admin": False,
            }
            by_email[email] = item
        if st.get("stripe_customer_id"):
            item["stripe_customer_id"] = st["stripe_customer_id"]
        if st.get("stripe_subscription_id"):
            item["stripe_subscription_id"] = st["stripe_subscription_id"]
        if st.get("stripe_status"):
            item["stripe_status"] = st["stripe_status"]
        if st.get("stripe_seats") is not None:
            item["stripe_seats_live"] = st["stripe_seats"]
        if st.get("stripe_amount_gbp") is not None:
            item["stripe_amount_gbp"] = st["stripe_amount_gbp"]

    for item in by_email.values():
        ov = overrides.get(str(item.get("id")))
        if ov:
            item["custom_seats"] = ov.get("custom_seats")
            item["custom_price_gbp"] = ov.get("custom_price_gbp")
            item["custom_uploads_limit"] = ov.get("custom_uploads_limit")

    return sorted(by_email.values(), key=lambda x: str(x.get("created_at") or ""), reverse=True)


@router.get("/overview")
def admin_overview(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    """Return customer KPI metrics (unified across SQLite, Supabase & Stripe), teams, and audit logs."""
    admin_emails = set(settings.admin_email_list)
    sub_admins = _list_subadmin_emails()
    sub_admin_emails = {s["email"].strip().lower() for s in sub_admins}
    all_operator_emails = admin_emails | sub_admin_emails
    sb_map, sb_teams = _fetch_supabase_state()
    stripe_map = _fetch_stripe_map()
    overrides = _get_overrides_map()

    with get_connection() as conn:
        all_rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT id, email, full_name, plan, subscription_status,
                       stripe_customer_id, stripe_subscription_id,
                       ai_credits_used, bonus_ai_credits, uploads_used
                FROM users
                """
            ).fetchall()
        ]
        project_count = conn.execute("SELECT COUNT(*) AS cnt FROM projects").fetchone()
        _ensure_subadmins_table()
        admin_log_rows = conn.execute(
            """
            SELECT id, action, actor_email, actor_role, target_email, metadata_json, created_at
            FROM admin_activity_logs
            ORDER BY id DESC
            LIMIT 100
            """
        ).fetchall()
        audit_rows = conn.execute(
            """
            SELECT a.id, a.user_id, a.action, a.metadata_json, a.created_at,
                   u.email AS target_user_email
            FROM security_audit_logs a
            LEFT JOIN users u ON u.id = a.user_id
            ORDER BY a.created_at DESC
            LIMIT 100
            """
        ).fetchall()

    customers = [
        r
        for r in _build_unified_users(all_rows, sb_map, stripe_map, overrides)
        if str(r.get("email") or "").strip().lower() not in all_operator_emails and not r.get("is_admin")
    ]
    plan_counts: dict[str, int] = {}
    active_paid = 0
    total_used = 0
    total_bonus = 0
    for c in customers:
        p = str(c.get("plan") or "free")
        plan_counts[p] = plan_counts.get(p, 0) + 1
        if str(c.get("subscription_status") or "") in ("active", "trialing") and p != "free":
            active_paid += 1
        total_used += int(c.get("ai_credits_used") or 0)
        total_bonus += int(c.get("bonus_ai_credits") or 0)

    return {
        "current_admin": {
            "email": admin.get("email"),
            "role": admin.get("_admin_role", "sub_admin"),
        },
        "sub_admins": sub_admins if admin.get("_admin_role") == "owner" else [],
        "metrics": {
            "total_users": len(customers),
            "active_paid": active_paid,
            "total_projects": int(project_count["cnt"] or 0),
            "total_ai_credits_used": total_used,
            "total_bonus_credits": total_bonus,
        },
        "plan_breakdown": plan_counts,
        "teams": sb_teams,
        "system": {
            "admin_count": len(admin_emails),
            "supabase_configured": settings.supabase_configured,
            "supabase_synced": bool(sb_map),
            "stripe_enabled": bool(settings.stripe_secret_key.strip()),
            "stripe_synced": bool(stripe_map),
            "gemini_configured": bool(settings.gemini_api_key.strip()),
            "service_role_configured": bool(settings.supabase_service_role_key.strip()),
        },
        "audit_logs": (
            [
                {
                    "id": f"adm-{r['id']}",
                    "user_id": None,
                    "action": r["action"],
                    "actor": r["actor_email"] or "unknown",
                    "actor_role": r["actor_role"] or "",
                    "target": r["target_email"] or "",
                    "metadata": parse_json_field(r["metadata_json"], {}),
                    "created_at": r["created_at"],
                }
                for r in admin_log_rows
            ]
            + [
                (
                    lambda meta, target_email: {
                        "id": r["id"],
                        "user_id": r["user_id"],
                        "action": r["action"],
                        "actor": meta.get("admin_email") or meta.get("email") or target_email or "system",
                        "target": meta.get("target_email") or meta.get("deleted_email") or target_email or "",
                        "metadata": meta,
                        "created_at": r["created_at"],
                    }
                )(parse_json_field(r["metadata_json"], {}), r["target_user_email"])
                for r in audit_rows
            ]
        )[:100],
    }


@router.get("/users")
def admin_list_users(
    q: str = Query(default="", max_length=120),
    plan: str = Query(default="", max_length=32),
    include_admins: bool = Query(default=False),
    _: dict[str, Any] = Depends(require_admin),
) -> list[dict[str, Any]]:
    """List customer accounts merged across SQLite, Supabase, and Stripe, excluding admins by default."""
    admin_emails = set(settings.admin_email_list) | {s["email"].strip().lower() for s in _list_subadmin_emails()}
    sb_map, _ = _fetch_supabase_state()
    stripe_map = _fetch_stripe_map()
    q_clean = q.strip().lower()
    with get_connection() as conn:
        rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT id, email, full_name, plan, subscription_status,
                       stripe_customer_id, stripe_subscription_id,
                       ai_credits_used, bonus_ai_credits, uploads_used,
                       created_at, updated_at
                FROM users
                ORDER BY created_at DESC
                LIMIT 250
                """
            ).fetchall()
        ]

    merged = _build_unified_users(rows, sb_map, stripe_map, _get_overrides_map())
    clean_plan = plan.strip().lower()
    result: list[dict[str, Any]] = []
    for item in merged:
        email = str(item.get("email") or "").strip().lower()
        name = str(item.get("full_name") or "").strip().lower()
        if not include_admins and (email in admin_emails or item.get("is_admin")):
            continue
        if q_clean and q_clean not in email and q_clean not in name:
            continue
        if clean_plan and clean_plan != "all" and str(item.get("plan") or "").lower() != clean_plan:
            continue
        result.append(item)
    return result


@router.post("/users/{user_id}/credits/reset")
def admin_reset_credits(
    user_id: str,
    payload: ResetCreditsRequest | None = None,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Reset a user's bonus AI credits back to 0 and record an audit log entry."""
    row = _resolve_or_sync_sqlite_user(user_id, payload.email if payload else None)
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    real_id = str(row["id"])
    prev_bonus = int(row.get("bonus_ai_credits") or 0)
    with get_connection() as conn:
        conn.execute(
            "UPDATE users SET bonus_ai_credits = 0, updated_at = ? WHERE id = ?",
            (utc_now_iso(), real_id),
        )
        conn.commit()

    log_security_event(
        user_id=real_id,
        action="admin_credits_reset",
        metadata={
            "admin_email": admin.get("email"),
            "target_email": row["email"],
            "previous_bonus": prev_bonus,
            "new_bonus": 0,
        },
    )
    _log_admin_event(
        action="admin_credits_reset",
        actor_email=admin.get("email"),
        actor_role=admin.get("_admin_role"),
        target_email=row["email"],
        metadata={"previous_bonus": prev_bonus, "new_bonus": 0},
    )
    return {"user_id": real_id, "bonus_ai_credits": 0}


@router.delete("/users/{user_id}")
def admin_delete_user(
    user_id: str,
    admin: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    """Delete a customer account from SQLite and (when configured) Supabase Auth (Owner Admin only)."""
    with get_connection() as conn:
        row = conn.execute("SELECT id, email FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found.")
        target_email = str(row["email"] or "").strip().lower()
        if target_email in settings.admin_email_list or user_id == admin.get("id"):
            raise HTTPException(status_code=400, detail="Admin accounts cannot be deleted from the console.")
        conn.execute("DELETE FROM projects WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.commit()

    supabase_deleted = False
    if settings.supabase_url.strip() and settings.supabase_service_role_key.strip():
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.delete(
                    f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}",
                    headers=_supabase_admin_headers(),
                )
                supabase_deleted = resp.status_code in (200, 204)
        except httpx.HTTPError:
            supabase_deleted = False

    log_security_event(
        user_id=None,
        action="admin_user_deleted",
        metadata={
            "admin_email": admin.get("email"),
            "deleted_email": target_email,
            "supabase_deleted": supabase_deleted,
        },
    )
    _log_admin_event(
        action="admin_user_deleted",
        actor_email=admin.get("email"),
        actor_role=admin.get("_admin_role"),
        target_email=target_email,
        metadata={"supabase_deleted": supabase_deleted},
    )
    return {
        "deleted": True,
        "email": target_email,
        "supabase_deleted": supabase_deleted,
        "message": (
            f"Deleted {target_email} from backend and Supabase Auth."
            if supabase_deleted
            else f"Deleted {target_email} from backend DB. Set SUPABASE_SERVICE_ROLE_KEY to also delete from Supabase Auth."
        ),
    }


@router.post("/users/{user_id}/credits")
def admin_adjust_credits(
    user_id: str,
    payload: AdjustCreditsRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Adjust a user's bonus AI credits balance and record an audit log entry."""
    row = _resolve_or_sync_sqlite_user(user_id, payload.email)
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    real_id = str(row["id"])
    next_bonus = max(0, int(row.get("bonus_ai_credits") or 0) + payload.delta)
    with get_connection() as conn:
        conn.execute(
            "UPDATE users SET bonus_ai_credits = ?, updated_at = ? WHERE id = ?",
            (next_bonus, utc_now_iso(), real_id),
        )
        conn.commit()

    log_security_event(
        user_id=real_id,
        action="admin_credits_adjusted",
        metadata={
            "admin_email": admin.get("email"),
            "actor_role": admin.get("_admin_role"),
            "target_email": row["email"],
            "delta": payload.delta,
            "new_bonus": next_bonus,
        },
    )
    _log_admin_event(
        action="admin_credits_adjusted",
        actor_email=admin.get("email"),
        actor_role=admin.get("_admin_role"),
        target_email=row["email"],
        metadata={"delta": payload.delta, "new_bonus": next_bonus},
    )
    return {"user_id": real_id, "bonus_ai_credits": next_bonus}


@router.post("/users/{user_id}/plan")
def admin_update_plan(
    user_id: str,
    payload: UpdatePlanRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Override a user's plan/status and optionally update their Stripe subscription seat quantity."""
    allowed_plans = {"free", "pro", "studio", "team", "team_plus", "enterprise"}
    if payload.plan not in allowed_plans:
        raise HTTPException(status_code=400, detail=f"Plan must be one of: {', '.join(sorted(allowed_plans))}")

    row = _resolve_or_sync_sqlite_user(user_id, payload.email)
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    user_id = str(row["id"])

    stripe_updated = False
    stripe_note = ""
    if payload.stripe_seats is not None and row["stripe_subscription_id"] and settings.stripe_secret_key:
        try:
            import stripe

            stripe.api_key = settings.stripe_secret_key
            sub = stripe.Subscription.retrieve(row["stripe_subscription_id"])
            items = ((sub.get("items") or {}).get("data")) or []
            if items:
                seat_item = items[0]
                stripe.Subscription.modify(
                    row["stripe_subscription_id"],
                    items=[{"id": seat_item["id"], "quantity": payload.stripe_seats}],
                    proration_behavior="create_prorations",
                )
                stripe_updated = True
                stripe_note = f"Updated Stripe seats to {payload.stripe_seats}."
        except Exception as exc:
            stripe_note = f"Stripe seat update skipped: {exc}"

    allowed_statuses = {"active", "trialing", "past_due", "paused", "canceled", "inactive"}
    clean_status = payload.subscription_status.strip().lower()
    if clean_status not in allowed_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Status must be one of: {', '.join(sorted(allowed_statuses))}",
        )

    _ensure_subadmins_table()
    now_iso = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            "UPDATE users SET plan = ?, subscription_status = ?, updated_at = ? WHERE id = ?",
            (payload.plan, clean_status, now_iso, user_id),
        )
        if payload.stripe_seats is not None or payload.custom_price_gbp is not None or payload.custom_uploads_limit is not None:
            conn.execute(
                """
                INSERT INTO admin_user_overrides (user_id, custom_seats, custom_price_gbp, custom_uploads_limit, updated_by, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    custom_seats = COALESCE(excluded.custom_seats, admin_user_overrides.custom_seats),
                    custom_price_gbp = COALESCE(excluded.custom_price_gbp, admin_user_overrides.custom_price_gbp),
                    custom_uploads_limit = COALESCE(excluded.custom_uploads_limit, admin_user_overrides.custom_uploads_limit),
                    updated_by = excluded.updated_by,
                    updated_at = excluded.updated_at
                """,
                (user_id, payload.stripe_seats, payload.custom_price_gbp, payload.custom_uploads_limit, str(admin.get("email") or ""), now_iso),
            )
        conn.commit()

    log_security_event(
        user_id=user_id,
        action="admin_plan_updated",
        metadata={
            "admin_email": admin.get("email"),
            "actor_role": admin.get("_admin_role"),
            "target_email": row["email"],
            "plan": payload.plan,
            "status": clean_status,
            "stripe_seats": payload.stripe_seats,
            "custom_price_gbp": payload.custom_price_gbp,
            "stripe_updated": stripe_updated,
        },
    )
    _log_admin_event(
        action="admin_plan_updated",
        actor_email=admin.get("email"),
        actor_role=admin.get("_admin_role"),
        target_email=row["email"],
        metadata={
            "plan": payload.plan,
            "status": clean_status,
            "stripe_seats": payload.stripe_seats,
            "custom_price_gbp": payload.custom_price_gbp,
            "stripe_updated": stripe_updated,
        },
    )
    parts = [f"Plan: {payload.plan} ({clean_status})"]
    if payload.stripe_seats is not None:
        parts.append(f"{payload.stripe_seats} seats")
    if payload.custom_price_gbp is not None:
        parts.append(f"£{payload.custom_price_gbp:,.2f}/mo")
    if payload.custom_uploads_limit is not None:
        parts.append(f"{payload.custom_uploads_limit} uploads/mo")
    return {
        "user_id": user_id,
        "plan": payload.plan,
        "subscription_status": clean_status,
        "stripe_seats": payload.stripe_seats,
        "custom_price_gbp": payload.custom_price_gbp,
        "custom_uploads_limit": payload.custom_uploads_limit,
        "stripe_updated": stripe_updated,
        "message": stripe_note or ("Updated — " + " · ".join(parts)),
    }
