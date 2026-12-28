from __future__ import annotations

import hashlib
import hmac

from worker.callback import sign_callback_payload
from worker.models import is_safe_http_url, is_safe_relative_path, sanitize_error_message


def test_sign_callback_payload_matches_sha256_hmac() -> None:
    raw = '{"job_id":"1","status":"completed"}'
    secret = "whsec_test"
    ts = "1700000000"
    sig = sign_callback_payload(raw, secret, ts)
    expected = hmac.new(secret.encode(), f"{ts}.{raw}".encode(), hashlib.sha256).hexdigest()
    assert sig == f"sha256={expected}"


def test_sanitize_error_message_redacts_presigned_query_and_bearer() -> None:
    msg = (
        "Upload failed to https://r2.example.com/model.splat?X-Amz-Signature=deadbeef&token=123 "
        "with header Bearer eyJhbGciOiJIUzI1NiJ9"
    )
    cleaned = sanitize_error_message(msg)
    assert "deadbeef" not in cleaned
    assert "eyJhbGciOiJIUzI1NiJ9" not in cleaned
    assert "?[REDACTED]" in cleaned
    assert "Bearer [REDACTED]" in cleaned


def test_ssrf_and_relative_path_guards() -> None:
    assert is_safe_http_url("https://r2.cloudflarestorage.com/bucket/model.splat") is True
    assert is_safe_http_url("http://169.254.169.254/latest/meta-data/") is False
    assert is_safe_http_url("file:///etc/passwd") is False
    assert is_safe_relative_path("frames/frame_0001.jpg") is True
    assert is_safe_relative_path("../secret.txt") is False
    assert is_safe_relative_path("https://evil.com/x.jpg") is False
