package com.jnconnect.app.ui.components

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.util.Base64
import android.view.ViewGroup
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.FlipCameraAndroid
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.jnconnect.app.data.ChatSocketManager
import com.jnconnect.app.model.ActiveCallSession
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Rose600
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

private const val CALL_AUDIO_SAMPLE_RATE = 8000

@Composable
fun CallOverlayDialog(
    session: ActiveCallSession,
    currentUser: PublicProfile,
    chatSocket: ChatSocketManager,
    onCallFinished: (callId: String, mode: String, connectedSeconds: Int) -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val audioManager = remember(context) { context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager }

    var phase by remember(session.callId) {
        mutableStateOf(if (session.acceptedInitially) "connected" else "ringing")
    }
    var statusNote by remember(session.callId) {
        mutableStateOf(
            if (session.direction == "outgoing") {
                if (session.mode == "video") "Calling via video..." else "Calling..."
            } else {
                "Connecting..."
            }
        )
    }
    var micOn by remember(session.callId) { mutableStateOf(true) }
    var cameraOn by remember(session.callId) { mutableStateOf(session.mode == "video") }
    var useFrontCamera by remember(session.callId) { mutableStateOf(true) }
    var speakerOn by remember(session.callId) { mutableStateOf(session.mode == "video") }
    var peerMicOn by remember(session.callId) { mutableStateOf(true) }
    var peerCameraOn by remember(session.callId) { mutableStateOf(session.mode == "video") }
    var remoteFrame by remember(session.callId) { mutableStateOf<Bitmap?>(null) }
    var connectedSeconds by remember(session.callId) { mutableIntStateOf(0) }
    var finished by remember(session.callId) { mutableStateOf(false) }

    var hasAudioPerm by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
    }
    var hasCameraPerm by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }

    val permLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        hasAudioPerm = result[Manifest.permission.RECORD_AUDIO] ?: (
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            )
        hasCameraPerm = result[Manifest.permission.CAMERA] ?: (
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
            )
    }

    LaunchedEffect(session.callId) {
        val needed = buildList {
            if (!hasAudioPerm) add(Manifest.permission.RECORD_AUDIO)
            if (session.mode == "video" && !hasCameraPerm) add(Manifest.permission.CAMERA)
        }
        if (needed.isNotEmpty()) {
            permLauncher.launch(needed.toTypedArray())
        }
    }

    fun finishOnce(sendEndSignal: Boolean) {
        if (finished) return
        finished = true
        if (sendEndSignal) {
            chatSocket.sendCallSignal(
                mapOf(
                    "type" to "call-end",
                    "targetUid" to session.peerUid,
                    "callId" to session.callId,
                    "conversationId" to session.conversationId,
                    "reason" to "ended"
                )
            )
        }
        onCallFinished(session.callId, session.mode, connectedSeconds)
    }

    val audioTrack = remember(session.callId) {
        runCatching {
            val minBuf = AudioTrack.getMinBufferSize(
                CALL_AUDIO_SAMPLE_RATE,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(3200)
            AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(CALL_AUDIO_SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(minBuf * 2)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()
                .apply { play() }
        }.getOrNull()
    }

    LaunchedEffect(speakerOn) {
        runCatching {
            audioManager?.mode = AudioManager.MODE_IN_COMMUNICATION
            @Suppress("DEPRECATION")
            audioManager?.isSpeakerphoneOn = speakerOn
        }
    }

    DisposableEffect(session.callId) {
        onDispose {
            runCatching {
                audioTrack?.stop()
                audioTrack?.release()
            }
            runCatching {
                @Suppress("DEPRECATION")
                audioManager?.isSpeakerphoneOn = false
                audioManager?.mode = AudioManager.MODE_NORMAL
            }
        }
    }

    // Send outgoing invite once
    LaunchedEffect(session.callId) {
        if (session.direction == "outgoing") {
            chatSocket.sendCallSignal(
                mapOf(
                    "type" to "call-invite",
                    "targetUid" to session.peerUid,
                    "callId" to session.callId,
                    "conversationId" to session.conversationId,
                    "mode" to session.mode,
                    "callMode" to session.mode,
                    "fromName" to currentUser.displayName,
                    "callerName" to currentUser.displayName,
                    "fromHandle" to currentUser.handle,
                    "callerHandle" to currentUser.handle,
                    "fromAvatar" to currentUser.avatarUrl,
                    "callerAvatar" to currentUser.avatarUrl
                )
            )
        } else if (session.acceptedInitially) {
            chatSocket.sendCallSignal(
                mapOf(
                    "type" to "call-accept",
                    "targetUid" to session.peerUid,
                    "callId" to session.callId,
                    "conversationId" to session.conversationId,
                    "mode" to session.mode,
                    "callMode" to session.mode
                )
            )
            chatSocket.sendCallSignal(
                mapOf(
                    "type" to "call-media-state",
                    "targetUid" to session.peerUid,
                    "callId" to session.callId,
                    "micOn" to micOn,
                    "audioEnabled" to micOn,
                    "cameraOn" to cameraOn,
                    "videoEnabled" to cameraOn
                )
            )
        }
    }

    // Connected duration timer & ringing timeout (45s)
    LaunchedEffect(session.callId, phase) {
        if (phase == "ringing" && session.direction == "outgoing") {
            delay(45_000L)
            if (phase == "ringing" && !finished) {
                statusNote = "No answer"
                delay(900L)
                finishOnce(true)
            }
        } else if (phase == "connected") {
            while (isActive && !finished) {
                delay(1000L)
                connectedSeconds += 1
            }
        }
    }

    // Sync local mic/camera state
    LaunchedEffect(session.callId, phase, micOn, cameraOn) {
        if (phase == "connected") {
            chatSocket.sendCallSignal(
                mapOf(
                    "type" to "call-media-state",
                    "targetUid" to session.peerUid,
                    "callId" to session.callId,
                    "micOn" to micOn,
                    "audioEnabled" to micOn,
                    "cameraOn" to cameraOn,
                    "videoEnabled" to cameraOn
                )
            )
        }
    }

    // Listen to remote call events for this callId
    LaunchedEffect(session.callId) {
        chatSocket.callEvents.collect { evt ->
            if (evt.callId != session.callId) return@collect
            when (evt.type) {
                "call-accept" -> {
                    phase = "connected"
                    statusNote = "Connected"
                }
                "call-decline" -> {
                    statusNote = "Call declined"
                    delay(800L)
                    finishOnce(false)
                }
                "call-busy" -> {
                    statusNote = "User is on another call"
                    delay(900L)
                    finishOnce(false)
                }
                "call-unavailable" -> {
                    statusNote = "User is currently offline"
                    delay(1100L)
                    finishOnce(false)
                }
                "call-end" -> {
                    statusNote = "Call ended"
                    delay(600L)
                    finishOnce(false)
                }
                "call-media-state" -> {
                    peerMicOn = evt.micOn
                    peerCameraOn = evt.cameraOn
                }
                "call-frame" -> {
                    val b64 = evt.data.substringAfter("base64,", "")
                    if (b64.isNotBlank()) {
                        val bmp = withContext(Dispatchers.Default) {
                            runCatching {
                                val bytes = Base64.decode(b64, Base64.DEFAULT)
                                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                            }.getOrNull()
                        }
                        if (bmp != null) {
                            remoteFrame = bmp
                            peerCameraOn = true
                        }
                    }
                }
                "call-audio" -> {
                    if (evt.data.isNotBlank() && audioTrack != null) {
                        withContext(Dispatchers.IO) {
                            runCatching {
                                val pcm = Base64.decode(evt.data, Base64.DEFAULT)
                                if (pcm.isNotEmpty()) {
                                    audioTrack.write(pcm, 0, pcm.size)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Audio uplink (8kHz mono PCM16 chunks over /ws/chat)
    LaunchedEffect(session.callId, phase, micOn, hasAudioPerm) {
        if (phase != "connected" || !micOn || !hasAudioPerm) return@LaunchedEffect
        withContext(Dispatchers.IO) {
            val minBuf = AudioRecord.getMinBufferSize(
                CALL_AUDIO_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(3200)
            val recorder = runCatching {
                AudioRecord(
                    MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                    CALL_AUDIO_SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    minBuf * 2
                )
            }.getOrNull() ?: return@withContext

            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                runCatching { recorder.release() }
                return@withContext
            }

            val chunk = ByteArray(4000) // ~250ms at 8kHz 16-bit mono
            runCatching { recorder.startRecording() }
            try {
                while (isActive && !finished) {
                    var filled = 0
                    while (filled < chunk.size && isActive) {
                        val read = recorder.read(chunk, filled, chunk.size - filled)
                        if (read <= 0) break
                        filled += read
                    }
                    if (filled > 0) {
                        val b64 = Base64.encodeToString(chunk, 0, filled, Base64.NO_WRAP)
                        chatSocket.sendCallSignal(
                            mapOf(
                                "type" to "call-audio",
                                "targetUid" to session.peerUid,
                                "callId" to session.callId,
                                "sampleRate" to CALL_AUDIO_SAMPLE_RATE,
                                "data" to b64
                            )
                        )
                    }
                }
            } finally {
                runCatching {
                    recorder.stop()
                    recorder.release()
                }
            }
        }
    }

    val sendFrameCallback by rememberUpdatedState<(String) -> Unit> { dataUrl ->
        if (phase == "connected" && cameraOn && !finished) {
            chatSocket.sendCallSignal(
                mapOf(
                    "type" to "call-frame",
                    "targetUid" to session.peerUid,
                    "callId" to session.callId,
                    "data" to dataUrl
                )
            )
        }
    }

    Dialog(
        onDismissRequest = {},
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = false,
            dismissOnClickOutside = false
        )
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0xFF020617), Color(0xFF064E3B), Color(0xFF020617))
                    )
                )
        ) {
            // Remote video canvas (when peer frame is available)
            val remoteBmp = remoteFrame
            if (session.mode == "video" && peerCameraOn && remoteBmp != null) {
                Image(
                    bitmap = remoteBmp.asImageBitmap(),
                    contentDescription = "Peer video",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                // Audio / Waiting center card
                Column(
                    modifier = Modifier
                        .align(Alignment.Center)
                        .padding(horizontal = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Box(
                        modifier = Modifier
                            .size(116.dp)
                            .border(3.dp, Emerald600.copy(alpha = 0.65f), CircleShape)
                            .padding(5.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        UserAvatar(session.peerAvatar, session.peerName, 102.dp)
                    }
                    Spacer(modifier = Modifier.height(18.dp))
                    Text(
                        text = session.peerName,
                        color = Color.White,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "@${session.peerHandle}",
                        color = Color.White.copy(alpha = 0.72f),
                        fontSize = 13.sp
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Surface(
                        color = Color.Black.copy(alpha = 0.35f),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Text(
                            text = if (phase == "connected") {
                                val m = connectedSeconds / 60
                                val s = connectedSeconds % 60
                                "${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}${if (!peerMicOn) " · Peer muted" else ""}"
                            } else {
                                statusNote
                            },
                            color = Color(0xFFA7F3D0),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                        )
                    }
                }
            }

            // Top overlay bar for video mode
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    color = Color.Black.copy(alpha = 0.45f),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = if (session.mode == "video") "Video Call · ${session.peerName}" else "Voice Call",
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        if (phase == "connected") {
                            Spacer(modifier = Modifier.width(8.dp))
                            val m = connectedSeconds / 60
                            val s = connectedSeconds % 60
                            Text(
                                text = "${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}",
                                color = Color(0xFF6EE7B7),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }

                if (session.mode == "video" && cameraOn && hasCameraPerm) {
                    Surface(
                        color = Color.Black.copy(alpha = 0.45f),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(40.dp)
                            .clickable { useFrontCamera = !useFrontCamera }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                Icons.Default.FlipCameraAndroid,
                                contentDescription = "Switch Camera",
                                tint = Color.White,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                }
            }

            // Local CameraX PIP preview + frame transmitter in video mode
            if (session.mode == "video" && cameraOn && hasCameraPerm) {
                val previewView = remember {
                    PreviewView(context).apply {
                        implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                        scaleType = PreviewView.ScaleType.FILL_CENTER
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    }
                }
                val executor = remember { Executors.newSingleThreadExecutor() }
                var cameraProviderRef by remember { mutableStateOf<ProcessCameraProvider?>(null) }
                var lastSentMs by remember { mutableLongStateOf(0L) }
                var activeFront by remember(useFrontCamera) { mutableStateOf(useFrontCamera) }

                DisposableEffect(Unit) {
                    onDispose {
                        runCatching { cameraProviderRef?.unbindAll() }
                        executor.shutdown()
                    }
                }

                LaunchedEffect(useFrontCamera) {
                    val future = ProcessCameraProvider.getInstance(context)
                    future.addListener({
                        val provider = runCatching { future.get() }.getOrNull() ?: return@addListener
                        cameraProviderRef = provider
                        val preferred = if (useFrontCamera) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                        val fallback = if (useFrontCamera) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
                        val selector = when {
                            runCatching { provider.hasCamera(preferred) }.getOrDefault(false) -> {
                                activeFront = useFrontCamera
                                preferred
                            }
                            runCatching { provider.hasCamera(fallback) }.getOrDefault(false) -> {
                                activeFront = !useFrontCamera
                                fallback
                            }
                            else -> return@addListener
                        }

                        val preview = Preview.Builder().build().also {
                            it.surfaceProvider = previewView.surfaceProvider
                        }
                        val analysis = ImageAnalysis.Builder()
                            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                            .build()
                        analysis.setAnalyzer(executor) { proxy ->
                            try {
                                val now = System.currentTimeMillis()
                                if (now - lastSentMs < 240L) return@setAnalyzer
                                val raw = proxy.toBitmap()
                                val rot = proxy.imageInfo.rotationDegrees
                                val rotated = if (rot != 0) {
                                    val m = Matrix().apply { postRotate(rot.toFloat()) }
                                    Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true).also {
                                        if (it !== raw) raw.recycle()
                                    }
                                } else raw
                                val encoded = encodeCallFrameDataUrl(rotated, mirrorHorizontally = activeFront)
                                if (!rotated.isRecycled) rotated.recycle()
                                if (encoded != null) {
                                    lastSentMs = now
                                    sendFrameCallback(encoded)
                                }
                            } catch (_: Throwable) {
                            } finally {
                                proxy.close()
                            }
                        }

                        val bound = runCatching {
                            provider.unbindAll()
                            provider.bindToLifecycle(lifecycleOwner, selector, preview, analysis)
                        }
                        if (bound.isFailure) {
                            runCatching {
                                provider.unbindAll()
                                provider.bindToLifecycle(lifecycleOwner, selector, preview)
                            }
                        }
                    }, ContextCompat.getMainExecutor(context))
                }

                // Fallback bitmap sampler if Camera2 HAL declines ImageAnalysis
                LaunchedEffect(activeFront, phase) {
                    while (isActive) {
                        delay(260L)
                        val now = System.currentTimeMillis()
                        if (now - lastSentMs < 550L) continue
                        val bmp = runCatching { previewView.bitmap }.getOrNull() ?: continue
                        val encoded = withContext(Dispatchers.Default) {
                            val url = encodeCallFrameDataUrl(bmp, mirrorHorizontally = false)
                            if (!bmp.isRecycled) bmp.recycle()
                            url
                        }
                        if (encoded != null) {
                            lastSentMs = now
                            sendFrameCallback(encoded)
                        }
                    }
                }

                Surface(
                    shape = RoundedCornerShape(16.dp),
                    shadowElevation = 6.dp,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .statusBarsPadding()
                        .padding(top = 68.dp, end = 16.dp)
                        .width(104.dp)
                        .height(148.dp)
                        .border(2.dp, Color.White.copy(alpha = 0.45f), RoundedCornerShape(16.dp))
                ) {
                    AndroidView(
                        factory = { previewView },
                        modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(16.dp))
                    )
                }
            }

            // Bottom Control Bar
            Surface(
                color = Color.Black.copy(alpha = 0.55f),
                shape = RoundedCornerShape(28.dp),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(horizontal = 24.dp, vertical = 28.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(18.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CallControlButton(
                        icon = if (micOn) Icons.Default.Mic else Icons.Default.MicOff,
                        label = if (micOn) "Mute" else "Unmute",
                        active = !micOn,
                        onClick = { micOn = !micOn }
                    )
                    if (session.mode == "video") {
                        CallControlButton(
                            icon = if (cameraOn) Icons.Default.Videocam else Icons.Default.VideocamOff,
                            label = if (cameraOn) "Cam On" else "Cam Off",
                            active = !cameraOn,
                            onClick = { cameraOn = !cameraOn }
                        )
                    }
                    CallControlButton(
                        icon = if (speakerOn) Icons.Default.VolumeUp else Icons.Default.VolumeOff,
                        label = if (speakerOn) "Speaker" else "Earpiece",
                        active = speakerOn,
                        onClick = { speakerOn = !speakerOn }
                    )
                    Surface(
                        color = Rose600,
                        shape = CircleShape,
                        modifier = Modifier
                            .size(56.dp)
                            .clickable { finishOnce(true) }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                Icons.Default.CallEnd,
                                contentDescription = "End Call",
                                tint = Color.White,
                                modifier = Modifier.size(26.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CallControlButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    active: Boolean,
    onClick: () -> Unit
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Surface(
            color = if (active) Color.White else Color.White.copy(alpha = 0.16f),
            shape = CircleShape,
            modifier = Modifier
                .size(48.dp)
                .clickable(onClick = onClick)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = if (active) Color(0xFF0F172A) else Color.White,
                    modifier = Modifier.size(22.dp)
                )
            }
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(label, color = Color.White.copy(alpha = 0.8f), fontSize = 10.sp)
    }
}

private fun encodeCallFrameDataUrl(source: Bitmap, mirrorHorizontally: Boolean): String? {
    if (source.isRecycled || source.width <= 0 || source.height <= 0) return null
    val oriented = if (mirrorHorizontally) {
        val m = Matrix().apply { postScale(-1f, 1f, source.width / 2f, source.height / 2f) }
        Bitmap.createBitmap(source, 0, 0, source.width, source.height, m, true)
    } else {
        source
    }
    val scale = (300f / max(oriented.width, oriented.height).toFloat()).coerceAtMost(1f)
    val scaled = if (scale < 1f) {
        Bitmap.createScaledBitmap(
            oriented,
            (oriented.width * scale).roundToInt().coerceAtLeast(1),
            (oriented.height * scale).roundToInt().coerceAtLeast(1),
            true
        ).also {
            if (oriented !== source && !oriented.isRecycled) oriented.recycle()
        }
    } else {
        oriented
    }
    val baos = ByteArrayOutputStream()
    scaled.compress(Bitmap.CompressFormat.JPEG, 52, baos)
    if (scaled !== source && !scaled.isRecycled) scaled.recycle()
    val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
    return if (b64.length <= 140_000) "data:image/jpeg;base64,$b64" else null
}
