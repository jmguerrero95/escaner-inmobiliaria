from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

from .config import FeatureFlags, load_feature_flags


@dataclass
class PipelineResult:
    property_id: str
    tenant_id: str
    status: str
    feature_flags_used: dict[str, bool]
    executed_stages: list[str]
    duration_seconds: int
    output_relative_files: dict[str, str] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)


class ReconstructionPipeline:
    """Skeleton 3D/AI pipeline orchestrator controlled by FeatureFlags."""

    def __init__(self, feature_flags: FeatureFlags | None = None) -> None:
        self.flags = feature_flags or load_feature_flags()

    def run(
        self,
        tenant_id: str,
        property_id: str,
        base_relative_path: str,
    ) -> PipelineResult:
        started = time.monotonic()
        stages: list[str] = ["ingest_capture_bundle", "validate_poses_and_sensors"]

        if self.flags.usar_ultrasonido:
            stages.append("fuse_ultrasound_calibration")

        if self.flags.usar_limpieza_sam2:
            stages.append("sam2_dynamic_object_cleanup")

        if self.flags.usar_depth_ia:
            stages.append("ai_depth_refinement")

        stages.extend(
            [
                "gaussian_splatting_reconstruction",
                "export_splat_and_extract_mesh_glb",
                "upload_relative_artifacts",
            ]
        )

        duration = max(0, int(time.monotonic() - started))

        return PipelineResult(
            property_id=property_id,
            tenant_id=tenant_id,
            status="completed",
            feature_flags_used=self.flags.model_dump(),
            executed_stages=stages,
            duration_seconds=duration,
            # CRITICAL RULE: Return only relative artifact paths.
            # Primary output is uncompressed `.splat` for native @react-three/drei <Splat />.
            output_relative_files={
                "splat_file": "model.splat",
                "mesh_file": "mesh.glb",
                "fallback_360_path": "fallback_360.jpg",
            },
            metadata={
                "base_relative_path": base_relative_path,
                "mode": "skeleton_phase_2_hardened",
            },
        )
