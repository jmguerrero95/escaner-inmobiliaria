from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import trimesh

from ..models import PipelineContext, StageTelemetry, resolve_contained_path

ROOM_COLORS = ["#0ea5e9", "#10b981", "#8b5cf6", "#f59e0b"]


def compute_polygon_area_m2(polygon: list[dict[str, float]]) -> float:
    """Computes exact 2D polygon area in m^2 using the Shoelace formula."""
    n = len(polygon)
    if n < 3:
        return 0.0
    total = 0.0
    for i in range(n):
        j = (i + 1) % n
        total += float(polygon[i]["x"]) * float(polygon[j]["z"])
        total -= float(polygon[j]["x"]) * float(polygon[i]["z"])
    return round(abs(total) * 0.5, 2)


def compute_floorplan_from_points(
    points_xyz: np.ndarray,
    poses_xyz: np.ndarray | None = None,
) -> dict[str, Any]:
    """
    Pure geometric floorplan projection onto horizontal (X, Z) plane.
    NEVER relies on an LLM to compute areas or dimensions.
    """
    if points_xyz.shape[0] == 0:
        raise ValueError("Cannot compute floorplan from an empty point cloud")

    xs = points_xyz[:, 0]
    zs = points_xyz[:, 2]
    min_x, max_x = float(np.percentile(xs, 1)), float(np.percentile(xs, 99))
    min_z, max_z = float(np.percentile(zs, 1)), float(np.percentile(zs, 99))

    # Ensure sensible minimum room span
    if max_x - min_x < 1.0:
        cx = (min_x + max_x) * 0.5
        min_x, max_x = cx - 2.0, cx + 2.0
    if max_z - min_z < 1.0:
        cz = (min_z + max_z) * 0.5
        min_z, max_z = cz - 2.0, cz + 2.0

    width_m = round(max_x - min_x, 2)
    depth_m = round(max_z - min_z, 2)

    # Partition floorplan deterministically when footprint is large enough for multiple zones
    rooms: list[dict[str, Any]] = []
    if width_m >= 6.0 and depth_m >= 4.0:
        split_x = round(min_x + width_m * 0.58, 2)
        split_z = round(min_z + depth_m * 0.5, 2)
        specs = [
            ("room-1", "Zona Principal", min_x, min_z, split_x, max_z),
            ("room-2", "Zona Norte", split_x, min_z, max_x, split_z),
            ("room-3", "Zona Sur", split_x, split_z, max_x, max_z),
        ]
    elif width_m >= 4.5:
        split_x = round((min_x + max_x) * 0.5, 2)
        specs = [
            ("room-1", "Zona Principal", min_x, min_z, split_x, max_z),
            ("room-2", "Zona Secundaria", split_x, min_z, max_x, max_z),
        ]
    else:
        specs = [("room-1", "Estancia Principal", min_x, min_z, max_x, max_z)]

    cam_y = 1.55
    if poses_xyz is not None and poses_xyz.shape[0] > 0:
        cam_y = round(float(np.clip(np.median(poses_xyz[:, 1]), 1.2, 1.85)), 2)

    total_area = 0.0
    for idx, (rid, default_name, x0, z0, x1, z1) in enumerate(specs):
        poly = [
            {"x": round(x0, 2), "z": round(z0, 2)},
            {"x": round(x1, 2), "z": round(z0, 2)},
            {"x": round(x1, 2), "z": round(z1, 2)},
            {"x": round(x0, 2), "z": round(z1, 2)},
        ]
        area = compute_polygon_area_m2(poly)
        total_area += area
        cx = round((x0 + x1) * 0.5, 2)
        cz = round((z0 + z1) * 0.5, 2)
        rooms.append(
            {
                "id": rid,
                "name": default_name,
                "area_m2": area,
                "color": ROOM_COLORS[idx % len(ROOM_COLORS)],
                "polygon": poly,
                "teleport_position": {"x": cx, "y": cam_y, "z": round(z1 - 0.6, 2)},
                "teleport_target": {"x": cx, "y": 1.0, "z": round(z0 + 0.6, 2)},
            }
        )

    return {
        "unit": "meters",
        "width_m": width_m,
        "depth_m": depth_m,
        "total_area_m2": round(total_area, 2),
        "rooms": rooms,
    }


def export_metric_mesh_glb(floorplan: dict[str, Any], out_path: Path) -> Path:
    """Exports a lightweight metric `.glb` shell for collision & raycasting in Three.js."""
    w = max(2.0, float(floorplan["width_m"]))
    d = max(2.0, float(floorplan["depth_m"]))
    wall_h = 2.7
    thickness = 0.14

    meshes: list[trimesh.Trimesh] = []

    floor = trimesh.creation.box(extents=[w, 0.08, d])
    floor.apply_translation([0.0, -0.04, 0.0])
    meshes.append(floor)

    north = trimesh.creation.box(extents=[w, wall_h, thickness])
    north.apply_translation([0.0, wall_h / 2, -d / 2])
    meshes.append(north)

    south = trimesh.creation.box(extents=[w, wall_h, thickness])
    south.apply_translation([0.0, wall_h / 2, d / 2])
    meshes.append(south)

    west = trimesh.creation.box(extents=[thickness, wall_h, d])
    west.apply_translation([-w / 2, wall_h / 2, 0.0])
    meshes.append(west)

    east = trimesh.creation.box(extents=[thickness, wall_h, d])
    east.apply_translation([w / 2, wall_h / 2, 0.0])
    meshes.append(east)

    combined = trimesh.util.concatenate(meshes)
    glb_bytes = combined.export(file_type="glb")
    out_path.write_bytes(glb_bytes)
    return out_path


def generate_fallback_equirectangular_jpg(
    ctx: PipelineContext,
    out_path: Path,
    width: int = 1024,
    height: int = 512,
) -> Path:
    """Stitches sharp frames into a lightweight 2:1 equirectangular JPEG panorama."""
    canvas = np.zeros((height, width, 3), dtype=np.uint8)
    # Neutral architectural horizon gradient backdrop
    ys = np.linspace(0, 1, height, dtype=np.float32)[:, None]
    sky = np.array([42, 23, 15], dtype=np.float32)  # BGR dark slate
    floor = np.array([75, 65, 55], dtype=np.float32)
    grad = np.where(ys < 0.5, sky + ys * 60.0, floor - (ys - 0.5) * 40.0)
    canvas[:] = np.clip(grad[:, None, :], 0, 255).astype(np.uint8)

    selected = ctx.sharp_frames[:8]
    if selected:
        slot_w = max(1, width // len(selected))
        band_h = int(height * 0.56)
        y_top = (height - band_h) // 2
        for idx, frame in enumerate(selected):
            img_path = resolve_contained_path(ctx.input_dir, frame["image_file"])
            img = cv2.imread(str(img_path))
            if img is None:
                continue
            resized = cv2.resize(img, (slot_w, band_h))
            x0 = idx * slot_w
            canvas[y_top : y_top + band_h, x0 : x0 + slot_w] = resized

    cv2.imwrite(str(out_path), canvas, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return out_path


def run_geometry_stage(ctx: PipelineContext) -> StageTelemetry:
    started = time.monotonic()
    ctx.output_dir.mkdir(parents=True, exist_ok=True)

    points_xyz = ctx.point_cloud_xyz
    if points_xyz is None or points_xyz.shape[0] == 0:
        raise RuntimeError("Point cloud missing before geometry stage")

    poses_xyz = np.array(
        [
            [
                float(f["pose_6dof"]["position"]["x"]),
                float(f["pose_6dof"]["position"]["y"]),
                float(f["pose_6dof"]["position"]["z"]),
            ]
            for f in ctx.sharp_frames
        ],
        dtype=np.float32,
    )

    floorplan = compute_floorplan_from_points(points_xyz, poses_xyz)
    ctx.floorplan_json = floorplan

    mesh_path = export_metric_mesh_glb(floorplan, ctx.output_dir / "mesh.glb")
    ctx.mesh_path = mesh_path

    fallback_path = generate_fallback_equirectangular_jpg(
        ctx, ctx.output_dir / "fallback_360.jpg"
    )
    ctx.fallback_360_path = fallback_path

    return StageTelemetry(
        stage="geometry",
        status="ok",
        duration_ms=int((time.monotonic() - started) * 1000),
        detail=(
            f"Generated mesh.glb, fallback_360.jpg and mathematical floorplan "
            f"({floorplan['total_area_m2']} m² across {len(floorplan['rooms'])} zone(s))."
        ),
        metrics={
            "total_area_m2": floorplan["total_area_m2"],
            "rooms_count": len(floorplan["rooms"]),
            "mesh_bytes": mesh_path.stat().st_size,
            "fallback_360_bytes": fallback_path.stat().st_size,
        },
    )
