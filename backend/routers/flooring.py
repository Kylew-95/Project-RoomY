from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from services.pbr_generator import generate_pbr_from_bytes, generate_pbr_from_url

router = APIRouter(prefix="/api/flooring", tags=["flooring"])


@router.post("/from-source")
async def flooring_from_source(
    file: UploadFile | None = File(default=None),
    source_url: str | None = Form(default=None),
    name: str = Form(default="Custom Flooring"),
) -> dict:
    """Generate seamless tileable albedo, normal, and roughness PBR maps from a swatch image or URL."""
    if file is not None:
        data = await file.read()
        if not data:
            raise HTTPException(status_code=400, detail="Uploaded swatch image is empty.")
        try:
            return await generate_pbr_from_bytes(data, label=name)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not process flooring image: {exc}") from exc

    if source_url:
        try:
            return await generate_pbr_from_url(source_url.strip(), label=name)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Could not fetch flooring swatch URL: {exc}") from exc

    raise HTTPException(status_code=400, detail="Provide either a swatch image file or a source_url.")
