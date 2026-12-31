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
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from config import settings
from db import get_connection, parse_json_field, utc_now_iso
from security import get_current_user
from services.audit import log_security_event

router = APIRouter(prefix="/api/admin", tags=["admin"])
console_router = APIRouter(tags=["admin-console"])


class AdminLoginRequest(BaseModel):
    """Credentials payload for direct standalone admin console sign-in."""

    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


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
    if email not in allowlist:
        log_security_event(
            user_id=None,
            action="admin_login_denied",
            metadata={"email": email},
        )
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
    :root { --bg:#050505; --panel:#0e0e0e; --border:rgba(255,255,255,.12); --text:#f5f5f5; --muted:rgba(255,255,255,.55); --accent:#7ee85a; --danger:#f87171; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:Inter,system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); min-height:100vh; }
    header { height:60px; display:flex; align-items:center; justify-content:space-between; padding:0 24px; border-bottom:1px solid var(--border); background:#080808; }
    .brand { font-size:13px; font-weight:700; letter-spacing:.2em; color:var(--accent); }
    .muted { color:var(--muted); font-size:12px; }
    button { cursor:pointer; font:inherit; }
    .btn { height:34px; padding:0 12px; border-radius:6px; border:1px solid var(--border); background:rgba(255,255,255,.06); color:var(--text); font-size:12px; font-weight:500; }
    .btn:hover { background:rgba(255,255,255,.12); }
    .btn-primary { background:var(--accent); color:#000; border-color:var(--accent); font-weight:700; }
    .btn-primary:hover { filter:brightness(1.05); }
    .btn-sm { height:26px; padding:0 8px; font-size:11px; border-radius:5px; border:1px solid rgba(126,232,90,.4); background:rgba(126,232,90,.12); color:var(--accent); }
    .btn-sm:hover { background:var(--accent); color:#000; }
    input, select { height:34px; border-radius:6px; border:1px solid var(--border); background:#151515; color:var(--text); padding:0 10px; font-size:12px; outline:none; }
    input:focus, select:focus { border-color:var(--accent); }
    main { max-width:1160px; margin:0 auto; padding:28px 20px; display:grid; gap:20px; }
    .card { background:var(--panel); border:1px solid var(--border); border-radius:14px; padding:20px; }
    .login-wrap { max-width:400px; margin:12vh auto; }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:14px; }
    .kpi-label { font-size:12px; color:var(--muted); }
    .kpi-val { font-size:28px; font-weight:700; margin-top:6px; }
    .row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    table { width:100%; border-collapse:collapse; font-size:12px; }
    th { text-align:left; font-size:10px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); padding:8px 8px 10px 0; border-bottom:1px solid var(--border); }
    td { padding:10px 8px 10px 0; border-bottom:1px solid rgba(255,255,255,.06); vertical-align:middle; }
    .pill { display:inline-block; padding:2px 8px; border-radius:999px; background:rgba(255,255,255,.1); font-size:10px; text-transform:capitalize; }
    .toast { padding:10px 14px; border-radius:8px; border:1px solid rgba(126,232,90,.4); background:rgba(126,232,90,.1); color:var(--accent); font-size:12px; }
    .err { padding:10px 14px; border-radius:8px; border:1px solid rgba(248,113,113,.45); background:rgba(127,29,29,.22); color:#fecaca; font-size:12px; }
    .logs { max-height:280px; overflow:auto; display:grid; gap:6px; }
    .log-item { display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:8px 12px; border-radius:8px; border:1px solid rgba(255,255,255,.06); background:#141414; font-size:11px; }
    .code { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--accent); background:rgba(126,232,90,.12); padding:2px 6px; border-radius:4px; }
    .hidden { display:none !important; }
  </style>
</head>
<body>
  <header>
    <div class="brand">ROOMY ADMIN CONSOLE</div>
    <div class="row">
      <span id="whoami" class="muted"></span>
      <button id="refreshBtn" class="btn hidden" type="button">Refresh</button>
      <button id="logoutBtn" class="btn hidden" type="button">Sign out</button>
    </div>
  </header>

  <section id="loginView" class="login-wrap card">
    <h1 style="margin:0 0 6px;font-size:18px;">Operator Sign In</h1>
    <p class="muted" style="margin:0 0 18px;">Standalone backend console — separate from the RoomY website.</p>
    <div id="loginError" class="err hidden" style="margin-bottom:12px;"></div>
    <div id="loginForm" style="display:grid;gap:10px;">
      <button class="btn btn-primary" type="button" id="googleBtn" style="display:flex;align-items:center;justify-content:center;gap:8px;height:40px;">
        Continue with Google (Gmail)
      </button>
      <p class="muted" style="text-align:center;font-size:11px;margin:4px 0 0;">Gmail-only operator sign-in.</p>
    </div>
  </section>

  <main id="appView" class="hidden">
    <div id="toast" class="toast hidden"></div>
    <div id="appError" class="err hidden"></div>

    <section class="kpis">
      <div class="card"><div class="kpi-label">Total Users</div><div id="kpiUsers" class="kpi-val">—</div></div>
      <div class="card"><div class="kpi-label">Active Paid</div><div id="kpiPaid" class="kpi-val">—</div></div>
      <div class="card"><div class="kpi-label">Total Projects</div><div id="kpiProjects" class="kpi-val">—</div></div>
      <div class="card"><div class="kpi-label">AI Credits Used</div><div id="kpiCredits" class="kpi-val">—</div></div>
    </section>

    <section class="card">
      <div class="row" style="margin-bottom:14px;">
        <h2 style="margin:0;font-size:15px;">Customers, Seats &amp; Credits</h2>
        <form id="searchForm" class="row">
          <input id="searchInput" type="text" placeholder="Search email or name..." style="width:220px;" />
          <button class="btn" type="submit">Filter</button>
        </form>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr><th>Customer</th><th>Plan / Status</th><th>AI Credits</th><th>Adjust Credits</th><th>Plan / Stripe Seats</th></tr>
          </thead>
          <tbody id="usersBody"></tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h2 style="margin:0 0 12px;font-size:15px;">Recent Security Audit Logs</h2>
      <div id="logsList" class="logs"></div>
    </section>
  </main>

  <script>
    const TOKEN_KEY = "roomy_admin_console_token";
    const EMAIL_KEY = "roomy_admin_console_email";
    const PLANS = ["free", "pro", "studio", "team", "team_plus", "enterprise"];
    const el = (id) => document.getElementById(id);

    function showToast(msg) {
      el("toast").textContent = msg;
      el("toast").classList.remove("hidden");
      setTimeout(() => el("toast").classList.add("hidden"), 4000);
    }

    function setAuthed(token, email) {
      if (token) {
        sessionStorage.setItem(TOKEN_KEY, token);
        sessionStorage.setItem(EMAIL_KEY, email || "");
        el("loginView").classList.add("hidden");
        el("appView").classList.remove("hidden");
        el("refreshBtn").classList.remove("hidden");
        el("logoutBtn").classList.remove("hidden");
        el("whoami").textContent = email || "";
        loadData();
      } else {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(EMAIL_KEY);
        el("loginView").classList.remove("hidden");
        el("appView").classList.add("hidden");
        el("refreshBtn").classList.add("hidden");
        el("logoutBtn").classList.add("hidden");
        el("whoami").textContent = "";
      }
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
        setAuthed(null, null);
        throw new Error("Session expired. Please sign in again.");
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Request failed.");
      return data;
    }

    async function loadData(query = "") {
      el("appError").classList.add("hidden");
      try {
        const [overview, users] = await Promise.all([
          apiFetch("/api/admin/overview"),
          apiFetch("/api/admin/users?q=" + encodeURIComponent(query)),
        ]);
        el("kpiUsers").textContent = overview.metrics.total_users;
        el("kpiPaid").textContent = overview.metrics.active_paid;
        el("kpiProjects").textContent = overview.metrics.total_projects;
        el("kpiCredits").textContent = overview.metrics.total_ai_credits_used;
        renderUsers(users);
        renderLogs(overview.audit_logs || []);
      } catch (err) {
        el("appError").textContent = err.message;
        el("appError").classList.remove("hidden");
      }
    }

    function renderUsers(users) {
      const body = el("usersBody");
      body.innerHTML = "";
      if (!users.length) {
        body.innerHTML = '<tr><td colspan="5" class="muted" style="text-align:center;padding:20px;">No matching users found.</td></tr>';
        return;
      }
      for (const u of users) {
        const tr = document.createElement("tr");
        const tdUser = document.createElement("td");
        tdUser.innerHTML = '<div style="font-weight:600;"></div><div class="muted"></div>';
        tdUser.children[0].textContent = u.full_name || "Member";
        tdUser.children[1].textContent = u.email;

        const tdPlan = document.createElement("td");
        const pill = document.createElement("span");
        pill.className = "pill";
        pill.textContent = u.plan;
        const st = document.createElement("span");
        st.className = "muted";
        st.textContent = " " + (u.subscription_status || "");
        tdPlan.append(pill, st);

        const tdCred = document.createElement("td");
        tdCred.innerHTML = '<span class="muted"></span> · <strong style="color:var(--accent);"></strong>';
        tdCred.children[0].textContent = u.ai_credits_used + " used";
        tdCred.children[1].textContent = u.bonus_ai_credits + " bonus";

        const tdAdj = document.createElement("td");
        for (const amt of [10, 50, 100]) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "btn-sm";
          b.style.marginRight = "4px";
          b.textContent = "+" + amt;
          b.onclick = async () => {
            try {
              const r = await apiFetch("/api/admin/users/" + encodeURIComponent(u.id) + "/credits", {
                method: "POST",
                body: JSON.stringify({ delta: amt }),
              });
              tdCred.children[1].textContent = r.bonus_ai_credits + " bonus";
              showToast("Updated bonus credits to " + r.bonus_ai_credits + ".");
            } catch (err) {
              showToast(err.message);
            }
          };
          tdAdj.append(b);
        }

        const tdSeats = document.createElement("td");
        const seatsInput = document.createElement("input");
        seatsInput.type = "number";
        seatsInput.min = "1";
        seatsInput.max = "500";
        seatsInput.placeholder = "Seats";
        seatsInput.style.width = "68px";
        seatsInput.style.height = "28px";
        seatsInput.style.marginRight = "6px";

        const sel = document.createElement("select");
        sel.style.height = "28px";
        for (const p of PLANS) {
          const opt = document.createElement("option");
          opt.value = p;
          opt.textContent = p;
          if (p === u.plan) opt.selected = true;
          sel.append(opt);
        }
        sel.onchange = async () => {
          try {
            const rawSeats = seatsInput.value.trim();
            const parsed = rawSeats ? Math.max(1, Math.min(500, Math.round(Number(rawSeats)))) : undefined;
            const r = await apiFetch("/api/admin/users/" + encodeURIComponent(u.id) + "/plan", {
              method: "POST",
              body: JSON.stringify({ plan: sel.value, subscription_status: "active", stripe_seats: parsed || null }),
            });
            pill.textContent = r.plan;
            st.textContent = " " + r.subscription_status;
            showToast(r.message || "Plan updated.");
          } catch (err) {
            showToast(err.message);
          }
        };
        tdSeats.append(seatsInput, sel);
        tr.append(tdUser, tdPlan, tdCred, tdAdj, tdSeats);
        body.append(tr);
      }
    }

    function renderLogs(logs) {
      const box = el("logsList");
      box.innerHTML = "";
      if (!logs.length) {
        box.innerHTML = '<div class="muted">No audit events recorded yet.</div>';
        return;
      }
      for (const l of logs) {
        const div = document.createElement("div");
        div.className = "log-item";
        const left = document.createElement("div");
        const code = document.createElement("span");
        code.className = "code";
        code.textContent = l.action;
        const meta = document.createElement("span");
        meta.className = "muted";
        meta.textContent = " " + JSON.stringify(l.metadata || {});
        left.append(code, meta);
        const right = document.createElement("span");
        right.className = "muted";
        right.textContent = new Date(l.created_at).toLocaleString();
        div.append(left, right);
        box.append(div);
      }
    }

    el("searchForm").onsubmit = (e) => {
      e.preventDefault();
      loadData(el("searchInput").value.trim());
    };
    el("refreshBtn").onclick = () => loadData(el("searchInput").value.trim());
    el("logoutBtn").onclick = () => setAuthed(null, null);

    el("googleBtn").onclick = async () => {
      el("loginError").classList.add("hidden");
      try {
        const res = await fetch("/api/admin/auth-config");
        const cfg = await res.json().catch(() => ({}));
        if (!cfg.supabase_url) {
          throw new Error("Google sign-in is not configured on this backend.");
        }
        const redirectTo = window.location.origin + "/admin";
        const url =
          cfg.supabase_url +
          "/auth/v1/authorize?provider=google&redirect_to=" +
          encodeURIComponent(redirectTo);
        window.location.href = url;
      } catch (err) {
        el("loginError").textContent = err.message;
        el("loginError").classList.remove("hidden");
      }
    };

    // Capture Supabase Google OAuth implicit callback token from URL hash.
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
    """Verify the authenticated user's email belongs to the configured ADMIN_EMAILS allowlist."""
    allowlist = settings.admin_email_list
    email = str(current_user.get("email") or "").strip().lower()
    if not allowlist:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin Dashboard is disabled. Set ADMIN_EMAILS in your backend environment variables.",
        )
    if not email.endswith("@gmail.com") or email not in allowlist:
        log_security_event(
            user_id=current_user.get("id"),
            action="admin_access_denied",
            metadata={"email": email},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access the Admin Dashboard.",
        )
    return current_user


class AdjustCreditsRequest(BaseModel):
    delta: int = Field(ge=-10000, le=10000)


class UpdatePlanRequest(BaseModel):
    plan: str = Field(min_length=2, max_length=32)
    subscription_status: str = Field(default="active", min_length=2, max_length=32)
    stripe_seats: int | None = Field(default=None, ge=1, le=500)


@router.get("/overview")
def admin_overview(_: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    """Return top-level KPI metrics and the 50 most recent PII-redacted security audit logs."""
    with get_connection() as conn:
        user_stats = conn.execute(
            """
            SELECT
                COUNT(*) AS total_users,
                SUM(CASE WHEN subscription_status IN ('active', 'trialing') AND plan != 'free' THEN 1 ELSE 0 END) AS active_paid,
                COALESCE(SUM(ai_credits_used), 0) AS total_ai_credits_used,
                COALESCE(SUM(bonus_ai_credits), 0) AS total_bonus_credits
            FROM users
            """
        ).fetchone()
        project_count = conn.execute("SELECT COUNT(*) AS cnt FROM projects").fetchone()
        audit_rows = conn.execute(
            """
            SELECT id, user_id, action, metadata_json, created_at
            FROM security_audit_logs
            ORDER BY created_at DESC
            LIMIT 50
            """
        ).fetchall()

    return {
        "metrics": {
            "total_users": int(user_stats["total_users"] or 0),
            "active_paid": int(user_stats["active_paid"] or 0),
            "total_projects": int(project_count["cnt"] or 0),
            "total_ai_credits_used": int(user_stats["total_ai_credits_used"] or 0),
            "total_bonus_credits": int(user_stats["total_bonus_credits"] or 0),
        },
        "audit_logs": [
            {
                "id": r["id"],
                "user_id": r["user_id"],
                "action": r["action"],
                "metadata": parse_json_field(r["metadata_json"], {}),
                "created_at": r["created_at"],
            }
            for r in audit_rows
        ],
    }


@router.get("/users")
def admin_list_users(
    q: str = Query(default="", max_length=120),
    _: dict[str, Any] = Depends(require_admin),
) -> list[dict[str, Any]]:
    """List customer accounts filtered by optional email/name substring."""
    term = f"%{q.strip().lower()}%"
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, email, full_name, plan, subscription_status,
                   stripe_customer_id, stripe_subscription_id,
                   ai_credits_used, bonus_ai_credits, uploads_used,
                   created_at, updated_at
            FROM users
            WHERE LOWER(email) LIKE ? OR LOWER(full_name) LIKE ?
            ORDER BY created_at DESC
            LIMIT 200
            """,
            (term, term),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/users/{user_id}/credits")
def admin_adjust_credits(
    user_id: str,
    payload: AdjustCreditsRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Adjust a user's bonus AI credits balance and record an audit log entry."""
    with get_connection() as conn:
        row = conn.execute("SELECT id, email, bonus_ai_credits FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found.")
        next_bonus = max(0, int(row["bonus_ai_credits"] or 0) + payload.delta)
        conn.execute(
            "UPDATE users SET bonus_ai_credits = ?, updated_at = ? WHERE id = ?",
            (next_bonus, utc_now_iso(), user_id),
        )
        conn.commit()

    log_security_event(
        user_id=user_id,
        action="admin_credits_adjusted",
        metadata={"admin_email": admin.get("email"), "delta": payload.delta, "new_bonus": next_bonus},
    )
    return {"user_id": user_id, "bonus_ai_credits": next_bonus}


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

    with get_connection() as conn:
        row = conn.execute(
            "SELECT id, email, stripe_subscription_id FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found.")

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

    with get_connection() as conn:
        conn.execute(
            "UPDATE users SET plan = ?, subscription_status = ?, updated_at = ? WHERE id = ?",
            (payload.plan, payload.subscription_status, utc_now_iso(), user_id),
        )
        conn.commit()

    log_security_event(
        user_id=user_id,
        action="admin_plan_updated",
        metadata={
            "admin_email": admin.get("email"),
            "plan": payload.plan,
            "status": payload.subscription_status,
            "stripe_seats": payload.stripe_seats,
            "stripe_updated": stripe_updated,
        },
    )
    return {
        "user_id": user_id,
        "plan": payload.plan,
        "subscription_status": payload.subscription_status,
        "stripe_updated": stripe_updated,
        "message": stripe_note or "Plan updated.",
    }
