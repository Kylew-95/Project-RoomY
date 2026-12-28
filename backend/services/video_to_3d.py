"""
Async walkthrough video-to-3D reconstruction job service.

Objective:
  Persists uploaded walkthrough videos, tracks background job progress in
  SQLite (`jobs` table), and submits reconstruction work to an external
  `VIDEO_RECON_API_URL` worker (VGGT / MASt3R-SLAM + SpatialLM).
"""
from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

import httpx

from config import UPLOADS_DIR, settings
from db import get_connection, utc_now_iso


def create_job(
    *,
    job_type: str,
    user_id: str | None = None,
    project_id: str | None = None,
    message: str = "Job queued",
) -> str:
    job_id = uuid.uuid4().hex
    now = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO jobs (id, user_id, project_id, job_type, status, progress, message, result_json, error, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'queued', 0, ?, NULL, NULL, ?, ?)
            """,
            (job_id, user_id, project_id, job_type, message, now, now),
        )
        conn.commit()
    return job_id


def update_job(
    job_id: str,
    *,
    status: str,
    progress: int,
    message: str,
    result: dict[str, Any] | None = None,
    error: str | None = None,
) -> None:
    now = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE jobs
            SET status = ?, progress = ?, message = ?, result_json = ?, error = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                status,
                progress,
                message,
                json.dumps(result) if result is not None else None,
                error,
                now,
                job_id,
            ),
        )
        conn.commit()


def get_job(job_id: str) -> dict[str, Any] | None:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if not row:
        return None
    result = json.loads(row["result_json"]) if row["result_json"] else None
    return {
        "id": row["id"],
        "job_type": row["job_type"],
        "status": row["status"],
        "progress": row["progress"],
        "message": row["message"],
        "result": result,
        "error": row["error"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def save_uploaded_video(data: bytes, original_filename: str) -> Path:
    suffix = Path(original_filename).suffix.lower() or ".mp4"
    filename = f"walkthrough_{uuid.uuid4().hex[:12]}{suffix}"
    target = UPLOADS_DIR / filename
    target.write_bytes(data)
    return target


async def run_video_reconstruction_job(job_id: str, video_path: Path, filename: str) -> None:
    """
    Async walkthrough video pipeline:
    1. Keyframe extraction
    2. VGGT / MASt3R-SLAM camera trajectory & point cloud
    3. SpatialLM parametric walls/openings/boxes + SAM 2.1 furniture extraction
    """
    try:
        update_job(job_id, status="running", progress=15, message="Video uploaded; checking reconstruction pipeline...")

        if not settings.video_recon_api_url:
            update_job(
                job_id,
                status="unavailable",
                progress=100,
                message=(
                    "Walkthrough video reconstruction is not configured. "
                    "Set VIDEO_RECON_API_URL (VGGT / MASt3R-SLAM + SpatialLM worker) and VIDEO_RECON_API_KEY in backend/.env."
                ),
                result={
                    "filename": filename,
                    "bytes": video_path.stat().st_size if video_path.exists() else 0,
                    "pipeline_steps": [
                        "keyframe_extraction",
                        "vggt_or_mast3r_slam",
                        "spatiallm_layout",
                        "sam_2_1_furniture",
                    ],
                },
            )
            return

        update_job(job_id, status="running", progress=35, message="Submitting video to VGGT/MASt3R-SLAM + SpatialLM worker...")
        headers = {}
        if settings.video_recon_api_key:
            headers["Authorization"] = f"Bearer {settings.video_recon_api_key}"

        async with httpx.AsyncClient(timeout=300.0) as client:
            with video_path.open("rb") as fh:
                res = await client.post(
                    settings.video_recon_api_url,
                    headers=headers,
                    files={"file": (filename, fh, "video/mp4")},
                )
                res.raise_for_status()
                payload = res.json()

        update_job(
            job_id,
            status="completed",
            progress=100,
            message="Walkthrough video reconstruction completed.",
            result=payload,
        )
    except Exception as exc:
        update_job(
            job_id,
            status="failed",
            progress=100,
            message="Walkthrough video reconstruction failed.",
            error=str(exc),
        )
