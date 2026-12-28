package com.inmo3d.capture.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.inmo3d.capture.BuildConfig
import com.inmo3d.capture.data.api.AuthMeResponse
import com.inmo3d.capture.data.api.Inmo3dApiClient
import com.inmo3d.capture.data.auth.EncryptedTokenStore
import com.inmo3d.capture.data.auth.SupabaseAuthClient
import com.inmo3d.capture.data.upload.CaptureUploadWorker
import com.inmo3d.capture.data.upload.UploadQueueEntry
import com.inmo3d.capture.data.upload.UploadQueueStore
import com.inmo3d.capture.domain.capabilities.DeviceCapabilityDetector
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import com.inmo3d.capture.domain.sensors.SpatialSensorCollector
import com.inmo3d.capture.domain.ultrasound.UltrasoundSelfTestRunner
import com.inmo3d.capture.ui.capture.CaptureScreen
import com.inmo3d.capture.ui.capture.CaptureViewModel
import com.inmo3d.capture.ui.home.HomeScreen
import com.inmo3d.capture.ui.home.HomeViewModel
import com.inmo3d.capture.ui.login.LoginScreen
import com.inmo3d.capture.ui.login.LoginViewModel
import com.inmo3d.capture.ui.uploads.UploadQueueScreen
import com.inmo3d.capture.ui.uploads.UploadViewModel
import java.io.File
import java.util.UUID

private val Inmo3dDarkColors = darkColorScheme(
    primary = Color(0xFF0EA5E9),
    background = Color(0xFF020617),
    surface = Color(0xFF0F172A),
    onPrimary = Color(0xFF020617),
    onBackground = Color(0xFFF8FAFC),
    onSurface = Color(0xFFF8FAFC)
)

@Composable
fun Inmo3dApp() {
    val context = LocalContext.current
    val navController = rememberNavController()

    val tokenStore = remember { EncryptedTokenStore(context) }
    val authClient = remember {
        SupabaseAuthClient(
            supabaseUrl = BuildConfig.SUPABASE_URL,
            anonKey = BuildConfig.SUPABASE_ANON_KEY,
            tokenStore = tokenStore
        )
    }
    val apiClient = remember {
        Inmo3dApiClient(
            baseApiUrl = BuildConfig.BASE_API_URL,
            tokenProvider = { tokenStore.getAccessToken() }
        )
    }
    val queueStore = remember { UploadQueueStore(context) }
    val ultrasoundRunner = remember { UltrasoundSelfTestRunner(context, tokenStore) }
    val capability = remember { DeviceCapabilityDetector.detect(context) }

    var activeSession by remember { mutableStateOf<AuthMeResponse?>(null) }
    var pendingTitle by remember { mutableStateOf("Propiedad 3D") }
    var pendingSlug by remember { mutableStateOf("propiedad-3d") }

    val startDestination = if (tokenStore.getAccessToken() != null) "home" else "login"

    MaterialTheme(colorScheme = Inmo3dDarkColors) {
        NavHost(navController = navController, startDestination = startDestination) {
            composable("login") {
                val vm = remember { LoginViewModel(authClient, apiClient) }
                LoginScreen(
                    viewModel = vm,
                    onLoginSuccess = { me ->
                        activeSession = me
                        navController.navigate("home") {
                            popUpTo("login") { inclusive = true }
                        }
                    }
                )
            }

            composable("home") {
                val vm = remember {
                    HomeViewModel(apiClient, ultrasoundRunner, capability, activeSession)
                }
                HomeScreen(
                    viewModel = vm,
                    onStartCapture = { title, slug ->
                        pendingTitle = title
                        pendingSlug = slug
                        navController.navigate("capture")
                    },
                    onOpenQueue = { navController.navigate("uploads") },
                    onSignOut = {
                        authClient.signOut()
                        activeSession = null
                        navController.navigate("login") {
                            popUpTo("home") { inclusive = true }
                        }
                    }
                )
            }

            composable("capture") {
                val sensorCollector = remember { SpatialSensorCollector(context) }
                DisposableEffect(sensorCollector) {
                    sensorCollector.start()
                    onDispose { sensorCollector.close() }
                }
                val usResult = tokenStore.getUltrasoundResult() ?: UltrasoundSelfTest(
                    supported = false,
                    passed = false,
                    enabledForCapture = false,
                    snrDb = null,
                    diagnosticCode = "NOT_TESTED"
                )
                val vm = remember {
                    CaptureViewModel(
                        capability = capability,
                        deviceModel = "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}",
                        ultrasoundResult = usResult,
                        sensorCollector = sensorCollector
                    )
                }
                CaptureScreen(
                    propertyTitle = pendingTitle,
                    viewModel = vm,
                    onTakeHdPhoto = { pkgDir ->
                        File(pkgDir, "hd_photos").mkdirs()
                    },
                    onFinishAndQueueUpload = { pkgDir ->
                        val entry = UploadQueueEntry(
                            id = UUID.randomUUID().toString(),
                            title = pendingTitle,
                            slug = pendingSlug,
                            packageDirPath = pkgDir.absolutePath,
                            status = "queued"
                        )
                        queueStore.upsert(entry)
                        CaptureUploadWorker.enqueue(
                            context = context,
                            entry = entry,
                            ultrasoundEnabled = usResult.enabledForCapture
                        )
                        navController.navigate("uploads") {
                            popUpTo("capture") { inclusive = true }
                        }
                    },
                    onCancel = { navController.popBackStack() }
                )
            }

            composable("uploads") {
                val vm = remember { UploadViewModel(queueStore) }
                val usEnabled = tokenStore.getUltrasoundResult()?.enabledForCapture == true
                UploadQueueScreen(
                    viewModel = vm,
                    ultrasoundEnabled = usEnabled,
                    onBack = { navController.popBackStack() }
                )
            }
        }
    }
}
