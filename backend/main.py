"""FastAPI application entrypoint for the RoomY Studio backend API.

Configures database initialization, security headers, per-IP rate limiting,
CORS origins, static assets, and all feature API routers.
"""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from config import STATIC_DIR, settings
from db import init_db
from routers import admin, ai_builder, auth, billing, flooring, floorplan, furniture, projects, room_vision, users

logger = logging.getLogger("roomy.security")

# Lightweight per-IP sliding-window rate limiter (requests per 60 seconds)
_RATE_LIMIT_WINDOW_S = 60.0
_RATE_LIMIT_DEFAULT = 180
_RATE_LIMIT_SENSITIVE = 30
_SENSITIVE_PREFIXES = ("/api/auth", "/api/admin/login", "/api/users/me/export", "/api/users/me")
_EXEMPT_PATHS = ("/api/health", "/api/billing/webhook")
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize database schema on startup and warn if production uses the default secret key."""
    init_db()
    if not settings.debug and settings.secret_key == "dev-only-insecure-secret-change-me":
        logger.warning(
            "SECURITY WARNING: SECRET_KEY is still using the insecure development default. "
            "Set a strong random SECRET_KEY in your production environment."
        )
    yield


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def security_headers_and_rate_limit(request: Request, call_next):
    """Apply per-IP sliding-window rate limits to API routes and attach baseline security headers."""
    path = request.url.path

    # In-memory rate limiting for API routes (skip health check & Stripe webhook)
    if path.startswith("/api/") and not path.startswith(_EXEMPT_PATHS):
        client_ip = (
            request.headers.get("x-forwarded-for", "").split(",")[0].strip()
            or (request.client.host if request.client else "unknown")
        )
        is_sensitive = path.startswith(_SENSITIVE_PREFIXES) and request.method in ("POST", "PATCH", "DELETE", "GET")
        limit = _RATE_LIMIT_SENSITIVE if is_sensitive and path != "/api/auth/me" else _RATE_LIMIT_DEFAULT
        bucket_key = f"{client_ip}:{'s' if limit == _RATE_LIMIT_SENSITIVE else 'd'}"
        now = time.monotonic()
        bucket = _rate_buckets[bucket_key]
        while bucket and now - bucket[0] > _RATE_LIMIT_WINDOW_S:
            bucket.popleft()
        if len(bucket) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please slow down and try again shortly."},
                headers={"Retry-After": "60"},
            )
        bucket.append(now)

    response = await call_next(request)

    # Baseline security headers
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if not settings.debug:
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload"
        )
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"^https://project-roomy(-[a-z0-9-]+)?\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(projects.router)
app.include_router(billing.router)
app.include_router(admin.router)
app.include_router(admin.console_router)
app.include_router(furniture.router)
app.include_router(floorplan.router)
app.include_router(ai_builder.router)
app.include_router(room_vision.router)
app.include_router(flooring.router)


@app.get("/api/health")
def health() -> dict:
    """Return service health and non-secret feature flag status."""
    return {
        "status": "ok",
        "app": settings.app_name,
        "stripe_enabled": settings.stripe_enabled,
    }
