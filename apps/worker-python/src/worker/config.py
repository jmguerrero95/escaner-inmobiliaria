from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

RenderBackend = Literal["brush", "gsplat", "synthetic"]


class FeatureFlags(BaseModel):
    """Runtime feature flags controlling optional 3D/AI pipeline stages."""

    usar_ultrasonido: bool = Field(
        default=False,
        description="Enable acoustic/ultrasound scale & glass correction from sensors.json.",
    )
    usar_limpieza_sam2: bool = Field(
        default=True,
        description="Enable SAM2/YOLO dynamic object masking (people, pets, mirrors).",
    )
    usar_depth_ia: bool = Field(
        default=True,
        description="Enable monocular AI depth estimation refinement (Depth Anything V2).",
    )


class WorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    worker_api_token: str = Field(default="dev-worker-token", alias="WORKER_API_TOKEN")
    worker_webhook_secret: str = Field(
        default="dev-webhook-secret", alias="WORKER_WEBHOOK_SECRET"
    )
    worker_feature_flags_path: str = Field(
        default="config/feature_flags.json", alias="WORKER_FEATURE_FLAGS_PATH"
    )

    # Render backend selection (brush=Vulkan/RX7600, gsplat=CUDA, synthetic=fast E2E)
    render_backend: RenderBackend = Field(default="brush", alias="RENDER_BACKEND")
    brush_bin_path: str = Field(default="brush_app", alias="BRUSH_BIN_PATH")
    gsplat_script_path: str = Field(default="", alias="GSPLAT_SCRIPT_PATH")
    render_iterations: int = Field(default=15000, ge=100, le=100000, alias="RENDER_ITERATIONS")

    # Quality & concurrency controls (1 job default to respect RX 7600 8GB VRAM)
    blur_threshold: float = Field(default=80.0, ge=0.0, alias="BLUR_THRESHOLD")
    max_concurrent_jobs: int = Field(default=1, ge=1, le=8, alias="MAX_CONCURRENT_JOBS")

    # Optional AI / model weights
    gemini_api_key: str | None = Field(default=None, alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.1-flash-lite", alias="GEMINI_MODEL")
    sam2_weights_path: str | None = Field(default=None, alias="SAM2_WEIGHTS_PATH")
    depth_onnx_path: str | None = Field(default=None, alias="DEPTH_ONNX_PATH")

    # HTTP safety limits
    http_timeout_seconds: int = Field(
        default=30, ge=5, le=300, alias="WORKER_HTTP_TIMEOUT_SECONDS"
    )
    max_download_bytes: int = Field(
        default=100 * 1024 * 1024, ge=1024, alias="WORKER_MAX_DOWNLOAD_BYTES"
    )

    # Feature flag env overrides
    usar_ultrasonido: bool | None = Field(default=None, alias="FF_USAR_ULTRASONIDO")
    usar_limpieza_sam2: bool | None = Field(default=None, alias="FF_USAR_LIMPIEZA_SAM2")
    usar_depth_ia: bool | None = Field(default=None, alias="FF_USAR_DEPTH_IA")


def load_feature_flags(settings: WorkerSettings | None = None) -> FeatureFlags:
    cfg = settings or WorkerSettings()
    flags_path = Path(cfg.worker_feature_flags_path)
    if not flags_path.is_absolute():
        flags_path = Path(__file__).resolve().parents[2] / flags_path

    raw: dict[str, bool] = {}
    if flags_path.exists():
        raw = json.loads(flags_path.read_text(encoding="utf-8"))

    flags = FeatureFlags.model_validate(raw)

    if cfg.usar_ultrasonido is not None:
        flags.usar_ultrasonido = cfg.usar_ultrasonido
    if cfg.usar_limpieza_sam2 is not None:
        flags.usar_limpieza_sam2 = cfg.usar_limpieza_sam2
    if cfg.usar_depth_ia is not None:
        flags.usar_depth_ia = cfg.usar_depth_ia

    return flags


def merge_feature_flags(
    base: FeatureFlags, overrides: dict[str, bool] | None
) -> FeatureFlags:
    if not overrides:
        return base
    allowed_keys = {"usar_ultrasonido", "usar_limpieza_sam2", "usar_depth_ia"}
    filtered = {k: bool(v) for k, v in overrides.items() if k in allowed_keys}
    return FeatureFlags.model_validate({**base.model_dump(), **filtered})
