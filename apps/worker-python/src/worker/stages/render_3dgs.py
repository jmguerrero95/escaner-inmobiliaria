from __future__ import annotations

import json
import math
import shutil
import struct
import subprocess
import time
from pathlib import Path

import numpy as np

from ..config import WorkerSettings
from ..models import PipelineContext, StageTelemetry

SPLAT_STRIDE_BYTES = 32
_SH_C0 = 0.28209479177387814


def pack_splat_buffer(
    positions: np.ndarray,
    scales: np.ndarray,
    colors_rgba: np.ndarray,
    rotations_wxyz: np.ndarray | None = None,
) -> bytes:
    """Packs Gaussians into standard 32-byte/point `.splat` binary format."""
    n = int(positions.shape[0])
    if n == 0:
        raise ValueError("Cannot pack empty Gaussian splat buffer")
    if scales.shape != (n, 3):
        raise ValueError("scales must have shape (N, 3)")
    if colors_rgba.shape != (n, 4):
        raise ValueError("colors_rgba must have shape (N, 4)")

    if rotations_wxyz is None:
        rotations_wxyz = np.zeros((n, 4), dtype=np.float32)
        rotations_wxyz[:, 0] = 1.0  # identity quaternion (w=1, x=y=z=0)

    chunks = bytearray(n * SPLAT_STRIDE_BYTES)
    for i in range(n):
        off = i * SPLAT_STRIDE_BYTES
        qw, qx, qy, qz = rotations_wxyz[i]
        norm = float(np.sqrt(qw * qw + qx * qx + qy * qy + qz * qz)) or 1.0
        q_bytes = [
            max(0, min(255, int(round((float(q) / norm) * 128.0 + 128.0))))
            for q in (qw, qx, qy, qz)
        ]
        struct.pack_into(
            "<3f3f4B4B",
            chunks,
            off,
            float(positions[i, 0]),
            float(positions[i, 1]),
            float(positions[i, 2]),
            float(scales[i, 0]),
            float(scales[i, 1]),
            float(scales[i, 2]),
            int(colors_rgba[i, 0]),
            int(colors_rgba[i, 1]),
            int(colors_rgba[i, 2]),
            int(colors_rgba[i, 3]),
            q_bytes[0],
            q_bytes[1],
            q_bytes[2],
            q_bytes[3],
        )
    return bytes(chunks)


def _write_initial_point_cloud_ply(ctx: PipelineContext, out_dir: Path, count: int = 1024) -> Path:
    """Writes an ASCII PLY seed cloud so Brush v0.3.0 has non-empty bounds to initialize Gaussians."""
    ply_path = out_dir / "init_points.ply"
    if ctx.point_cloud_xyz is not None and ctx.point_cloud_xyz.shape[0] >= 16:
        pts = np.asarray(ctx.point_cloud_xyz, dtype=np.float32)
    else:
        cam_positions = np.array(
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
        if cam_positions.shape[0] == 0:
            mins = np.array([-2.0, 0.0, -2.0], dtype=np.float32)
            maxs = np.array([2.0, 2.5, 2.0], dtype=np.float32)
        else:
            mins = cam_positions.min(axis=0) - np.array([1.5, 1.2, 1.5], dtype=np.float32)
            maxs = cam_positions.max(axis=0) + np.array([1.5, 1.2, 1.5], dtype=np.float32)
        rng = np.random.default_rng(42)
        pts = rng.uniform(mins, maxs, size=(count, 3)).astype(np.float32)

    # Ensure strictly non-degenerate bounding box
    span = pts.max(axis=0) - pts.min(axis=0)
    if float(np.min(span)) < 0.1:
        rng = np.random.default_rng(42)
        pts = pts + rng.uniform(-0.5, 0.5, size=pts.shape).astype(np.float32)

    rng_col = np.random.default_rng(7)
    colors = rng_col.integers(90, 220, size=(pts.shape[0], 3), dtype=np.uint8)

    lines = [
        "ply",
        "format ascii 1.0",
        f"element vertex {pts.shape[0]}",
        "property float x",
        "property float y",
        "property float z",
        "property uchar red",
        "property uchar green",
        "property uchar blue",
        "end_header",
    ]
    for p, c in zip(pts, colors):
        lines.append(f"{p[0]:.4f} {p[1]:.4f} {p[2]:.4f} {int(c[0])} {int(c[1])} {int(c[2])}")
    ply_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return ply_path


def export_transforms_json(ctx: PipelineContext, out_dir: Path) -> Path:
    """Writes NeRF/Brush-compatible `transforms.json` + initial `init_points.ply` from ARCore 6DoF poses."""
    out_dir.mkdir(parents=True, exist_ok=True)
    poses_doc = ctx.poses_doc or {}
    intr = poses_doc.get("camera_intrinsics", {})
    width = int(intr.get("width", 1920))
    height = int(intr.get("height", 1080))
    fx = float(intr.get("fx", 1400.0))
    fy = float(intr.get("fy", 1400.0))

    init_ply = _write_initial_point_cloud_ply(ctx, out_dir)

    frames_out = []
    for frame in ctx.sharp_frames:
        pos = frame["pose_6dof"]["position"]
        quat = frame["pose_6dof"]["orientation_quaternion"]
        qx, qy, qz, qw = float(quat["x"]), float(quat["y"]), float(quat["z"]), float(quat["w"])

        # Rotation matrix from quaternion
        matrix = [
            [
                1 - 2 * (qy * qy + qz * qz),
                2 * (qx * qy - qz * qw),
                2 * (qx * qz + qy * qw),
                float(pos["x"]),
            ],
            [
                2 * (qx * qy + qz * qw),
                1 - 2 * (qx * qx + qz * qz),
                2 * (qy * qz - qx * qw),
                float(pos["y"]),
            ],
            [
                2 * (qx * qz - qy * qw),
                2 * (qy * qz + qx * qw),
                1 - 2 * (qx * qx + qy * qy),
                float(pos["z"]),
            ],
            [0.0, 0.0, 0.0, 1.0],
        ]
        frames_out.append(
            {
                "file_path": frame["image_file"],
                "transform_matrix": matrix,
            }
        )

    transforms = {
        "w": width,
        "h": height,
        "fl_x": fx,
        "fl_y": fy,
        "cx": float(intr.get("cx", width / 2.0)),
        "cy": float(intr.get("cy", height / 2.0)),
        "camera_angle_x": 2.0 * math.atan(width / (2.0 * max(fx, 1.0))),
        "ply_file_path": init_ply.name,
        "frames": frames_out,
    }
    target = out_dir / "transforms.json"
    target.write_text(json.dumps(transforms, indent=2), encoding="utf-8")
    return target


def convert_ply_to_splat(ply_path: Path, splat_path: Path) -> int:
    """Converts a binary little-endian 3DGS PLY to 32-byte/point `.splat`."""
    raw = ply_path.read_bytes()
    header_marker = b"end_header\r\n"
    header_end = raw.find(header_marker)
    if header_end == -1:
        header_marker = b"end_header\n"
        header_end = raw.find(header_marker)
    if header_end == -1:
        raise ValueError("Invalid PLY: missing end_header")
    header = raw[:header_end].decode("ascii", errors="replace")
    if "format binary_little_endian" not in header:
        raise ValueError("Unsupported PLY format: expected binary_little_endian")

    vertex_count = 0
    props: list[str] = []
    for line in header.splitlines():
        if line.startswith("element vertex "):
            vertex_count = int(line.split()[-1])
        elif line.startswith("property float "):
            props.append(line.split()[-1])

    required_props = {
        "x", "y", "z",
        "scale_0", "scale_1", "scale_2",
        "f_dc_0", "f_dc_1", "f_dc_2",
        "opacity",
        "rot_0", "rot_1", "rot_2", "rot_3",
    }
    missing = sorted(required_props - set(props))
    if vertex_count == 0 or missing:
        raise ValueError(f"PLY invalid (vertices={vertex_count}, missing={missing})")

    body = raw[header_end + len(header_marker) :]
    expected_floats = vertex_count * len(props)
    if len(body) < expected_floats * 4:
        raise ValueError("Truncated PLY binary vertex payload")

    data = np.frombuffer(body, dtype="<f4", count=expected_floats).reshape(
        (vertex_count, len(props))
    )
    idx = {name: i for i, name in enumerate(props)}

    positions = np.stack([data[:, idx["x"]], data[:, idx["y"]], data[:, idx["z"]]], axis=1)
    scales = np.exp(
        np.stack(
            [data[:, idx["scale_0"]], data[:, idx["scale_1"]], data[:, idx["scale_2"]]],
            axis=1,
        )
    )
    r = np.clip((0.5 + _SH_C0 * data[:, idx["f_dc_0"]]) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((0.5 + _SH_C0 * data[:, idx["f_dc_1"]]) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((0.5 + _SH_C0 * data[:, idx["f_dc_2"]]) * 255.0, 0, 255).astype(np.uint8)
    a = np.clip((1.0 / (1.0 + np.exp(-data[:, idx["opacity"]]))) * 255.0, 0, 255).astype(np.uint8)
    colors_rgba = np.stack([r, g, b, a], axis=1)
    rotations = np.stack(
        [
            data[:, idx["rot_0"]],
            data[:, idx["rot_1"]],
            data[:, idx["rot_2"]],
            data[:, idx["rot_3"]],
        ],
        axis=1,
    )

    splat_bytes = pack_splat_buffer(positions, scales, colors_rgba, rotations)
    splat_path.write_bytes(splat_bytes)
    return vertex_count


def generate_synthetic_room_splat(splat_path: Path, point_count: int = 2400) -> int:
    """Generates a valid procedural room `.splat` (32 bytes/point) for fast E2E tests."""
    point_count = max(16, int(point_count))
    rng = np.random.default_rng(1234)
    per_surface = point_count // 4

    # Floor (oak tone)
    floor_x = rng.uniform(-4.0, 4.0, per_surface)
    floor_z = rng.uniform(-3.0, 3.0, per_surface)
    floor_y = np.zeros(per_surface)
    floor_rgb = np.tile(np.array([176, 137, 104, 240], dtype=np.uint8), (per_surface, 1))

    # North wall (soft white)
    north_x = rng.uniform(-4.0, 4.0, per_surface)
    north_y = rng.uniform(0.0, 2.7, per_surface)
    north_z = np.full(per_surface, -3.0)
    north_rgb = np.tile(np.array([235, 241, 248, 235], dtype=np.uint8), (per_surface, 1))

    # Side walls (slate blue-gray)
    half = per_surface // 2
    side_x = np.concatenate([np.full(half, -4.0), np.full(per_surface - half, 4.0)])
    side_y = rng.uniform(0.0, 2.7, per_surface)
    side_z = rng.uniform(-3.0, 3.0, per_surface)
    side_rgb = np.tile(np.array([180, 198, 218, 230], dtype=np.uint8), (per_surface, 1))

    # Central feature island (sky accent)
    rem = point_count - (per_surface * 3)
    isl_x = rng.uniform(-1.0, 1.0, rem)
    isl_y = rng.uniform(0.1, 0.95, rem)
    isl_z = rng.uniform(-0.6, 0.6, rem)
    isl_rgb = np.tile(np.array([14, 165, 233, 250], dtype=np.uint8), (rem, 1))

    positions = np.vstack(
        [
            np.stack([floor_x, floor_y, floor_z], axis=1),
            np.stack([north_x, north_y, north_z], axis=1),
            np.stack([side_x, side_y, side_z], axis=1),
            np.stack([isl_x, isl_y, isl_z], axis=1),
        ]
    ).astype(np.float32)

    scales = np.full((point_count, 3), 0.08, dtype=np.float32)
    colors_rgba = np.vstack([floor_rgb, north_rgb, side_rgb, isl_rgb])

    splat_path.write_bytes(pack_splat_buffer(positions, scales, colors_rgba))
    return point_count


def _detect_cuda() -> bool:
    try:
        import torch  # type: ignore[import-not-found]

        return bool(torch.cuda.is_available())
    except Exception:
        return False


def detect_render_capabilities(settings: WorkerSettings) -> dict[str, bool]:
    brush_bin = shutil.which(settings.brush_bin_path) or (
        settings.brush_bin_path if Path(settings.brush_bin_path).exists() else None
    )
    return {
        "brush_available": bool(brush_bin),
        "cuda_available": _detect_cuda(),
        "synthetic_available": True,
    }


def run_render_3dgs_stage(ctx: PipelineContext, settings: WorkerSettings) -> StageTelemetry:
    started = time.monotonic()
    ctx.output_dir.mkdir(parents=True, exist_ok=True)
    splat_out = ctx.output_dir / "model.splat"
    backend = settings.render_backend

    if backend == "synthetic":
        count = generate_synthetic_room_splat(splat_out)
        ctx.splat_path = splat_out
        return StageTelemetry(
            stage="render_3dgs",
            status="ok",
            duration_ms=int((time.monotonic() - started) * 1000),
            detail=f"Synthetic backend produced valid model.splat ({count} Gaussians).",
            metrics={
                "backend": "synthetic",
                "splat_points": count,
                "splat_bytes": splat_out.stat().st_size,
            },
        )

    export_transforms_json(ctx, ctx.input_dir)

    if backend == "brush":
        brush_bin = shutil.which(settings.brush_bin_path) or (
            settings.brush_bin_path if Path(settings.brush_bin_path).exists() else None
        )
        if not brush_bin:
            raise RuntimeError(
                f"Brush CLI binary '{settings.brush_bin_path}' not found. "
                "Install Brush (Vulkan/WebGPU for AMD RX 7600) or set RENDER_BACKEND=synthetic for tests."
            )
        ply_out = ctx.output_dir / "brush_export.ply"
        cmd = [
            brush_bin,
            "--total-steps",
            str(settings.render_iterations),
            "--export-every",
            str(settings.render_iterations),
            "--max-splats",
            "1500000",
            "--max-resolution",
            "1920",
            "--export-path",
            str(ctx.output_dir),
            "--export-name",
            ply_out.name,
            str(ctx.input_dir),
        ]
        # shell=False prevents command injection
        subprocess.run(cmd, check=True, shell=False, timeout=3600)
        if not ply_out.exists():
            raise RuntimeError("Brush finished without exporting brush_export.ply")
        count = convert_ply_to_splat(ply_out, splat_out)
        ctx.splat_path = splat_out
        return StageTelemetry(
            stage="render_3dgs",
            status="ok",
            duration_ms=int((time.monotonic() - started) * 1000),
            detail=f"Brush (Vulkan/WebGPU) rendered model.splat ({count} Gaussians).",
            metrics={"backend": "brush", "splat_points": count},
        )

    if backend == "gsplat":
        if not _detect_cuda():
            raise RuntimeError("CUDA GPU not available for RENDER_BACKEND=gsplat.")
        if not settings.gsplat_script_path or not Path(settings.gsplat_script_path).exists():
            raise RuntimeError("GSPLAT_SCRIPT_PATH is not configured or does not exist.")
        ply_out = ctx.output_dir / "gsplat_export.ply"
        cmd = [
            "python",
            settings.gsplat_script_path,
            "--data",
            str(ctx.input_dir),
            "--out",
            str(ply_out),
            "--steps",
            str(settings.render_iterations),
        ]
        subprocess.run(cmd, check=True, shell=False, timeout=3600)
        count = convert_ply_to_splat(ply_out, splat_out)
        ctx.splat_path = splat_out
        return StageTelemetry(
            stage="render_3dgs",
            status="ok",
            duration_ms=int((time.monotonic() - started) * 1000),
            detail=f"gsplat (CUDA) rendered model.splat ({count} Gaussians).",
            metrics={"backend": "gsplat", "splat_points": count},
        )

    raise ValueError(f"Unsupported RENDER_BACKEND: {backend!r}")
