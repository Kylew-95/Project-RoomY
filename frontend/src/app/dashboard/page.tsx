"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Box, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listProjects();
      setProjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    void loadProjects();
  }, [authLoading, user, loadProjects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const project = await api.createProject({
        name: newName.trim(),
        description: newDesc.trim(),
      });
      router.push(`/studio/${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
      setCreating(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    try {
      await api.deleteProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete project.");
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Sign in to view your dashboard</h1>
        <p className="mt-2 text-muted-foreground">
          Create and save blank-canvas 3D room projects tied to your account.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild>
            <Link href="/auth/login">Sign in</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/auth/signup">Create account</Link>
          </Button>
        </div>
      </div>
    );
  }

  const totalWalls = projects.reduce((acc, p) => acc + p.scene.walls.length, 0);
  const totalFurniture = projects.reduce((acc, p) => acc + p.scene.furniture.length, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your saved 3D room projects or launch a fresh blank canvas.
          </p>
        </div>
        <div className="flex gap-4 text-sm">
          <div className="rounded-lg border bg-card px-4 py-2">
            <span className="text-muted-foreground">Projects</span>
            <p className="text-xl font-semibold">{projects.length}</p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-2">
            <span className="text-muted-foreground">Walls</span>
            <p className="text-xl font-semibold">{totalWalls}</p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-2">
            <span className="text-muted-foreground">Furniture</span>
            <p className="text-xl font-semibold">{totalFurniture}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-5 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Quick create */}
      <Card className="mt-6">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4" />
            New Blank-Canvas Project
          </CardTitle>
        </CardHeader>
        <form onSubmit={handleCreate} className="flex flex-col gap-3 px-6 pb-6 sm:flex-row">
          <input
            type="text"
            required
            placeholder="Project name (e.g. Living Room Renovation)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex h-10 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <input
            type="text"
            placeholder="Optional notes"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            className="flex h-10 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <Button type="submit" disabled={creating || !newName.trim()}>
            {creating ? "Creating..." : "Create & Open Studio"}
          </Button>
        </form>
      </Card>

      {/* Projects grid */}
      <div className="mt-8">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading projects...</p>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
            <Box className="h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 text-lg font-medium">No rooms yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Create your first project above to open the blank-canvas 3D studio.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <Card key={project.id} className="flex flex-col">
                <CardHeader>
                  <CardTitle className="truncate">{project.name}</CardTitle>
                  <CardDescription className="line-clamp-2 min-h-[2.5rem]">
                    {project.description || "Blank-canvas room studio project"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 text-xs text-muted-foreground">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded bg-secondary px-2 py-1">
                      {project.scene.walls.length} walls
                    </span>
                    <span className="rounded bg-secondary px-2 py-1">
                      {project.scene.furniture.length} items
                    </span>
                    <span className="rounded bg-secondary px-2 py-1 capitalize">
                      {project.scene.scale_mode} mode
                    </span>
                  </div>
                </CardContent>
                <CardFooter className="justify-between gap-2">
                  <Button size="sm" asChild>
                    <Link href={`/studio/${project.id}`}>
                      Open Studio
                      <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete project"
                    onClick={() => handleDelete(project.id)}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
