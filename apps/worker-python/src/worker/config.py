from __future__ import annotations

import json
from pathlib import Path
from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class FeatureFlags(BaseModel):
    """Runtime feature flags controlling optional 3D/AI pipeline stages."""

    usar_ultrasonido: bool = Field(
        default=False,
        description="Enable acoustic/ultrasound scale calibration fusion from sensors.json.",
    )
    usar_limpieza_sam2: bool = Field(
        default=True,
        description="Enable SAM2 dynamic object masking/cleanup (people, pets, reflections).",
    )
    usar_depth_ia: bool = Field(
        default=True,
        description="Enable monocular AI depth estimation refinement for ARCore Level 1 captures.",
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

    # Allow environment variable overrides without editing the JSON file
    if cfg.usar_ultrasonido is not None:
        flags.usar_ultrasonido = cfg.usar_ultrasonido
    if cfg.usar_limpieza_sam2 is not None:
        flags.usar_limpieza_sam2 = cfg.usar_limpieza_sam2
    if cfg.usar_depth_ia is not None:
        flags.usar_depth_ia = cfg.usar_depth_ia

    return flags
