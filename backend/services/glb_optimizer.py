from __future__ import annotations

import io
import json
import struct
from typing import Any

from PIL import Image

GLB_MAGIC = 0x46546C67  # b"glTF"
CHUNK_TYPE_JSON = 0x4E4F534A  # b"JSON"
CHUNK_TYPE_BIN = 0x004E4942  # b"BIN\0"


def _pad4(data: bytes, pad_byte: bytes) -> bytes:
    rem = len(data) % 4
    if rem == 0:
        return data
    return data + pad_byte * (4 - rem)


def optimize_glb_textures(glb_bytes: bytes, max_dim: int = 1024, quality: int = 82) -> bytes:
    """
    Shrink embedded textures inside a GLB v2 binary using Pillow while keeping
    geometry, UVs, and materials intact. Falls back safely to the original bytes
    if the file is malformed or already smaller.
    """
    if len(glb_bytes) < 20:
        return glb_bytes

    magic, version, total_len = struct.unpack_from("<III", glb_bytes, 0)
    if magic != GLB_MAGIC or version != 2 or total_len > len(glb_bytes):
        return glb_bytes

    offset = 12
    json_chunk: bytes | None = None
    bin_chunk: bytes | None = None

    while offset + 8 <= total_len:
        chunk_len, chunk_type = struct.unpack_from("<II", glb_bytes, offset)
        offset += 8
        chunk_data = glb_bytes[offset : offset + chunk_len]
        offset += chunk_len
        if chunk_type == CHUNK_TYPE_JSON:
            json_chunk = chunk_data
        elif chunk_type == CHUNK_TYPE_BIN:
            bin_chunk = chunk_data

    if json_chunk is None or bin_chunk is None:
        return glb_bytes

    try:
        gltf: dict[str, Any] = json.loads(json_chunk.decode("utf-8"))
    except Exception:
        return glb_bytes

    images = gltf.get("images")
    buffer_views = gltf.get("bufferViews")
    buffers = gltf.get("buffers")
    if not images or not buffer_views or not buffers:
        return glb_bytes

    # Map bufferView index -> replacement bytes for embedded images
    replacements: dict[int, tuple[bytes, str]] = {}
    for img_entry in images:
        bv_idx = img_entry.get("bufferView")
        if bv_idx is None or not isinstance(bv_idx, int) or bv_idx >= len(buffer_views):
            continue
        bv = buffer_views[bv_idx]
        if bv.get("buffer", 0) != 0:
            continue
        byte_offset = int(bv.get("byteOffset", 0))
        byte_length = int(bv.get("byteLength", 0))
        raw = bin_chunk[byte_offset : byte_offset + byte_length]
        if not raw:
            continue

        try:
            with Image.open(io.BytesIO(raw)) as pil_img:
                w, h = pil_img.size
                has_alpha = pil_img.mode in ("RGBA", "LA") or (
                    pil_img.mode == "P" and "transparency" in pil_img.info
                )
                resized = pil_img
                if max(w, h) > max_dim:
                    scale = max_dim / float(max(w, h))
                    new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
                    resized = pil_img.resize(new_size, Image.Resampling.LANCZOS)

                out_buf = io.BytesIO()
                if has_alpha:
                    resized = resized.convert("RGBA")
                    resized.save(out_buf, format="WEBP", quality=quality, method=4)
                    new_mime = "image/webp"
                else:
                    resized = resized.convert("RGB")
                    resized.save(out_buf, format="JPEG", quality=quality, optimize=True)
                    new_mime = "image/jpeg"

                candidate = out_buf.getvalue()
                if len(candidate) < len(raw):
                    replacements[bv_idx] = (candidate, new_mime)
        except Exception:
            continue

    if not replacements:
        return glb_bytes

    # Rebuild BIN chunk with 4-byte alignment per bufferView
    new_bin = bytearray()
    for idx, bv in enumerate(buffer_views):
        if bv.get("buffer", 0) != 0:
            continue
        if idx in replacements:
            data_bytes, _ = replacements[idx]
        else:
            start = int(bv.get("byteOffset", 0))
            length = int(bv.get("byteLength", 0))
            data_bytes = bin_chunk[start : start + length]

        # Align start offset to 4 bytes
        pad_needed = (-len(new_bin)) % 4
        if pad_needed:
            new_bin.extend(b"\x00" * pad_needed)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(data_bytes)
        new_bin.extend(data_bytes)

    # Update MIME types on replaced image entries
    for img_entry in images:
        bv_idx = img_entry.get("bufferView")
        if bv_idx in replacements:
            img_entry["mimeType"] = replacements[bv_idx][1]

    # Note: image/webp extension support is universal in modern Three.js GLTFLoader,
    # and we don't mutate required extensions.
    buffers[0]["byteLength"] = len(new_bin)

    new_json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    new_bin_bytes = _pad4(bytes(new_bin), b"\x00")
    new_total_len = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin_bytes)

    if new_total_len >= len(glb_bytes):
        return glb_bytes

    header = struct.pack("<III", GLB_MAGIC, 2, new_total_len)
    json_header = struct.pack("<II", len(new_json_bytes), CHUNK_TYPE_JSON)
    bin_header = struct.pack("<II", len(new_bin_bytes), CHUNK_TYPE_BIN)
    return header + json_header + new_json_bytes + bin_header + new_bin_bytes
