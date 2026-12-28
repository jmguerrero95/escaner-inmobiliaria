from __future__ import annotations

import time
from pathlib import Path

import httpx

from ..config import WorkerSettings
from ..models import PipelineContext, StageTelemetry, is_safe_http_url


def _upload_file_with_retry(
    client: httpx.Client,
    url: str,
    file_path: Path,
    content_type: str,
    max_attempts: int = 3,
) -> None:
    if not is_safe_http_url(url):
        raise ValueError(f"Unsafe presigned PUT URL rejected for {file_path.name}")
    body = file_path.read_bytes()
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            resp = client.put(url, content=body, headers={"Content-Type": content_type})
            if resp.status_code >= 500 and attempt < max_attempts:
                time.sleep(0.4 * attempt)
                continue
            resp.raise_for_status()
            return
        except Exception as exc:
            last_exc = exc
            if attempt < max_attempts:
                time.sleep(0.4 * attempt)
    raise RuntimeError(f"Failed uploading {file_path.name}: {last_exc}")


def run_publish_stage(
    ctx: PipelineContext,
    settings: WorkerSettings,
) -> tuple[StageTelemetry, list[str]]:
    started = time.monotonic()
    uploaded: list[str] = []

    if not ctx.output_upload_urls:
        return (
            StageTelemetry(
                stage="publish",
                status="skipped",
                duration_ms=int((time.monotonic() - started) * 1000),
                detail="No output_upload_urls provided; artifacts kept locally for this run.",
            ),
            uploaded,
        )

    mapping: list[tuple[str, Path | None, str, str]] = [
        ("splat_url", ctx.splat_path, "application/octet-stream", "model.splat"),
        ("mesh_url", ctx.mesh_path, "model/gltf-binary", "mesh.glb"),
        ("fallback_360_url", ctx.fallback_360_path, "image/jpeg", "fallback_360.jpg"),
    ]

    with httpx.Client(timeout=httpx.Timeout(settings.http_timeout_seconds)) as client:
        for url_key, file_path, content_type, rel_name in mapping:
            upload_url = ctx.output_upload_urls.get(url_key)
            if upload_url and file_path and file_path.exists():
                _upload_file_with_retry(client, upload_url, file_path, content_type)
                uploaded.append(rel_name)

        # Upload optional HD photos if backend provided matching presigned keys
        for rel_path, photo_path in ctx.hd_photo_paths.items():
            upload_url = ctx.output_upload_urls.get(rel_path)
            if upload_url and photo_path.exists():
                ctype = "image/png" if photo_path.suffix.lower() == ".png" else "image/jpeg"
                _upload_file_with_retry(client, upload_url, photo_path, ctype)
                uploaded.append(rel_path)

    return (
        StageTelemetry(
            stage="publish",
            status="ok",
            duration_ms=int((time.monotonic() - started) * 1000),
            detail=f"Uploaded {len(uploaded)} artifact(s) to presigned storage URLs.",
            metrics={"uploaded_files": uploaded},
        ),
        uploaded,
    )
