from __future__ import annotations

from contextlib import asynccontextmanager
import hmac
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

from .callback import post_signed_callback
from .config import WorkerSettings, load_feature_flags, merge_feature_flags
from .models import is_safe_http_url, is_safe_relative_path, sanitize_error_message
from .pipeline import ReconstructionPipeline
from .queue_manager import JobQueueManager
from .stages.render_3dgs import detect_render_capabilities

_startup_settings = WorkerSettings()
job_queue = JobQueueManager(max_concurrent_jobs=_startup_settings.max_concurrent_jobs)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    job_queue.shutdown(wait=False)


app = FastAPI(title="INMO3D Python 3D/AI Worker", version="0.3.0", lifespan=lifespan)


class TestJobPayload(BaseModel):
    sandbox_probe: bool = True
    requested_at: str | None = None


class RenderJobPayload(BaseModel):
    job_id: str | None = None
    tenant_id: str = Field(min_length=1, max_length=128)
    property_id: str = Field(min_length=1, max_length=128)
    base_relative_path: str = Field(min_length=1, max_length=512)
    callback_url: str | None = None
    cleanup_raw_on_complete: bool = True
    feature_flags: dict[str, bool] | None = None
    input_download_urls: dict[str, str] = Field(default_factory=dict)
    output_upload_urls: dict[str, str] = Field(default_factory=dict)


def verify_token(authorization: str | None = Header(default=None)) -> None:
    settings = WorkerSettings()
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization.split(" ", 1)[1].strip()
    if not hmac.compare_digest(token, settings.worker_api_token):
        raise HTTPException(status_code=403, detail="Invalid worker token")


def _execute_render_and_callback(
    payload: RenderJobPayload,
    settings: WorkerSettings,
) -> dict[str, Any]:
    base_flags = load_feature_flags(settings)
    merged_flags = merge_feature_flags(base_flags, payload.feature_flags)
    pipeline = ReconstructionPipeline(feature_flags=merged_flags, settings=settings)

    result = pipeline.run(
        tenant_id=payload.tenant_id,
        property_id=payload.property_id,
        base_relative_path=payload.base_relative_path,
        job_id=payload.job_id,
        input_download_urls=payload.input_download_urls,
        output_upload_urls=payload.output_upload_urls,
    )

    if payload.callback_url and payload.job_id:
        callback_body: dict[str, Any] = {
            "job_id": payload.job_id,
            "property_id": result.property_id,
            "tenant_id": result.tenant_id,
            "status": result.status,
            "feature_flags_used": result.feature_flags_used,
            "duration_seconds": result.duration_seconds,
            "error_log": result.error_log,
            "cleanup_raw_frames": bool(
                payload.cleanup_raw_on_complete and result.status == "completed"
            ),
        }
        if result.status == "completed":
            callback_body["artifacts"] = result.output_relative_files
            if result.floorplan_json is not None:
                callback_body["floorplan_json"] = result.floorplan_json
            if result.telemetry_json is not None:
                callback_body["telemetry_json"] = result.telemetry_json
            if result.hd_hotspots_json:
                callback_body["hd_hotspots_json"] = result.hd_hotspots_json

        try:
            post_signed_callback(
                payload.callback_url,
                callback_body,
                settings.worker_webhook_secret,
            )
        except Exception as exc:
            # Never crash worker loop on transient callback network errors
            print(f"[WORKER] callback delivery failed: {sanitize_error_message(str(exc))}")

    return {
        "status": result.status,
        "job_id": result.job_id,
        "property_id": result.property_id,
        "tenant_id": result.tenant_id,
        "render_backend": result.render_backend,
        "feature_flags_used": result.feature_flags_used,
        "executed_stages": result.executed_stages,
        "duration_seconds": result.duration_seconds,
        "output_relative_files": result.output_relative_files,
        "error_log": result.error_log,
    }


@app.get("/health")
def health() -> dict[str, Any]:
    settings = WorkerSettings()
    flags = load_feature_flags(settings)
    return {
        "status": "ok",
        "service": "inmo3d-worker-python",
        "version": "0.3.0",
        "render_backend": settings.render_backend,
        "gpu_capabilities": detect_render_capabilities(settings),
        "feature_flags": flags.model_dump(),
        "queue": job_queue.stats(),
    }


@app.post("/jobs/test", dependencies=[Depends(verify_token)])
def run_sandbox_test_job(payload: TestJobPayload) -> dict[str, Any]:
    settings = WorkerSettings()
    flags = load_feature_flags(settings)
    pipeline = ReconstructionPipeline(feature_flags=flags, settings=settings)
    result = pipeline.run_synthetic_probe()
    return {
        "ok": result.status == "completed",
        "sandbox_probe": payload.sandbox_probe,
        "requested_at": payload.requested_at,
        "render_backend": settings.render_backend,
        "feature_flags_used": result.feature_flags_used,
        "executed_stages": result.executed_stages,
        "output_relative_files": result.output_relative_files,
    }


@app.post(
    "/jobs/render",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(verify_token)],
)
def enqueue_render_job(payload: RenderJobPayload) -> dict[str, Any]:
    if not is_safe_relative_path(payload.base_relative_path):
        raise HTTPException(status_code=400, detail="Unsafe base_relative_path rejected")

    if payload.callback_url and not is_safe_http_url(payload.callback_url):
        raise HTTPException(status_code=400, detail="Unsafe callback_url rejected")

    for rel, url in payload.input_download_urls.items():
        if not is_safe_relative_path(rel) or not is_safe_http_url(url):
            raise HTTPException(status_code=400, detail=f"Unsafe input entry rejected: {rel}")

    for key, url in payload.output_upload_urls.items():
        if not is_safe_http_url(url):
            raise HTTPException(status_code=400, detail=f"Unsafe output URL rejected: {key}")

    settings = WorkerSettings()
    _, queue_position = job_queue.submit(
        lambda: _execute_render_and_callback(payload, settings)
    )

    return {
        "status": "queued",
        "job_id": payload.job_id,
        "property_id": payload.property_id,
        "tenant_id": payload.tenant_id,
        "render_backend": settings.render_backend,
        "queue_position": queue_position,
        "queue": job_queue.stats(),
        "callback_scheduled": bool(payload.callback_url and payload.job_id),
    }
