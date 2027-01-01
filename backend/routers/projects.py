from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status

from db import default_empty_scene, get_connection, parse_json_field, utc_now_iso
from schemas.scene import ProjectCreate, ProjectResponse, ProjectUpdate, SceneState
from security import get_current_user

router = APIRouter(prefix="/api/projects", tags=["projects"])

RECOVERY_RETENTION_DAYS = 7


def ensure_deleted_projects_table() -> None:
    """Create the 7-day soft-delete recovery archive table and purge expired entries."""
    now_iso = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS deleted_projects (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                owner_email TEXT,
                name TEXT NOT NULL,
                description TEXT,
                scene_json TEXT,
                thumbnail_url TEXT,
                created_at TEXT,
                updated_at TEXT,
                deleted_at TEXT NOT NULL,
                purge_at TEXT NOT NULL
            )
            """
        )
        conn.execute("DELETE FROM deleted_projects WHERE purge_at <= ?", (now_iso,))
        conn.commit()


def _row_to_project(row) -> ProjectResponse:
    raw_scene = parse_json_field(row["scene_json"], default_empty_scene())
    return ProjectResponse(
        id=row["id"],
        user_id=row["user_id"],
        name=row["name"],
        description=row["description"],
        scene=SceneState.model_validate(raw_scene),
        thumbnail_url=row["thumbnail_url"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@router.get("", response_model=list[ProjectResponse])
def list_projects(current_user: dict = Depends(get_current_user)) -> list[ProjectResponse]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC",
            (current_user["id"],),
        ).fetchall()
    return [_row_to_project(r) for r in rows]


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, current_user: dict = Depends(get_current_user)) -> ProjectResponse:
    project_id = uuid.uuid4().hex
    now = utc_now_iso()
    scene_json = json.dumps(default_empty_scene())
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO projects (id, user_id, name, description, scene_json, thumbnail_url, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
            """,
            (project_id, current_user["id"], payload.name.strip(), payload.description.strip(), scene_json, now, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return _row_to_project(row)


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(project_id: str, current_user: dict = Depends(get_current_user)) -> ProjectResponse:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ? AND user_id = ?",
            (project_id, current_user["id"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return _row_to_project(row)


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    current_user: dict = Depends(get_current_user),
) -> ProjectResponse:
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT * FROM projects WHERE id = ? AND user_id = ?",
            (project_id, current_user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

        updates: list[str] = []
        params: list[object] = []

        if payload.name is not None:
            updates.append("name = ?")
            params.append(payload.name.strip())
        if payload.description is not None:
            updates.append("description = ?")
            params.append(payload.description.strip())
        if payload.scene is not None:
            updates.append("scene_json = ?")
            params.append(payload.scene.model_dump_json())
        if payload.thumbnail_url is not None:
            updates.append("thumbnail_url = ?")
            params.append(payload.thumbnail_url)

        if updates:
            updates.append("updated_at = ?")
            params.append(utc_now_iso())
            params.append(project_id)
            params.append(current_user["id"])
            conn.execute(
                f"UPDATE projects SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
                params,
            )
            conn.commit()

        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return _row_to_project(row)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: str, current_user: dict = Depends(get_current_user)) -> None:
    """Soft-delete a project into the 7-day recovery archive before permanent auto-purge."""
    ensure_deleted_projects_table()
    now_dt = datetime.now(timezone.utc)
    deleted_at = now_dt.isoformat()
    purge_at = (now_dt + timedelta(days=RECOVERY_RETENTION_DAYS)).isoformat()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ? AND user_id = ?",
            (project_id, current_user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
        conn.execute(
            """
            INSERT OR REPLACE INTO deleted_projects (
                id, user_id, owner_email, name, description, scene_json,
                thumbnail_url, created_at, updated_at, deleted_at, purge_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                row["id"],
                row["user_id"],
                current_user.get("email"),
                row["name"],
                row["description"],
                row["scene_json"],
                row["thumbnail_url"],
                row["created_at"],
                row["updated_at"],
                deleted_at,
                purge_at,
            ),
        )
        conn.execute("DELETE FROM projects WHERE id = ? AND user_id = ?", (project_id, current_user["id"]))
        conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
