"""SQLite database connection, schema initialization, and JSON helpers.

Manages the local database tables (users, projects, jobs, stripe_events, and
security_audit_logs) along with safe column migrations and connection scoping.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from config import settings


def utc_now_iso() -> str:
    """Return the current UTC timestamp formatted as an ISO-8601 string."""
    return datetime.now(timezone.utc).isoformat()


def get_db_path() -> Path:
    """Resolve and ensure the parent directory exists for the configured SQLite database path."""
    path = Path(settings.database_path)
    if not path.is_absolute():
        path = Path(__file__).resolve().parent / path
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def init_db() -> None:
    """Create all required tables and indexes and apply safe schema migrations on startup."""
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                plan TEXT NOT NULL DEFAULT 'free',
                stripe_customer_id TEXT,
                stripe_subscription_id TEXT,
                subscription_status TEXT NOT NULL DEFAULT 'inactive',
                current_period_end TEXT,
                ai_credits_used INTEGER NOT NULL DEFAULT 0,
                bonus_ai_credits INTEGER NOT NULL DEFAULT 0,
                uploads_used INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS stripe_events (
                event_id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                processed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                scene_json TEXT NOT NULL,
                thumbnail_url TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);

            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                project_id TEXT,
                job_type TEXT NOT NULL,
                status TEXT NOT NULL,
                progress INTEGER NOT NULL DEFAULT 0,
                message TEXT NOT NULL DEFAULT '',
                result_json TEXT,
                error TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);

            CREATE TABLE IF NOT EXISTS security_audit_logs (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                action TEXT NOT NULL,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_security_audit_logs_user_created
                ON security_audit_logs(user_id, created_at DESC);
            """
        )
        # Safely migrate existing SQLite `users` table with new billing/quota columns
        existing_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        migrations = {
            "current_period_end": "TEXT",
            "ai_credits_used": "INTEGER NOT NULL DEFAULT 0",
            "bonus_ai_credits": "INTEGER NOT NULL DEFAULT 0",
            "uploads_used": "INTEGER NOT NULL DEFAULT 0",
        }
        for col_name, col_def in migrations.items():
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")
        conn.commit()


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection configured with row-dict access and foreign key enforcement."""
    conn = sqlite3.connect(str(get_db_path()), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
    finally:
        conn.close()


def default_empty_scene() -> dict:
    """Blank-canvas SceneState: no hardcoded room geometry or defaults."""
    return {
        "walls": [],
        "dividers": [],
        "furniture": [],
        "flooring": None,
        "scale_mode": "design",
        "scale_confidence_margin_pct": None,
        "calibration_references": [],
    }


def parse_json_field(raw: str | None, fallback: dict | list | None = None):
    """Safely deserialize a JSON text column, returning ``fallback`` if empty or invalid."""
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return fallback
