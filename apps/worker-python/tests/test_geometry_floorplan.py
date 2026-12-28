from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from worker.models import PipelineContext
from worker.stages.geometry import (
    compute_floorplan_from_points,
    compute_polygon_area_m2,
    export_metric_mesh_glb,
    generate_fallback_equirectangular_jpg,
)


def test_shoelace_polygon_area_exact() -> None:
    rect = [
        {"x": 0.0, "z": 0.0},
        {"x": 5.0, "z": 0.0},
        {"x": 5.0, "z": 4.0},
        {"x": 0.0, "z": 4.0},
    ]
    assert compute_polygon_area_m2(rect) == 20.0

    l_shape = [
        {"x": 0.0, "z": 0.0},
        {"x": 4.0, "z": 0.0},
        {"x": 4.0, "z": 2.0},
        {"x": 2.0, "z": 2.0},
        {"x": 2.0, "z": 5.0},
        {"x": 0.0, "z": 5.0},
    ]
    assert compute_polygon_area_m2(l_shape) == 14.0


def test_floorplan_mesh_and_fallback_360(tmp_path: Path) -> None:
    rng = np.random.default_rng(7)
    xs = rng.uniform(-4.0, 4.0, 200)
    zs = rng.uniform(-3.0, 3.0, 200)
    ys = rng.uniform(0.0, 2.7, 200)
    pts = np.stack([xs, ys, zs], axis=1).astype(np.float32)

    fp = compute_floorplan_from_points(pts)
    assert fp["unit"] == "meters"
    assert 40.0 < fp["total_area_m2"] < 55.0
    assert len(fp["rooms"]) == 3

    glb_path = export_metric_mesh_glb(fp, tmp_path / "mesh.glb")
    assert glb_path.exists()
    assert glb_path.read_bytes()[:4] == b"glTF"

    frames_dir = tmp_path / "input" / "frames"
    frames_dir.mkdir(parents=True)
    frame_img = np.full((120, 160, 3), (200, 160, 120), dtype=np.uint8)
    cv2.imwrite(str(frames_dir / "f0.jpg"), frame_img)

    ctx = PipelineContext(
        job_id="j1",
        tenant_id="t1",
        property_id="p1",
        base_relative_path="tenants/t1/props/p1",
        work_dir=tmp_path,
        input_dir=tmp_path / "input",
        output_dir=tmp_path / "output",
        masks_dir=tmp_path / "masks",
        depth_dir=tmp_path / "depth",
        sharp_frames=[{"frame_index": 0, "image_file": "frames/f0.jpg"}],
    )
    fb_path = generate_fallback_equirectangular_jpg(ctx, tmp_path / "fallback_360.jpg")
    fb_img = cv2.imread(str(fb_path))
    assert fb_img is not None
    assert fb_img.shape == (512, 1024, 3)
