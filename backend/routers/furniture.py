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
    url_str = str(payload.url)
    print(f"[scrape-furniture] start url={url_str} generate_3d={payload.generate_3d}", flush=True)
    try:
        product = await scrape_product_url(url_str)
    except Exception as exc:
        print(f"[scrape-furniture] scrape FAILED url={url_str} err={exc}", flush=True)
        raise HTTPException(status_code=502, detail=f"Failed to scrape product URL: {exc}") from exc

    print(
        f"[scrape-furniture] scraped name={product.get('name')!r} "
        f"image_url={product.get('image_url')!r} "
        f"dims=({product.get('width_m')}, {product.get('depth_m')}, {product.get('height_m')})",
        flush=True,
    )

    mesh_result = None
    if payload.generate_3d and product.get("image_url"):
        mesh_result = await generate_glb_from_image(
            image_url=product["image_url"],
            name=product.get("name") or "furniture",
        )
        print(f"[scrape-furniture] mesh_result={mesh_result}", flush=True)
    elif payload.generate_3d:
        mesh_result = {
            "status": "unavailable",
            "provider": None,
            "model_url": None,
            "message": "No product image was found on that page for Image-to-3D generation.",
        }
        print(f"[scrape-furniture] no image_url found for {url_str}", flush=True)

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
    if len(data) > 100 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 100 MB limit.")
    model_url = await save_uploaded_glb(data, name)
    return {"model_url": model_url, "filename": name}
