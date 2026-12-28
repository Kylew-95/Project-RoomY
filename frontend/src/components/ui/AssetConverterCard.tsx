"use client";

import React, { useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { Download, Lock, RefreshCw, Upload } from "lucide-react";

const SUPPORTED_EXTS = new Set(["fbx", "obj", "stl", "ply", "dae", "gltf", "glb"]);

const SCALE_PRESETS = [
  { label: "1.0× (meters)", value: 1 },
  { label: "0.01× (cm → m)", value: 0.01 },
  { label: "0.001× (mm → m)", value: 0.001 },
  { label: "0.0254× (in → m)", value: 0.0254 },
];

export function AssetConverterCard({
  userPlan,
  onSaveToAssets,
}: {
  userPlan?: string | null;
  onSaveToAssets: (file: File) => Promise<void>;
}) {
  // Temporarily unlocked for all users during testing (re-enable `plan !== "free"` when ready)
  const isAllowed = true;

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
      setError(`Unsupported format ".${ext}". Supported: .fbx, .obj, .stl, .ply, .dae, .gltf, .glb.`);
      return;
    }

    setConverting(true);
    setStatus(`Converting ${file.name} to .glb in your browser...`);
    const blobUrl = URL.createObjectURL(file);

    try {
      let root: THREE.Object3D;

      if (ext === "fbx") {
        const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
        root = await new FBXLoader().loadAsync(blobUrl);
      } else if (ext === "obj") {
        const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
        root = await new OBJLoader().loadAsync(blobUrl);
      } else if (ext === "stl") {
        const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
        const geom = await new STLLoader().loadAsync(blobUrl);
        root = new THREE.Mesh(
          geom,
          new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: 0.55, metalness: 0.1 })
        );
      } else if (ext === "ply") {
        const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
        const geom = await new PLYLoader().loadAsync(blobUrl);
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
        const collada = await new ColladaLoader().loadAsync(blobUrl);
        root = collada.scene;
      } else {
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const gltf = await new GLTFLoader().loadAsync(blobUrl);
        root = gltf.scene;
      }

      if (scale !== 1) {
        root.scale.multiplyScalar(scale);
        root.updateMatrixWorld(true);
      }

      // Count meshes for quick feedback
      let meshCount = 0;
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) meshCount += 1;
      });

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

      const baseName = file.name.replace(/\.[^.]+$/, "");
      const outName = `${baseName}.glb`;
      const glbBlob = new Blob([arrayBuffer], { type: "model/gltf-binary" });
      const glbFile = new File([glbBlob], outName, { type: "model/gltf-binary" });
      const url = URL.createObjectURL(glbBlob);
      const sizeMb = glbBlob.size / (1024 * 1024);

      setOutputFile(glbFile);
      setOutputUrl(url);
      setOutputStats(
        `${outName} · ${sizeMb >= 1 ? `${sizeMb.toFixed(2)} MB` : `${(glbBlob.size / 1024).toFixed(0)} KB`} · ${meshCount} mesh${meshCount === 1 ? "" : "es"}`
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
      URL.revokeObjectURL(blobUrl);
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
              Pro+
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-white/45">
            Convert .fbx, .obj, .stl, .ply, .dae, or .gltf into Three.js-ready .glb directly in your browser.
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
              {converting ? "Converting..." : "Convert File"}
              <input
                type="file"
                accept=".fbx,.obj,.stl,.ply,.dae,.gltf,.glb"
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

      {status && (
        <p className="mt-2.5 text-[11px] text-[#7ee85a]">{status}</p>
      )}
      {error && (
        <p className="mt-2.5 text-[11px] text-amber-300">{error}</p>
      )}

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
