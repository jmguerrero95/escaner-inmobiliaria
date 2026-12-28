from __future__ import annotations

from pathlib import Path

import numpy as np

from worker.config import FeatureFlags, merge_feature_flags
from worker.stages.render_3dgs import (
    SPLAT_STRIDE_BYTES,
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
