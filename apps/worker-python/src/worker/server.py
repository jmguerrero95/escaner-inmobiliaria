from __future__ import annotations

import hmac
from typing import Any

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

from .callback import post_signed_callback
from .config import WorkerSettings, load_feature_flags
from .pipeline import ReconstructionPipeline

app = FastAPI(title="INMO3D Python GPU Worker", version="0.2.0")


def is_safe_relative_path(path: str) -> bool:
    if not path or path != path.strip():
        return False
    if "://" in path or path.startswith("/") or path.startswith("\\") or ".." in path or "\\" in path:
        return False
    return True


class TestJobPayload(BaseModel):
    sandbox_probe: bool = True
    requested_at: str | None = None


class RenderJobPayload(BaseModel):
    job_id: str | None = None
    tenant_id: str
    property_id: str
    base_relative_path: str
    callback_url: str | None = None
    cleanup_raw_on_complete: bool = True
    feature_flags: dict[str, bool] | None = None
    output_upload_urls: dict[str, str] | None = None


def verify_token(authorization: str | None = Header(default=None)) -> None:
    settings = WorkerSettings()
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization.split(" ", 1)[1].strip()
    if not hmac.compare_digest(token, settings.worker_api_token):
        raise HTTPException(status_code=403, detail="Invalid worker token")


@app.get("/health")
def health() -> dict[str, Any]:
    flags = load_feature_flags()
    return {
        "status": "ok",
        "service": "inmo3d-worker-python",
        "feature_flags": flags.model_dump(),
    }


@app.post("/jobs/test", dependencies=[Depends(verify_token)])
def run_sandbox_test_job(payload: TestJobPayload) -> dict[str, Any]:
    flags = load_feature_flags()
    pipeline = ReconstructionPipeline(flags)
    result = pipeline.run(
        tenant_id="sandbox-tenant",
        property_id="sandbox-property",
        base_relative_path="tenants/sandbox-tenant/props/sandbox-property",
    )
    return {
        "ok": True,
        "sandbox_probe": payload.sandbox_probe,
        "requested_at": payload.requested_at,
        "feature_flags_used": result.feature_flags_used,
        "executed_stages": result.executed_stages,
        "output_relative_files": result.output_relative_files,
    }


@app.post("/jobs/render", dependencies=[Depends(verify_token)])
def run_render_job(
    payload: RenderJobPayload,
    background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    if not is_safe_relative_path(payload.base_relative_path):
        raise HTTPException(status_code=400, detail="Unsafe base_relative_path rejected")

    flags = load_feature_flags()
    if payload.feature_flags:
        merged = {**flags.model_dump(), **payload.feature_flags}
        flags = flags.model_validate(merged)

    pipeline = ReconstructionPipeline(flags)
    result = pipeline.run(
        tenant_id=payload.tenant_id,
        property_id=payload.property_id,
        base_relative_path=payload.base_relative_path,
    )

    if payload.callback_url and payload.job_id:
        settings = WorkerSettings()
        callback_body = {
            "job_id": payload.job_id,
            "property_id": result.property_id,
            "tenant_id": result.tenant_id,
            "status": result.status,
            "feature_flags_used": result.feature_flags_used,
            "duration_seconds": result.duration_seconds,
            "artifacts": result.output_relative_files,
            "cleanup_raw_frames": payload.cleanup_raw_on_complete,
        }
        background_tasks.add_task(
            post_signed_callback,
            payload.callback_url,
            callback_body,
            settings.worker_webhook_secret,
        )

    return {
        "status": result.status,
        "job_id": payload.job_id,
        "property_id": result.property_id,
        "tenant_id": result.tenant_id,
        "feature_flags_used": result.feature_flags_used,
        "executed_stages": result.executed_stages,
        "duration_seconds": result.duration_seconds,
        "output_relative_files": result.output_relative_files,
        "callback_scheduled": bool(payload.callback_url and payload.job_id),
    }
