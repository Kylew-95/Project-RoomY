"""
Room photo segmentation & inpainting service.

Objective:
  Extracts furniture masks (and optionally an empty-room plate) from an
  uploaded room photo. Uses a custom `SAM_API_URL` if set, otherwise falls
  back to Replicate (`meta/sam-2`) via `REPLICATE_API_TOKEN`.
"""
from __future__ import annotations

from typing import Any
import httpx

from config import settings
from services.replicate_service import _data_uri, guess_mime_type, replicate_is_configured, run_replicate_model


async def segment_and_inpaint_room(image_bytes: bytes, filename: str) -> dict[str, Any]:
    """
    Run SAM 2.1 furniture segmentation and empty-room inpainting.
    Prefers a custom SAM_API_URL when configured, otherwise falls back to Replicate (SAM 2)
    when REPLICATE_API_TOKEN is set.
    """
    if not settings.sam_api_url and not replicate_is_configured():
        return {
            "status": "unavailable",
            "furniture": [],
            "inpainted_background_url": None,
            "message": (
                "SAM 2.1 segmentation & inpainting endpoint is not configured. "
                "Add REPLICATE_API_TOKEN (recommended) or SAM_API_URL in backend/.env to extract furniture masks."
            ),
        }

    if not settings.sam_api_url and replicate_is_configured():
        output = await run_replicate_model(
            "meta/sam-2",
            {"image": _data_uri(image_bytes, guess_mime_type(filename))},
        )
        return {
            "status": "completed",
            "provider": "replicate",
            "furniture": output if isinstance(output, list) else [],
            "segmentation_output": output,
            "inpainted_background_url": None,
            "message": "SAM 2 segmentation completed via Replicate.",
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
