#!/usr/bin/env python3
"""
RoomY 3D Asset Conversion Pipeline (assets/convert_to_glb.py)

Automatically detects and converts common 3D asset formats into Three.js-ready
binary glTF (.glb) files.

Supported input formats:
  .fbx, .obj, .stl, .ply, .dae, .usd, .usda, .usdc, .usdz, .gltf

Conversion backends (auto-selected in priority order):
  1. Blender headless CLI (`blender --background --python-expr ...`)
     Best quality — preserves PBR materials, textures, hierarchy, and Y-up orientation.
  2. FBX2glTF CLI (`fbx2gltf`) for .fbx inputs when Blender is not installed.
  3. trimesh (Python) fallback for .obj, .stl, .ply, and .gltf.

Examples:
  python assets/convert_to_glb.py sofa.fbx
  python assets/convert_to_glb.py ./raw_models --output ./glb_out
  python assets/convert_to_glb.py chair.obj --scale 0.01 --overwrite
  python assets/convert_to_glb.py ./raw_models --dry-run
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

SUPPORTED_EXTENSIONS: set[str] = {
    ".fbx",
    ".obj",
    ".stl",
    ".ply",
    ".dae",
    ".usd",
    ".usda",
    ".usdc",
    ".usdz",
    ".gltf",
}


def find_blender() -> str | None:
    found = shutil.which("blender")
    if found:
        return found
    # Common Windows / macOS install locations
    candidates = [
        Path(r"C:\Program Files\Blender Foundation\Blender 4.3\blender.exe"),
        Path(r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe"),
        Path(r"C:\Program Files\Blender Foundation\Blender 4.1\blender.exe"),
        Path(r"C:\Program Files\Blender Foundation\Blender 4.0\blender.exe"),
        Path("/Applications/Blender.app/Contents/MacOS/Blender"),
    ]
    for path in candidates:
        if path.exists():
            return str(path)
    return None


def find_fbx2gltf() -> str | None:
    return shutil.which("fbx2gltf") or shutil.which("FBX2glTF")


def convert_with_blender(
    blender_bin: str,
    src: Path,
    dst: Path,
    *,
    scale: float = 1.0,
    y_up: bool = True,
) -> None:
    ext = src.suffix.lower()
    src_s = str(src.resolve()).replace("\\", "/")
    dst_s = str(dst.resolve()).replace("\\", "/")

    if ext == ".fbx":
        import_stmt = f'bpy.ops.import_scene.fbx(filepath="{src_s}", global_scale={scale})'
    elif ext == ".obj":
        import_stmt = f'bpy.ops.wm.obj_import(filepath="{src_s}", global_scale={scale})'
    elif ext == ".stl":
        import_stmt = f'bpy.ops.wm.stl_import(filepath="{src_s}", global_scale={scale})'
    elif ext == ".ply":
        import_stmt = f'bpy.ops.wm.ply_import(filepath="{src_s}", global_scale={scale})'
    elif ext == ".dae":
        import_stmt = f'bpy.ops.wm.collada_import(filepath="{src_s}")'
    elif ext in {".usd", ".usda", ".usdc", ".usdz"}:
        import_stmt = f'bpy.ops.wm.usd_import(filepath="{src_s}", scale={scale})'
    elif ext == ".gltf":
        import_stmt = f'bpy.ops.import_scene.gltf(filepath="{src_s}")'
    else:
        raise ValueError(f"Unsupported extension for Blender import: {ext}")

    py_expr = (
        "import bpy; "
        "bpy.ops.wm.read_factory_settings(use_empty=True); "
        f"{import_stmt}; "
        f'bpy.ops.export_scene.gltf(filepath="{dst_s}", export_format="GLB", '
        f"export_yup={str(bool(y_up))}, export_apply=True, export_texcoords=True, "
        "export_normals=True, export_materials='EXPORT')"
    )

    dst.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [blender_bin, "--background", "--python-expr", py_expr],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0 or not dst.exists():
        raise RuntimeError(
            f"Blender conversion failed for {src.name} (exit {result.returncode}):\n"
            f"{result.stderr or result.stdout}"
        )


def convert_with_fbx2gltf(tool_bin: str, src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    out_stem = str(dst.with_suffix(""))
    result = subprocess.run(
        [tool_bin, "-b", "-i", str(src), "-o", out_stem],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0 or not dst.exists():
        raise RuntimeError(
            f"FBX2glTF failed for {src.name} (exit {result.returncode}):\n"
            f"{result.stderr or result.stdout}"
        )


def convert_with_trimesh(src: Path, dst: Path, *, scale: float = 1.0) -> None:
    try:
        import trimesh  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Neither Blender nor trimesh is available. Install Blender (recommended) or `pip install trimesh`."
        ) from exc

    mesh = trimesh.load(str(src), force="scene")
    if scale != 1.0:
        mesh.apply_scale(scale)
    dst.parent.mkdir(parents=True, exist_ok=True)
    mesh.export(str(dst), file_type="glb")


def convert_file(
    src: Path,
    dst: Path,
    *,
    blender_bin: str | None,
    fbx2gltf_bin: str | None,
    scale: float,
    y_up: bool,
    overwrite: bool,
    dry_run: bool,
) -> str:
    if dst.exists() and not overwrite:
        return f"SKIP (exists): {dst}"

    ext = src.suffix.lower()
    if blender_bin:
        engine = "blender"
    elif ext == ".fbx" and fbx2gltf_bin:
        engine = "fbx2gltf"
    elif ext in {".obj", ".stl", ".ply", ".gltf"}:
        engine = "trimesh"
    else:
        raise RuntimeError(
            f"No converter available for {ext}. Install Blender (recommended) "
            f"or FBX2glTF (for .fbx)."
        )

    if dry_run:
        return f"DRY-RUN [{engine}]: {src} -> {dst}"

    if engine == "blender" and blender_bin:
        convert_with_blender(blender_bin, src, dst, scale=scale, y_up=y_up)
    elif engine == "fbx2gltf" and fbx2gltf_bin:
        convert_with_fbx2gltf(fbx2gltf_bin, src, dst)
    else:
        convert_with_trimesh(src, dst, scale=scale)

    size_kb = dst.stat().st_size / 1024
    return f"OK [{engine}]: {src.name} -> {dst} ({size_kb:.1f} KB)"


def collect_inputs(target: Path) -> list[tuple[Path, Path]]:
    """Return list of (src_file, relative_path) tuples."""
    if target.is_file():
        if target.suffix.lower() not in SUPPORTED_EXTENSIONS:
            raise ValueError(
                f"Unsupported file type '{target.suffix}'. Supported: {sorted(SUPPORTED_EXTENSIONS)}"
            )
        return [(target, Path(target.name))]
    if target.is_dir():
        items: list[tuple[Path, Path]] = []
        for p in sorted(target.rglob("*")):
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS:
                items.append((p, p.relative_to(target)))
        return items
    raise FileNotFoundError(f"Input path not found: {target}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Convert FBX, OBJ, STL, PLY, DAE, USD, and glTF 3D assets to Three.js-ready .glb files."
    )
    parser.add_argument("input", type=Path, help="Input 3D file or folder for batch conversion.")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Output .glb file (for single input) or output folder (for directory input).",
    )
    parser.add_argument(
        "--scale",
        type=float,
        default=1.0,
        help="Uniform import scale multiplier (e.g. 0.01 for cm->m). Default: 1.0",
    )
    parser.add_argument(
        "--no-y-up",
        action="store_true",
        help="Disable automatic Y-up export (Three.js expects Y-up by default).",
    )
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing .glb outputs.")
    parser.add_argument("--dry-run", action="store_true", help="Preview conversions without writing files.")
    args = parser.parse_args()

    blender_bin = find_blender()
    fbx2gltf_bin = find_fbx2gltf()
    print(f"Converters detected — Blender: {blender_bin or 'not found'}, FBX2glTF: {fbx2gltf_bin or 'not found'}")

    inputs = collect_inputs(args.input)
    if not inputs:
        print("No supported 3D asset files found.")
        return 0

    failures = 0
    for src, rel in inputs:
        if args.input.is_file():
            dst = args.output if args.output else src.with_suffix(".glb")
        else:
            out_dir = args.output if args.output else args.input / "glb_out"
            dst = (out_dir / rel).with_suffix(".glb")

        try:
            msg = convert_file(
                src,
                dst,
                blender_bin=blender_bin,
                fbx2gltf_bin=fbx2gltf_bin,
                scale=args.scale,
                y_up=not args.no_y_up,
                overwrite=args.overwrite,
                dry_run=args.dry_run,
            )
            print(msg)
        except Exception as exc:
            failures += 1
            print(f"ERROR: {src} -> {exc}", file=sys.stderr)

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
