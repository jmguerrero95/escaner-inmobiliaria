from __future__ import annotations

import ipaddress
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import numpy as np

BLOCKED_METADATA_HOSTS = {
    "169.254.169.254",
    "169.254.170.2",
    "metadata.google.internal",
    "metadata.goog",
    "100.100.100.200",
    "0.0.0.0",
}

_QUERY_SECRET_RE = re.compile(r"(https?://[^\s?]+)\?[^\s\"']+")
_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._\-]+", re.IGNORECASE)


def is_safe_relative_path(path: str) -> bool:
    """Strictly rejects absolute URLs, leading slashes, backslashes, control chars, and `..`."""
    if not isinstance(path, str) or not path or path != path.strip():
        return False
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in path):
        return False
    if "://" in path or path.startswith("/") or path.startswith("\\") or path.startswith("//"):
        return False
    if "\\" in path:
        return False
    for segment in path.split("/"):
        if not segment or segment in (".", ".."):
            return False
    return True


def is_safe_http_url(url: str) -> bool:
    """Prevents SSRF against cloud metadata / link-local endpoints and non-HTTP schemes."""
    if not isinstance(url, str) or not url.strip():
        return False
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower()
    if not host:
        return False
    if host in BLOCKED_METADATA_HOSTS or host.startswith("169.254."):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_link_local or ip.is_unspecified:
            return False
    except ValueError:
        pass
    return True


def sanitize_error_message(message: str, max_len: int = 2000) -> str:
    """Strips presigned URL query parameters and Bearer tokens before logging/callback."""
    cleaned = _QUERY_SECRET_RE.sub(r"\1?[REDACTED]", str(message))
    cleaned = _BEARER_RE.sub(r"\1[REDACTED]", cleaned)
    return cleaned[:max_len]


def resolve_contained_path(root: Path, relative_path: str) -> Path:
    """Resolves a validated relative path strictly inside `root`."""
    if not is_safe_relative_path(relative_path):
        raise ValueError(f"Unsafe relative path rejected: {relative_path!r}")
    root_resolved = root.resolve()
    target = (root_resolved / relative_path).resolve()
    target.relative_to(root_resolved)
    return target


@dataclass
class StageTelemetry:
    stage: str
    status: str  # ok | skipped | degraded | failed
    duration_ms: int
    detail: str = ""
    metrics: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "stage": self.stage,
            "status": self.status,
            "duration_ms": self.duration_ms,
            "detail": self.detail,
            "metrics": self.metrics,
        }


@dataclass
class PipelineContext:
    job_id: str | None
    tenant_id: str
    property_id: str
    base_relative_path: str
    work_dir: Path
    input_dir: Path
    output_dir: Path
    masks_dir: Path
    depth_dir: Path
    input_download_urls: dict[str, str] = field(default_factory=dict)
    output_upload_urls: dict[str, str] = field(default_factory=dict)
    local_input_dir: Path | None = None
    poses_doc: dict[str, Any] | None = None
    sensors_doc: dict[str, Any] | None = None
    sharp_frames: list[dict[str, Any]] = field(default_factory=list)
    discarded_blur_frames: int = 0
    mask_paths: dict[str, Path] = field(default_factory=dict)
    depth_paths: dict[str, Path] = field(default_factory=dict)
    hd_photo_paths: dict[str, Path] = field(default_factory=dict)
    point_cloud_xyz: np.ndarray | None = None
    point_cloud_rgb: np.ndarray | None = None
    splat_path: Path | None = None
    mesh_path: Path | None = None
    fallback_360_path: Path | None = None
    floorplan_json: dict[str, Any] | None = None
    telemetry_json: dict[str, Any] | None = None
    hd_hotspots_json: list[dict[str, Any]] = field(default_factory=list)
    commercial_summary: str | None = None
    stage_logs: list[StageTelemetry] = field(default_factory=list)


@dataclass
class PipelineResult:
    job_id: str | None
    property_id: str
    tenant_id: str
    status: str  # completed | failed
    render_backend: str
    feature_flags_used: dict[str, bool]
    executed_stages: list[str]
    stage_logs: list[dict[str, Any]]
    duration_seconds: int
    output_relative_files: dict[str, str] = field(default_factory=dict)
    floorplan_json: dict[str, Any] | None = None
    telemetry_json: dict[str, Any] | None = None
    hd_hotspots_json: list[dict[str, Any]] = field(default_factory=list)
    commercial_summary: str | None = None
    total_size_mb: float = 0.0
    uploaded_files: list[str] = field(default_factory=list)
    error_log: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
