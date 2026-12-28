from __future__ import annotations

import json
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

# Allow direct invocation: `python scripts/run_synthetic_e2e.py`
SRC_DIR = Path(__file__).resolve().parents[1] / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from worker.callback import sign_callback_payload  # noqa: E402
from worker.config import FeatureFlags, WorkerSettings  # noqa: E402
from worker.pipeline import ReconstructionPipeline  # noqa: E402


def _make_sharp_frame(path: Path, seed: int) -> None:
    rng = np.random.default_rng(seed)
    img = np.full((240, 320, 3), 220, dtype=np.uint8)
    # High-contrast architectural grid / edges so Laplacian variance is high
    for x in range(0, 320, 20):
        cv2.line(img, (x, 0), (x, 240), (30, 50, 90), 2)
    for y in range(0, 240, 20):
        cv2.line(img, (0, y), (320, y), (40, 70, 120), 2)
    cv2.rectangle(
        img,
        (int(rng.integers(20, 120)), int(rng.integers(20, 80))),
        (int(rng.integers(180, 300)), int(rng.integers(140, 220))),
        (14, 165, 233),
        3,
    )
    cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, 92])


def _make_blurry_frame(path: Path) -> None:
    img = np.full((240, 320, 3), 130, dtype=np.uint8)
    cv2.circle(img, (160, 120), 60, (145, 145, 145), -1)
    blurred = cv2.GaussianBlur(img, (31, 31), 15)
    cv2.imwrite(str(path), blurred, [cv2.IMWRITE_JPEG_QUALITY, 85])


def create_synthetic_bundle(bundle_dir: Path) -> None:
    frames_dir = bundle_dir / "frames"
    hd_dir = bundle_dir / "hd_photos"
    frames_dir.mkdir(parents=True, exist_ok=True)
    hd_dir.mkdir(parents=True, exist_ok=True)

    frames = []
    # 12 sharp frames spanning an 8m x 5m room
    for i in range(12):
        img_name = f"frames/frame_{i:06d}.jpg"
        _make_sharp_frame(bundle_dir / img_name, seed=100 + i)
        x = -3.2 + (i % 4) * 2.1
        z = -1.8 + (i // 4) * 1.8
        frames.append(
            {
                "frame_index": i,
                "timestamp_ns": 1_700_000_000_000_000 + i * 33_000_000,
                "image_file": img_name,
                "depth_file": None,
                "tracking_state": "TRACKING",
                "pose_6dof": {
                    "position": {"x": round(x, 2), "y": 1.55, "z": round(z, 2)},
                    "orientation_quaternion": {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0},
                },
            }
        )

    # 2 intentionally blurry frames that must be discarded by Laplacian filter
    for idx in (12, 13):
        img_name = f"frames/frame_{idx:06d}.jpg"
        _make_blurry_frame(bundle_dir / img_name)
        frames.append(
            {
                "frame_index": idx,
                "timestamp_ns": 1_700_000_000_000_000 + idx * 33_000_000,
                "image_file": img_name,
                "depth_file": None,
                "tracking_state": "TRACKING",
                "pose_6dof": {
                    "position": {"x": 0.0, "y": 1.55, "z": 0.0},
                    "orientation_quaternion": {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0},
                },
            }
        )

    _make_sharp_frame(hd_dir / "isla_cocina.jpg", seed=999)

    session_id = "33333333-3333-4333-8333-333333333301"
    poses = {
        "schema_version": "1.0.0",
        "document_type": "poses",
        "session_id": session_id,
        "property_id": "44444444-4444-4444-8444-444444444401",
        "device_model": "Synthetic E2E Device",
        "arcore_capture_level": 1,
        "coordinate_system": "right_handed_y_up_meters",
        "camera_intrinsics": {
            "width": 320,
            "height": 240,
            "fx": 260.0,
            "fy": 260.0,
            "cx": 160.0,
            "cy": 120.0,
            "distortion_model": "none",
            "distortion_coeffs": [],
        },
        "frames": frames,
    }

    sensors = {
        "schema_version": "1.0.0",
        "document_type": "sensors",
        "session_id": session_id,
        "ultrasound_self_test": {
            "supported": True,
            "passed": True,
            "enabled_for_capture": True,
            "snr_db": 14.5,
            "diagnostic_code": "OK",
        },
        "compass_north_alignment": {
            "true_north_offset_deg": 28.0,
            "magnetic_declination_deg": 1.1,
            "accuracy_deg": 2.5,
            "calibrated": True,
        },
        "samples": [
            {
                "timestamp_ns": 1_700_000_000_000_000,
                "position": {"x": -1.5, "y": 0.12, "z": -1.0},
                "magnetometer": {
                    "x_ut": 20.1,
                    "y_ut": -11.4,
                    "z_ut": -39.0,
                    "heading_deg": 330.0,
                    "accuracy": "high",
                },
                "cellular": {"network_type": "5G_SA", "rsrp_dbm": -78.0},
                "wifi": {"rssi_dbm": -45.0, "frequency_mhz": 5180},
            },
            {
                "timestamp_ns": 1_700_000_000_200_000,
                "position": {"x": 2.0, "y": 0.12, "z": 1.2},
                "magnetometer": {
                    "x_ut": 19.5,
                    "y_ut": -10.9,
                    "z_ut": -38.4,
                    "heading_deg": 328.0,
                    "accuracy": "high",
                },
                "cellular": {"network_type": "4G_LTE", "rsrp_dbm": -99.0},
                "wifi": {"rssi_dbm": -64.0, "frequency_mhz": 2437},
            },
        ],
    }

    (bundle_dir / "poses.json").write_text(json.dumps(poses, indent=2), encoding="utf-8")
    (bundle_dir / "sensors.json").write_text(json.dumps(sensors, indent=2), encoding="utf-8")


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="inmo3d_e2e_") as tmp:
        tmp_path = Path(tmp)
        bundle_dir = tmp_path / "bundle"
        out_dir = tmp_path / "artifacts"
        create_synthetic_bundle(bundle_dir)

        settings = WorkerSettings(
            RENDER_BACKEND="synthetic",
            BLUR_THRESHOLD=80.0,
            WORKER_WEBHOOK_SECRET="e2e-test-hmac-secret",
        )
        flags = FeatureFlags(
            usar_ultrasonido=True,
            usar_limpieza_sam2=True,
            usar_depth_ia=True,
        )
        pipeline = ReconstructionPipeline(feature_flags=flags, settings=settings)
        result = pipeline.run(
            tenant_id="22222222-2222-4222-8222-222222222201",
            property_id="44444444-4444-4444-8444-444444444401",
            base_relative_path="tenants/22222222-2222-4222-8222-222222222201/props/44444444-4444-4444-8444-444444444401",
            job_id="55555555-5555-4555-8555-555555555501",
            local_input_dir=bundle_dir,
            persist_artifacts_dir=out_dir,
        )

        assert result.status == "completed", f"Pipeline failed: {result.error_log}"
        assert result.metadata["discarded_blur_frames"] == 2, result.metadata
        assert result.metadata["sharp_frames"] == 12, result.metadata

        splat_bytes = (out_dir / "model.splat").read_bytes()
        assert len(splat_bytes) > 0 and len(splat_bytes) % 32 == 0, "Invalid .splat size"

        glb_bytes = (out_dir / "mesh.glb").read_bytes()
        assert glb_bytes[:4] == b"glTF", "Invalid .glb magic header"

        fb = cv2.imread(str(out_dir / "fallback_360.jpg"))
        assert fb is not None and fb.shape[1] == 1024 and fb.shape[0] == 512, "Invalid fallback_360.jpg"

        assert result.floorplan_json is not None and result.floorplan_json["total_area_m2"] > 0
        assert result.telemetry_json is not None and len(result.telemetry_json["samples"]) == 2
        assert len(result.hd_hotspots_json) == 1

        callback_payload = {
            "job_id": result.job_id,
            "property_id": result.property_id,
            "tenant_id": result.tenant_id,
            "status": result.status,
            "artifacts": result.output_relative_files,
            "floorplan_json": result.floorplan_json,
            "telemetry_json": result.telemetry_json,
        }
        raw = json.dumps(callback_payload, separators=(",", ":"))
        sig = sign_callback_payload(raw, settings.worker_webhook_secret, str(int(time.time())))
        assert sig.startswith("sha256=") and len(sig) == 71

        print("SYNTHETIC E2E PASSED!")
        print(f"  Sharp frames kept:   {result.metadata['sharp_frames']}")
        print(f"  Blurry discarded:    {result.metadata['discarded_blur_frames']}")
        print(f"  model.splat:         {len(splat_bytes)} bytes ({len(splat_bytes)//32} Gaussians)")
        print(f"  mesh.glb:            {len(glb_bytes)} bytes (valid glTF)")
        print(f"  fallback_360.jpg:    {fb.shape[1]}x{fb.shape[0]}")
        print(f"  floorplan total m2:  {result.floorplan_json['total_area_m2']} m²")
        print(f"  HMAC signature:      {sig[:24]}...")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
