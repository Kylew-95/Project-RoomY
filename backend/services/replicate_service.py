"""
Replicate API client helper.

Objective:
  Provides a single, lightweight async wrapper around Replicate's HTTP API
  using `REPLICATE_API_TOKEN` so depth estimation, segmentation, and image
  editing/generation can all share one provider and billing account.
"""
from __future__ import annotations

import asyncio
import base64
from typing import Any

import httpx

from config import settings

REPLICATE_API_BASE = "https://api.replicate.com/v1"


def replicate_is_configured() -> bool:
    return bool(settings.replicate_api_token.strip())


def _data_uri(image_bytes: bytes, mime_type: str = "image/png") -> str:
    encoded = base64.b64encode(image_bytes).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def guess_mime_type(filename: str) -> str:
    lower = (filename or "").lower()
    if lower.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if lower.endswith(".webp"):
        return "image/webp"
    return "image/png"


async def run_replicate_model(
    model: str,
    input_payload: dict[str, Any],
    *,
    poll_interval_s: float = 1.5,
    timeout_s: float = 120.0,
) -> Any:
    """
    Call a hosted Replicate model via the HTTP API using REPLICATE_API_TOKEN.
    Supports both `owner/name` (latest version) and polls until completion.
    """
    token = settings.replicate_api_token.strip()
    if not token:
        raise RuntimeError("REPLICATE_API_TOKEN is not configured in backend/.env.")

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    url = f"{REPLICATE_API_BASE}/models/{model}/predictions"

    async with httpx.AsyncClient(timeout=timeout_s) as client:
        res = await client.post(url, headers=headers, json={"input": input_payload})
        res.raise_for_status()
        prediction = res.json()

        poll_url = (prediction.get("urls") or {}).get("get")
        status = prediction.get("status")
        elapsed = 0.0

        while status in ("starting", "processing") and poll_url and elapsed < timeout_s:
            await asyncio.sleep(poll_interval_s)
            elapsed += poll_interval_s
            poll_res = await client.get(poll_url, headers={"Authorization": f"Bearer {token}"})
            poll_res.raise_for_status()
            prediction = poll_res.json()
            status = prediction.get("status")

    if status != "succeeded":
        err = prediction.get("error") or f"Prediction ended with status '{status}'."
        raise RuntimeError(f"Replicate model '{model}' failed: {err}")

    return prediction.get("output")


async def run_flux_kontext_edit(
    *,
    prompt: str,
    image_url: str | None = None,
    image_bytes: bytes | None = None,
    filename: str = "image.png",
    aspect_ratio: str = "match_input_image",
    output_format: str = "png",
    safety_tolerance: int = 2,
) -> str | None:
    """Run black-forest-labs/flux-kontext-pro via Replicate and return the output image URL."""
    fmt = "jpg" if output_format.lower() in ("jpg", "jpeg") else "png"
    payload: dict[str, Any] = {
        "prompt": prompt,
        "aspect_ratio": aspect_ratio,
        "output_format": fmt,
        "safety_tolerance": safety_tolerance,
    }
    if image_bytes is not None:
        payload["input_image"] = _data_uri(image_bytes, guess_mime_type(filename))
    elif image_url:
        payload["input_image"] = image_url

    output = await run_replicate_model("black-forest-labs/flux-kontext-pro", payload)
    if isinstance(output, str):
        return output
    if isinstance(output, list) and output:
        return str(output[0])
    if isinstance(output, dict):
        return output.get("url")
    return None
