# INMO3D Capture — App Android Nativa (Kotlin + Jetpack Compose + ARCore)

Aplicación móvil nativa para escanear propiedades en 3D respetando estrictamente [capture-contract.schema.json](capture-contract.schema.json) y conectándose directamente al backend de `/apps/web`.

## Capacidades principales
- **Detección agnóstica de hardware**:
  - `Nivel 1`: ARCore + Depth API (frames 1080p + poses 6DoF + mapas de profundidad nativos).
  - `Nivel 2`: ARCore básico (frames 1080p + poses 6DoF; el Worker Python genera profundidad IA con Depth Anything V2).
  - Dispositivos sin ARCore: pantalla informativa clara sin crashear.
- **Autodiagnóstico acústico (19–20 kHz)**: chirp silencioso de 1 s a 48 kHz; evalúa **SNR (dB)** con Goertzel y solo habilita ultrasonido si `SNR >= 10.0 dB` (alineado con `depth_fusion.py`).
- **Captura guiada anti-error**: keyframes por desplazamiento (`0.18 m`) o rotación (`15°`), alerta de velocidad en tiempo real, overlay de cobertura 2D, botón **Nueva Habitación** (ancla marco de puerta) y **Foto HD**.
- **Subida segura y resiliente (`WorkManager`)**: JWT en `EncryptedSharedPreferences`, soporte automático para `dual_write` (sube a bucket origen y destino), reintentos exponenciales y borrado local únicamente tras `200/202` de `POST /api/uploads/complete`.

## Configuración (`local.properties`)
Copia `local.properties.example` a `local.properties` y completa tus credenciales (nunca subas `service_role` al APK):
```properties
sdk.dir=C\:\\Users\\TU_USUARIO\\AppData\\Local\\Android\\Sdk
INMO3D_BASE_API_URL=https://tu-backend.com
INMO3D_SUPABASE_URL=https://tu-proyecto.supabase.co
INMO3D_SUPABASE_ANON_KEY=tu-supabase-anon-key
```
Para emulador Android local puedes usar `http://10.0.2.2:3000` y `http://10.0.2.2:54321` (permitidos en `network_security_config.xml`).

## Compilar y ejecutar tests (JDK 17 + Android SDK)
Abre `/apps/android-capture` en **Android Studio** (Koala/Ladybug o superior) o ejecuta en terminal:
```bash
# Tests unitarios JUnit 5 (sin emulador)
./gradlew testDebugUnitTest

# Generar APK debug
./gradlew assembleDebug

# Instalar en teléfono conectado por USB
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
