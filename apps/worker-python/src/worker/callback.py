from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import Any
from urllib import request as urllib_request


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
) -> int:
    """Posts a signed status/completion callback back to the SaaS backend."""
    raw_body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    timestamp = str(int(time.time()))
    signature = sign_callback_payload(raw_body, webhook_secret, timestamp)

    req = urllib_request.Request(
        callback_url,
        data=raw_body.encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "x-inmo3d-timestamp": timestamp,
            "x-inmo3d-signature": signature,
        },
    )
    with urllib_request.urlopen(req, timeout=timeout_seconds) as resp:
        return int(resp.status)
