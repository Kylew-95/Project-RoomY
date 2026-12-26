from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

OpeningType = Literal["door", "window"]
FlooringPattern = Literal["straight", "herringbone", "chevron", "grid", "brick"]
ScaleMode = Literal["design", "exact"]


class Opening(BaseModel):
    id: str
    type: OpeningType
    offset_m: float = Field(ge=0, description="Distance from wall start (x1, z1) to opening start in meters")
    width_m: float = Field(gt=0)
    height_m: float = Field(gt=0)
    sill_height_m: float = Field(default=0.0, ge=0)
    flip_swing: bool = False


class Wall(BaseModel):
    id: str
    x1: float
    z1: float
    x2: float
    z2: float
    height_m: float = Field(gt=0)
    thickness_m: float = Field(gt=0, default=0.15)
    color: str = "#e8e4dc"
    openings: list[Opening] = Field(default_factory=list)


class Divider(BaseModel):
    id: str
    x: float
    z: float
    width_m: float = Field(gt=0)
    height_m: float = Field(gt=0)
    thickness_m: float = Field(gt=0, default=0.06)
    rotation_y_deg: float = 0.0
    color: str = "#c9b8a3"
    opacity: float = Field(default=1.0, ge=0.1, le=1.0)
    label: str = "Divider"


class FurnitureItem(BaseModel):
    id: str
    name: str
    source_url: str | None = None
    image_url: str | None = None
    model_url: str | None = None
    price: float | None = None
    currency: str | None = None
    width_m: float = Field(gt=0)
    depth_m: float = Field(gt=0)
    height_m: float = Field(gt=0)
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0
    rotation_y_deg: float = 0.0
    flip_h: bool = False
    flip_v: bool = False
    color: str = "#8a9a9e"
    locked: bool = False
    category: str = "furniture"


class FlooringConfig(BaseModel):
    id: str
    name: str = "Custom Flooring"
    source_url: str | None = None
    pattern: FlooringPattern = "straight"
    rotation_deg: float = Field(default=0.0, ge=0.0, le=360.0)
    plank_width_m: float = Field(default=0.18, gt=0.01)
    plank_length_m: float = Field(default=1.2, gt=0.01)
    grout_width_m: float = Field(default=0.004, ge=0.0)
    grout_color: str = "#5b554c"
    base_color: str = "#b8956a"
    albedo_url: str | None = None
    normal_url: str | None = None
    roughness_url: str | None = None
    roughness: float = Field(default=0.65, ge=0.0, le=1.0)
    metalness: float = Field(default=0.0, ge=0.0, le=1.0)


class CalibrationReference(BaseModel):
    id: str
    label: str
    measured_m: float = Field(gt=0)
    estimated_m: float | None = Field(default=None, gt=0)
    source: Literal["auto_door", "auto_socket", "auto_counter", "user_manual"] = "user_manual"


class SceneState(BaseModel):
    walls: list[Wall] = Field(default_factory=list)
    dividers: list[Divider] = Field(default_factory=list)
    furniture: list[FurnitureItem] = Field(default_factory=list)
    flooring: FlooringConfig | None = None
    scale_mode: ScaleMode = "design"
    scale_confidence_margin_pct: float | None = Field(default=None, ge=0, le=100)
    calibration_references: list[CalibrationReference] = Field(default_factory=list)


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    scene: SceneState | None = None
    thumbnail_url: str | None = None


class ProjectResponse(BaseModel):
    id: str
    user_id: str
    name: str
    description: str
    scene: SceneState
    thumbnail_url: str | None = None
    created_at: str
    updated_at: str


class JobResponse(BaseModel):
    id: str
    job_type: str
    status: Literal["queued", "running", "completed", "failed", "unavailable"]
    progress: int = Field(ge=0, le=100)
    message: str = ""
    result: dict | None = None
    error: str | None = None
    created_at: str
    updated_at: str
