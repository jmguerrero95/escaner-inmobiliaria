# Worker Python — Pipeline 3D / IA (Fase 3)

Motor modular de procesamiento 3D/IA que transforma el paquete de captura (`poses.json`, `sensors.json`, `frames/`, `depth/`, `hd_photos/`) en artefactos listos para el visor web (`model.splat`, `mesh.glb`, `fallback_360.jpg`, `floorplan_json`, `telemetry_json`, `hd_hotspots_json`) y notifica a `/api/worker/callback` con firma **HMAC-SHA256**.

## Arquitectura por Etapas (`src/worker/stages/`)
1. `ingest.py`: descarga segura desde URLs presignadas, validación contra `capture-contract.schema.json` y filtro de nitidez por **varianza de Laplaciano** (`BLUR_THRESHOLD`).
2. `clean_sam2.py`: máscaras SAM2/YOLO para excluir personas, mascotas y espejos (`usar_limpieza_sam2`).
3. `depth_fusion.py`: refinamiento Depth Anything V2 (`usar_depth_ia`) y corrección de planos sólidos/vidrios por ultrasonido (`usar_ultrasonido`, solo si `ultrasound_self_test` pasó con SNR ≥ 10 dB).
4. `render_3dgs.py`: motor dual configurable con `RENDER_BACKEND`:
   - `brush`: **Brush CLI** sobre Vulkan/WebGPU (recomendado para **AMD RX 7600** en Windows sin CUDA).
   - `gsplat`: CUDA (Kaggle T4, RunPod, Modal).
   - `synthetic`: habitación procedural `model.splat` (32 bytes/punto) para pruebas E2E sin GPU.
5. `geometry.py`: malla métrica `mesh.glb` (`trimesh`), **plano 2D matemático en m²** con fórmula de Shoelace (sin LLM) y panorama `fallback_360.jpg`.
6. `semantics.py`: telemetría 4G/5G/Wi-Fi + Norte real, anclaje de Hotspots HD y etiquetado semántico opcional con **Gemini** (nunca altera los m² calculados).
7. `publish.py`: subida HTTP PUT con reintentos a Presigned URLs y callback HMAC firmado.

## Instalar **Brush** en Windows con **AMD RX 7600** (sin CUDA)
1. **Actualiza el driver AMD Adrenalin** para habilitar soporte completo de **Vulkan 1.3** (la RX 7600 trae soporte nativo).
2. Verifica Vulkan en PowerShell:
   ```powershell
   vulkaninfo --summary
   ```
3. Descarga o compila **Brush** (`ArthurBrussee/brush`):
   - **Opción A (binario precompilado):** descarga el release Windows (`brush_app.exe`) desde GitHub Releases y añádelo a `PATH` (o coloca la ruta exacta en `BRUSH_BIN_PATH`).
   - **Opción B (compilar con Rust):**
     ```powershell
     winget install Rustlang.Rustup
     git clone https://github.com/ArthurBrussee/brush.git
     cd brush
     cargo build --release
     ```
     El ejecutable quedará en `target\release\brush_app.exe`.
4. Configura las variables en PowerShell (recomendado `MAX_CONCURRENT_JOBS=1` para los **8 GB VRAM** de la RX 7600):
   ```powershell
   $env:RENDER_BACKEND="brush"
   $env:BRUSH_BIN_PATH="C:\ruta\a\brush_app.exe"
   $env:MAX_CONCURRENT_JOBS="1"
   $env:BLUR_THRESHOLD="80.0"
   $env:WORKER_API_TOKEN="tu-token-seguro"
   $env:WORKER_WEBHOOK_SECRET="tu-secreto-hmac"
   # Opcional para etiquetado de habitaciones:
   $env:GEMINI_API_KEY="tu-api-key-gemini"
   ```

## Instalación y Pruebas Locales
```powershell
cd apps/worker-python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Opcional: pesos IA (ONNX Depth Anything V2 / Ultralytics SAM2)
# pip install -r requirements-gpu.txt

# Ejecutar tests unitarios
pytest -v

# Ejecutar prueba end-to-end sintética (sin GPU)
python scripts/run_synthetic_e2e.py

# Levantar servidor FastAPI
uvicorn src.worker.server:app --reload --port 8000
```

## Endpoints del Worker
- `GET /health`: reporta `render_backend`, `gpu_capabilities`, `feature_flags` y estado de la cola (`queue`).
- `POST /jobs/test` (Bearer): prueba rápida sintética para el Sandbox de `/api/admin/providers/[id]/test`.
- `POST /jobs/render` (Bearer): encola el trabajo en `JobQueueManager` y responde `202 Accepted`.
