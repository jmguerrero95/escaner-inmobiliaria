from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import pytest

from worker.stages.ingest import (
    compute_laplacian_variance,
    filter_blurry_frames,
    validate_capture_document,
)


def test_laplacian_filter_separates_sharp_and_blurry(tmp_path: Path) -> None:
    frames_dir = tmp_path / "frames"
    frames_dir.mkdir()

    # Sharp image with crisp grid lines
    sharp = np.full((240, 320), 230, dtype=np.uint8)
    for x in range(0, 320, 16):
        cv2.line(sharp, (x, 0), (x, 240), 20, 2)
    for y in range(0, 240, 16):
        cv2.line(sharp, (0, y), (320, y), 20, 2)
    sharp_path = frames_dir / "sharp.jpg"
    cv2.imwrite(str(sharp_path), sharp)

    # Heavily blurred flat image
    blurry = np.full((240, 320), 128, dtype=np.uint8)
    cv2.circle(blurry, (160, 120), 50, 140, -1)
    blurry = cv2.GaussianBlur(blurry, (31, 31), 15)
    blurry_path = frames_dir / "blurry.jpg"
    cv2.imwrite(str(blurry_path), blurry)

    assert compute_laplacian_variance(sharp_path) > 100.0
    assert compute_laplacian_variance(blurry_path) < 10.0

    kept, discarded = filter_blurry_frames(
        [
            {"frame_index": 0, "image_file": "frames/sharp.jpg"},
            {"frame_index": 1, "image_file": "frames/blurry.jpg"},
        ],
        tmp_path,
        blur_threshold=80.0,
    )
    assert len(kept) == 1
    assert kept[0]["frame_index"] == 0
    assert discarded == 1


def test_validate_capture_document_rejects_bad_arcore_level() -> None:
    bad_poses = {
        "schema_version": "1.0.0",
        "document_type": "poses",
        "session_id": "33333333-3333-4333-8333-333333333301",
        "property_id": "44444444-4444-4444-8444-444444444401",
        "device_model": "Pixel",
        "arcore_capture_level": 9,
        "coordinate_system": "right_handed_y_up_meters",
        "camera_intrinsics": {
            "width": 640,
            "height": 480,
            "fx": 500,
            "fy": 500,
            "cx": 320,
            "cy": 240,
            "distortion_model": "none",
            "distortion_coeffs": [],
        },
        "frames": [],
    }
    with pytest.raises(ValueError, match="validation failed"):
        validate_capture_document(bad_poses, "poses")
