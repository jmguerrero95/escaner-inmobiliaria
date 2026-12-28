from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from worker.config import FeatureFlags, merge_feature_flags
from worker.models import PipelineContext
from worker.stages.render_3dgs import (
    SPLAT_STRIDE_BYTES,
    export_transforms_json,
    generate_synthetic_room_splat,
    pack_splat_buffer,
)


def test_pack_splat_buffer_32_bytes_per_point() -> None:
    positions = np.array([[1.0, 2.0, 3.0], [-1.0, 0.5, 2.5]], dtype=np.float32)
    scales = np.full((2, 3), 0.1, dtype=np.float32)
    colors = np.array([[255, 0, 0, 255], [0, 255, 0, 200]], dtype=np.uint8)
    buf = pack_splat_buffer(positions, scales, colors)
    assert len(buf) == 2 * SPLAT_STRIDE_BYTES


def test_synthetic_room_splat_generation(tmp_path: Path) -> None:
    out = tmp_path / "model.splat"
    count = generate_synthetic_room_splat(out, point_count=400)
    assert count == 400
    assert out.stat().st_size == 400 * 32

    small = tmp_path / "small.splat"
    small_count = generate_synthetic_room_splat(small, point_count=256)
    assert small_count == 256
    assert small.stat().st_size == 256 * 32


def test_merge_feature_flags_ignores_unknown_keys() -> None:
    base = FeatureFlags(usar_ultrasonido=False, usar_limpieza_sam2=True, usar_depth_ia=True)
    merged = merge_feature_flags(base, {"usar_ultrasonido": True, "hacked_flag": True})
    assert merged.usar_ultrasonido is True
    assert merged.usar_limpieza_sam2 is True
    assert merged.usar_depth_ia is True


def test_export_transforms_json_creates_init_ply_for_brush(tmp_path: Path) -> None:
    ctx = PipelineContext(
        job_id="job-1",
        tenant_id="tenant-1",
        property_id="prop-1",
        base_relative_path="tenants/tenant-1/props/prop-1",
        work_dir=tmp_path,
        input_dir=tmp_path / "input",
        output_dir=tmp_path / "output",
        masks_dir=tmp_path / "masks",
        depth_dir=tmp_path / "depth",
    )
    ctx.poses_doc = {
        "camera_intrinsics": {"width": 640, "height": 480, "fx": 500.0, "fy": 500.0, "cx": 320.0, "cy": 240.0}
    }
    ctx.sharp_frames = [
        {
            "image_file": "frames/frame_000000.jpg",
            "pose_6dof": {
                "position": {"x": 0.0, "y": 1.5, "z": 0.0},
                "orientation_quaternion": {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0},
            },
        }
    ]
    tf_path = export_transforms_json(ctx, ctx.input_dir)
    tf = json.loads(tf_path.read_text(encoding="utf-8"))
    assert tf["ply_file_path"] == "init_points.ply"
    assert tf["camera_angle_x"] > 0
    ply_path = ctx.input_dir / "init_points.ply"
    assert ply_path.exists()
    assert "element vertex 1024" in ply_path.read_text(encoding="utf-8")
