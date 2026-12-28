"""
Image-to-3D generation service (Tripo v3, Meshy, Rodin adapters).

Objective:
  Downloads a product photo, pads it to a clean square aspect ratio so wide or
  tall shots are never squashed, uploads it to the active 3D provider, and polls
  until the resulting `.glb` mesh is downloaded and texture-optimized.
"""
from __future__ import annotations

from io import BytesIO
from typing import Any
import uuid
import httpx

from config import MODELS_DIR, settings
from services.glb_optimizer import optimize_glb_textures


def pad_image_to_square(image_bytes: bytes, *, margin_ratio: float = 0.08) -> tuple[bytes, str, str]:
    """
    Preserve the input image's aspect ratio by centering it inside a square
    white canvas with a small breathing margin. Returns `(bytes, content_type, ext)`.
    Falls back gracefully if Pillow cannot decode the bytes.
    """
    try:
        from PIL import Image, ImageOps

        with Image.open(BytesIO(image_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA")

            w, h = img.size
            if w <= 0 or h <= 0:
                return image_bytes, "image/png", "png"

            longest = max(w, h)
            # Keep a small uniform margin so furniture edges aren't clipped at the canvas border.
            pad = int(round(longest * margin_ratio))
            canvas_size = max(longest + pad * 2, 512) if longest < 512 else longest + pad * 2

            # Cap extreme resolutions while maintaining aspect ratio to keep uploads fast.
            max_canvas = 2048
            if canvas_size > max_canvas:
                scale = max_canvas / float(canvas_size)
                canvas_size = max_canvas
                new_w = max(1, int(round(w * scale)))
                new_h = max(1, int(round(h * scale)))
                img = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
                w, h = img.size

            canvas = Image.new("RGB", (canvas_size, canvas_size), (255, 255, 255))
            offset_x = (canvas_size - w) // 2
            offset_y = (canvas_size - h) // 2
            if img.mode == "RGBA":
                canvas.paste(img, (offset_x, offset_y), mask=img.split()[3])
            else:
                canvas.paste(img, (offset_x, offset_y))

            out = BytesIO()
            canvas.save(out, format="PNG", optimize=True)
            return out.getvalue(), "image/png", "png"
    except Exception:
        return image_bytes, "image/png", "png"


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


async def _upload_image_to_tripo(*, client: httpx.AsyncClient, image_url: str, api_key: str) -> str:
    """Download a product image and upload it to Tripo v3 /files to obtain a file_token."""
    img_res = await client.get(
        image_url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
        follow_redirects=True,
    )
    print(
        f"[tripo] download image status={img_res.status_code} "
        f"content_type={img_res.headers.get('content-type')} bytes={len(img_res.content)}",
        flush=True,
    )
    if img_res.status_code >= 400:
        raise RuntimeError(f"Failed to download product image (HTTP {img_res.status_code}).")

    raw_content_type = (img_res.headers.get("content-type") or "image/png").split(";")[0].strip()
    upload_bytes, content_type, ext = pad_image_to_square(img_res.content)
    if upload_bytes is img_res.content:
        content_type = raw_content_type
        ext = "png"
        if "jpeg" in content_type or "jpg" in content_type:
            ext = "jpg"
        elif "webp" in content_type:
            ext = "webp"
    filename = f"product.{ext}"
    print(
        f"[tripo] padded upload bytes={len(upload_bytes)} (raw={len(img_res.content)}) content_type={content_type}",
        flush=True,
    )

    upload_res = await client.post(
        "https://openapi.tripo3d.ai/v3/files",
        headers={"Authorization": f"Bearer {api_key}"},
        files={"file": (filename, upload_bytes, content_type)},
    )
    print(f"[tripo] upload /v3/files status={upload_res.status_code} body={upload_res.text[:500]}", flush=True)
    if upload_res.status_code >= 400:
        raise RuntimeError(f"Tripo file upload HTTP {upload_res.status_code}: {upload_res.text[:300]}")
    upload_data = upload_res.json()
    file_token = (upload_data.get("data") or {}).get("file_token")
    if not file_token:
        raise RuntimeError(f"Tripo /v3/files did not return a file_token: {upload_data}")
    return file_token


async def _run_tripo(*, image_url: str, api_key: str) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    print(f"[tripo] POST image-to-model image_url={image_url}", flush=True)
    async with httpx.AsyncClient(timeout=45.0) as client:
        file_token = await _upload_image_to_tripo(client=client, image_url=image_url, api_key=api_key)
        body = {
            "input": file_token,
            "model": "v3.5-20261108",
            "face_limit": 10000,
            "texture_quality": "fast",
        }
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
        print(f"[tripo] poll task_id={task_id} status={res.status_code} body={res.text[:600]}", flush=True)
        if res.status_code >= 400:
            raise RuntimeError(f"Tripo poll HTTP {res.status_code}: {res.text[:300]}")
        payload = res.json()

    task = payload.get("data") or {}
    status = task.get("status", "unknown")
    progress = int(task.get("progress") or 0)

    if status == "success":
        output = task.get("output") or {}
        remote_glb = output.get("model_url")
        rendered_img = output.get("rendered_image_url")
        if not remote_glb:
            return {
                "status": "failed",
                "progress": progress,
                "model_url": None,
                "image_url": rendered_img,
                "message": f"Tripo task succeeded but returned no model_url. output={output}",
            }
        # Use a deterministic filename per Tripo task so polling/recovering never creates duplicate files
        target_name = f"tripo_{task_id}.glb"
        target_path = MODELS_DIR / target_name
        if target_path.exists() and target_path.stat().st_size > 0:
            # Automatically compress existing oversized GLBs (> 15 MB) in place
            existing_size = target_path.stat().st_size
            if existing_size > 15 * 1024 * 1024:
                try:
                    raw_bytes = target_path.read_bytes()
                    shrunk = optimize_glb_textures(raw_bytes, max_dim=1024, quality=80)
                    if len(shrunk) < len(raw_bytes):
                        target_path.write_bytes(shrunk)
                        print(
                            f"[glb_optimizer] shrunk {target_name}: {len(raw_bytes)} -> {len(shrunk)} bytes",
                            flush=True,
                        )
                except Exception as opt_exc:
                    print(f"[glb_optimizer] skipped {target_name}: {opt_exc}", flush=True)
            local_url = f"/static/models/{target_name}"
        else:
            async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
                glb_res = await client.get(remote_glb)
                glb_res.raise_for_status()
                raw_bytes = glb_res.content
                shrunk = optimize_glb_textures(raw_bytes, max_dim=1024, quality=80)
                target_path.write_bytes(shrunk)
                print(
                    f"[glb_optimizer] saved {target_name}: {len(raw_bytes)} -> {len(shrunk)} bytes",
                    flush=True,
                )
                local_url = f"/static/models/{target_name}"
        return {
            "status": "completed",
            "progress": 100,
            "model_url": local_url,
            "image_url": rendered_img,
            "message": "3D mesh generated and loaded!",
        }

    if status in ("failed", "cancelled", "banned", "expired"):
        detail = task.get("error") or task.get("error_msg") or task.get("message") or payload.get("message") or task
        return {
            "status": "failed",
            "progress": progress,
            "model_url": None,
            "message": f"Tripo 3D task {status}: {detail}",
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
