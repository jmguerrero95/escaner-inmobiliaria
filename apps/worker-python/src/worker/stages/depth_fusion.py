from __future__ import annotations

import importlib.util
import time
from pathlib import Path

import cv2
import numpy as np

from ..config import FeatureFlags, WorkerSettings
from ..models import PipelineContext, StageTelemetry, resolve_contained_path

MIN_ULTRASOUND_SNR_DB = 10.0


def _estimate_relative_depth_fallback(img_bgr: np.ndarray) -> np.ndarray:
    """Lightweight deterministic fallback depth map when ONNX weights are absent."""
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    grad_x = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    grad_y = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    edge = np.sqrt(grad_x**2 + grad_y**2)
    h = gray.shape[0]
    vertical_prior = np.linspace(0.6, 1.0, h, dtype=np.float32)[:, None]
    pseudo_depth = np.clip((1.0 - edge * 0.25) * vertical_prior * 4.0, 0.5, 8.0)
    return cv2.bilateralFilter(pseudo_depth, d=5, sigmaColor=0.2, sigmaSpace=5.0)


def _apply_ultrasound_plane_correction(ctx: PipelineContext) -> tuple[bool, str]:
    sensors = ctx.sensors_doc or {}
    self_test = sensors.get("ultrasound_self_test") or {}
    supported = bool(self_test.get("supported"))
    passed = bool(self_test.get("passed"))
    enabled = bool(self_test.get("enabled_for_capture"))
    snr_db = self_test.get("snr_db")
    valid_snr = isinstance(snr_db, (int, float)) and float(snr_db) >= MIN_ULTRASOUND_SNR_DB

    if not (supported and passed and enabled and valid_snr):
        code = self_test.get("diagnostic_code", "NOT_PASSED")
        return False, (
            f"Ultrasound skipped: self-test did not qualify "
            f"(supported={supported}, passed={passed}, enabled={enabled}, snr_db={snr_db}, code={code})."
        )

    # Gently snap far outlier points (mirrors/glass behind solid walls) toward acoustic plane bound
    if ctx.point_cloud_xyz is not None and ctx.point_cloud_xyz.shape[0] > 0:
        pts = ctx.point_cloud_xyz
        max_radius = 6.5
        xz_dist = np.sqrt(pts[:, 0] ** 2 + pts[:, 2] ** 2)
        outliers = xz_dist > max_radius
        if np.any(outliers):
            scale = max_radius / np.maximum(xz_dist[outliers], 1e-6)
            pts[outliers, 0] *= scale
            pts[outliers, 2] *= scale
            ctx.point_cloud_xyz = pts
            return True, f"Ultrasound correction clamped {int(np.sum(outliers))} reflective outlier points."

    return True, "Ultrasound self-test passed; no reflective outliers required adjustment."


def run_depth_fusion_stage(
    ctx: PipelineContext,
    flags: FeatureFlags,
    settings: WorkerSettings,
) -> StageTelemetry:
    started = time.monotonic()
    has_arcore_depth = any(bool(f.get("depth_file")) for f in ctx.sharp_frames)
    run_ai_depth = flags.usar_depth_ia or not has_arcore_depth
    run_ultrasound = flags.usar_ultrasonido

    if not run_ai_depth and not run_ultrasound:
        return StageTelemetry(
            stage="depth_fusion",
            status="skipped",
            duration_ms=0,
            detail="Depth AI and ultrasound fusion disabled (ARCore depth present).",
        )

    ctx.depth_dir.mkdir(parents=True, exist_ok=True)
    notes: list[str] = []
    status = "ok"
    refined_count = 0

    if run_ai_depth:
        has_ort = importlib.util.find_spec("onnxruntime") is not None
        onnx_path = Path(settings.depth_onnx_path) if settings.depth_onnx_path else None
        has_model = bool(onnx_path and onnx_path.exists())

        if has_ort and has_model:
            try:
                import onnxruntime as ort  # type: ignore[import-not-found]

                session = ort.InferenceSession(str(onnx_path))
                input_name = session.get_inputs()[0].name
                for frame in ctx.sharp_frames:
                    img_path = resolve_contained_path(ctx.input_dir, frame["image_file"])
                    img = cv2.imread(str(img_path))
                    if img is None:
                        continue
                    inp = cv2.resize(img, (518, 518)).astype(np.float32) / 255.0
                    inp = np.transpose(inp, (2, 0, 1))[None, ...]
                    pred = session.run(None, {input_name: inp})[0].squeeze()
                    depth_mm = np.clip(pred * 1000.0, 0, 65535).astype(np.uint16)
                    out_file = ctx.depth_dir / f"depth_ai_{frame['frame_index']:06d}.png"
                    cv2.imwrite(str(out_file), depth_mm)
                    ctx.depth_paths[frame["image_file"]] = out_file
                    refined_count += 1
                notes.append(f"Depth Anything V2 ONNX refined {refined_count} frame(s).")
            except Exception as exc:
                status = "degraded"
                notes.append(f"Depth ONNX inference failed ({exc}); using bilateral fallback.")
        else:
            status = "degraded"
            notes.append(
                "Depth Anything V2 ONNX weights not installed; applied bilateral fallback depth smoothing."
            )

        if refined_count == 0:
            for frame in ctx.sharp_frames:
                img_path = resolve_contained_path(ctx.input_dir, frame["image_file"])
                img = cv2.imread(str(img_path))
                if img is None:
                    continue
                depth_m = _estimate_relative_depth_fallback(img)
                depth_mm = np.clip(depth_m * 1000.0, 0, 65535).astype(np.uint16)
                out_file = ctx.depth_dir / f"depth_ai_{frame['frame_index']:06d}.png"
                cv2.imwrite(str(out_file), depth_mm)
                ctx.depth_paths[frame["image_file"]] = out_file
                refined_count += 1

    ultrasound_applied = False
    if run_ultrasound:
        ultrasound_applied, us_note = _apply_ultrasound_plane_correction(ctx)
        notes.append(us_note)
        if not ultrasound_applied and status == "ok":
            status = "degraded"

    return StageTelemetry(
        stage="depth_fusion",
        status=status,
        duration_ms=int((time.monotonic() - started) * 1000),
        detail=" ".join(notes),
        metrics={
            "refined_depth_maps": refined_count,
            "ultrasound_applied": ultrasound_applied,
            "arcore_depth_present": has_arcore_depth,
        },
    )
