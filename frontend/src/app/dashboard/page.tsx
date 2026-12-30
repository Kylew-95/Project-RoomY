"use client";

import React, { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Box,
  Check,
  FolderKanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Plus,
  Ruler,
  ScanLine,
  Search,
  Settings,
  Sofa,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { AssetConverterCard } from "@/components/ui/AssetConverterCard";
import { MaterialMapsModal, type DashboardMaterialRow } from "@/components/ui/MaterialMapsModal";
import { PendingTeamInvitesBanner } from "@/components/team/PendingTeamInvitesBanner";
import { ProjectSharePopover } from "@/components/team/ProjectSharePopover";
import { TeamWorkspaceCard } from "@/components/team/TeamWorkspaceCard";
import { api, resolveAssetUrl } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { Download, Pencil, RotateCcw, X } from "lucide-react";

interface DashboardProject {
  id: string;
  user_id?: string | null;
  name: string;
  description: string;
  status: string;
  current_step: string;
  completion_pct: number;
  updated_at: string;
  team_id?: string | null;
}

type ActiveTab = "dashboard" | "projects" | "assets" | "materials" | "team";

const SIDEBAR_TABS: { key: ActiveTab; icon: typeof LayoutDashboard; label: string }[] = [
  { key: "dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { key: "projects", icon: FolderKanban, label: "Projects" },
  { key: "assets", icon: Sofa, label: "Assets" },
  { key: "materials", icon: Layers, label: "Materials" },
  { key: "team", icon: Users, label: "Team" },
];

const WORKFLOW_STEPS = [
  {
    key: "architecture",
    icon: Box,
    title: "Walls & structure",
    desc: "Draw walls or upload a 2D floorplan in meters.",
  },
  {
    key: "flooring",
    icon: Layers,
    title: "Live PBR flooring",
    desc: "Apply seamless oak, tile, herringbone, or chevron.",
  },
  {
    key: "furniture",
    icon: Sofa,
    title: "Furniture & assets",
    desc: "Import product URLs or drop .glb meshes on canvas.",
  },
  {
    key: "calibration",
    icon: Ruler,
    title: "Exact Fit calibration",
    desc: "Verify real-world measurements for tight clearances.",
  },
  {
    key: "export",
    icon: ScanLine,
    title: "Review & export .glb",
    desc: "Download your verified 3D room bundle anytime.",
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>("dashboard");
  const [teamVisited, setTeamVisited] = useState(false);
  const [projects, setProjects] = useState<DashboardProject[]>([]);
  const [assets, setAssets] = useState<
    { id: string; name: string; width_m: number; depth_m: number; height_m: number; category: string; model_url?: string | null; image_url?: string | null }[]
  >([]);
  const [materials, setMaterials] = useState<DashboardMaterialRow[]>([]);
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<DashboardMaterialRow | null>(null);
  const [teamRoster, setTeamRoster] = useState<
    { id: string; invited_email: string; role: string; status: string }[]
  >([]);
  const [teamNotes, setTeamNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [assetSizes, setAssetSizes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [tripoTaskId, setTripoTaskId] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [recoverProgress, setRecoverProgress] = useState<number>(0);
  const [uploadingGlb, setUploadingGlb] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [editingAssetName, setEditingAssetName] = useState("");
  const [assetCategoryFilter, setAssetCategoryFilter] = useState<string>("all");
  const [materialPatternFilter, setMaterialPatternFilter] = useState<string>("all");
  const [assetStatus, setAssetStatus] = useState<string | null>(null);
  const [hasTeamAccess, setHasTeamAccess] = useState(false);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setHasTeamAccess(false);
      setActiveTeamId(null);
      return;
    }
    const cacheKey = `roomy_has_team_${user.id}`;
    if (user.plan === "team" || user.plan === "team_plus") {
      setHasTeamAccess(true);
      try {
        sessionStorage.setItem(cacheKey, "1");
      } catch {
        // ignore storage errors
      }
    } else {
      try {
        if (sessionStorage.getItem(cacheKey) === "1") {
          setHasTeamAccess(true);
        }
      } catch {
        // ignore storage errors
      }
    }
    const checkTeamAccess = async () => {
      if (!supabase) return;
      const { data } = await supabase.from("teams").select("id").order("created_at", { ascending: false }).limit(1);
      const firstId = (data?.[0]?.id as string | undefined) || null;
      const allowed = Boolean(firstId) || user.plan === "team" || user.plan === "team_plus";
      setActiveTeamId(firstId);
      setHasTeamAccess(allowed);
      if (firstId) {
        void supabase
          .from("team_members")
          .select("id, invited_email, role, status")
          .eq("team_id", firstId)
          .order("created_at", { ascending: true })
          .then(({ data: rows }) => {
            if (rows) setTeamRoster(rows);
          });
      }
      if (typeof window !== "undefined") {
        try {
          setTeamNotes(window.localStorage.getItem(`roomy_team_notes_${firstId || "default"}`) || "");
        } catch {}
      }
      try {
        if (allowed) sessionStorage.setItem(cacheKey, "1");
        else sessionStorage.removeItem(cacheKey);
      } catch {
        // ignore storage errors
      }
    };
    void checkTeamAccess();
  }, [user]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (!supabase || !user) {
      setProjects([]);
      setLoading(false);
      return;
    }
    try {
      const [projRes, assetRes, matRes] = await Promise.all([
        supabase
          .from("projects")
          .select("id, user_id, name, description, status, current_step, completion_pct, updated_at, team_id")
          .is("deleted_at", null)
          .order("updated_at", { ascending: false }),
        supabase
          .from("furniture_assets")
          .select("id, name, width_m, depth_m, height_m, category, model_url, image_url")
          .order("created_at", { ascending: false }),
        supabase
          .from("flooring_materials")
          .select("id, name, pattern, base_color, albedo_url, normal_url, roughness_url, displacement_url, ao_url")
          .order("created_at", { ascending: false }),
      ]);

      if (projRes.error) throw projRes.error;
      setProjects(
        (projRes.data || []).map((row) => ({
          id: row.id,
          user_id: (row as { user_id?: string | null }).user_id ?? null,
          name: row.name,
          description: row.description || "",
          status: row.status || "in_progress",
          current_step: row.current_step || "architecture",
          completion_pct: row.completion_pct ?? 0,
          updated_at: row.updated_at,
          team_id: (row as { team_id?: string | null }).team_id ?? null,
        }))
      );
      setAssets(assetRes.data || []);
      setMaterials(matRes.data || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load projects right now. Please refresh and try again."
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    void loadProjects();
  }, [authLoading, user, loadProjects]);

  // Fetch file sizes (Content-Length) for saved .glb assets via lightweight HEAD requests
  useEffect(() => {
    let cancelled = false;
    const targets = assets.filter((a) => a.model_url && !(a.id in assetSizes));
    if (targets.length === 0) return;

    void Promise.all(
      targets.map(async (a) => {
        try {
          const url = resolveAssetUrl(a.model_url!);
          if (!url) return null;
          const res = await fetch(url, { method: "HEAD" });
          if (!res.ok) return [a.id, `Missing (${res.status})`] as const;
          const len = Number(res.headers.get("content-length") || 0);
          if (!len || Number.isNaN(len)) return null;
          const mb = len / (1024 * 1024);
          const label = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(len / 1024))} KB`;
          return [a.id, label] as const;
        } catch {
          return null;
        }
      })
    ).then((pairs) => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      for (const pair of pairs) {
        if (pair) updates[pair[0]] = pair[1];
      }
      if (Object.keys(updates).length > 0) {
        setAssetSizes((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [assets, assetSizes]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !supabase || !user) return;
    setCreating(true);
    setError(null);
    try {
      const { data, error: insertErr } = await supabase
        .from("projects")
        .insert({
          user_id: user.id,
          name: newName.trim(),
          description: newDesc.trim(),
          status: "in_progress",
          current_step: "architecture",
          completion_pct: 20,
        })
        .select("id")
        .single();

      if (insertErr) throw insertErr;
      setNewName("");
      setNewDesc("");
      setShowCreate(false);
      router.push(`/studio/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
      setCreating(false);
    }
  };

  const handleSoftDelete = async (projectId: string) => {
    if (!supabase) return;
    setError(null);
    try {
      const { error: delErr } = await supabase
        .from("projects")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", projectId);
      if (delErr) throw delErr;
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to move project to trash.");
    }
  };

  const handleRecoverTripoAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = tripoTaskId.trim();
    if (!id || !supabase || !user) return;
    setRecovering(true);
    setRecoverProgress(15);
    setError(null);
    setAssetStatus(`Fetching Tripo task ${id}...`);
    try {
      const poll = await api.pollTripoTask(id);
      if (poll.status !== "completed" || !poll.model_url) {
        setRecoverProgress(0);
        setAssetStatus(poll.message || `Task status: ${poll.status}`);
        return;
      }
      setRecoverProgress(55);
      const name = `Tripo Model (${id.slice(0, 8)})`;
      const finalModelUrl = poll.model_url;
      setRecoverProgress(85);
      setAssetStatus("Saving asset record to your library...");
      const { data: inserted, error: dbErr } = await supabase
        .from("furniture_assets")
        .insert({
          user_id: user.id,
          name,
          model_url: finalModelUrl,
          image_url: poll.image_url || null,
          width_m: 2.4,
          depth_m: 1.6,
          height_m: 0.9,
          color: "#7c8e94",
          category: "imported",
        })
        .select("id, name, width_m, depth_m, height_m, category, model_url, image_url")
        .single();
      if (dbErr) throw dbErr;
      if (inserted) setAssets((prev) => [inserted, ...prev]);
      setRecoverProgress(100);
      setTripoTaskId("");
      setAssetStatus(`Recovered "${name}" and saved to your Assets library.`);
    } catch (err) {
      setRecoverProgress(0);
      setAssetStatus(null);
      setError(err instanceof Error ? err.message : "Could not recover Tripo task.");
    } finally {
      setRecovering(false);
    }
  };

  const handleUploadGlbAsset = async (file: File | null) => {
    if (!file || !supabase || !user) return;
    setUploadingGlb(true);
    setError(null);
    setAssetStatus(`Uploading ${file.name}...`);
    try {
      const res = await api.uploadGlb(file);
      const name = file.name.replace(/\.(glb|gltf)$/i, "");
      const { data: inserted, error: dbErr } = await supabase
        .from("furniture_assets")
        .insert({
          user_id: user.id,
          name,
          model_url: res.model_url,
          width_m: 2.4,
          depth_m: 1.6,
          height_m: 0.9,
          color: "#7c8e94",
          category: "uploaded",
        })
        .select("id, name, width_m, depth_m, height_m, category, model_url, image_url")
        .single();
      if (dbErr) throw dbErr;
      if (inserted) setAssets((prev) => [inserted, ...prev]);
      setAssetStatus(`Uploaded "${name}" to your Assets library.`);
    } catch (err) {
      setAssetStatus(null);
      setError(err instanceof Error ? err.message : "GLB upload failed.");
    } finally {
      setUploadingGlb(false);
    }
  };

  const handleRenameAsset = async (assetId: string) => {
    const trimmed = editingAssetName.trim();
    if (!trimmed || !supabase) return;
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from("furniture_assets")
        .update({ name: trimmed })
        .eq("id", assetId);
      if (updErr) throw updErr;
      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, name: trimmed } : a))
      );
      setEditingAssetId(null);
      setEditingAssetName("");
      setAssetStatus(`Renamed asset to "${trimmed}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename asset.");
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    if (!supabase) return;
    setError(null);
    try {
      // Soft-delete so the thumbnail and .glb stay recoverable without re-entering a task ID
      const { error: updErr } = await supabase
        .from("furniture_assets")
        .update({ category: "deleted" })
        .eq("id", assetId);
      if (updErr) throw updErr;
      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, category: "deleted" } : a))
      );
      setAssetStatus("Asset moved to Removed below — you can restore or re-download it anytime.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove asset.");
    }
  };

  const handleRestoreAsset = async (assetId: string) => {
    if (!supabase) return;
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from("furniture_assets")
        .update({ category: "imported" })
        .eq("id", assetId);
      if (updErr) throw updErr;
      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, category: "imported" } : a))
      );
      setAssetStatus("Asset restored to your library.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore asset.");
    }
  };

  const handlePermanentlyDeleteAsset = async (assetId: string) => {
    if (!supabase) return;
    setError(null);
    try {
      const target = assets.find((a) => a.id === assetId);
      if (target?.model_url && target.model_url.includes("/room-models/")) {
        const afterBucket = target.model_url.split("/room-models/")[1]?.split("?")[0];
        if (afterBucket) {
          await supabase.storage.from("room-models").remove([decodeURIComponent(afterBucket)]);
        }
      }
      const { error: delErr } = await supabase.from("furniture_assets").delete().eq("id", assetId);
      if (delErr) throw delErr;
      setAssets((prev) => prev.filter((a) => a.id !== assetId));
      setAssetStatus("Asset permanently deleted from your library.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to permanently delete asset.");
    }
  };

  const handleDeleteMaterial = async (mat: { id: string; albedo_url?: string | null }) => {
    if (!supabase) return;
    setError(null);
    try {
      if (mat.albedo_url && mat.albedo_url.includes("/room-media/")) {
        const afterBucket = mat.albedo_url.split("/room-media/")[1]?.split("?")[0];
        if (afterBucket) {
          await supabase.storage.from("room-media").remove([decodeURIComponent(afterBucket)]);
        }
      }
      const { error: delErr } = await supabase.from("flooring_materials").delete().eq("id", mat.id);
      if (delErr) throw delErr;
      setMaterials((prev) => prev.filter((m) => m.id !== mat.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete material.");
    }
  };

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        (p.name || "").toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)
    );
  }, [projects, search]);

  const firstName = user?.full_name?.split(" ")[0] || "Designer";
  const initials = (user?.full_name || "R")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const activeProject = projects[0] || null;
  const activeStepIndex = activeProject
    ? Math.max(
        0,
        WORKFLOW_STEPS.findIndex((s) => s.key === activeProject.current_step)
      )
    : 0;

  if (!authLoading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY STUDIO</p>
        <h1 className="mt-4 text-2xl font-semibold">Sign in to open your workspace</h1>
        <p className="mt-2 max-w-sm text-sm text-white/60">
          Track saved rooms, progress checklists, flooring swatches, and 3D layouts securely in the cloud.
        </p>
        <div className="mt-6 flex gap-3">
          <Link
            href="/auth/login"
            className="inline-flex h-10 items-center rounded-md bg-[#7ee85a] px-5 text-sm font-semibold text-[#000001] hover:bg-[#94f073]"
          >
            Log in
          </Link>
          <Link
            href="/auth/signup"
            className="inline-flex h-10 items-center rounded-md border border-white/20 px-5 text-sm font-medium text-white hover:bg-white/10"
          >
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#050505] text-white">
      {/* Left sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-white/10 bg-[#0a0a0a] p-5 lg:flex">
        <div>
          <Link href="/" className="block px-2 text-lg font-bold tracking-[0.2em] text-white">
            ROOMY STUDIO
          </Link>
          <nav className="mt-8 space-y-1">
            {SIDEBAR_TABS.filter((tab) => tab.key !== "team" || hasTeamAccess).map(({ key, icon: Icon, label }) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === "team" && !teamVisited) setTeamVisited(true);
                    startTransition(() => setActiveTab(key));
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                    isActive
                      ? "bg-white/[0.08] font-medium text-white"
                      : "text-white/55 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? "text-[#7ee85a]" : ""}`} />
                  <span>{label}</span>
                </button>
              );
            })}
            <Link
              href="/profile"
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-white/55 transition hover:bg-white/[0.04] hover:text-white"
            >
              <Settings className="h-4 w-4" />
              <span>Settings</span>
            </Link>
          </nav>
        </div>

        {/* Bottom promo / plan card */}
        <div className="space-y-3">
          <div className="rounded-xl bg-[#7ee85a] p-4 text-[#000001]">
            <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-[#000001]/10">
              <Sparkles className="h-4 w-4" />
            </div>
            <p className="text-sm font-bold leading-snug">Level up your studio</p>
            <p className="mt-1 text-xs opacity-75">Unlock video-to-3D &amp; unlimited rooms.</p>
            <Link
              href="/billing"
              className="mt-3 flex h-8 items-center justify-between rounded-md bg-[#000001] px-3 text-xs font-semibold text-white transition hover:bg-[#1a1a1a]"
            >
              View Plans
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-white/50 hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#080808] px-4 sm:px-8">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your rooms, notes, or drafts..."
              className="h-9 w-full rounded-lg border border-white/10 bg-[#121212] pl-9 pr-3 text-xs text-white placeholder-white/40 outline-none focus:border-[#7ee85a]"
            />
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden rounded-full border border-white/10 bg-[#121212] px-3 py-1 text-xs text-white/80 sm:inline-flex">
              {projects.length} Rooms
            </span>
            <ProfileMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-8">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
              {error}
            </div>
          )}

          <PendingTeamInvitesBanner
            onAccepted={() => {
              setHasTeamAccess(true);
              if (user) {
                try {
                  sessionStorage.setItem(`roomy_has_team_${user.id}`, "1");
                } catch {
                  // ignore storage errors
                }
              }
              void loadProjects();
            }}
          />

          {(recovering || (recoverProgress > 0 && recoverProgress < 100)) && (
            <div className="space-y-2 rounded-lg border border-[#7ee85a]/30 bg-[#101010] px-4 py-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/85">{assetStatus || "Saving 3D mesh to your library..."}</span>
                <span className="font-mono text-[#7ee85a]">{recoverProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#7ee85a] transition-all duration-300"
                  style={{ width: `${recoverProgress}%` }}
                />
              </div>
              <p className="text-[11px] text-white/45">
                Switching Dashboard tabs won&apos;t interrupt this. Stay on /dashboard until it hits 100%.
              </p>
            </div>
          )}

          {(teamVisited || activeTab === "team") && (
            <section className={activeTab === "team" ? "space-y-5" : "hidden"}>
              <div>
                <h1 className="text-2xl font-semibold">Team</h1>
                <p className="text-sm text-white/50">
                  Manage your company workspace, seats, invites, roles, and activity.
                </p>
              </div>
              <TeamWorkspaceCard />
            </section>
          )}

          {activeTab === "projects" && (
            <section className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold">Projects</h1>
                  <p className="text-sm text-white/50">All saved 3D rooms synced to your RoomY account.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreate((v) => !v)}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] hover:bg-[#94f073]"
                >
                  <Plus className="h-4 w-4" />
                  New Blank Room
                </button>
              </div>
              {showCreate && (
                <form
                  onSubmit={handleCreate}
                  className="flex flex-col gap-3 rounded-xl border border-[#7ee85a]/40 bg-[#111111] p-4 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Room name (e.g. Living Room)"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="h-10 flex-1 rounded-md border border-white/15 bg-[#0a0a0a] px-3 text-sm text-white outline-none focus:border-[#7ee85a]"
                  />
                  <input
                    type="text"
                    placeholder="Optional note"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    className="h-10 flex-1 rounded-md border border-white/15 bg-[#0a0a0a] px-3 text-sm text-white outline-none focus:border-[#7ee85a]"
                  />
                  <button
                    type="submit"
                    disabled={creating || !newName.trim()}
                    className="h-10 rounded-md bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
                  >
                    {creating ? "Creating..." : "Create & Open"}
                  </button>
                </form>
              )}
              {filteredProjects.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center text-sm text-white/50">
                  No saved rooms yet. Click &ldquo;New Blank Room&rdquo; above.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredProjects.map((project) => (
                    <div
                      key={project.id}
                      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#101010] p-5 transition hover:border-white/25"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate text-base font-semibold">{project.name}</h3>
                          <span className="rounded-full bg-[#d2e6d1]/15 px-2.5 py-0.5 text-[10px] font-medium capitalize text-[#d2e6d1]">
                            {(project.status || "in_progress").replace("_", " ")}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-white/50">
                          {project.description || "Blank-canvas 3D room"}
                        </p>
                      </div>
                      <div className="mt-5 flex items-center justify-between gap-2">
                        <Link
                          href={`/studio/${project.id}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#7ee85a] px-3 text-xs font-semibold text-[#000001] hover:bg-[#94f073]"
                        >
                          Open Studio
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                        <div className="flex items-center gap-1">
                          {activeTeamId && (
                            <ProjectSharePopover
                              projectId={project.id}
                              teamId={activeTeamId}
                              currentTeamId={project.team_id}
                              onChanged={(nextTeamId) =>
                                setProjects((prev) =>
                                  prev.map((p) =>
                                    p.id === project.id ? { ...p, team_id: nextTeamId } : p
                                  )
                                )
                              }
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleSoftDelete(project.id)}
                            className="rounded p-1.5 text-white/40 hover:bg-white/10 hover:text-rose-400"
                            aria-label="Move to trash"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === "assets" && (
            <section className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-semibold">Assets &amp; 3D Materials</h1>
                  <p className="text-sm text-white/50">Reusable .glb items and scraped product specs saved to your library.</p>
                </div>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-white/15 bg-[#121212] px-4 text-xs font-medium text-white hover:border-[#7ee85a]/60 hover:text-[#7ee85a]">
                  <Plus className="h-3.5 w-3.5" />
                  {uploadingGlb ? "Uploading..." : "Upload .glb / .gltf"}
                  <input
                    type="file"
                    accept=".glb,.gltf"
                    className="hidden"
                    disabled={uploadingGlb}
                    onChange={(e) => {
                      void handleUploadGlbAsset(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              {hasTeamAccess && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7ee85a]/30 bg-[#7ee85a]/5 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-[#7ee85a]" />
                    <div>
                      <p className="text-xs font-semibold text-white">Shared Team Assets</p>
                      <p className="text-[11px] text-white/55">
                        Assets shared with your team appear here separately from your personal uploads.
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#7ee85a]">
                    Team Library
                  </span>
                </div>
              )}
              <AssetConverterCard
                userPlan={user?.plan}
                onSaveToAssets={async (convertedFile) => {
                  await handleUploadGlbAsset(convertedFile);
                }}
              />
              {false && (
                <form
                  onSubmit={handleRecoverTripoAsset}
                  className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#101010] p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white">Recover a paid Tripo model</p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      Paste a Tripo task ID to fetch an already-generated .glb for free and save it here.
                    </p>
                  </div>
                  <div className="flex w-full gap-2 sm:w-auto sm:min-w-[340px]">
                    <input
                      type="text"
                      placeholder="Tripo task ID..."
                      value={tripoTaskId}
                      onChange={(e) => setTripoTaskId(e.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-md border border-white/15 bg-[#0a0a0a] px-3 text-xs text-white placeholder-white/35 outline-none focus:border-[#7ee85a]"
                    />
                    <button
                      type="submit"
                      disabled={recovering || !tripoTaskId.trim()}
                      className="h-9 shrink-0 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
                    >
                      {recovering ? "Recovering..." : "Recover"}
                    </button>
                  </div>
                </form>
              )}
              {assetStatus && (
                <div className="rounded-lg border border-[#7ee85a]/30 bg-[#7ee85a]/10 px-4 py-2 text-xs text-[#d2e6d1]">
                  {assetStatus}
                </div>
              )}
              {(() => {
                const allActive = assets.filter((a) => a.category !== "deleted");
                const categories = Array.from(new Set(allActive.map((a) => a.category || "imported")));
                const activeAssets =
                  assetCategoryFilter === "all"
                    ? allActive
                    : allActive.filter((a) => (a.category || "imported") === assetCategoryFilter);
                const removedAssets = assets.filter((a) => a.category === "deleted");
                return (
                  <div className="space-y-6">
                    {categories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {["all", ...categories].map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setAssetCategoryFilter(cat)}
                            className={`rounded-full border px-3 py-1 text-[11px] capitalize transition ${
                              assetCategoryFilter === cat
                                ? "border-[#7ee85a] bg-[#7ee85a]/15 font-medium text-[#7ee85a]"
                                : "border-white/10 bg-[#101010] text-white/60 hover:text-white"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    )}
                    {activeAssets.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center">
                        <Sofa className="mx-auto h-7 w-7 text-white/30" />
                        <p className="mt-3 text-sm font-medium text-white/80">No active assets yet</p>
                        <p className="mt-1 text-xs text-white/45">
                          Open a room studio to import furniture URLs or upload .glb meshes.
                        </p>
                      </div>
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {activeAssets.map((a) => {
                          const glbUrl = a.model_url ? resolveAssetUrl(a.model_url) : null;
                          return (
                            <div
                              key={a.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#101010] p-4"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                {a.image_url ? (
                                  <img
                                    src={a.image_url}
                                    alt={a.name}
                                    className="h-12 w-12 shrink-0 rounded-md border border-white/15 bg-black/40 object-cover"
                                  />
                                ) : (
                                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04]">
                                    <Box className="h-5 w-5 text-[#7ee85a]/80" />
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  {editingAssetId === a.id ? (
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        void handleRenameAsset(a.id);
                                      }}
                                      className="flex items-center gap-1"
                                    >
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingAssetName}
                                        onChange={(e) => setEditingAssetName(e.target.value)}
                                        className="h-7 min-w-0 flex-1 rounded border border-[#7ee85a]/60 bg-[#0a0a0a] px-2 text-xs text-white outline-none"
                                      />
                                      <button
                                        type="submit"
                                        className="rounded p-1 text-[#7ee85a] hover:bg-white/10"
                                        title="Save name"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingAssetId(null);
                                          setEditingAssetName("");
                                        }}
                                        className="rounded p-1 text-white/45 hover:bg-white/10"
                                        title="Cancel"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </form>
                                  ) : (
                                    <p className="truncate text-sm font-semibold">{a.name}</p>
                                  )}
                                  <p className="mt-1 text-xs text-white/50">
                                    {a.width_m} × {a.depth_m} × {a.height_m} m
                                    {assetSizes[a.id] ? ` · ${assetSizes[a.id]}` : ""} · {a.category}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAssetId(a.id);
                                    setEditingAssetName(a.name);
                                  }}
                                  className="rounded p-1.5 text-white/45 hover:bg-white/10 hover:text-white"
                                  title="Rename asset"
                                  aria-label="Rename asset"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {glbUrl && (
                                  <a
                                    href={glbUrl}
                                    download
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded p-1.5 text-white/45 hover:bg-white/10 hover:text-[#7ee85a]"
                                    title="Download .glb"
                                    aria-label="Download .glb"
                                  >
                                    <Download className="h-4 w-4" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAsset(a.id)}
                                  className="rounded p-1.5 text-white/40 hover:bg-white/10 hover:text-rose-400"
                                  title="Remove asset (stays recoverable)"
                                  aria-label="Remove asset"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {removedAssets.length > 0 && (
                      <div className="space-y-3 border-t border-white/10 pt-5">
                        <div>
                          <h2 className="text-sm font-semibold text-white/75">Removed &amp; Recoverable</h2>
                          <p className="text-xs text-white/40">
                            Removed assets stay archived here so you can restore or re-download them without a task ID.
                          </p>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          {removedAssets.map((a) => {
                            const glbUrl = a.model_url ? resolveAssetUrl(a.model_url) : null;
                            return (
                              <div
                                key={a.id}
                                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0b0b] p-4 opacity-60 transition hover:opacity-90"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  {a.image_url ? (
                                    <img
                                      src={a.image_url}
                                      alt={a.name}
                                      className="h-12 w-12 shrink-0 rounded-md border border-white/10 bg-black/40 object-cover grayscale"
                                    />
                                  ) : (
                                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.03]">
                                      <Box className="h-5 w-5 text-white/40" />
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-white/75">{a.name}</p>
                                    <p className="mt-1 text-xs text-white/40">
                                      Removed · {a.width_m} × {a.depth_m} × {a.height_m} m
                                      {assetSizes[a.id] ? ` · ${assetSizes[a.id]}` : ""}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  {glbUrl && (
                                    <a
                                      href={glbUrl}
                                      download
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="rounded p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                                      title="Re-download .glb"
                                      aria-label="Re-download .glb"
                                    >
                                      <Download className="h-4 w-4" />
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleRestoreAsset(a.id)}
                                    className="rounded p-1.5 text-[#7ee85a] hover:bg-[#7ee85a]/10"
                                    title="Restore asset"
                                    aria-label="Restore asset"
                                  >
                                    <RotateCcw className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handlePermanentlyDeleteAsset(a.id)}
                                    className="rounded p-1.5 text-white/40 hover:bg-white/10 hover:text-rose-400"
                                    title="Delete forever from database"
                                    aria-label="Delete forever"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          )}

          {activeTab === "materials" && (
            <section className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-semibold">Materials &amp; Textures</h1>
                  <p className="text-sm text-white/50">
                    Upload PBR .zip packs or click any swatch to edit its Color, Normal, Roughness, Displacement &amp; AO maps.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMaterial(null);
                    setMaterialModalOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7ee85a] px-3.5 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Upload PBR Material (.zip)
                </button>
              </div>
              {hasTeamAccess && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7ee85a]/30 bg-[#7ee85a]/5 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-[#7ee85a]" />
                    <div>
                      <p className="text-xs font-semibold text-white">Shared Team Materials</p>
                      <p className="text-[11px] text-white/55">
                        Materials shared with your team appear here separately from your personal uploads.
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#7ee85a]">
                    Team Library
                  </span>
                </div>
              )}
              {materials.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center">
                  <Layers className="mx-auto h-7 w-7 text-white/30" />
                  <p className="mt-3 text-sm font-medium text-white/80">No saved materials yet</p>
                  <p className="mt-1 text-xs text-white/45">
                    Upload a flooring swatch inside the 3D studio to generate seamless PBR maps.
                  </p>
                </div>
              ) : (
                (() => {
                  const patterns = Array.from(new Set(materials.map((m) => m.pattern || "straight")));
                  const shown =
                    materialPatternFilter === "all"
                      ? materials
                      : materials.filter((m) => (m.pattern || "straight") === materialPatternFilter);
                  return (
                    <div className="space-y-4">
                      {patterns.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {["all", ...patterns].map((pat) => (
                            <button
                              key={pat}
                              type="button"
                              onClick={() => setMaterialPatternFilter(pat)}
                              className={`rounded-full border px-3 py-1 text-[11px] capitalize transition ${
                                materialPatternFilter === pat
                                  ? "border-[#7ee85a] bg-[#7ee85a]/15 font-medium text-[#7ee85a]"
                                  : "border-white/10 bg-[#101010] text-white/60 hover:text-white"
                              }`}
                            >
                              {pat}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {shown.map((m) => {
                          const mapBadges = [
                            m.albedo_url ? "Color" : null,
                            m.normal_url ? "Normal" : null,
                            m.roughness_url ? "Rough" : null,
                            m.displacement_url ? "Disp" : null,
                            m.ao_url ? "AO" : null,
                          ].filter(Boolean) as string[];
                          return (
                            <div
                              key={m.id}
                              onClick={() => {
                                setEditingMaterial(m);
                                setMaterialModalOpen(true);
                              }}
                              className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#101010] p-4 transition hover:border-[#7ee85a]/50 hover:bg-[#141414]"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                {m.albedo_url ? (
                                  <img
                                    src={m.albedo_url}
                                    alt={m.name}
                                    className="h-11 w-11 shrink-0 rounded-md border border-white/15 object-cover"
                                  />
                                ) : (
                                  <span
                                    className="h-11 w-11 shrink-0 rounded-md border border-white/15"
                                    style={{ backgroundColor: m.base_color }}
                                  />
                                )}
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold group-hover:text-[#7ee85a]">
                                    {m.name}
                                  </p>
                                  <p className="text-[11px] capitalize text-white/50">{m.pattern}</p>
                                  {mapBadges.length > 0 && (
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      {mapBadges.map((b) => (
                                        <span
                                          key={b}
                                          className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-medium text-white/60"
                                        >
                                          {b}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteMaterial(m);
                                }}
                                className="shrink-0 rounded p-1.5 text-white/40 hover:bg-white/10 hover:text-rose-400"
                                title="Delete material and image"
                                aria-label="Delete material and image"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              )}
            </section>
          )}

          {activeTab === "dashboard" && (
          <>
          {/* Hero welcome banner with 3 numbered quick-action cards */}
          <section className="grid gap-6 rounded-2xl border border-white/10 bg-[#101010] p-6 xl:grid-cols-[1.05fr_1.2fr] xl:p-8">
            <div className="flex flex-col justify-between gap-6">
              <div>
                <p className="text-sm text-white/60">Welcome back, {firstName}</p>
                <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                  You have {projects.length} saved{" "}
                  {projects.length === 1 ? "room" : "rooms"} ready
                </h1>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreate((v) => !v)}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
                >
                  <Plus className="h-4 w-4" />
                  New Blank Room
                </button>
                <Link
                  href="/profile"
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-white/15 px-4 text-xs font-medium text-white/80 hover:bg-white/5"
                >
                  Account Settings
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* 3 numbered quick-start cards */}
            <div className="grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="group flex min-h-[156px] flex-col justify-between rounded-xl border border-white/10 bg-[#171717] p-4 text-left transition hover:border-white/30"
              >
                <span className="font-mono text-xs text-white/50">01</span>
                <div>
                  <p className="text-sm font-semibold text-white">Blank canvas</p>
                  <p className="mt-1 text-[11px] text-white/55">Start from zero in meters.</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="group flex min-h-[156px] flex-col justify-between rounded-xl bg-[#7ee85a] p-4 text-left text-[#000001] transition hover:bg-[#94f073]"
              >
                <span className="font-mono text-xs font-semibold opacity-70">02</span>
                <div>
                  <p className="text-sm font-bold">Floorplan to 3D</p>
                  <p className="mt-1 text-[11px] opacity-80">Upload a plan &amp; extrude walls.</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="group flex min-h-[156px] flex-col justify-between rounded-xl bg-[#d2e6d1] p-4 text-left text-[#000001] transition hover:bg-[#e1f0e0]"
              >
                <span className="font-mono text-xs font-semibold opacity-65">03</span>
                <div>
                  <p className="text-sm font-bold">Import furniture</p>
                  <p className="mt-1 text-[11px] opacity-75">Paste URLs or drop .glb files.</p>
                </div>
              </button>
            </div>
          </section>

          {/* Inline quick-create drawer */}
          {showCreate && (
            <form
              onSubmit={handleCreate}
              className="flex flex-col gap-3 rounded-xl border border-[#7ee85a]/40 bg-[#111111] p-4 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                required
                autoFocus
                placeholder="Room name (e.g. Living Room)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="h-10 flex-1 rounded-md border border-white/15 bg-[#0a0a0a] px-3 text-sm text-white outline-none focus:border-[#7ee85a]"
              />
              <input
                type="text"
                placeholder="Optional note"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="h-10 flex-1 rounded-md border border-white/15 bg-[#0a0a0a] px-3 text-sm text-white outline-none focus:border-[#7ee85a]"
              />
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="h-10 rounded-md bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
              >
                {creating ? "Creating..." : "Create & Open"}
              </button>
            </form>
          )}

          {/* Bottom 2-column split: Team overview/notes (or Active room summary) + Saved rooms list */}
          <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
            {hasTeamAccess ? (
              <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-[#0d0d0d] p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <p className="text-xs text-white/50">Team workspace</p>
                    <h2 className="mt-1 text-lg font-semibold">
                      Team Overview · {teamRoster.filter((m) => m.status === "accepted").length}{" "}
                      {teamRoster.filter((m) => m.status === "accepted").length === 1 ? "member" : "members"}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTeamVisited(true);
                      startTransition(() => setActiveTab("team"));
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-[11px] font-medium text-white/80 hover:bg-white/10"
                  >
                    Manage Team
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {teamRoster.length === 0 ? (
                  <p className="text-xs text-white/45">No team members found yet. Invite teammates from the Team tab.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {teamRoster.slice(0, 6).map((member) => {
                      const label = member.invited_email || "Member";
                      const initials = label.slice(0, 2).toUpperCase();
                      return (
                        <div
                          key={member.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#141414] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#7ee85a]/15 text-[10px] font-bold text-[#7ee85a]">
                              {initials}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-white">{label}</p>
                              <p className="text-[10px] capitalize text-white/45">
                                {member.role} · {member.status}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-1.5 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between">
                    <label htmlFor="dashboard-team-notes" className="text-xs font-semibold text-white">
                      Team Notes
                    </label>
                    <span className="text-[10px] text-white/40">Auto-saved locally</span>
                  </div>
                  <textarea
                    id="dashboard-team-notes"
                    rows={3}
                    value={teamNotes}
                    onChange={(e) => {
                      const next = e.target.value;
                      setTeamNotes(next);
                      if (typeof window !== "undefined") {
                        try {
                          window.localStorage.setItem(
                            `roomy_team_notes_${activeTeamId || "default"}`,
                            next
                          );
                        } catch {}
                      }
                    }}
                    placeholder="Jot down room specs, client feedback, or driveway measurements for this workspace..."
                    className="w-full resize-none rounded-lg border border-white/10 bg-[#141414] px-3 py-2 text-xs leading-relaxed text-white placeholder:text-white/30 focus:border-[#7ee85a]/50 focus:outline-none"
                  />
                </div>
              </section>
            ) : (
              <section className="flex flex-col justify-between gap-5 rounded-2xl border border-white/10 bg-[#0d0d0d] p-6">
                <div className="border-b border-white/10 pb-4">
                  <p className="text-xs text-white/50">Active room summary</p>
                  <h2 className="mt-1 text-lg font-semibold">
                    {activeProject ? activeProject.name : "No room created yet"}
                  </h2>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-white/10 bg-[#141414] p-3.5">
                    <p className="text-[11px] text-white/45">Saved Rooms</p>
                    <p className="mt-1 text-xl font-semibold text-white">{projects.length}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#141414] p-3.5">
                    <p className="text-[11px] text-white/45">Assets</p>
                    <p className="mt-1 text-xl font-semibold text-white">{assets.length}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#141414] p-3.5">
                    <p className="text-[11px] text-white/45">Materials</p>
                    <p className="mt-1 text-xl font-semibold text-white">{materials.length}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-white/50">
                    {activeProject
                      ? `Last updated ${new Date(activeProject.updated_at).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                        })}`
                      : "Create your first room to launch the 3D studio."}
                  </p>
                  {activeProject ? (
                    <Link
                      href={`/studio/${activeProject.id}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073]"
                    >
                      Open Studio
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCreate(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New Blank Room
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Saved rooms list */}
            <section className="rounded-2xl border border-white/10 bg-[#0d0d0d] p-6">
              <div className="flex items-center justify-between pb-4">
                <h2 className="text-lg font-semibold">Saved Rooms</h2>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="text-xs text-[#7ee85a] hover:underline"
                >
                  + New
                </button>
              </div>

              {loading ? (
                <p className="py-8 text-center text-xs text-white/50">Loading rooms...</p>
              ) : filteredProjects.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 py-12 text-center">
                  <p className="text-sm font-medium text-white/80">No rooms yet</p>
                  <p className="mt-1 text-xs text-white/45">
                    Click &ldquo;New Blank Room&rdquo; above to begin.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredProjects.map((project) => (
                    <div
                      key={project.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141414] p-4 transition hover:border-white/25"
                    >
                      <Link href={`/studio/${project.id}`} className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">{project.name}</p>
                        <p className="mt-0.5 truncate text-xs text-white/50">
                          {project.description || "Blank-canvas 3D room"}
                        </p>
                      </Link>
                      <div className="flex shrink-0 items-center gap-2">
                        {project.team_id ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#7ee85a]">
                            <Users className="h-2.5 w-2.5" />
                            {project.user_id && project.user_id !== user?.id ? "Shared with you" : "Team Shared"}
                          </span>
                        ) : (
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium text-white/55">
                            Personal
                          </span>
                        )}
                        <span className="rounded-full bg-[#d2e6d1]/15 px-2.5 py-0.5 text-[10px] font-medium capitalize text-[#d2e6d1]">
                          {project.status.replace("_", " ")}
                        </span>
                        <button
                          type="button"
                          aria-label="Move to trash"
                          onClick={() => handleSoftDelete(project.id)}
                          className="rounded p-1 text-white/40 transition hover:bg-white/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
          </>
          )}
        </main>
      </div>
      {materialModalOpen && user?.id && (
        <MaterialMapsModal
          material={editingMaterial}
          userId={user.id}
          activeTeamId={activeTeamId}
          onClose={() => {
            setMaterialModalOpen(false);
            setEditingMaterial(null);
          }}
          onSaved={(saved, isNew) => {
            setMaterials((prev) =>
              isNew ? [saved, ...prev] : prev.map((m) => (m.id === saved.id ? saved : m))
            );
          }}
        />
      )}
    </div>
  );
}
