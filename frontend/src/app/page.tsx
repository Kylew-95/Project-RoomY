import Link from "next/link";
import { ArrowRight, Box, Layers, Ruler, ScanLine, Sofa, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FEATURES = [
  {
    icon: Ruler,
    title: "Design & Exact Fit Scale",
    description:
      "Start from an auto-scaled room (±5–15% margin) or lock verified dimensions for tight clearance checks.",
  },
  {
    icon: Layers,
    title: "Parametric Architecture",
    description:
      "Walls with 1D interval-sweep door and window cutouts plus movable floor-snapped dividers.",
  },
  {
    icon: Box,
    title: "Live PBR Flooring",
    description:
      "Upload any swatch or URL to generate seamless albedo, normal, and roughness maps in straight, herringbone, chevron, grid, or brick.",
  },
  {
    icon: Sofa,
    title: "URL-to-Furniture",
    description:
      "Scrape real product dimensions, imagery, and pricing from retail pages, then import .glb meshes straight into your scene.",
  },
  {
    icon: ScanLine,
    title: "Floorplan & Photo Vision",
    description:
      "Connect Vision LLM, metric depth (Depth Pro / Metric3D), and SAM 2.1 segmentation pipelines to reconstruct real spaces.",
  },
  {
    icon: Video,
    title: "Walkthrough Video Jobs",
    description:
      "Upload .mp4/.mov walkthroughs with async background polling for VGGT / MASt3R-SLAM and SpatialLM reconstruction.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="border-b bg-gradient-to-b from-secondary/50 to-background">
        <div className="mx-auto flex max-w-6xl flex-col items-center px-4 py-20 text-center sm:px-6 lg:py-28">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border bg-background px-3.5 py-1 text-xs font-medium text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-accent" />
            Blank-Canvas 3D Studio · Real-World Meters
          </div>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
            Design rooms to real dimensions before you buy or build.
          </h1>
          <p className="mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
            RoomY Studio pairs parametric architecture, live procedural PBR flooring, and magnetic snapping with
            AI-ready URL-to-3D, floorplan, photo, and video reconstruction pipelines.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" asChild>
              <Link href="/auth/signup">
                Start a blank room
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/dashboard">Open Dashboard</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Built for spatial precision
          </h2>
          <p className="mt-2 text-muted-foreground">
            No hardcoded demo rooms or fake data. Every studio session initializes with an empty canvas ready for
            your measurements, assets, and scans.
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <Card key={title} className="transition-shadow hover:shadow-md">
              <CardHeader>
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-foreground">
                  <Icon className="h-5 w-5" />
                </div>
                <CardTitle>{title}</CardTitle>
                <CardDescription className="pt-1 leading-relaxed">{description}</CardDescription>
              </CardHeader>
              <CardContent />
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
