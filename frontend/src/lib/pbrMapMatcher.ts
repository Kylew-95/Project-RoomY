export type PbrMapSlot = "albedo" | "normal" | "roughness" | "displacement" | "ao";

export interface PbrSlotMeta {
  slot: PbrMapSlot;
  label: string;
  dbColumn: "albedo_url" | "normal_url" | "roughness_url" | "displacement_url" | "ao_url";
  hint: string;
  required?: boolean;
}

export const PBR_SLOTS: PbrSlotMeta[] = [
  {
    slot: "albedo",
    label: "Base Color (Albedo)",
    dbColumn: "albedo_url",
    hint: "_Color, _Albedo, _Diff, _BaseColor",
    required: true,
  },
  {
    slot: "normal",
    label: "Normal (OpenGL)",
    dbColumn: "normal_url",
    hint: "_NormalGL, _nor_gl, _Normal (skips NormalDX)",
  },
  {
    slot: "roughness",
    label: "Roughness",
    dbColumn: "roughness_url",
    hint: "_Roughness, _Rough",
  },
  {
    slot: "displacement",
    label: "Height / Displacement",
    dbColumn: "displacement_url",
    hint: "_Displacement, _Disp, _Height, _Bump",
  },
  {
    slot: "ao",
    label: "Ambient Occlusion",
    dbColumn: "ao_url",
    hint: "_AmbientOcclusion, _AO, _Occ",
  },
];

const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;

/**
 * Detects which PBR texture slot a filename belongs to using ambientCG,
 * Poly Haven, and standard PBR naming conventions.
 */
export function detectPbrSlot(rawPath: string): PbrMapSlot | "ignored" {
  const name = rawPath.split(/[/\\]/).pop() || rawPath;
  const lower = name.toLowerCase();

  // Skip macOS metadata, hidden files, and non-image engine presets (.blend, .mtlx, .tres, .usdc, etc.)
  if (rawPath.includes("__MACOSX") || name.startsWith(".") || !IMAGE_EXT_RE.test(lower)) {
    return "ignored";
  }

  // Always skip DirectX normals (Three.js uses OpenGL normals)
  if (/normal[_\-\s]?dx|nor[_\-\s]?dx/.test(lower)) {
    return "ignored";
  }

  const stem = lower.replace(IMAGE_EXT_RE, "");

  if (/ambient[_\-\s]?occlusion|(?<![a-z])ao(?![a-z])|(?<![a-z])occ(?![a-z])/.test(stem)) {
    return "ao";
  }
  if (/displacement|(?<![a-z])disp(?![a-z])|height|bump/.test(stem)) {
    return "displacement";
  }
  if (/roughness|(?<![a-z])rough(?![a-z])/.test(stem)) {
    return "roughness";
  }
  if (/normal[_\-\s]?gl|nor[_\-\s]?gl|normal|(?<![a-z])nrm(?![a-z])/.test(stem)) {
    return "normal";
  }
  if (/base[_\-\s]?color|albedo|diffuse|(?<![a-z])diff(?![a-z])|(?<![a-z])color(?![a-z])|(?<![a-z])col(?![a-z])/.test(stem)) {
    return "albedo";
  }

  return "ignored";
}

export interface ExtractedPbrResult {
  files: Partial<Record<PbrMapSlot, File>>;
  skipped: string[];
  suggestedName: string | null;
}

function guessMime(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/png";
}

function cleanMaterialName(raw: string): string {
  return raw
    .replace(/\.zip$/i, "")
    .replace(IMAGE_EXT_RE, "")
    .replace(/[_\-\s]?(1k|2k|4k|8k|16k)[_\-\s]?(png|jpg|jpeg|webp)?/gi, "")
    .replace(/[_\-\s]?(color|albedo|diff|diffuse|basecolor|normalgl|normaldx|normal|roughness|rough|displacement|disp|height|ambientocclusion|ao)$/gi, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Unzips any .zip files in-browser and auto-assigns both zipped and loose
 * image files to PBR texture slots based on filename conventions.
 */
export async function extractPbrFiles(inputFiles: File[]): Promise<ExtractedPbrResult> {
  const matched: Partial<Record<PbrMapSlot, File>> = {};
  const skipped: string[] = [];
  let suggestedName: string | null = null;

  const tryAssign = (file: File, fullPath: string) => {
    const slot = detectPbrSlot(fullPath);
    if (slot === "ignored") {
      skipped.push(fullPath.split(/[/\\]/).pop() || fullPath);
      return;
    }
    if (!matched[slot]) {
      matched[slot] = file;
    } else {
      // Prefer explicit NormalGL over generic Normal if a duplicate slot appears
      const existingName = matched[slot]!.name.toLowerCase();
      if (slot === "normal" && /gl/.test(file.name.toLowerCase()) && !/gl/.test(existingName)) {
        skipped.push(matched[slot]!.name);
        matched[slot] = file;
      } else {
        skipped.push(file.name);
      }
    }
    if (!suggestedName) {
      const cleaned = cleanMaterialName(file.name);
      if (cleaned) suggestedName = cleaned;
    }
  };

  for (const file of inputFiles) {
    if (file.name.toLowerCase().endsWith(".zip")) {
      if (!suggestedName) {
        const cleaned = cleanMaterialName(file.name);
        if (cleaned) suggestedName = cleaned;
      }
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter((entry) => !entry.dir);
      for (const entry of entries) {
        const shortName = entry.name.split(/[/\\]/).pop() || entry.name;
        const slot = detectPbrSlot(entry.name);
        if (slot === "ignored") {
          skipped.push(shortName);
          continue;
        }
        const blob = await entry.async("blob");
        const extracted = new File([blob], shortName, { type: guessMime(shortName) });
        tryAssign(extracted, entry.name);
      }
    } else {
      tryAssign(file, file.name);
    }
  }

  // If the user dropped a single plain image without a keyword (e.g. "oak.png"), treat it as Base Color
  if (
    Object.keys(matched).length === 0 &&
    inputFiles.length === 1 &&
    !inputFiles[0].name.toLowerCase().endsWith(".zip") &&
    IMAGE_EXT_RE.test(inputFiles[0].name.toLowerCase())
  ) {
    matched.albedo = inputFiles[0];
    skipped.length = 0;
    const cleaned = cleanMaterialName(inputFiles[0].name);
    if (cleaned) suggestedName = cleaned;
  }

  return { files: matched, skipped, suggestedName };
}
