# Worker Python (Pipeline 3D / IA)

Esqueleto del worker de procesamiento 3D para Gaussian Splatting (`model.spz`) y mallas (`mesh.glb`) con control mediante `feature_flags`.

## Feature Flags (`config/feature_flags.json`)
- `usar_ultrasonido` (`false`): fusión opcional de calibración acústica desde `sensors.json`.
- `usar_limpieza_sam2` (`true`): limpieza de objetos dinámicos (personas, reflejos, mascotas).
- `usar_depth_ia` (`true`): refinamiento de profundidad IA para capturas ARCore nivel 1.

## Ejecución local
```powershell
cd apps/worker-python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:WORKER_API_TOKEN="change-me-to-a-strong-random-secret"
uvicorn src.worker.server:app --reload --port 8000
```

Endpoints disponibles para el Sandbox (`POST /api/admin/providers/[id]/test`):
- `GET /health`
- `POST /jobs/test` (requiere `Authorization: Bearer <WORKER_API_TOKEN>`)
