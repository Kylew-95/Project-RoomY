from __future__ import annotations

import io
import uuid
from typing import Any

import httpx
import numpy as np
from PIL import Image, ImageFilter

from config import MATERIALS_DIR


def _make_seamless_tile(img: Image.Image, size: int = 512) -> Image.Image:
    """Create a seamless tileable RGB image using offset cross-fading."""
    rgb = img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(rgb, dtype=np.float32)

    # Shifted copy wrapped by half tile in both axes
    shifted = np.roll(np.roll(arr, size // 2, axis=0), size // 2, axis=1)

    # Smooth diamond/cosine weight favoring original center and shifted edges
    axis = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    wx = np.cos(axis * np.pi * 0.5) ** 2
    wy = np.cos(axis * np.pi * 0.5) ** 2
    weight = np.outer(wy, wx)[:, :, None]

    blended = arr * weight + shifted * (1.0 - weight)
    return Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8), mode="RGB")


def _generate_normal_map(albedo: Image.Image, strength: float = 2.4) -> Image.Image:
    """Compute a tangent-space normal map from grayscale luminance gradients."""
    gray = np.asarray(albedo.convert("L").filter(ImageFilter.GaussianBlur(radius=0.6)), dtype=np.float32) / 255.0

    # Periodic differences keep edges seamless across UV tiling
    dx = (np.roll(gray, -1, axis=1) - np.roll(gray, 1, axis=1)) * strength
    dy = (np.roll(gray, -1, axis=0) - np.roll(gray, 1, axis=0)) * strength
    dz = np.ones_like(gray)

    length = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-8
    nx = (-dx / length) * 0.5 + 0.5
    ny = (-dy / length) * 0.5 + 0.5
    nz = (dz / length) * 0.5 + 0.5

    normal = np.stack([nx, ny, nz], axis=-1)
    return Image.fromarray(np.clip(normal * 255.0, 0, 255).astype(np.uint8), mode="RGB")


def _generate_roughness_map(albedo: Image.Image) -> Image.Image:
    """Estimate a subtle PBR roughness map (darker crevices = rougher, bright highlights = smoother)."""
    gray = np.asarray(albedo.convert("L"), dtype=np.float32) / 255.0
    rough = 0.85 - (gray * 0.45)
    rough_u8 = np.clip(rough * 255.0, 60, 240).astype(np.uint8)
    return Image.fromarray(rough_u8, mode="L")


async def generate_pbr_from_bytes(image_bytes: bytes, label: str = "flooring") -> dict[str, Any]:
    """Generate seamless albedo, normal, and roughness PNG maps saved under static/materials."""
    with Image.open(io.BytesIO(image_bytes)) as src:
        albedo = _make_seamless_tile(src, size=512)

    normal = _generate_normal_map(albedo, strength=2.6)
    roughness = _generate_roughness_map(albedo)

    material_id = uuid.uuid4().hex[:12]
    albedo_name = f"{material_id}_albedo.png"
    normal_name = f"{material_id}_normal.png"
    roughness_name = f"{material_id}_roughness.png"

    albedo.save(MATERIALS_DIR / albedo_name, format="PNG")
    normal.save(MATERIALS_DIR / normal_name, format="PNG")
    roughness.save(MATERIALS_DIR / roughness_name, format="PNG")

    # Estimate dominant average hex color for fallback tint / UI swatch preview
    mean_rgb = np.asarray(albedo, dtype=np.float32).mean(axis=(0, 1))
    base_hex = f"#{int(mean_rgb[0]):02x}{int(mean_rgb[1]):02x}{int(mean_rgb[2]):02x}"

    return {
        "id": material_id,
        "name": label,
        "base_color": base_hex,
        "albedo_url": f"/static/materials/{albedo_name}",
        "normal_url": f"/static/materials/{normal_name}",
        "roughness_url": f"/static/materials/{roughness_name}",
        "resolution": 512,
        "seamless": True,
    }


async def generate_pbr_from_url(source_url: str, label: str = "flooring") -> dict[str, Any]:
    headers = {"User-Agent": "Mozilla/5.0 (compatible; 3DRoomStudio/1.0)"}
    async with httpx.AsyncClient(follow_redirects=True, timeout=20.0, headers=headers) as client:
        res = await client.get(source_url)
        res.raise_for_status()
        content_type = res.headers.get("content-type", "")
        if "image" not in content_type and not source_url.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
            raise ValueError(f"URL did not return an image (content-type: {content_type}).")
        result = await generate_pbr_from_bytes(res.content, label=label)
        result["source_url"] = source_url
        return result
