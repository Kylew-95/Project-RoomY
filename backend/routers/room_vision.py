from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from schemas.scene import JobResponse
from security import get_current_user
from services.entitlements import PRO_AND_UP, STUDIO_AND_UP, consume_ai_credit, require_plan
from services.depth_scale import compute_exact_fit_scale_factor, estimate_metric_depth_and_scale
from services.replicate_service import replicate_is_configured, run_flux_kontext_edit
from services.segmentation import segment_and_inpaint_room
from services.video_to_3d import create_job, get_job, run_video_reconstruction_job, save_uploaded_video

router = APIRouter(prefix="/api", tags=["room-vision"])


class ExactFitRequest(BaseModel):
    references: list[dict]


@router.post("/reconstruct-room")
async def reconstruct_room(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
) -> dict:
    """Photo -> metric depth + reference scale inference + SAM 2.1 furniture segmentation."""
    require_plan(current_user, PRO_AND_UP, "Room photo reconstruction")
    consume_ai_credit(current_user, amount=1)
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")
    filename = file.filename or "room.jpg"

    depth_result = await estimate_metric_depth_and_scale(data, filename)
    seg_result = await segment_and_inpaint_room(data, filename)

    overall_status = (
        "completed"
        if depth_result["status"] == "completed" and seg_result["status"] == "completed"
        else "partial"
        if depth_result["status"] == "completed" or seg_result["status"] == "completed"
        else "unavailable"
    )

    return {
        "status": overall_status,
        "depth_and_scale": depth_result,
        "segmentation": seg_result,
    }


@router.post("/calibrate-exact-fit")
def calibrate_exact_fit(payload: ExactFitRequest) -> dict:
    factor = compute_exact_fit_scale_factor(payload.references)
    if factor is None:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one reference with positive measured_m and estimated_m values.",
        )
    return {"scale_mode": "exact", "scale_factor": factor}


@router.post("/reconstruct-video", response_model=JobResponse, status_code=202)
async def reconstruct_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
) -> JobResponse:
    """Upload a walkthrough video (.mp4/.mov) and start an async reconstruction job."""
    require_plan(current_user, STUDIO_AND_UP, "Walkthrough video-to-3D")
    consume_ai_credit(current_user, amount=1)
    filename = file.filename or "walkthrough.mp4"
    if not filename.lower().endswith((".mp4", ".mov", ".webm", ".m4v")):
        raise HTTPException(status_code=400, detail="Supported video formats: .mp4, .mov, .webm, .m4v.")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty video uploaded.")

    video_path = save_uploaded_video(data, filename)
    job_id = create_job(job_type="video_reconstruction", message="Video uploaded; queued for reconstruction.")
    background_tasks.add_task(run_video_reconstruction_job, job_id, video_path, filename)

    job = get_job(job_id)
    assert job is not None
    return JobResponse(**job)


@router.get("/jobs/{job_id}", response_model=JobResponse)
def get_job_status(job_id: str) -> JobResponse:
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return JobResponse(**job)


@router.post("/edit-image")
async def edit_image_with_flux(
    prompt: str = Form(...),
    image_url: str | None = Form(default=None),
    aspect_ratio: str = Form(default="match_input_image"),
    output_format: str = Form(default="png"),
    safety_tolerance: int = Form(default=2),
    file: UploadFile | None = File(default=None),
    current_user: dict = Depends(get_current_user),
) -> dict:
    """Edit or restyle an image using black-forest-labs/flux-kontext-pro on Replicate."""
    require_plan(current_user, PRO_AND_UP, "AI image rendering")
    consume_ai_credit(current_user, amount=1)
    if not replicate_is_configured():
        return {
            "status": "unavailable",
            "image_url": None,
            "message": "Add REPLICATE_API_TOKEN to backend/.env to enable Flux Kontext image editing.",
        }

    image_bytes = await file.read() if file is not None else None
    filename = file.filename if file is not None and file.filename else "image.png"
    if not image_bytes and not image_url:
        raise HTTPException(status_code=400, detail="Provide either an uploaded image file or image_url.")

    try:
        result_url = await run_flux_kontext_edit(
            prompt=prompt,
            image_url=image_url,
            image_bytes=image_bytes,
            filename=filename,
            aspect_ratio=aspect_ratio,
            output_format=output_format,
            safety_tolerance=safety_tolerance,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Replicate image edit failed: {exc}") from exc

    return {
        "status": "completed",
        "provider": "replicate",
        "model": "black-forest-labs/flux-kontext-pro",
        "image_url": result_url,
        "message": "Image edit completed via Replicate.",
    }
