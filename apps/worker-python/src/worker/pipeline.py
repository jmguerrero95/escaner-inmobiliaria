from __future__ import annotations

import shutil
import tempfile
import time
from pathlib import Path
from typing import Any

from .config import FeatureFlags, WorkerSettings, load_feature_flags
from .models import (
    PipelineContext,
    PipelineResult,
    StageTelemetry,
    sanitize_error_message,
)
from .stages.clean_sam2 import run_clean_sam2_stage
from .stages.depth_fusion import run_depth_fusion_stage
from .stages.geometry import run_geometry_stage
from .stages.ingest import run_ingest_stage
from .stages.publish import run_publish_stage
from .stages.render_3dgs import run_render_3dgs_stage
from .stages.semantics import run_semantics_stage


class ReconstructionPipeline:
    """Modular 3D/AI pipeline orchestrator controlled by FeatureFlags and RENDER_BACKEND."""

    def __init__(
        self,
        feature_flags: FeatureFlags | None = None,
        settings: WorkerSettings | None = None,
    ) -> None:
        self.settings = settings or WorkerSettings()
        self.flags = feature_flags or load_feature_flags(self.settings)

    def run(
        self,
        tenant_id: str,
        property_id: str,
        base_relative_path: str,
        *,
        job_id: str | None = None,
        input_download_urls: dict[str, str] | None = None,
        output_upload_urls: dict[str, str] | None = None,
        local_input_dir: Path | None = None,
        persist_artifacts_dir: Path | None = None,
    ) -> PipelineResult:
        started = time.monotonic()
        stage_logs: list[StageTelemetry] = []
        executed_stages: list[str] = []
        uploaded_files: list[str] = []

        # Guaranteed temporary workspace cleanup in finally via TemporaryDirectory
        with tempfile.TemporaryDirectory(prefix="inmo3d_job_") as tmp_root:
            work_dir = Path(tmp_root)
            ctx = PipelineContext(
                job_id=job_id,
                tenant_id=tenant_id,
                property_id=property_id,
                base_relative_path=base_relative_path,
                work_dir=work_dir,
                input_dir=work_dir / "input",
                output_dir=work_dir / "output",
                masks_dir=work_dir / "masks",
                depth_dir=work_dir / "depth_ai",
                input_download_urls=input_download_urls or {},
                output_upload_urls=output_upload_urls or {},
                local_input_dir=local_input_dir,
                stage_logs=stage_logs,
            )

            try:
                stages = [
                    ("ingest", lambda: run_ingest_stage(ctx, self.settings)),
                    ("clean_sam2", lambda: run_clean_sam2_stage(ctx, self.flags, self.settings)),
                    ("depth_fusion", lambda: run_depth_fusion_stage(ctx, self.flags, self.settings)),
                    ("render_3dgs", lambda: run_render_3dgs_stage(ctx, self.settings)),
                    ("geometry", lambda: run_geometry_stage(ctx)),
                    ("semantics", lambda: run_semantics_stage(ctx, self.settings)),
                ]

                for stage_name, fn in stages:
                    telemetry = fn()
                    stage_logs.append(telemetry)
                    if telemetry.status != "skipped":
                        executed_stages.append(stage_name)

                publish_telemetry, uploaded_files = run_publish_stage(ctx, self.settings)
                stage_logs.append(publish_telemetry)
                if publish_telemetry.status != "skipped":
                    executed_stages.append("publish")

                total_bytes = 0
                for artifact in (ctx.splat_path, ctx.mesh_path, ctx.fallback_360_path):
                    if artifact and artifact.exists():
                        total_bytes += artifact.stat().st_size
                total_size_mb = round(total_bytes / (1024 * 1024), 2)

                # Optional artifact export for local E2E verification before temp dir cleanup
                if persist_artifacts_dir is not None:
                    persist_artifacts_dir.mkdir(parents=True, exist_ok=True)
                    for artifact in (ctx.splat_path, ctx.mesh_path, ctx.fallback_360_path):
                        if artifact and artifact.exists():
                            shutil.copy2(artifact, persist_artifacts_dir / artifact.name)

                output_files: dict[str, Any] = {
                    "splat_file": "model.splat",
                    "mesh_file": "mesh.glb",
                    "fallback_360_path": "fallback_360.jpg",
                    "total_size_mb": total_size_mb,
                }

                return PipelineResult(
                    job_id=job_id,
                    property_id=property_id,
                    tenant_id=tenant_id,
                    status="completed",
                    render_backend=self.settings.render_backend,
                    feature_flags_used=self.flags.model_dump(),
                    executed_stages=executed_stages,
                    stage_logs=[s.to_dict() for s in stage_logs],
                    duration_seconds=max(0, int(time.monotonic() - started)),
                    output_relative_files=output_files,
                    floorplan_json=ctx.floorplan_json,
                    telemetry_json=ctx.telemetry_json,
                    hd_hotspots_json=ctx.hd_hotspots_json,
                    commercial_summary=ctx.commercial_summary,
                    total_size_mb=total_size_mb,
                    uploaded_files=uploaded_files,
                    metadata={
                        "base_relative_path": base_relative_path,
                        "sharp_frames": len(ctx.sharp_frames),
                        "discarded_blur_frames": ctx.discarded_blur_frames,
                    },
                )
            except Exception as exc:
                safe_error = sanitize_error_message(str(exc))
                stage_logs.append(
                    StageTelemetry(
                        stage="pipeline_error",
                        status="failed",
                        duration_ms=int((time.monotonic() - started) * 1000),
                        detail=safe_error,
                    )
                )
                return PipelineResult(
                    job_id=job_id,
                    property_id=property_id,
                    tenant_id=tenant_id,
                    status="failed",
                    render_backend=self.settings.render_backend,
                    feature_flags_used=self.flags.model_dump(),
                    executed_stages=executed_stages,
                    stage_logs=[s.to_dict() for s in stage_logs],
                    duration_seconds=max(0, int(time.monotonic() - started)),
                    error_log=safe_error,
                    metadata={"base_relative_path": base_relative_path},
                )

    def run_synthetic_probe(
        self,
        tenant_id: str = "sandbox-tenant",
        property_id: str = "sandbox-property",
        base_relative_path: str = "tenants/sandbox-tenant/props/sandbox-property",
    ) -> PipelineResult:
        """Fast GPU-free probe used by `POST /jobs/test` sandbox verification."""
        started = time.monotonic()
        with tempfile.TemporaryDirectory(prefix="inmo3d_probe_") as tmp_root:
            from .stages.render_3dgs import generate_synthetic_room_splat

            splat_path = Path(tmp_root) / "model.splat"
            points = generate_synthetic_room_splat(splat_path, point_count=256)
            return PipelineResult(
                job_id="sandbox-probe",
                property_id=property_id,
                tenant_id=tenant_id,
                status="completed",
                render_backend="synthetic",
                feature_flags_used=self.flags.model_dump(),
                executed_stages=["sandbox_synthetic_splat_probe"],
                stage_logs=[
                    StageTelemetry(
                        stage="sandbox_probe",
                        status="ok",
                        duration_ms=int((time.monotonic() - started) * 1000),
                        detail=f"Verified synthetic SPLAT packing ({points} Gaussians).",
                        metrics={"splat_bytes": splat_path.stat().st_size},
                    ).to_dict()
                ],
                duration_seconds=max(0, int(time.monotonic() - started)),
                output_relative_files={
                    "splat_file": "model.splat",
                    "mesh_file": "mesh.glb",
                    "fallback_360_path": "fallback_360.jpg",
                },
                metadata={"base_relative_path": base_relative_path, "probe": True},
            )
