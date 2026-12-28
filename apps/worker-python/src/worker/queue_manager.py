from __future__ import annotations

import threading
from concurrent.futures import Future, ThreadPoolExecutor
from typing import Callable


class JobQueueManager:
    """
    Thread-safe FIFO job queue bounded by `max_concurrent_jobs` (default 1)
    so parallel render requests never exhaust the 8 GB VRAM of an AMD RX 7600.
    """

    def __init__(self, max_concurrent_jobs: int = 1) -> None:
        self.max_concurrent_jobs = max(1, int(max_concurrent_jobs))
        self._executor = ThreadPoolExecutor(
            max_workers=self.max_concurrent_jobs,
            thread_name_prefix="inmo3d-render",
        )
        self._lock = threading.Lock()
        self._active = 0
        self._queued = 0
        self._completed = 0
        self._failed = 0

    def submit(self, job_fn: Callable[[], object]) -> tuple[Future[object], int]:
        with self._lock:
            self._queued += 1
            queue_position = self._active + self._queued

        def _wrapped() -> object:
            with self._lock:
                self._queued = max(0, self._queued - 1)
                self._active += 1
            try:
                res = job_fn()
                with self._lock:
                    self._completed += 1
                return res
            except Exception:
                with self._lock:
                    self._failed += 1
                raise
            finally:
                with self._lock:
                    self._active = max(0, self._active - 1)

        future = self._executor.submit(_wrapped)
        return future, queue_position

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {
                "max_concurrent_jobs": self.max_concurrent_jobs,
                "active_jobs": self._active,
                "queued_jobs": self._queued,
                "completed_jobs": self._completed,
                "failed_jobs": self._failed,
            }

    def shutdown(self, wait: bool = True) -> None:
        self._executor.shutdown(wait=wait)
