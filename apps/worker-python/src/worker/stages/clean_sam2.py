from __future__ import annotations

import importlib.util
import time
from pathlib import Path

import cv2
import numpy as np

from ..config import FeatureFlags, WorkerSettings
from ..models import PipelineContext, StageTelemetry, resolve_contained_path

EXCLUDED_CLASSES = {"person", "cat", "dog", "mirror"}


def run_clean_sam2_stage(
    ctx: PipelineContext,
    flags: FeatureFlags,
    settings: WorkerSettings,
) -> StageTelemetry:
    started = time.monotonic()
    if not flags.usar_limpieza_sam2:
        return StageTelemetry(
            stage="clean_sam2",
            status="skipped",
            duration_ms=0,
            detail="Disabled by feature_flag usar_limpieza_sam2=false.",
        )

    ctx.masks_dir.mkdir(parents=True, exist_ok=True)
    has_ultralytics = importlib.util.find_spec("ultralytics") is not None
    weights_path = Path(settings.sam2_weights_path) if settings.sam2_weights_path else None
    has_weights = bool(weights_path and weights_path.exists())

    if has_ultralytics and has_weights:
        try:
            from ultralytics import YOLO  # type: ignore[import-not-found]

            model = YOLO(str(weights_path))
            masked_objects = 0
            for frame in ctx.sharp_frames:
                img_path = resolve_contained_path(ctx.input_dir, frame["image_file"])
                img = cv2.imread(str(img_path))
                if img is None:
                    continue
                h, w = img.shape[:2]
                mask = np.full((h, w), 255, dtype=np.uint8)
                results = model.predict(img, verbose=False)
                for res in results:
                    names = getattr(res, "names", {})
                    if res.masks is None or res.boxes is None:
                        continue
                    for idx, cls_id in enumerate(res.boxes.cls.tolist()):
                        label = str(names.get(int(cls_id), "")).lower()
                        if label in EXCLUDED_CLASSES:
                            poly_mask = res.masks.data[idx].cpu().numpy()
                            resized = cv2.resize(poly_mask, (w, h)) > 0.5
                            mask[resized] = 0
                            masked_objects += 1
                out_mask = ctx.masks_dir / f"mask_{frame['frame_index']:06d}.png"
                cv2.imwrite(str(out_mask), mask)
                ctx.mask_paths[frame["image_file"]] = out_mask

            return StageTelemetry(
                stage="clean_sam2",
                status="ok",
                duration_ms=int((time.monotonic() - started) * 1000),
                detail=f"Generated {len(ctx.mask_paths)} AI masks excluding dynamic objects/mirrors.",
                metrics={"masks_created": len(ctx.mask_paths), "masked_objects": masked_objects},
            )
        except Exception as exc:
            detail = f"SAM2/YOLO inference failed ({exc}); falling back to clean pass-through masks."
    else:
        detail = (
            "SAM2/YOLO package or local weights not installed; generated pass-through masks (degraded mode)."
        )

    # Graceful degradation: write pass-through white masks (255 = keep pixel)
    for frame in ctx.sharp_frames:
        img_path = resolve_contained_path(ctx.input_dir, frame["image_file"])
        img = cv2.imread(str(img_path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        out_mask = ctx.masks_dir / f"mask_{frame['frame_index']:06d}.png"
        cv2.imwrite(str(out_mask), np.full_like(img, 255))
        ctx.mask_paths[frame["image_file"]] = out_mask

    return StageTelemetry(
        stage="clean_sam2",
        status="degraded",
        duration_ms=int((time.monotonic() - started) * 1000),
        detail=detail,
        metrics={"masks_created": len(ctx.mask_paths), "masked_objects": 0},
    )
