"use client";

import React, { useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { Download, Lock, RefreshCw, Upload } from "lucide-react";

const SUPPORTED_MODEL_EXTS = ["glb", "gltf", "fbx", "obj", "dae", "stl", "ply"];
const SUPPORTED_EXTS = new Set(["zip", ...SUPPORTED_MODEL_EXTS]);

const SCALE_PRESETS = [
  { label: "1.0× (meters)", value: 1 },
  { label: "0.01× (cm → m)", value: 0.01 },
  { label: "0.001× (mm → m)", value: 0.001 },
  { label: "0.0254× (in → m)", value: 0.0254 },
];

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  tga: "image/tga",
  mtl: "text/plain",
  obj: "text/plain",
  gltf: "model/gltf+json",
  glb: "model/gltf-binary",
  bin: "application/octet-stream",
  fbx: "application/octet-stream",
  dae: "application/xml",
  stl: "application/octet-stream",
  ply: "application/octet-stream",
};

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp"]);

function normKey(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\/+/, "").toLowerCase();
}

function baseKey(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return (parts[parts.length - 1] || "").toLowerCase();
}

function stemKey(path: string): string {
  return baseKey(path).replace(/\.[^.]+$/, "");
}

async function waitForTexturesToDecode(root: THREE.Object3D, timeoutMs = 8000): Promise<void> {
  const textures = new Set<THREE.Texture>();
  const mapKeys = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"] as const;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const anyMat = m as unknown as Record<string, unknown>;
      for (const k of mapKeys) {
        const tex = anyMat[k];
        if (tex && typeof tex === "object" && (tex as THREE.Texture).isTexture) {
          textures.add(tex as THREE.Texture);
        }
      }
    }
  });

  if (textures.size === 0) return;

  const waitOne = (tex: THREE.Texture) =>
    new Promise<void>((resolve) => {
      const img = tex.image as
        | (HTMLImageElement & { complete?: boolean; naturalWidth?: number; decode?: () => Promise<void> })
        | { width?: number; height?: number }
        | undefined;
      if (!img) {
        resolve();
        return;
      }
      if ("naturalWidth" in img && img.complete) {
        if ((img.naturalWidth ?? 0) > 0) {
          tex.needsUpdate = true;
          resolve();
          return;
        }
      }
      if ("width" in img && !("addEventListener" in img)) {
        resolve();
        return;
      }
      const el = img as HTMLImageElement;
      if (typeof el.addEventListener !== "function") {
        resolve();
        return;
      }
      if (el.complete && el.naturalWidth > 0) {
        tex.needsUpdate = true;
        resolve();
        return;
      }
      const done = () => {
        el.removeEventListener("load", done);
        el.removeEventListener("error", done);
        tex.needsUpdate = true;
        resolve();
      };
      el.addEventListener("load", done);
      el.addEventListener("error", done);
    });

  await Promise.race([
    Promise.all(Array.from(textures).map(waitOne)).then(() => undefined),
    new Promise<void>((res) => setTimeout(res, timeoutMs)),
  ]);
}

export function AssetConverterCard({
  userPlan,
  onSaveToAssets,
}: {
  userPlan?: string | null;
  onSaveToAssets: (file: File) => Promise<void>;
}) {
  // Temporarily unlocked for all users during testing (re-enable `plan !== "free"` when ready)
  const isAllowed = true;
  void userPlan;

  const [scale, setScale] = useState<number>(1);
  const [converting, setConverting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputFile, setOutputFile] = useState<File | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputStats, setOutputStats] = useState<string | null>(null);

  const resetOutput = () => {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    setOutputUrl(null);
    setOutputFile(null);
    setOutputStats(null);
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    resetOutput();
    setError(null);
    setStatus(null);

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) {
      setError(`Unsupported format ".${ext}". Supported: .zip, .fbx, .obj, .stl, .ply, .dae, .gltf, .glb.`);
      return;
    }

    setConverting(true);
    setStatus(
      ext === "zip"
        ? `Unzipping ${file.name} and linking textures...`
        : `Converting ${file.name} to .glb in your browser...`
    );

    const createdUrls: string[] = [];
    const makeUrl = (blob: Blob) => {
      const u = URL.createObjectURL(blob);
      createdUrls.push(u);
      return u;
    };

    try {
      let root: THREE.Object3D;
      let outBaseName = file.name.replace(/\.[^.]+$/, "");
      let zipImageCount = 0;

      if (ext === "zip") {
        const JSZip = (await import("jszip")).default;
        const zip = await JSZip.loadAsync(await file.arrayBuffer());

        const urlByPath = new Map<string, string>();
        const urlByName = new Map<string, string>();
        const urlByImageStem = new Map<string, string>();
        const entries: { path: string; name: string; ext: string; entry: import("jszip").JSZipObject }[] = [];

        for (const [rawPath, entry] of Object.entries(zip.files)) {
          if (entry.dir) continue;
          const clean = rawPath.replace(/\\/g, "/");
          if (clean.includes("__MACOSX") || baseKey(clean).startsWith("._")) continue;
          const e = (clean.split(".").pop() || "").toLowerCase();
          entries.push({ path: clean, name: baseKey(clean), ext: e, entry });
        }

        // Create blob URLs for every extracted file so textures/MTL/BIN resolve locally
        for (const item of entries) {
          const buf = await item.entry.async("arraybuffer");
          const blob = new Blob([buf], { type: MIME_BY_EXT[item.ext] || "application/octet-stream" });
          const u = makeUrl(blob);
          urlByPath.set(normKey(item.path), u);
          if (!urlByName.has(item.name)) {
            urlByName.set(item.name, u);
          }
          if (IMAGE_EXTS.has(item.ext)) {
            zipImageCount += 1;
            const sKey = stemKey(item.path);
            if (sKey && !urlByImageStem.has(sKey)) {
              urlByImageStem.set(sKey, u);
            }
          }
        }

        const resolveZipUrl = (requested: string): string => {
          if (!requested) return requested;
          if (requested.startsWith("data:") || requested.startsWith("blob:")) return requested;
          const cleaned = requested.replace(/^["']|["']$/g, "").split("?")[0].split("#")[0];
          const byFull = urlByPath.get(normKey(cleaned));
          if (byFull) return byFull;
          const byBase = urlByName.get(baseKey(cleaned));
          if (byBase) return byBase;
          // Try URL-decoded name (handles spaces & Windows absolute paths embedded in FBX/MTL)
          let decoded = cleaned;
          try {
            decoded = decodeURIComponent(cleaned);
          } catch {
            // keep cleaned
          }
          const byDecoded = urlByName.get(baseKey(decoded));
          if (byDecoded) return byDecoded;
          // Fallback: match texture stem ignoring extension (e.g. .tga/.bmp/.tif -> .jpg/.png)
          const byStem = urlByImageStem.get(stemKey(decoded));
          if (byStem) return byStem;
          return requested;
        };

        // Pick best model file inside the zip
        let chosen: (typeof entries)[number] | undefined;
        for (const pref of SUPPORTED_MODEL_EXTS) {
          chosen = entries.find((x) => x.ext === pref);
          if (chosen) break;
        }
        if (!chosen) {
          throw new Error("No supported 3D model (.fbx, .obj, .gltf, .glb, .dae, .stl, .ply) found inside this .zip.");
        }

        outBaseName = chosen.name.replace(/\.[^.]+$/, "") || outBaseName;
        const manager = new THREE.LoadingManager();
        manager.setURLModifier(resolveZipUrl);

        let loadResolve: (() => void) | null = null;
        const allLoaded = new Promise<void>((res) => {
          loadResolve = res;
        });
        manager.onLoad = () => {
          loadResolve?.();
        };

        const modelUrl = urlByPath.get(normKey(chosen.path))!;
        setStatus(`Loading ${chosen.path} with bundled textures...`);

        if (chosen.ext === "obj") {
          const mtlEntry =
            entries.find((x) => x.ext === "mtl" && x.name.replace(/\.mtl$/, "") === outBaseName.toLowerCase()) ||
            entries.find((x) => x.ext === "mtl");
          const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
          const objLoader = new OBJLoader(manager);
          if (mtlEntry) {
            const { MTLLoader } = await import("three/examples/jsm/loaders/MTLLoader.js");
            const mtlLoader = new MTLLoader(manager);
            const mtlText = await mtlEntry.entry.async("string");
            const materials = mtlLoader.parse(mtlText, "");
            materials.preload();
            objLoader.setMaterials(materials);
          }
          const objText = await chosen.entry.async("string");
          root = objLoader.parse(objText);
        } else if (chosen.ext === "fbx") {
          const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
          const buf = await chosen.entry.async("arraybuffer");
          root = new FBXLoader(manager).parse(buf, "");
        } else if (chosen.ext === "dae") {
          const { ColladaLoader } = await import("three/examples/jsm/loaders/ColladaLoader.js");
          const text = await chosen.entry.async("string");
          root = new ColladaLoader(manager).parse(text, "").scene;
        } else if (chosen.ext === "stl") {
          const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
          const geom = new STLLoader(manager).parse(await chosen.entry.async("arraybuffer"));
          geom.computeVertexNormals();
          root = new THREE.Mesh(
            geom,
            new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: 0.55, metalness: 0.1 })
          );
        } else if (chosen.ext === "ply") {
          const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
          const geom = new PLYLoader(manager).parse(await chosen.entry.async("arraybuffer"));
          geom.computeVertexNormals();
          root = new THREE.Mesh(
            geom,
            new THREE.MeshStandardMaterial({
              color: geom.hasAttribute("color") ? 0xffffff : 0xb8b8b8,
              vertexColors: geom.hasAttribute("color"),
              roughness: 0.55,
              metalness: 0.05,
            })
          );
        } else {
          const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
          const gltf = await new GLTFLoader(manager).loadAsync(modelUrl);
          root = gltf.scene;
        }

        // Wait for LoadingManager and for every texture <img> to finish decoding
        await Promise.race([
          allLoaded,
          new Promise<void>((res) => setTimeout(res, 5000)),
        ]);
        await waitForTexturesToDecode(root, 8000);
      } else if (ext === "fbx") {
        const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
        const buf = await file.arrayBuffer();
        root = new FBXLoader().parse(buf, "");
      } else if (ext === "obj") {
        const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
        const text = await file.text();
        root = new OBJLoader().parse(text);
      } else if (ext === "stl") {
        const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
        const buf = await file.arrayBuffer();
        const geom = new STLLoader().parse(buf);
        geom.computeVertexNormals();
        root = new THREE.Mesh(
          geom,
          new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: 0.55, metalness: 0.1 })
        );
      } else if (ext === "ply") {
        const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
        const buf = await file.arrayBuffer();
        const geom = new PLYLoader().parse(buf);
        geom.computeVertexNormals();
        root = new THREE.Mesh(
          geom,
          new THREE.MeshStandardMaterial({
            color: geom.hasAttribute("color") ? 0xffffff : 0xb8b8b8,
            vertexColors: geom.hasAttribute("color"),
            roughness: 0.55,
            metalness: 0.05,
          })
        );
      } else if (ext === "dae") {
        const { ColladaLoader } = await import("three/examples/jsm/loaders/ColladaLoader.js");
        const text = await file.text();
        root = new ColladaLoader().parse(text, "").scene;
      } else {
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const buf = await file.arrayBuffer();
        const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
          new GLTFLoader().parse(buf, "", resolve as (g: unknown) => void, reject);
        });
        root = gltf.scene;
      }

      if (scale !== 1) {
        root.scale.multiplyScalar(scale);
        root.updateMatrixWorld(true);
      }

      // Remove lights/cameras and sanitize materials so GLTFExporter preserves valid textures cleanly
      const isTextureUsable = (tex: unknown): tex is THREE.Texture => {
        if (!tex || typeof tex !== "object") return false;
        const img = (tex as THREE.Texture).image as
          | { width?: number; height?: number; naturalWidth?: number }
          | undefined;
        if (!img) return false;
        const w = img.naturalWidth ?? img.width ?? 0;
        const h = img.height ?? 0;
        return w > 0 && h > 0;
      };

      const toRemove: THREE.Object3D[] = [];
      let meshCount = 0;
      let texturedCount = 0;
      root.traverse((obj) => {
        if ((obj as THREE.Light).isLight || (obj as THREE.Camera).isCamera) {
          toRemove.push(obj);
          return;
        }
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        meshCount += 1;

        const sanitizeMat = (m: THREE.Material): THREE.MeshStandardMaterial => {
          const anyMat = m as THREE.MeshStandardMaterial & { color?: THREE.Color };
          const hasValidMap = isTextureUsable(anyMat.map);
          if (hasValidMap) texturedCount += 1;
          const color =
            anyMat.color instanceof THREE.Color ? anyMat.color.clone() : new THREE.Color(0xcbd5e1);
          return new THREE.MeshStandardMaterial({
            name: m.name || undefined,
            color,
            map: hasValidMap ? anyMat.map : null,
            normalMap: isTextureUsable(anyMat.normalMap) ? anyMat.normalMap : null,
            roughnessMap: isTextureUsable(anyMat.roughnessMap) ? anyMat.roughnessMap : null,
            metalnessMap: isTextureUsable(anyMat.metalnessMap) ? anyMat.metalnessMap : null,
            emissiveMap: isTextureUsable(anyMat.emissiveMap) ? anyMat.emissiveMap : null,
            roughness: typeof anyMat.roughness === "number" ? anyMat.roughness : 0.6,
            metalness: typeof anyMat.metalness === "number" ? anyMat.metalness : 0.1,
            transparent: Boolean(anyMat.transparent),
            opacity: typeof anyMat.opacity === "number" ? anyMat.opacity : 1,
            side: THREE.DoubleSide,
          });
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(sanitizeMat);
        } else if (mesh.material) {
          mesh.material = sanitizeMat(mesh.material);
        } else {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xcbd5e1,
            roughness: 0.6,
            metalness: 0.1,
          });
        }
      });
      for (const r of toRemove) {
        r.parent?.remove(r);
      }

      if (meshCount === 0) {
        throw new Error("No 3D meshes were found in this file.");
      }

      setStatus("Packing .glb...");
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      const exporter = new GLTFExporter();
      const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        exporter.parse(
          root,
          (result) => {
            if (result instanceof ArrayBuffer) {
              resolve(result);
            } else {
              reject(new Error("Expected binary GLB output."));
            }
          },
          (err) => reject(err),
          { binary: true }
        );
      });

      const outName = `${outBaseName}.glb`;
      const glbBlob = new Blob([arrayBuffer], { type: "model/gltf-binary" });
      const glbFile = new File([glbBlob], outName, { type: "model/gltf-binary" });
      const url = URL.createObjectURL(glbBlob);
      const sizeMb = glbBlob.size / (1024 * 1024);

      setOutputFile(glbFile);
      setOutputUrl(url);
      setOutputStats(
        `${outName} · ${sizeMb >= 1 ? `${sizeMb.toFixed(2)} MB` : `${(glbBlob.size / 1024).toFixed(0)} KB`} · ${meshCount} mesh${meshCount === 1 ? "" : "es"}${
          texturedCount > 0
            ? ` · ${texturedCount} textured`
            : zipImageCount > 0
              ? ` · 0/${zipImageCount} textures linked`
              : ""
        }`
      );
      setStatus("Ready — download your .glb or save it straight to your Assets library.");
    } catch (err) {
      setError(
        err instanceof Error
          ? `Conversion failed: ${err.message}`
          : "Could not convert this 3D file."
      );
      setStatus(null);
    } finally {
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
      setConverting(false);
    }
  };

  const handleSave = async () => {
    if (!outputFile) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveToAssets(outputFile);
      setStatus(`Saved "${outputFile.name}" to your Assets library.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save converted .glb.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#101010] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold text-white">3D File Converter → .glb</p>
            <span className="rounded-full bg-[#7ee85a]/15 px-2 py-0.5 text-[10px] font-medium text-[#7ee85a]">
              .zip + Textures
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-white/45">
            Drop a <strong className="text-white/75">.zip bundle</strong> (model + .mtl + textures) or a single .fbx, .obj, .stl, .ply, .dae, or .gltf — converts straight to .glb in your browser.
          </p>
        </div>

        {isAllowed ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              disabled={converting}
              aria-label="Import scale"
              className="h-9 rounded-md border border-white/15 bg-[#161616] px-2.5 text-xs text-white outline-none focus:border-[#7ee85a]"
            >
              {SCALE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-[#7ee85a] px-3.5 text-xs font-semibold text-[#050505] transition hover:bg-[#94f073]">
              {converting ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {converting ? "Converting..." : "Convert File / .zip"}
              <input
                type="file"
                accept=".zip,.fbx,.obj,.stl,.ply,.dae,.gltf,.glb"
                className="hidden"
                disabled={converting}
                onChange={(e) => {
                  void handleFile(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        ) : (
          <Link
            href="/billing"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#7ee85a]/40 bg-[#7ee85a]/10 px-3.5 text-xs font-semibold text-[#7ee85a] transition hover:bg-[#7ee85a] hover:text-[#050505]"
          >
            <Lock className="h-3.5 w-3.5" />
            Upgrade to Pro
          </Link>
        )}
      </div>

      {status && <p className="mt-2.5 text-[11px] text-[#7ee85a]">{status}</p>}
      {error && <p className="mt-2.5 text-[11px] text-amber-300">{error}</p>}

      {outputUrl && outputFile && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#7ee85a]/30 bg-[#7ee85a]/5 px-3 py-2">
          <span className="text-[11px] font-medium text-white/90">{outputStats}</span>
          <div className="flex items-center gap-2">
            <a
              href={outputUrl}
              download={outputFile.name}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-[11px] font-medium text-white transition hover:bg-white/10"
            >
              <Download className="h-3 w-3" />
              Download .glb
            </a>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#7ee85a] px-3 text-[11px] font-semibold text-[#050505] transition hover:bg-[#94f073] disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save to Assets"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
