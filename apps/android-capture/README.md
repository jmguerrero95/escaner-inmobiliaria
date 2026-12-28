# Android Capture Contract (Kotlin App)

Esta carpeta reserva el contrato JSON (`capture-contract.schema.json`) que deberá cumplir la aplicación móvil Kotlin/ARCore antes de solicitar Presigned URLs en `POST /api/uploads/presign`.

## Documentos incluidos
- `capture-contract.schema.json`: JSON Schema Draft 2020-12 que valida:
  - `poses.json`: poses 6DoF por frame, intrínsecos de cámara, `arcore_capture_level` (`1` o `2`) y rutas **relativas** (`frames/...`, `depth/...`).
  - `sensors.json`: alineación con Norte/magnetómetro, muestras 4G/5G y Wi-Fi opcional por coordenada XYZ, y flag de autodiagnóstico de ultrasonido (`ultrasound_self_test`).
- `examples/poses.example.json` y `examples/sensors.example.json`: ejemplos válidos verificados automáticamente por Vitest + Ajv.
