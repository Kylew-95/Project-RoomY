from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, HttpUrl

from services.image_to_3d import generate_glb_from_image, poll_tripo_task, save_uploaded_glb
from services.scraper import scrape_product_url

router = APIRouter(prefix="/api", tags=["furniture"])


class ScrapeFurnitureRequest(BaseModel):
    url: HttpUrl
    generate_3d: bool = True


@router.post("/scrape-furniture")
async def scrape_furniture(payload: ScrapeFurnitureRequest) -> dict:
    try:
        product = await scrape_product_url(str(payload.url))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to scrape product URL: {exc}") from exc

    mesh_result = None
    if payload.generate_3d and product.get("image_url"):
        mesh_result = await generate_glb_from_image(
            image_url=product["image_url"],
            name=product.get("name") or "furniture",
        )
    elif payload.generate_3d:
        mesh_result = {
            "status": "unavailable",
            "provider": None,
            "model_url": None,
            "message": "No product image was found on that page for Image-to-3D generation.",
        }

    return {
        "product": product,
        "mesh": mesh_result,
    }


@router.get("/furniture/tripo-task/{task_id}")
async def get_tripo_task(task_id: str) -> dict:
    try:
        return await poll_tripo_task(task_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to poll Tripo task: {exc}") from exc


@router.post("/furniture/upload-glb")
async def upload_glb(file: UploadFile = File(...)) -> dict:
    name = file.filename or "model.glb"
    if not name.lower().endswith((".glb", ".gltf")):
        raise HTTPException(status_code=400, detail="Only .glb or .gltf files are supported.")
    data = await file.read()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 50 MB limit.")
    model_url = await save_uploaded_glb(data, name)
    return {"model_url": model_url, "filename": name}
