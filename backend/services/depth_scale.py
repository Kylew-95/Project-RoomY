from __future__ import annotations

from typing import Any
import httpx

from config import settings


async def estimate_metric_depth_and_scale(image_bytes: bytes, filename: str) -> dict[str, Any]:
    """
    Estimate metric depth and reference-object scale (doors, sockets, counters).
    Uses configured Depth Pro / Metric3D API when available; never fabricates geometry.
    """
    if not settings.depth_api_url:
        return {
            "status": "unavailable",
            "scale_mode": "design",
            "scale_confidence_margin_pct": 10.0,
            "references": [],
            "message": (
                "Metric depth estimation service is not configured. "
                "Set DEPTH_API_URL (Depth Pro / Metric3D endpoint) and DEPTH_API_KEY in backend/.env. "
                "In Design Mode, auto-scaling assumes ±5–15% margin; switch to Exact Fit to lock verified dimensions."
            ),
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
