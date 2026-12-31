export type OpeningType = "door" | "window";
export type OpeningShape = "rect" | "arch" | "circle" | "diamond";
export type WindowGrille = "none" | "cross" | "grid" | "diagonal";
export type FlooringPattern =
  | "straight"
  | "herringbone"
  | "herringbone_zigzag"
  | "double_herringbone"
  | "chevron"
  | "basketweave"
  | "diagonal"
  | "parquet"
  | "grid"
  | "brick"
  | "roof_slate"
  | "roof_terracotta"
  | "roof_shingle"
  | "roof_metal"
  | "stone_cobble";
export type ScaleMode = "design" | "exact";

/** Shared UV transform options applied uniformly across Walls, Stairs, and Dividers. */
export interface TextureTransform {
  rotation_deg?: number;
  scale_x?: number;
  scale_y?: number;
  offset_x?: number;
  offset_y?: number;
  /** Subtle procedural roughness/bump noise (0 = off, 1 = strong) to break up tiling repetition. */
  variation?: number;
  pattern?: FlooringPattern;
}

export interface Opening {
  id: string;
  type: OpeningType;
  offset_m: number;
  width_m: number;
  height_m: number;
  sill_height_m: number;
  flip_swing?: boolean;
  swing_out?: boolean;
  arched?: boolean;
  shape?: OpeningShape;
  grille?: WindowGrille;
  has_door?: boolean;
  door_open_deg?: number;
  door_color?: string;
}

export type WallShape = "straight" | "curve" | "s_curve" | "wave" | "zigzag" | "polygon";

export interface Wall {
  id: string;
  name?: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y?: number;
  height_m: number;
  thickness_m: number;
  shape?: WallShape;
  curve_m?: number;
  polygon_sides?: number;
  wave_frequency?: number;
  color: string;
  inner_color?: string;
  outer_color?: string;
  inner_texture_url?: string | null;
  outer_texture_url?: string | null;
  inner_texture_transform?: TextureTransform;
  outer_texture_transform?: TextureTransform;
  openings: Opening[];
  hidden?: boolean;
  locked?: boolean;
}

export interface Divider {
  id: string;
  x: number;
  y?: number;
  z: number;
  width_m: number;
  height_m: number;
  thickness_m: number;
  rotation_y_deg: number;
  color: string;
  opacity: number;
  label: string;
  /** Arc angle in degrees: 0 = flat, 180 = semicircle, 360 = hollow cylinder. */
  curve_deg?: number;
  /** Optional independent start/end angles in degrees for freeform arc-end dragging. */
  curve_start_deg?: number;
  curve_end_deg?: number;
  /** Inner/centerline radius in meters when curved (defaults to width_m / 2). */
  curve_radius_m?: number;
  /** Optional independent Z radius for oval/asymmetric curved dividers. */
  curve_radius_z_m?: number;
  /** Architectural material preset so cutout barriers match stair handrails (metal, glass, wood, etc.). */
  material_style?: "default" | "metal" | "solid_metal" | "wood" | "glass" | "brick";
  texture_url?: string | null;
  texture_transform?: TextureTransform;
  hidden?: boolean;
  locked?: boolean;
}

export type FurnitureShape =
  | "box"
  | "cylinder"
  | "l_shape"
  | "arch_block"
  | "stairs"
  | "column"
  | "hollow_box"
  | "revolving_door"
  | "auto_door";

export interface FurnitureItem {
  id: string;
  name: string;
  source_url?: string | null;
  image_url?: string | null;
  model_url?: string | null;
  price?: number | null;
  currency?: string | null;
  width_m: number;
  depth_m: number;
  height_m: number;
  x: number;
  y: number;
  z: number;
  rotation_x_deg?: number;
  rotation_y_deg: number;
  rotation_z_deg?: number;
  flip_h: boolean;
  flip_v: boolean;
  color: string;
  shape?: FurnitureShape;
  stair_steps?: number;
  stair_curve_deg?: number;
  stair_start_deg?: number;
  stair_radius_m?: number;
  stair_open_riser?: boolean;
  stair_tread_thick_m?: number;
  stair_curved_treads?: boolean;
  stair_rails?: "none" | "outer" | "inner" | "both";
  stair_rail_height_m?: number;
  stair_rail_style?: "metal" | "solid_metal" | "wood" | "glass" | "brick";
  stair_inner_rail_style?: "metal" | "solid_metal" | "wood" | "glass" | "brick";
  stair_material?: "default" | "wood" | "glass" | "brick" | "mortar" | "carpet";
  stair_texture_url?: string | null;
  stair_texture_transform?: TextureTransform;
  stair_bottom_color?: string;
  stair_bottom_texture_url?: string | null;
  stair_bottom_texture_transform?: TextureTransform;
  /** Optional wall thickness for hollow_box (Hollow Block / Lift Shaft) in meters. */
  hollow_wall_m?: number;
  /** Optional sliding lift door opening (0 = closed, 1 = fully open). */
  lift_door_open?: number;
  lift_has_doors?: boolean;
  /** Optional custom color for the sliding lift doors on hollow_box. */
  lift_door_color?: string;
  stair_landing?: boolean;
  stair_landing_depth_m?: number;
  stair_landing_width_m?: number;
  stair_landing_arc_deg?: number;
  edit_top_step?: boolean;
  edit_bottom_step?: boolean;
  top_step_extend_m?: number;
  top_step_extend_inner_m?: number;
  top_step_width_scale?: number;
  top_step_rotate_deg?: number;
  /** Freeform local [x, z] corner points for the top step (4 corners, clockwise). */
  top_step_corners?: [number, number][];
  bottom_step_extend_m?: number;
  bottom_step_extend_inner_m?: number;
  bottom_step_width_scale?: number;
  bottom_step_rotate_deg?: number;
  /** Freeform local [x, z] corner points for the bottom step (4 corners, clockwise). */
  bottom_step_corners?: [number, number][];
  hidden?: boolean;
  locked?: boolean;
  category?: string;
}

export interface FloorCutout {
  id: string;
  x: number;
  z: number;
  width_m: number;
  depth_m: number;
  shape?: "rect" | "circle";
}

export interface FlooringConfig {
  id: string;
  name: string;
  source_url?: string | null;
  pattern: FlooringPattern;
  rotation_deg: number;
  plank_width_m: number;
  plank_length_m: number;
  grout_width_m: number;
  grout_color: string;
  base_color: string;
  albedo_url?: string | null;
  normal_url?: string | null;
  roughness_url?: string | null;
  displacement_url?: string | null;
  ao_url?: string | null;
  roughness: number;
  metalness: number;
  // Optional manual transform (when unset, flooring defaults to 8×8 at y=0)
  x?: number;
  y?: number;
  z?: number;
  width_m?: number;
  depth_m?: number;
  thickness_m?: number;
  corner_radius_m?: number;
  /** Per-corner radii [NW (-X,-Z), NE (+X,-Z), SE (+X,+Z), SW (-X,+Z)] in meters. */
  corner_radii_m?: [number, number, number, number];
  /** Per-edge quadratic curve offsets [North (-Z), East (+X), South (+Z), West (-X)] in meters (+ outward, - inward). */
  edge_curves_m?: [number, number, number, number];
  /** Floor profile mode: rectangular slab (default) or curved/spiral arc ribbon (e.g. driveways, ramps). */
  floor_shape?: "rect" | "curved";
  /** Sweep angle in degrees for curved/spiral floors (-360 to 360). */
  curve_deg?: number;
  /** Inner radius in meters for curved/spiral floors. */
  curve_inner_radius_m?: number;
  /** Radial width in meters for curved/spiral floors (e.g. driveway width). */
  curve_width_m?: number;
  /** Straight run-in length in meters before the curved arc starts (ideal for sloped driveways). */
  curve_lead_m?: number;
  /** Straight run-out length in meters after the curved arc ends (straightens the exit). */
  curve_tail_m?: number;
  /** Vertical slope easing profile along the curved/spiral floor. */
  curve_ease?: "linear" | "ease_in_out" | "ease_out";
  /** Vertical rise in meters from start to end of curved/spiral floor (0 = flat arc, >0 = spiral ramp). */
  curve_rise_m?: number;
  /** Optional retaining/side walls that follow the exact curved floor path & slope. */
  curve_walls?: "none" | "inner" | "outer" | "both";
  /** Wall top profile: "follow" keeps constant height along slope; "level_top" keeps top flat so wall deepens as ramp drops. */
  curve_wall_mode?: "follow" | "level_top";
  /** Height of curved floor side walls in meters (default 1.0). */
  curve_wall_height_m?: number;
  /** Thickness of curved floor side walls in meters (default 0.18). */
  curve_wall_thickness_m?: number;
  /** Color of curved floor side walls (default #e5e0d8). */
  curve_wall_color?: string;
  /** Optional 3D rotation of the floor slab around the Y axis in degrees. */
  rotation_y_deg?: number;
  /** Mirror the floor slab horizontally across X. */
  flip_h?: boolean;
  /** Invert the vertical slope of curved/spiral floors. */
  flip_v?: boolean;
  hidden?: boolean;
  locked?: boolean;
  cutouts?: FloorCutout[];
  /** Independent top/bottom surface transform & underside color/texture (mirrors Wall Surfaces). */
  top_texture_transform?: TextureTransform;
  bottom_color?: string;
  bottom_texture_url?: string | null;
  bottom_texture_transform?: TextureTransform;
}

export interface CalibrationReference {
  id: string;
  label: string;
  measured_m: number;
  estimated_m?: number | null;
  source: "auto_door" | "auto_socket" | "auto_counter" | "user_manual";
}

export interface SceneGroup {
  id: string;
  name: string;
  memberIds: string[];
}

export interface SceneState {
  walls: Wall[];
  dividers: Divider[];
  furniture: FurnitureItem[];
  flooring: FlooringConfig | null;
  floorings?: FlooringConfig[];
  groups?: SceneGroup[];
  scale_mode: ScaleMode;
  scale_confidence_margin_pct: number | null;
  calibration_references: CalibrationReference[];
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
  plan: string;
  subscription_status: string;
  stripe_customer_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string;
  scene: SceneState;
  thumbnail_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobStatus {
  id: string;
  job_type: string;
  status: "queued" | "running" | "completed" | "failed" | "unavailable";
  progress: number;
  message: string;
  result?: Record<string, unknown> | null;
  error?: string | null;
  created_at: string;
  updated_at: string;
}
