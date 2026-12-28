"""
2D floorplan parsing router.

Objective:
  Accepts an uploaded 2D architectural floorplan image and uses Gemini 2.5 Flash
  (`GEMINI_API_KEY`) to return structured JSON for parametric walls, doors, and
  windows centered near (0, 0) in meters.
"""
from __future__ import annotations

import base64
import json
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
import httpx

from config import settings
from security import get_current_user
from services.entitlements import PRO_AND_UP, consume_ai_credit, require_plan

router = APIRouter(prefix="/api", tags=["floorplan"])


@router.post("/parse-floorplan")
async def parse_floorplan(
    file: UploadFile = File(...),
    default_wall_height_m: float = Form(default=2.7),
    current_user: dict = Depends(get_current_user),
) -> dict:
    require_plan(current_user, PRO_AND_UP, "Floorplan-to-3D parsing")
    consume_ai_credit(current_user, amount=1)
    """
    Parse a 2D floorplan image into parametric walls, doors, and windows.
    Uses Gemini Vision when GEMINI_API_KEY is configured; otherwise returns explicit unavailable status.
    """
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file uploaded.")

    if not settings.gemini_api_key:
        return {
            "status": "unavailable",
            "walls": [],
            "message": (
                "Floorplan Vision LLM parser is not configured. "
                "Add GEMINI_API_KEY to backend/.env to automatically extract parametric walls, doors, and windows "
                "from 2D floorplans. You can also add walls manually inside the 3D studio."
            ),
        }

    b64_img = base64.b64encode(data).decode("utf-8")
    mime_type = file.content_type or "image/png"
    prompt = (
        "Analyze this 2D architectural floorplan and return ONLY valid JSON matching: "
        '{"walls":[{"id":"w1","x1":0,"z1":0,"x2":4.5,"z2":0,"height_m":'
        f"{default_wall_height_m}"
        ',"thickness_m":0.15,"openings":[{"id":"o1","type":"door","offset_m":1.0,"width_m":0.9,"height_m":2.1,"sill_height_m":0.0}]}],'
        '"scale_confidence_margin_pct":12}. '
        "Coordinates are in meters centered near (0,0). Do not invent rooms that are not in the image."
    )

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={settings.gemini_api_key}",
                json={
                    "contents": [
                        {
                            "parts": [
                                {"text": prompt},
                                {"inline_data": {"mime_type": mime_type, "data": b64_img}},
                            ]
                        }
                    ],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
            )
            res.raise_for_status()
            body = res.json()
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Floorplan parsing failed: {exc}") from exc

    return {
        "status": "completed",
        "walls": parsed.get("walls", []),
        "scale_confidence_margin_pct": parsed.get("scale_confidence_margin_pct", 12),
        "message": "Floorplan parsed into parametric wall segments.",
    }
