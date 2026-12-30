"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Download, Loader2, Trash2, Upload, X } from "lucide-react";
import {
  extractPbrFiles,
  PBR_SLOTS,
  type PbrMapSlot,
} from "@/lib/pbrMapMatcher";
import { supabase } from "@/lib/supabase";

export interface DashboardMaterialRow {
  id: string;
  name: string;
  pattern: string;
  base_color: string;
  albedo_url?: string | null;
  normal_url?: string | null;
  roughness_url?: string | null;
  displacement_url?: string | null;
  ao_url?: string | null;
}

const PATTERN_OPTIONS = [
  "straight",
  "grid",
  "brick",
  "herringbone",
  "chevron",
  "basketweave",
  "diagonal",
  "parquet",
] as const;

interface MaterialMapsModalProps {
  /** Existing material to edit, or null when creating a brand-new material. */
  material: DashboardMaterialRow | null;
  userId: string;
  activeTeamId: string | null;
  onClose: () => void;
  onSaved: (saved: DashboardMaterialRow, isNew: boolean) => void;
}

export function MaterialMapsModal({
  material,
  userId,
  activeTeamId,
  onClose,
  onSaved,
}: MaterialMapsModalProps) {
  const [name, setName] = useState(material?.name || "");
  const [pattern, setPattern] = useState(material?.pattern || "grid");
  const [baseColor, setBaseColor] = useState(material?.base_color || "#8b857e");
  const [existingUrls, setExistingUrls] = useState<Partial<Record<PbrMapSlot, string | null>>>({
    albedo: material?.albedo_url ?? null,
    normal: material?.normal_url ?? null,
    roughness: material?.roughness_url ?? null,
    displacement: material?.displacement_url ?? null,
    ao: material?.ao_url ?? null,
  });
  const [pendingFiles, setPendingFiles] = useState<Partial<Record<PbrMapSlot, File>>>({});
  const [previewUrls, setPreviewUrls] = useState<Partial<Record<PbrMapSlot, string>>>({});
  const [skippedFiles, setSkippedFiles] = useState<string[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dropInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Manage object URLs cleanly when pendingFiles changes
  useEffect(() => {
    const created: Partial<Record<PbrMapSlot, string>> = {};
    for (const s of PBR_SLOTS) {
      const f = pendingFiles[s.slot];
      if (f) created[s.slot] = URL.createObjectURL(f);
    }
    setPreviewUrls(created);
    return () => {
      Object.values(created).forEach((u) => u && URL.revokeObjectURL(u));
    };
  }, [pendingFiles]);

  const handleIncomingFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setError(null);
    try {
      const res = await extractPbrFiles(arr);
      setPendingFiles((prev) => ({ ...prev, ...res.files }));
      setSkippedFiles(res.skipped);
      if (!name.trim() && res.suggestedName) {
        setName(res.suggestedName);
      }
      if (Object.keys(res.files).length === 0) {
        setError(
          "No matching PBR image maps found. Expected filenames containing Color/Albedo, NormalGL, Roughness, Displacement/Height, or AmbientOcclusion."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read files or .zip archive.");
    }
  };

  const handleSlotPick = (slot: PbrMapSlot, file: File | null) => {
    if (!file) return;
    setPendingFiles((prev) => ({ ...prev, [slot]: file }));
    setError(null);
  };

  const handleClearSlot = (slot: PbrMapSlot) => {
    setPendingFiles((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    setExistingUrls((prev) => ({ ...prev, [slot]: null }));
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a material name.");
      return;
    }
    if (!pendingFiles.albedo && !existingUrls.albedo) {
      setError("Base Color (Albedo) map is required.");
      return;
    }

    setSaving(true);
    setUploadStatus(null);
    setError(null);
    try {
      if (!supabase) throw new Error("Storage is not configured.");
      const client = supabase;
      const materialFolder = material?.id || crypto.randomUUID();
      const finalUrls: Record<string, string | null> = {
        albedo_url: existingUrls.albedo ?? null,
        normal_url: existingUrls.normal ?? null,
        roughness_url: existingUrls.roughness ?? null,
        displacement_url: existingUrls.displacement ?? null,
        ao_url: existingUrls.ao ?? null,
      };

      const toUpload = PBR_SLOTS.filter((meta) => Boolean(pendingFiles[meta.slot]));
      if (toUpload.length > 0) {
        let done = 0;
        setUploadStatus(`Uploading 0/${toUpload.length} maps…`);
        await Promise.all(
          toUpload.map(async (meta) => {
            const file = pendingFiles[meta.slot]!;
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
            // Storage RLS requires the FIRST folder segment to be auth.uid()
            const path = `${userId}/materials/${materialFolder}/${Date.now()}_${meta.slot}_${safeName}`;
            const { error: upErr } = await client.storage
              .from("room-media")
              .upload(path, file, {
                cacheControl: "31536000",
                upsert: true,
                contentType: file.type || "image/png",
              });
            if (upErr) throw upErr;
            const { data: signed, error: signErr } = await client.storage
              .from("room-media")
              .createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
            if (signErr || !signed?.signedUrl) {
              const { data: pub } = client.storage.from("room-media").getPublicUrl(path);
              finalUrls[meta.dbColumn] = pub.publicUrl;
            } else {
              finalUrls[meta.dbColumn] = signed.signedUrl;
            }
            done += 1;
            setUploadStatus(`Uploading ${done}/${toUpload.length} maps…`);
          })
        );
      }
      setUploadStatus("Saving material…");

      if (material) {
        const { data, error: dbErr } = await supabase
          .from("flooring_materials")
          .update({
            name: trimmed,
            pattern,
            base_color: baseColor,
            ...finalUrls,
          })
          .eq("id", material.id)
          .select("id, name, pattern, base_color, albedo_url, normal_url, roughness_url, displacement_url, ao_url")
          .single();
        if (dbErr) throw dbErr;
        onSaved(data as DashboardMaterialRow, false);
      } else {
        const { data, error: dbErr } = await supabase
          .from("flooring_materials")
          .insert({
            user_id: userId,
            team_id: activeTeamId || null,
            shared_by: activeTeamId ? userId : null,
            name: trimmed,
            pattern,
            base_color: baseColor,
            plank_width_m: 0.5,
            plank_length_m: 1.0,
            grout_width_m: 0.004,
            grout_color: "#2a2826",
            roughness: 0.72,
            metalness: 0.0,
            ...finalUrls,
          })
          .select("id, name, pattern, base_color, albedo_url, normal_url, roughness_url, displacement_url, ao_url")
          .single();
        if (dbErr) throw dbErr;
        onSaved(data as DashboardMaterialRow, true);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save PBR material.");
    } finally {
      setSaving(false);
      setUploadStatus(null);
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setError(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const baseName = (name.trim() || "material").replace(/[^a-zA-Z0-9_-]/g, "_");
      let count = 0;

      for (const meta of PBR_SLOTS) {
        const localFile = pendingFiles[meta.slot];
        if (localFile) {
          zip.file(localFile.name, localFile);
          count += 1;
          continue;
        }
        const url = existingUrls[meta.slot];
        if (!url) continue;
        const resp = await fetch(url);
        if (!resp.ok) continue;
        const blob = await resp.blob();
        const ext = blob.type.includes("jpeg") ? "jpg" : blob.type.includes("webp") ? "webp" : "png";
        const suffix =
          meta.slot === "albedo"
            ? "Color"
            : meta.slot === "normal"
              ? "NormalGL"
              : meta.slot === "roughness"
                ? "Roughness"
                : meta.slot === "displacement"
                  ? "Displacement"
                  : "AmbientOcclusion";
        zip.file(`${baseName}_${suffix}.${ext}`, blob);
        count += 1;
      }

      if (count === 0) {
        setError("No texture maps assigned to download.");
        return;
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(zipBlob);
      a.download = `${baseName}_PBR.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to build .zip archive.");
    } finally {
      setDownloading(false);
    }
  };

  const hasAnyMap = PBR_SLOTS.some((m) => Boolean(pendingFiles[m.slot] || existingUrls[m.slot]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e0e0e] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              {material ? "Edit Material PBR Maps" : "Upload PBR Material (.zip or Folder)"}
            </h2>
            <p className="text-xs text-white/50">
              Auto-matches ambientCG &amp; Poly Haven filenames to permanent Supabase Storage slots.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Name & Pattern */}
          <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr_auto]">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-white/60">Material Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cobblestone Driveway"
                className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:border-[#7ee85a]/60 focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-white/60">Pattern</span>
              <select
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-black/50 px-2.5 py-2 text-xs capitalize text-white focus:border-[#7ee85a]/60 focus:outline-none"
              >
                {PATTERN_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-white/60">Tint</span>
              <input
                type="color"
                value={baseColor}
                onChange={(e) => setBaseColor(e.target.value)}
                className="h-[34px] w-12 cursor-pointer rounded-lg border border-white/15 bg-black/50 p-0.5"
              />
            </label>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleIncomingFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border border-dashed p-5 text-center transition ${
              dragActive
                ? "border-[#7ee85a] bg-[#7ee85a]/10"
                : "border-white/20 bg-white/[0.02] hover:border-white/35"
            }`}
          >
            <Upload className="mx-auto h-5 w-5 text-[#7ee85a]" />
            <p className="mt-2 text-xs font-medium text-white">
              Drop a PBR <span className="text-[#7ee85a]">.zip</span> or multiple PNG/JPG maps here
            </p>
            <p className="mt-1 text-[11px] text-white/45">
              Auto-assigns Color, NormalGL, Roughness, Displacement &amp; AO · ignores NormalDX, .blend, .mtlx, .usdc
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => dropInputRef.current?.click()}
                className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                Choose .zip / Files
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                Choose Folder
              </button>
            </div>
            <input
              ref={dropInputRef}
              type="file"
              accept=".zip,image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleIncomingFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              // @ts-expect-error webkitdirectory is supported by Chromium/Safari/Firefox
              webkitdirectory=""
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleIncomingFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          {/* 5 PBR Slots */}
          <div className="space-y-2">
            {PBR_SLOTS.map((meta) => {
              const localFile = pendingFiles[meta.slot];
              const thumb = previewUrls[meta.slot] || existingUrls[meta.slot] || null;
              const isAssigned = Boolean(thumb);

              return (
                <div
                  key={meta.slot}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                    isAssigned
                      ? "border-[#7ee85a]/30 bg-[#7ee85a]/[0.04]"
                      : "border-white/10 bg-white/[0.02]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={meta.label}
                        className="h-10 w-10 shrink-0 rounded-md border border-white/15 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-white/20 text-[9px] text-white/30">
                        Empty
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-white">{meta.label}</span>
                        {meta.required && !isAssigned && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium text-amber-300">
                            Required
                          </span>
                        )}
                        {isAssigned && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#7ee85a]/15 px-1.5 py-0.5 text-[9px] font-medium text-[#7ee85a]">
                            <Check className="h-2.5 w-2.5" />
                            {localFile ? "Ready" : "Saved"}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] text-white/45">
                        {localFile ? localFile.name : isAssigned ? "Uploaded to Storage" : meta.hint}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <label className="cursor-pointer rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-white/10">
                      {isAssigned ? "Replace" : "Pick"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          handleSlotPick(meta.slot, e.target.files?.[0] ?? null);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {isAssigned && (
                      <button
                        type="button"
                        onClick={() => handleClearSlot(meta.slot)}
                        className="rounded p-1 text-white/40 hover:bg-white/10 hover:text-rose-400"
                        title={`Remove ${meta.label}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {skippedFiles.length > 0 && (
            <p className="text-[10px] text-white/40">
              Ignored non-matching files: {skippedFiles.slice(0, 6).join(", ")}
              {skippedFiles.length > 6 ? ` (+${skippedFiles.length - 6} more)` : ""}
            </p>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-6 py-3.5">
          <button
            type="button"
            onClick={() => void handleDownloadZip()}
            disabled={!hasAnyMap || downloading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/10 disabled:opacity-40"
          >
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Download .zip
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-white/70 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7ee85a] px-4 py-2 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {saving && uploadStatus ? uploadStatus : material ? "Save Changes" : "Save Material"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
