from __future__ import annotations

import threading
import time

from fastapi.testclient import TestClient

from worker import server
from worker.queue_manager import JobQueueManager


def test_job_queue_enforces_single_concurrency() -> None:
    queue = JobQueueManager(max_concurrent_jobs=1)
    lock = threading.Lock()
    active = 0
    max_active = 0

    def task() -> int:
        nonlocal active, max_active
        with lock:
            active += 1
            max_active = max(max_active, active)
        time.sleep(0.05)
        with lock:
            active -= 1
        return 1

    f1, p1 = queue.submit(task)
    f2, p2 = queue.submit(task)
    assert p1 == 1
    assert p2 == 2
    assert f1.result(timeout=5) == 1
    assert f2.result(timeout=5) == 1
    assert max_active == 1
    assert queue.stats()["completed_jobs"] == 2
    queue.shutdown(wait=True)


def test_server_health_and_render_auth(monkeypatch) -> None:
    monkeypatch.setenv("WORKER_API_TOKEN", "test-secret-token")
    monkeypatch.setenv("RENDER_BACKEND", "synthetic")
    client = TestClient(server.app)

    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["render_backend"] == "synthetic"
    assert "queue" in body
    assert "gpu_capabilities" in body

    payload = {
        "tenant_id": "t1",
        "property_id": "p1",
        "base_relative_path": "tenants/t1/props/p1",
    }
    assert client.post("/jobs/render", json=payload).status_code == 401
    assert (
        client.post(
            "/jobs/render",
            json=payload,
            headers={"Authorization": "Bearer wrong-token"},
        ).status_code
        == 403
    )

    bad_path = {**payload, "base_relative_path": "../etc/passwd"}
    assert (
        client.post(
            "/jobs/render",
            json=bad_path,
            headers={"Authorization": "Bearer test-secret-token"},
        ).status_code
        == 400
    )

    ok = client.post(
        "/jobs/render",
        json=payload,
        headers={"Authorization": "Bearer test-secret-token"},
    )
    assert ok.status_code == 202
    assert ok.json()["status"] == "queued"

    # Wait briefly so background thread completes cleanly before teardown
    for _ in range(40):
        if server.job_queue.stats()["active_jobs"] == 0 and server.job_queue.stats()["queued_jobs"] == 0:
            break
        time.sleep(0.05)
