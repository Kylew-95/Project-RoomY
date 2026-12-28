"""
Metric depth & scale estimation service for uploaded room photos.

Objective:
  Infers real-world room dimensions and reference-object scale (doors, sockets,
  counters) from a room photo. Uses a custom `DEPTH_API_URL` if set, otherwise
  falls back to Replicate (`ibrahimpenekli/depth-pro`) via `REPLICATE_API_TOKEN`.
"""
from __future__ import annotations

from typing import Any
import httpx

from config import settings
from services.replicate_service import _data_uri, guess_mime_type, replicate_is_configured, run_replicate_model


async def estimate_metric_depth_and_scale(image_bytes: bytes, filename: str) -> dict[str, Any]:
    """
    Estimate metric depth and reference-object scale (doors, sockets, counters).
    Prefers a custom DEPTH_API_URL when configured, otherwise falls back to Replicate (Depth Pro)
    when REPLICATE_API_TOKEN is set. Never fabricates geometry.
    """
    if not settings.depth_api_url and not replicate_is_configured():
        return {
            "status": "unavailable",
            "scale_mode": "design",
            "scale_confidence_margin_pct": 10.0,
            "references": [],
            "message": (
                "Metric depth estimation service is not configured. "
                "Add REPLICATE_API_TOKEN (recommended) or DEPTH_API_URL in backend/.env. "
                "In Design Mode, auto-scaling assumes ±5–15% margin; switch to Exact Fit to lock verified dimensions."
            ),
        }

    if not settings.depth_api_url and replicate_is_configured():
        output = await run_replicate_model(
            "ibrahimpenekli/depth-pro",
            {"image": _data_uri(image_bytes, guess_mime_type(filename))},
        )
        return {
            "status": "completed",
            "provider": "replicate",
            "scale_mode": "design",
            "scale_confidence_margin_pct": 10.0,
            "references": [],
            "depth_output": output,
            "message": "Metric depth estimation completed via Replicate.",
        }

    headers = {}
    if settings.depth_api_key:
        headers["Authorization"] = f"Bearer {settings.depth_api_key}"

    async with httpx.AsyncClient(timeout=60.0) as client:
        res = await client.post(
            settings.depth_api_url,
            headers=headers,
            files={"file": (filename, image_bytes)},
        )
        res.raise_for_status()
        data = res.json()

    return {
        "status": "completed",
        "scale_mode": "design",
        "scale_confidence_margin_pct": data.get("margin_pct", 10.0),
        "references": data.get("references", []),
        "room_bounds_m": data.get("room_bounds_m"),
        "walls": data.get("walls", []),
        "message": "Depth and reference-object scale estimation completed.",
    }


def compute_exact_fit_scale_factor(references: list[dict[str, Any]]) -> float | None:
    """Compute a verified scale multiplier from user-measured reference dimensions."""
    ratios: list[float] = []
    for ref in references:
        measured = ref.get("measured_m")
        estimated = ref.get("estimated_m")
        if measured and estimated and measured > 0 and estimated > 0:
            ratios.append(float(measured) / float(estimated))
    if not ratios:
        return None
    return round(sum(ratios) / len(ratios), 6)
