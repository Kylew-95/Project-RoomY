from __future__ import annotations

from typing import Any
import uuid
import httpx

from config import MODELS_DIR, settings


def get_active_3d_provider() -> tuple[str | None, str | None]:
    explicit = settings.image_to_3d_provider.strip().lower()
    if explicit == "tripo" and settings.tripo_api_key:
        return "tripo", settings.tripo_api_key
    if explicit == "meshy" and settings.meshy_api_key:
        return "meshy", settings.meshy_api_key
    if explicit == "rodin" and settings.rodin_api_key:
        return "rodin", settings.rodin_api_key

    if settings.tripo_api_key:
        return "tripo", settings.tripo_api_key
    if settings.meshy_api_key:
        return "meshy", settings.meshy_api_key
    if settings.rodin_api_key:
        return "rodin", settings.rodin_api_key
    return None, None


async def generate_glb_from_image(image_url: str, name: str = "furniture") -> dict[str, Any]:
    """
    Generate a .glb 3D mesh from a product image using Tripo, Meshy, or Rodin.
    Returns an explicit unavailable status if no Image-to-3D API key is configured.
    """
    provider, api_key = get_active_3d_provider()
    if not provider or not api_key:
        return {
            "status": "unavailable",
            "provider": None,
            "model_url": None,
            "message": (
                "Image-to-3D generation is not configured. "
                "Add TRIPO_API_KEY, MESHY_API_KEY, or RODIN_API_KEY to backend/.env to generate .glb meshes. "
                "Scraped dimensions and reference image can still be placed as a scaled proxy box."
            ),
        }

    try:
        if provider == "meshy":
            return await _run_meshy(image_url=image_url, api_key=api_key, name=name)
        if provider == "tripo":
            return await _run_tripo(image_url=image_url, api_key=api_key)
        return {
            "status": "unavailable",
            "provider": provider,
            "model_url": None,
            "message": f"Provider '{provider}' adapter requires account endpoint configuration.",
        }
    except Exception as exc:
        return {
            "status": "failed",
            "provider": provider,
            "model_url": None,
            "message": f"Image-to-3D request failed: {exc}",
        }


async def _run_meshy(*, image_url: str, api_key: str, name: str) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=30.0) as client:
        create_res = await client.post(
            "https://api.meshy.ai/openapi/v1/image-to-3d",
            headers=headers,
            json={"image_url": image_url, "enable_pbr": True, "should_remesh": True},
        )
        create_res.raise_for_status()
        task_id = create_res.json().get("result")
        return {
            "status": "queued",
            "provider": "meshy",
            "task_id": task_id,
            "model_url": None,
            "message": f"Meshy Image-to-3D job queued for '{name}' (task {task_id}).",
        }


async def _run_tripo(*, image_url: str, api_key: str) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    body = {
        "input": image_url,
        "model": "v3.5-20261108",
    }
    print(f"[tripo] POST image-to-model image_url={image_url}", flush=True)
    async with httpx.AsyncClient(timeout=30.0) as client:
        res = await client.post(
            "https://openapi.tripo3d.ai/v3/generation/image-to-model",
            headers=headers,
            json=body,
        )
        print(f"[tripo] create status={res.status_code} body={res.text[:500]}", flush=True)
        if res.status_code >= 400:
            raise RuntimeError(f"Tripo HTTP {res.status_code}: {res.text[:300]}")
        data = res.json()
        task_id = (data.get("data") or {}).get("task_id")
        if not task_id:
            raise RuntimeError(f"Tripo v3 did not return a task_id: {data}")
        return {
            "status": "queued",
            "provider": "tripo",
            "task_id": task_id,
            "model_url": None,
            "message": f"Tripo Image-to-3D job queued (task {task_id}).",
        }


async def poll_tripo_task(task_id: str) -> dict[str, Any]:
    """Poll a Tripo v3 task and download the completed .glb locally."""
    api_key = settings.tripo_api_key.strip()
    if not api_key:
        return {
            "status": "unavailable",
            "progress": 0,
            "model_url": None,
            "message": "TRIPO_API_KEY is not configured on the backend.",
        }

    headers = {"Authorization": f"Bearer {api_key}"}
    async with httpx.AsyncClient(timeout=30.0) as client:
        res = await client.get(
            f"https://openapi.tripo3d.ai/v3/tasks/{task_id}",
            headers=headers,
        )
        res.raise_for_status()
        payload = res.json()

    task = payload.get("data") or {}
    status = task.get("status", "unknown")
    progress = int(task.get("progress") or 0)

    if status == "success":
        remote_glb = (task.get("output") or {}).get("model_url")
        if not remote_glb:
            return {
                "status": "failed",
                "progress": progress,
                "model_url": None,
                "message": "Tripo task succeeded but returned no model_url.",
            }
        # Download locally so the short-lived signed URL doesn't expire
        async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
            glb_res = await client.get(remote_glb)
            glb_res.raise_for_status()
            local_url = await save_uploaded_glb(glb_res.content, f"tripo_{task_id}.glb")
        return {
            "status": "completed",
            "progress": 100,
            "model_url": local_url,
            "message": "3D mesh generated and loaded!",
        }

    if status in ("failed", "cancelled", "banned", "expired"):
        return {
            "status": "failed",
            "progress": progress,
            "model_url": None,
            "message": f"Tripo 3D task {status}.",
        }

    return {
        "status": "running",
        "progress": progress,
        "model_url": None,
        "message": f"Generating 3D mesh... {progress}%",
    }


async def save_uploaded_glb(data: bytes, original_filename: str) -> str:
    safe_id = uuid.uuid4().hex[:12]
    suffix = ".glb" if original_filename.lower().endswith(".glb") else ".gltf"
    filename = f"model_{safe_id}{suffix}"
    target = MODELS_DIR / filename
    target.write_bytes(data)
    return f"/static/models/{filename}"
