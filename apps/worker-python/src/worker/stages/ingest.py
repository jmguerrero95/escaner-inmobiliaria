from __future__ import annotations

import json
import shutil
import time
from pathlib import Path
from typing import Any

import cv2
import httpx
import numpy as np
from jsonschema import Draft202012Validator, FormatChecker

from ..config import WorkerSettings
from ..models import (
    PipelineContext,
    StageTelemetry,
    is_safe_http_url,
    resolve_contained_path,
)

DEFAULT_SCHEMA_PATH = (
    Path(__file__).resolve().parents[5]
    / "apps"
    / "android-capture"
    / "capture-contract.schema.json"
)


def load_capture_schema_validator(schema_path: Path | None = None) -> Draft202012Validator:
    path = schema_path or DEFAULT_SCHEMA_PATH
    schema = json.loads(path.read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=FormatChecker())


def validate_capture_document(
    document: dict[str, Any],
    expected_type: str,
    schema_path: Path | None = None,
) -> None:
    if document.get("document_type") != expected_type:
        raise ValueError(
            f"Expected document_type={expected_type!r}, got {document.get('document_type')!r}"
        )
    validator = load_capture_schema_validator(schema_path)
    errors = sorted(validator.iter_errors(document), key=lambda e: list(e.absolute_path))
    if errors:
        first = errors[0]
        loc = ".".join(str(p) for p in first.absolute_path) or "<root>"
        raise ValueError(f"Capture contract validation failed for {expected_type} at {loc}: {first.message}")


def compute_laplacian_variance(image_path: Path) -> float:
    """Computes focus sharpness score using variance of the Laplacian (higher = sharper)."""
    gray = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)
    if gray is None:
        raise ValueError(f"Could not decode image: {image_path.name}")
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def filter_blurry_frames(
    frames: list[dict[str, Any]],
    input_dir: Path,
    blur_threshold: float,
) -> tuple[list[dict[str, Any]], int]:
    """Filters out frames missing on disk or below `blur_threshold` Laplacian variance."""
    sharp: list[dict[str, Any]] = []
    discarded = 0

    for frame in frames:
        rel_img = frame.get("image_file")
        if not isinstance(rel_img, str):
            discarded += 1
            continue
        img_path = resolve_contained_path(input_dir, rel_img)
        if not img_path.exists():
            discarded += 1
            continue
        variance = compute_laplacian_variance(img_path)
        if variance < blur_threshold:
            discarded += 1
            continue
        enriched = dict(frame)
        enriched["blur_score"] = round(variance, 2)
        sharp.append(enriched)

    return sharp, discarded


def _download_presigned_inputs(
    ctx: PipelineContext,
    settings: WorkerSettings,
) -> int:
    count = 0
    timeout = httpx.Timeout(settings.http_timeout_seconds)
    with httpx.Client(timeout=timeout, follow_redirects=False) as client:
        for rel_path, url in ctx.input_download_urls.items():
            if not is_safe_http_url(url):
                raise ValueError(f"Unsafe input URL rejected for {rel_path!r}")
            dest = resolve_contained_path(ctx.input_dir, rel_path)
            dest.parent.mkdir(parents=True, exist_ok=True)
            total = 0
            with client.stream("GET", url) as resp:
                resp.raise_for_status()
                with dest.open("wb") as fh:
                    for chunk in resp.iter_bytes(chunk_size=65536):
                        total += len(chunk)
                        if total > settings.max_download_bytes:
                            raise ValueError(
                                f"Downloaded file {rel_path!r} exceeds limit of {settings.max_download_bytes} bytes"
                            )
                        fh.write(chunk)
            count += 1
    return count


def _copy_local_inputs(ctx: PipelineContext) -> int:
    if not ctx.local_input_dir or not ctx.local_input_dir.exists():
        return 0
    count = 0
    src_root = ctx.local_input_dir.resolve()
    for src_file in src_root.rglob("*"):
        if not src_file.is_file():
            continue
        rel = src_file.relative_to(src_root).as_posix()
        dest = resolve_contained_path(ctx.input_dir, rel)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_file, dest)
        count += 1
    return count


def _build_initial_point_cloud(ctx: PipelineContext) -> tuple[np.ndarray, np.ndarray]:
    """Builds a metric point cloud from ARCore 6DoF poses and optional depth maps."""
    rng = np.random.default_rng(42)
    points: list[np.ndarray] = []
    colors: list[np.ndarray] = []

    poses_doc = ctx.poses_doc or {}
    intr = poses_doc.get("camera_intrinsics", {})
    fx = float(intr.get("fx", 1000.0))
    fy = float(intr.get("fy", 1000.0))
    cx = float(intr.get("cx", 320.0))
    cy = float(intr.get("cy", 240.0))

    for frame in ctx.sharp_frames:
        pos = frame["pose_6dof"]["position"]
        px, py, pz = float(pos["x"]), float(pos["y"]), float(pos["z"])
        img_path = resolve_contained_path(ctx.input_dir, frame["image_file"])
        img_bgr = cv2.imread(str(img_path))
        img_rgb = (
            cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
            if img_bgr is not None
            else np.full((64, 64, 3), 180, dtype=np.uint8)
        )

        depth_rel = frame.get("depth_file")
        if isinstance(depth_rel, str):
            depth_path = resolve_contained_path(ctx.input_dir, depth_rel)
            if depth_path.exists():
                depth_img = cv2.imread(str(depth_path), cv2.IMREAD_UNCHANGED)
                if depth_img is not None and depth_img.ndim == 2:
                    h, w = depth_img.shape
                    step = max(1, min(h, w) // 16)
                    ys = np.arange(0, h, step)
                    xs = np.arange(0, w, step)
                    gx, gy = np.meshgrid(xs, ys)
                    d_mm = depth_img[gy, gx].astype(np.float32)
                    d_m = d_mm / 1000.0 if d_mm.max() > 25.0 else d_mm
                    valid = (d_m > 0.3) & (d_m < 12.0)
                    if np.any(valid):
                        sx = w / max(1.0, float(intr.get("width", w)))
                        sy = h / max(1.0, float(intr.get("height", h)))
                        z_vals = d_m[valid]
                        x_vals = ((gx[valid] - cx * sx) / max(1.0, fx * sx)) * z_vals + px
                        y_vals = np.clip(py - ((gy[valid] - cy * sy) / max(1.0, fy * sy)) * z_vals, 0.0, 2.8)
                        pts = np.stack([x_vals, y_vals, pz - z_vals], axis=1)
                        points.append(pts)
                        rgb_resized = cv2.resize(img_rgb, (w, h))
                        colors.append(rgb_resized[gy[valid], gx[valid]].astype(np.uint8))
                        continue

        # Fallback: sample perimeter ring anchored to ARCore pose (ensures metric bounds exist)
        angles = np.linspace(0, 2 * np.pi, 18, endpoint=False)
        radii = rng.uniform(1.6, 2.8, size=angles.shape[0])
        xs = px + np.cos(angles) * radii
        zs = pz + np.sin(angles) * radii
        ys = rng.uniform(0.0, 2.6, size=angles.shape[0])
        points.append(np.stack([xs, ys, zs], axis=1))
        mean_col = img_rgb.reshape(-1, 3).mean(axis=0).astype(np.uint8)
        colors.append(np.tile(mean_col, (angles.shape[0], 1)))

    if not points:
        # Minimal safe bounding room cloud
        xyz = np.array(
            [
                [-3.0, 0.0, -2.5],
                [3.0, 0.0, -2.5],
                [3.0, 0.0, 2.5],
                [-3.0, 0.0, 2.5],
                [-3.0, 2.6, -2.5],
                [3.0, 2.6, 2.5],
            ],
            dtype=np.float32,
        )
        rgb = np.full((6, 3), 200, dtype=np.uint8)
        return xyz, rgb

    return (
        np.concatenate(points, axis=0).astype(np.float32),
        np.concatenate(colors, axis=0).astype(np.uint8),
    )


def run_ingest_stage(ctx: PipelineContext, settings: WorkerSettings) -> StageTelemetry:
    started = time.monotonic()
    ctx.input_dir.mkdir(parents=True, exist_ok=True)

    if ctx.local_input_dir is not None:
        fetched = _copy_local_inputs(ctx)
    else:
        fetched = _download_presigned_inputs(ctx, settings)

    poses_path = resolve_contained_path(ctx.input_dir, "poses.json")
    sensors_path = resolve_contained_path(ctx.input_dir, "sensors.json")
    if not poses_path.exists():
        raise FileNotFoundError("Missing required poses.json in capture bundle")
    if not sensors_path.exists():
        raise FileNotFoundError("Missing required sensors.json in capture bundle")

    poses_doc = json.loads(poses_path.read_text(encoding="utf-8"))
    sensors_doc = json.loads(sensors_path.read_text(encoding="utf-8"))

    validate_capture_document(poses_doc, "poses")
    validate_capture_document(sensors_doc, "sensors")

    ctx.poses_doc = poses_doc
    ctx.sensors_doc = sensors_doc

    sharp_frames, discarded = filter_blurry_frames(
        poses_doc["frames"], ctx.input_dir, settings.blur_threshold
    )
    if not sharp_frames:
        raise ValueError(
            f"All {len(poses_doc['frames'])} frame(s) were discarded as blurry "
            f"(blur_threshold={settings.blur_threshold})"
        )
    ctx.sharp_frames = sharp_frames
    ctx.discarded_blur_frames = discarded

    # Index HD photos if present
    hd_dir = ctx.input_dir / "hd_photos"
    if hd_dir.exists() and hd_dir.is_dir():
        for f in sorted(hd_dir.iterdir()):
            if f.is_file() and f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
                rel = f"hd_photos/{f.name}"
                ctx.hd_photo_paths[rel] = f

    xyz, rgb = _build_initial_point_cloud(ctx)
    ctx.point_cloud_xyz = xyz
    ctx.point_cloud_rgb = rgb

    return StageTelemetry(
        stage="ingest",
        status="ok",
        duration_ms=int((time.monotonic() - started) * 1000),
        detail=f"Validated capture contract; kept {len(sharp_frames)} sharp frames, discarded {discarded} blurry.",
        metrics={
            "fetched_files": fetched,
            "sharp_frames": len(sharp_frames),
            "discarded_blur_frames": discarded,
            "point_cloud_points": int(xyz.shape[0]),
            "hd_photos": len(ctx.hd_photo_paths),
        },
    )
