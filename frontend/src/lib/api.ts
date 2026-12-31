import { supabase } from "./supabase";
import type { JobStatus, Project, SceneState, User } from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

export function resolveAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    path.startsWith("blob:") ||
    path.startsWith("data:")
  ) {
    return path;
  }
  return `${API_BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
    });
  } catch (err) {
    console.error(`[RoomY API] Request to ${API_BASE_URL}${path} failed:`, err);
    if (API_BASE_URL.includes("localhost:8000")) {
      throw new Error(
        "Backend API isn't connected yet. Set NEXT_PUBLIC_API_URL on Vercel to your live Railway backend URL."
      );
    }
    throw new Error(`Could not reach backend API (${API_BASE_URL}).`);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        message = body.detail;
      } else if (typeof body?.message === "string") {
        message = body.message;
      }
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  // Auth (Supabase Auth handles sign-in/sign-up; backend verifies token & syncs profile)
  authConfig: () => apiFetch<{ provider: string; configured: boolean }>("/api/auth/config"),
  me: () => apiFetch<User>("/api/auth/me"),

  // AI Prompt & Blueprint to 3D Scene Builder
  buildSceneWithAI: (prompt: string, file?: File | null) => {
    const form = new FormData();
    form.append("prompt", prompt);
    if (file) form.append("file", file);
    return apiFetch<{
      status: "completed" | "unavailable";
      message: string;
      scene: {
        summary: string;
        walls: import("./types").Wall[];
        floorings: import("./types").FlooringConfig[];
        furniture: import("./types").FurnitureItem[];
      } | null;
    }>("/api/ai/build-scene", {
      method: "POST",
      body: form,
    });
  },

  // Admin Dashboard (protected by ADMIN_EMAILS on backend)
  adminOverview: () =>
    apiFetch<{
      metrics: {
        total_users: number;
        active_paid: number;
        total_projects: number;
        total_ai_credits_used: number;
        total_bonus_credits: number;
      };
      audit_logs: {
        id: string;
        user_id: string | null;
        action: string;
        metadata: Record<string, unknown>;
        created_at: string;
      }[];
    }>("/api/admin/overview"),
  adminListUsers: (q = "") =>
    apiFetch<
      {
        id: string;
        email: string;
        full_name: string;
        plan: string;
        subscription_status: string;
        stripe_customer_id: string | null;
        stripe_subscription_id: string | null;
        ai_credits_used: number;
        bonus_ai_credits: number;
        uploads_used: number;
        created_at: string;
        updated_at: string;
      }[]
    >(`/api/admin/users?q=${encodeURIComponent(q)}`),
  adminAdjustCredits: (userId: string, delta: number) =>
    apiFetch<{ user_id: string; bonus_ai_credits: number }>(`/api/admin/users/${userId}/credits`, {
      method: "POST",
      body: JSON.stringify({ delta }),
    }),
  adminUpdatePlan: (
    userId: string,
    payload: { plan: string; subscription_status: string; stripe_seats?: number }
  ) =>
    apiFetch<{
      user_id: string;
      plan: string;
      subscription_status: string;
      stripe_updated: boolean;
      message: string;
    }>(`/api/admin/users/${userId}/plan`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Profile & Data Subject Rights
  updateProfile: (payload: { full_name?: string; current_password?: string; new_password?: string }) =>
    apiFetch<User>("/api/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  exportMyData: () => apiFetch<Record<string, unknown>>("/api/users/me/export"),
  deleteMyAccount: (confirm: string) =>
    apiFetch<{ status: string; message: string; supabase_auth_deleted: boolean }>("/api/users/me", {
      method: "DELETE",
      body: JSON.stringify({ confirm }),
    }),

  // Projects
  listProjects: () => apiFetch<Project[]>("/api/projects"),
  createProject: (payload: { name: string; description?: string }) =>
    apiFetch<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getProject: (projectId: string) => apiFetch<Project>(`/api/projects/${projectId}`),
  updateProject: (projectId: string, payload: { name?: string; description?: string; scene?: SceneState }) =>
    apiFetch<Project>(`/api/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProject: (projectId: string) =>
    apiFetch<void>(`/api/projects/${projectId}`, { method: "DELETE" }),

  // Billing (Stripe subscriptions & live catalog fetched directly from Stripe)
  billingCatalog: () =>
    apiFetch<{
      stripe_enabled: boolean;
      items: {
        id: "pro" | "studio" | "topup";
        price_id: string;
        name: string;
        description: string;
        unit_amount: number | null;
        currency: string;
        price_formatted: string;
        interval: string | null;
        lookup_key: string | null;
      }[];
    }>("/api/billing/catalog"),
  billingStatus: () =>
    apiFetch<{
      stripe_enabled: boolean;
      plan: string;
      subscription_status: string;
      current_period_end?: string | null;
      ai_credits_used: number;
      ai_credits_limit: number;
      bonus_ai_credits: number;
      uploads_used: number;
      uploads_limit: number;
      message: string;
    }>("/api/billing/status"),
  createCheckoutSession: (
    plan: "pro" | "studio" | "team" | "team_plus" | "topup",
    quantity = 1,
    cycle: "monthly" | "annual" = "monthly"
  ) =>
    apiFetch<{ status: "ready" | "not_configured"; checkout_url: string | null; message: string }>(
      "/api/billing/checkout-session",
      { method: "POST", body: JSON.stringify({ plan, quantity, cycle }) }
    ),
  createElementsIntent: (
    plan: "pro" | "studio" | "team" | "team_plus" | "topup",
    quantity = 1,
    cycle: "monthly" | "annual" = "monthly"
  ) =>
    apiFetch<{
      status: "ready" | "not_configured";
      client_secret: string | null;
      mode: "payment" | "subscription" | null;
      amount: number | null;
      currency: string;
      plan_name: string | null;
      message: string;
    }>("/api/billing/elements-intent", {
      method: "POST",
      body: JSON.stringify({ plan, quantity, cycle }),
    }),
  createPortalSession: () =>
    apiFetch<{ status: "ready" | "not_configured"; portal_url: string | null; message: string }>(
      "/api/billing/portal-session",
      { method: "POST" }
    ),
  billingManage: () =>
    apiFetch<{
      stripe_enabled: boolean;
      subscription: {
        id?: string | null;
        plan_id: string;
        plan_name: string;
        status: string;
        cancel_at_period_end: boolean;
        current_period_end?: string | null;
        amount_minor: number;
        currency: string;
      };
      payment_method: {
        id: string;
        type: string;
        brand: string;
        last4?: string | null;
        exp_month?: number | null;
        exp_year?: number | null;
        wallet?: string | null;
        email?: string | null;
        holder_name?: string | null;
      } | null;
    }>("/api/billing/manage"),
  cancelSubscription: () =>
    apiFetch<{
      subscription_id: string;
      status: string;
      cancel_at_period_end: boolean;
      current_period_end?: string | null;
    }>("/api/billing/subscription/cancel", { method: "POST" }),
  resumeSubscription: () =>
    apiFetch<{
      subscription_id: string;
      status: string;
      cancel_at_period_end: boolean;
      current_period_end?: string | null;
    }>("/api/billing/subscription/resume", { method: "POST" }),
  createPaymentMethodSetup: () =>
    apiFetch<{ status: "ready" | "not_configured"; checkout_url: string | null; message: string }>(
      "/api/billing/payment-method/setup",
      { method: "POST" }
    ),

  // Phase 3 — Furniture & Flooring
  scrapeFurniture: (url: string, generate3d = true) =>
    apiFetch<{
      product: {
        source_url: string;
        name: string;
        image_url: string | null;
        image_candidates?: string[];
        price: number | null;
        currency: string | null;
        width_m: number | null;
        depth_m: number | null;
        height_m: number | null;
        dimensions_detected: boolean;
      };
      mesh: {
        status: string;
        provider: string | null;
        model_url: string | null;
        message: string;
      } | null;
    }>("/api/scrape-furniture", {
      method: "POST",
      body: JSON.stringify({ url, generate_3d: generate3d }),
    }),
  uploadGlb: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<{ model_url: string; filename: string }>("/api/furniture/upload-glb", {
      method: "POST",
      body: form,
    });
  },
  pollTripoTask: (taskId: string) =>
    apiFetch<{
      status: "running" | "completed" | "failed" | "unavailable";
      progress: number;
      model_url: string | null;
      image_url?: string | null;
      message: string;
    }>(`/api/furniture/tripo-task/${encodeURIComponent(taskId)}`),
  flooringFromSource: (params: { file?: File; source_url?: string; name?: string }) => {
    const form = new FormData();
    if (params.file) form.append("file", params.file);
    if (params.source_url) form.append("source_url", params.source_url);
    form.append("name", params.name || "Custom Flooring");
    return apiFetch<{
      id: string;
      name: string;
      base_color: string;
      albedo_url: string;
      normal_url: string;
      roughness_url: string;
      source_url?: string;
    }>("/api/flooring/from-source", {
      method: "POST",
      body: form,
    });
  },

  // Phase 4 — Floorplan, Room Photo & Walkthrough Video
  parseFloorplan: (file: File, defaultWallHeightM = 2.7) => {
    const form = new FormData();
    form.append("file", file);
    form.append("default_wall_height_m", String(defaultWallHeightM));
    return apiFetch<{
      status: string;
      walls: SceneState["walls"];
      scale_confidence_margin_pct?: number;
      message: string;
    }>("/api/parse-floorplan", { method: "POST", body: form });
  },
  reconstructRoom: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<{
      status: string;
      depth_and_scale: {
        status: string;
        scale_mode: "design" | "exact";
        scale_confidence_margin_pct: number;
        references: SceneState["calibration_references"];
        walls?: SceneState["walls"];
        message: string;
      };
      segmentation: {
        status: string;
        furniture: SceneState["furniture"];
        inpainted_background_url: string | null;
        message: string;
      };
    }>("/api/reconstruct-room", { method: "POST", body: form });
  },
  reconstructVideo: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<JobStatus>("/api/reconstruct-video", { method: "POST", body: form });
  },
  getJob: (jobId: string) => apiFetch<JobStatus>(`/api/jobs/${jobId}`),

  /** Edit or restyle an image using Replicate (black-forest-labs/flux-kontext-pro). */
  editImage: (params: {
    prompt: string;
    file?: File;
    image_url?: string;
    aspect_ratio?: string;
    output_format?: "png" | "jpg";
    safety_tolerance?: number;
  }) => {
    const form = new FormData();
    form.append("prompt", params.prompt);
    if (params.file) form.append("file", params.file);
    if (params.image_url) form.append("image_url", params.image_url);
    form.append("aspect_ratio", params.aspect_ratio || "match_input_image");
    form.append("output_format", params.output_format || "png");
    form.append("safety_tolerance", String(params.safety_tolerance ?? 2));
    return apiFetch<{
      status: "completed" | "unavailable";
      provider?: string;
      model?: string;
      image_url: string | null;
      message: string;
    }>("/api/edit-image", { method: "POST", body: form });
  },
};

export async function pollJobUntilDone(
  jobId: string,
  onUpdate: (job: JobStatus) => void,
  intervalMs = 2000,
  maxAttempts = 60
): Promise<JobStatus> {
  for (let i = 0; i < maxAttempts; i++) {
    const job = await api.getJob(jobId);
    onUpdate(job);
    if (job.status === "completed" || job.status === "failed" || job.status === "unavailable") {
      return job;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error("Timed out waiting for background job.");
}
