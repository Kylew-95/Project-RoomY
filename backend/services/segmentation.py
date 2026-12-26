from __future__ import annotations

from typing import Any
import httpx

from config import settings


async def segment_and_inpaint_room(image_bytes: bytes, filename: str) -> dict[str, Any]:
    """
    Run SAM 2.1 furniture segmentation and empty-room inpainting against the configured endpoint.
    Returns an explicit unavailable status when SAM_API_URL is not configured.
    """
    if not settings.sam_api_url:
        return {
            "status": "unavailable",
            "furniture": [],
            "inpainted_background_url": None,
            "message": (
                "SAM 2.1 segmentation & inpainting endpoint is not configured. "
                "Set SAM_API_URL and SAM_API_KEY in backend/.env to extract furniture masks and an empty room plate."
            ),
        }

    headers = {}
    if settings.sam_api_key:
        headers["Authorization"] = f"Bearer {settings.sam_api_key}"

    async with httpx.AsyncClient(timeout=90.0) as client:
        res = await client.post(
            settings.sam_api_url,
            headers=headers,
            files={"file": (filename, image_bytes)},
        )
        res.raise_for_status()
        data = res.json()

    return {
        "status": "completed",
        "furniture": data.get("furniture", []),
        "inpainted_background_url": data.get("inpainted_background_url"),
        "message": "SAM 2.1 segmentation and inpainting completed.",
    }
