from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import Any

import httpx

from .models import is_safe_http_url


def sign_callback_payload(raw_body: str, secret: str, timestamp: str) -> str:
    """Computes `sha256=<hex>` HMAC matching Next.js `/api/worker/callback`."""
    message = f"{timestamp}.{raw_body}".encode("utf-8")
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def post_signed_callback(
    callback_url: str,
    payload: dict[str, Any],
    webhook_secret: str,
    timeout_seconds: int = 15,
    max_attempts: int = 3,
) -> int:
    """Posts a signed status/completion callback back to the SaaS backend with retry."""
    if not is_safe_http_url(callback_url):
        raise ValueError("Unsafe callback_url rejected")

    raw_body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    last_exc: Exception | None = None

    with httpx.Client(timeout=httpx.Timeout(timeout_seconds), follow_redirects=False) as client:
        for attempt in range(1, max_attempts + 1):
            timestamp = str(int(time.time()))
            signature = sign_callback_payload(raw_body, webhook_secret, timestamp)
            try:
                resp = client.post(
                    callback_url,
                    content=raw_body.encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "x-inmo3d-timestamp": timestamp,
                        "x-inmo3d-signature": signature,
                    },
                )
                if resp.status_code >= 500 and attempt < max_attempts:
                    time.sleep(0.5 * attempt)
                    continue
                resp.raise_for_status()
                return int(resp.status_code)
            except Exception as exc:
                last_exc = exc
                if attempt < max_attempts:
                    time.sleep(0.5 * attempt)

    raise RuntimeError(f"Callback delivery failed after {max_attempts} attempts: {last_exc}")
