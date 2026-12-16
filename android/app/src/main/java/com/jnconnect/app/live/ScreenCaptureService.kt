package com.jnconnect.app.live

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.Base64
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Foreground MediaProjection service capturing the user's screen/video game at ~5 fps
 * and emitting scaled JPEG snapshots + Bitmaps for Multi-Window Live broadcasting.
 */
class ScreenCaptureService : Service() {

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var workerThread: HandlerThread? = null
    private var workerHandler: Handler? = null
    private var lastEmitMs = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopCaptureInternal()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val notification = buildNotification()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notification)
                }

                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(EXTRA_RESULT_DATA)
                }

                if (resultCode != Activity.RESULT_OK || resultData == null) {
                    _errorMessage.value = "Screen / Video Game broadcast permission was not granted."
                    stopCaptureInternal()
                    stopSelf()
                    return START_NOT_STICKY
                }
                startProjection(resultCode, resultData)
            }
        }
        return START_NOT_STICKY
    }

    private fun startProjection(resultCode: Int, resultData: Intent) {
        stopCaptureInternal()
        _errorMessage.value = null

        val mgr = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = mgr.getMediaProjection(resultCode, resultData)
        if (projection == null) {
            _errorMessage.value = "Unable to start screen capture projection."
            stopSelf()
            return
        }

        val metrics = resources.displayMetrics
        val density = metrics.densityDpi.coerceAtLeast(160)
        val rawW = metrics.widthPixels.coerceAtLeast(360)
        val rawH = metrics.heightPixels.coerceAtLeast(640)
        val scale = (640f / max(rawW, rawH).toFloat()).coerceAtMost(1f)
        val captureW = (rawW * scale).roundToInt().coerceAtLeast(240)
        val captureH = (rawH * scale).roundToInt().coerceAtLeast(240)

        val thread = HandlerThread("JnGameCapture").apply { start() }
        val handler = Handler(thread.looper)
        workerThread = thread
        workerHandler = handler

        projection.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() {
                stopCaptureInternal()
                stopSelf()
            }
        }, handler)

        val reader = ImageReader.newInstance(captureW, captureH, PixelFormat.RGBA_8888, 2)
        reader.setOnImageAvailableListener({ r ->
            val img = runCatching { r.acquireLatestImage() }.getOrNull() ?: return@setOnImageAvailableListener
            try {
                val now = System.currentTimeMillis()
                if (now - lastEmitMs < FRAME_INTERVAL_MS) return@setOnImageAvailableListener
                lastEmitMs = now

                val plane = img.planes.firstOrNull() ?: return@setOnImageAvailableListener
                val buffer = plane.buffer
                val pixelStride = plane.pixelStride
                val rowStride = plane.rowStride
                val rowPadding = rowStride - pixelStride * captureW
                val paddedBitmap = Bitmap.createBitmap(
                    captureW + (rowPadding / pixelStride.coerceAtLeast(1)),
                    captureH,
                    Bitmap.Config.ARGB_8888
                )
                paddedBitmap.copyPixelsFromBuffer(buffer)
                val cleanBitmap = if (paddedBitmap.width != captureW || paddedBitmap.height != captureH) {
                    Bitmap.createBitmap(paddedBitmap, 0, 0, captureW, captureH).also {
                        paddedBitmap.recycle()
                    }
                } else {
                    paddedBitmap
                }

                val baos = ByteArrayOutputStream()
                cleanBitmap.compress(Bitmap.CompressFormat.JPEG, 60, baos)
                val bytes = baos.toByteArray()
                if (bytes.size <= 165_000) {
                    val dataUrl = "data:image/jpeg;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}"
                    _latestFrameDataUrl.value = dataUrl
                }
                val prev = _latestPreview.value
                _latestPreview.value = cleanBitmap
                if (prev != null && !prev.isRecycled && prev !== cleanBitmap) {
                    prev.recycle()
                }
            } catch (_: Throwable) {
                // Skip malformed frame safely
            } finally {
                runCatching { img.close() }
            }
        }, handler)

        val vd = projection.createVirtualDisplay(
            "JNConnectGameBroadcast",
            captureW,
            captureH,
            density,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            reader.surface,
            null,
            handler
        )

        mediaProjection = projection
        imageReader = reader
        virtualDisplay = vd
        _isCapturing.value = true
    }

    private fun stopCaptureInternal() {
        _isCapturing.value = false
        _latestFrameDataUrl.value = null
        val prev = _latestPreview.value
        _latestPreview.value = null
        if (prev != null && !prev.isRecycled) {
            runCatching { prev.recycle() }
        }
        runCatching { virtualDisplay?.release() }
        virtualDisplay = null
        runCatching { imageReader?.setOnImageAvailableListener(null, null) }
        runCatching { imageReader?.close() }
        imageReader = null
        runCatching { mediaProjection?.stop() }
        mediaProjection = null
        runCatching { workerThread?.quitSafely() }
        workerThread = null
        workerHandler = null
    }

    override fun onDestroy() {
        stopCaptureInternal()
        super.onDestroy()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(
                        CHANNEL_ID,
                        "JN Live Game & Screen Broadcast",
                        NotificationManager.IMPORTANCE_LOW
                    ).apply {
                        description = "Shown while streaming your screen or mobile game on JN Live."
                    }
                )
            }
        }
    }

    private fun buildNotification(): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("JN CONNECT Live Broadcast")
            .setContentText("Broadcasting video game / screen in Live Studio")
            .setSmallIcon(android.R.drawable.presence_video_online)
            .setOngoing(true)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "jn_live_screen_capture"
        private const val NOTIFICATION_ID = 4109
        private const val FRAME_INTERVAL_MS = 220L
        const val ACTION_START = "com.jnconnect.app.live.START_SCREEN_CAPTURE"
        const val ACTION_STOP = "com.jnconnect.app.live.STOP_SCREEN_CAPTURE"
        const val EXTRA_RESULT_CODE = "result_code"
        const val EXTRA_RESULT_DATA = "result_data"

        private val _isCapturing = MutableStateFlow(false)
        val isCapturing: StateFlow<Boolean> = _isCapturing.asStateFlow()

        private val _latestPreview = MutableStateFlow<Bitmap?>(null)
        val latestPreview: StateFlow<Bitmap?> = _latestPreview.asStateFlow()

        private val _latestFrameDataUrl = MutableStateFlow<String?>(null)
        val latestFrameDataUrl: StateFlow<String?> = _latestFrameDataUrl.asStateFlow()

        private val _errorMessage = MutableStateFlow<String?>(null)
        val errorMessage: StateFlow<String?> = _errorMessage.asStateFlow()

        fun start(context: Context, resultCode: Int, data: Intent) {
            val intent = Intent(context, ScreenCaptureService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_RESULT_CODE, resultCode)
                putExtra(EXTRA_RESULT_DATA, data)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, ScreenCaptureService::class.java).apply {
                action = ACTION_STOP
            }
            runCatching { context.startService(intent) }
        }
    }
}
