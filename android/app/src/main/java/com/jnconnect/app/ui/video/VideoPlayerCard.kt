package com.jnconnect.app.ui.video

import android.content.Intent
import android.net.Uri
import android.view.LayoutInflater
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Forward10
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.jnconnect.app.R
import com.jnconnect.app.data.MediaCacheHydrator
import com.jnconnect.app.data.ServerConfig
import com.jnconnect.app.ui.theme.Emerald500
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.delay

private val PLAYBACK_SPEEDS = listOf(1.0f, 1.25f, 1.5f, 2.0f)

private fun formatVideoDuration(ms: Long): String {
    if (ms <= 0L) return "0:00"
    val totalSec = ms / 1000L
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    return "$mins:${secs.toString().padStart(2, '0')}"
}

/**
 * Visibility-controlled Media3 (1.11.1) TextureView video player tuned for Android & Tecno/MediaTek:
 * - Inflates TextureView PlayerView (app:surface_type="texture_view") to avoid SurfaceView flicker inside LazyColumn/VerticalPager.
 * - Configures USAGE_MEDIA audio focus, seekable scrubber, 1x..2x speed toggle, external Open Video action, and Firestore chunk cache fallback.
 */
@OptIn(UnstableApi::class)
@Composable
fun VisibilityVideoPlayer(
    mediaUrl: String,
    isActive: Boolean,
    soundOn: Boolean,
    onToggleSound: () -> Unit,
    modifier: Modifier = Modifier,
    cropFill: Boolean = false,
    showBottomTimeline: Boolean = true,
    facebookFeedStyle: Boolean = false
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val activeServerBase = ServerConfig.getApiBaseUrl()
    val baseResolvedUrl = remember(mediaUrl, activeServerBase) {
        Validation.resolveMediaUrl(mediaUrl, activeServerBase)
    }
    val canHydrateFromFirestore = remember(mediaUrl) {
        MediaCacheHydrator.isMediaApiUrl(mediaUrl)
    }

    var activePlayUrl by remember(mediaUrl, baseResolvedUrl) {
        mutableStateOf(
            MediaCacheHydrator.getExistingCachedUri(context, mediaUrl) ?: baseResolvedUrl
        )
    }
    var userPaused by remember(mediaUrl) { mutableStateOf(false) }
    var lifecycleResumed by remember { mutableStateOf(true) }
    var isBuffering by remember(mediaUrl) { mutableStateOf(false) }
    var isHydrating by remember(mediaUrl) { mutableStateOf(false) }
    var triedFirestoreHydration by remember(mediaUrl) { mutableStateOf(false) }
    var playerError by remember(mediaUrl) { mutableStateOf<String?>(null) }
    var retryNonce by remember(mediaUrl) { mutableIntStateOf(0) }
    var speedIndex by remember(mediaUrl) { mutableIntStateOf(0) }
    var positionMs by remember(mediaUrl) { mutableLongStateOf(0L) }
    var durationMs by remember(mediaUrl) { mutableLongStateOf(0L) }
    var isDraggingSeek by remember { mutableStateOf(false) }
    var dragRatio by remember { mutableFloatStateOf(0f) }
    var skipLabel by remember(mediaUrl) { mutableStateOf<String?>(null) }
    var skipNonce by remember(mediaUrl) { mutableIntStateOf(0) }

    val playbackSpeed = PLAYBACK_SPEEDS[speedIndex]

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> lifecycleResumed = true
                Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_STOP -> lifecycleResumed = false
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    LaunchedEffect(isActive) {
        if (!isActive) {
            userPaused = false
            isBuffering = false
        }
    }

    LaunchedEffect(isHydrating, mediaUrl) {
        if (!isHydrating) return@LaunchedEffect
        val hydratedUri = MediaCacheHydrator.hydrateToLocalCache(context, mediaUrl)
        if (!hydratedUri.isNullOrBlank()) {
            activePlayUrl = hydratedUri
            playerError = null
            isHydrating = false
            retryNonce++
        } else {
            isHydrating = false
            playerError = "Video unavailable on the active server. Tap Retry or update Server URL in Settings."
        }
    }

    val shouldHoldPlayer = isActive && lifecycleResumed && playerError == null && !isHydrating

    val exoPlayer = remember(activePlayUrl, shouldHoldPlayer, retryNonce) {
        if (!shouldHoldPlayer) {
            null
        } else {
            val audioAttrs = AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build()
            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                    1500, // minBufferMs
                    15000, // maxBufferMs
                    500, // bufferForPlaybackMs for fast start
                    1200 // bufferForPlaybackAfterRebufferMs for quick recovery
                )
                .setPrioritizeTimeOverSizeThresholds(true)
                .build()
            ExoPlayer.Builder(context)
                .setLoadControl(loadControl)
                .setAudioAttributes(audioAttrs, true)
                .build()
                .apply {
                    repeatMode = Player.REPEAT_MODE_ONE
                    setMediaItem(MediaItem.fromUri(Uri.parse(activePlayUrl)))
                    prepare()
                }
        }
    }

    DisposableEffect(exoPlayer) {
        if (exoPlayer == null) {
            onDispose { }
        } else {
            val listener = object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    isBuffering = playbackState == Player.STATE_BUFFERING && !userPaused
                    if (playbackState == Player.STATE_READY) {
                        isBuffering = false
                    }
                    if (exoPlayer.duration > 0L) {
                        durationMs = exoPlayer.duration
                    }
                }

                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (isPlaying) {
                        isBuffering = false
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    isBuffering = false
                    if (activePlayUrl.startsWith("file://")) {
                        MediaCacheHydrator.deleteCachedFile(context, mediaUrl)
                    }
                    if (canHydrateFromFirestore && !triedFirestoreHydration) {
                        triedFirestoreHydration = true
                        isHydrating = true
                        playerError = null
                        return
                    }
                    playerError = if (
                        error.errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ||
                        error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
                        error.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED
                    ) {
                        "Unable to stream video from server. Tap Retry or open externally."
                    } else {
                        "Video format could not be decoded inline. Tap Retry or open externally."
                    }
                }
            }
            exoPlayer.addListener(listener)
            onDispose {
                exoPlayer.removeListener(listener)
                exoPlayer.volume = 0f
                exoPlayer.stop()
                exoPlayer.release()
            }
        }
    }

    LaunchedEffect(exoPlayer, playbackSpeed) {
        exoPlayer?.playbackParameters = PlaybackParameters(playbackSpeed)
    }

    LaunchedEffect(exoPlayer, soundOn, userPaused, isActive, lifecycleResumed) {
        val player = exoPlayer ?: return@LaunchedEffect
        val shouldPlay = isActive && lifecycleResumed && !userPaused
        if (shouldPlay) {
            val targetVol = if (soundOn) 1f else 0f
            if (player.volume != targetVol) {
                player.volume = targetVol
            }
            if (!player.playWhenReady) {
                player.playWhenReady = true
            }
            if (!player.isPlaying) {
                player.play()
            }
        } else {
            if (player.volume != 0f) {
                player.volume = 0f
            }
            if (player.playWhenReady) {
                player.playWhenReady = false
            }
            if (player.isPlaying) {
                player.pause()
            }
        }
    }

    LaunchedEffect(exoPlayer, isActive, userPaused) {
        val player = exoPlayer ?: return@LaunchedEffect
        while (isActive) {
            if (!isDraggingSeek) {
                val dur = player.duration.takeIf { it > 0L } ?: durationMs
                if (dur > 0L) durationMs = dur
                positionMs = player.currentPosition.coerceAtLeast(0L)
            }
            delay(350L)
        }
    }

    LaunchedEffect(skipNonce) {
        if (skipNonce > 0) {
            delay(700L)
            skipLabel = null
        }
    }

    val seekBySeconds: (Int) -> Unit = { deltaSec ->
        val player = exoPlayer
        if (player != null) {
            val cur = player.currentPosition.coerceAtLeast(0L)
            val rawDur = player.duration.takeIf { it > 0L } ?: durationMs
            val target = if (rawDur > 0L) {
                (cur + deltaSec * 1000L).coerceIn(0L, rawDur)
            } else {
                (cur + deltaSec * 1000L).coerceAtLeast(0L)
            }
            player.seekTo(target)
            positionMs = target
            skipLabel = if (deltaSec < 0) "-10s" else "+10s"
            skipNonce++
        }
    }

    val retryPlayback: () -> Unit = {
        triedFirestoreHydration = false
        activePlayUrl = MediaCacheHydrator.getExistingCachedUri(context, mediaUrl) ?: baseResolvedUrl
        playerError = null
        retryNonce++
    }

    val currentProgress = if (durationMs > 0L) {
        if (isDraggingSeek) dragRatio else (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
    } else {
        0f
    }

    Box(
        modifier = modifier
            .background(Color.Black)
            .clickable {
                if (playerError != null) {
                    retryPlayback()
                } else if (isActive && !isHydrating) {
                    userPaused = !userPaused
                }
            }
    ) {
        if (exoPlayer != null) {
            AndroidView(
                factory = { ctx ->
                    val view = LayoutInflater.from(ctx).inflate(R.layout.jn_player_view, null, false) as PlayerView
                    view.apply {
                        useController = false
                        player = exoPlayer
                        resizeMode = if (cropFill) {
                            AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        } else {
                            AspectRatioFrameLayout.RESIZE_MODE_FIT
                        }
                    }
                },
                update = { view ->
                    if (view.player !== exoPlayer) {
                        view.player = exoPlayer
                    }
                },
                modifier = Modifier.fillMaxSize()
            )
        }

        if (playerError != null) {
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(horizontal = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Text(
                    text = playerError ?: "Video unavailable",
                    color = Color.White.copy(alpha = 0.88f),
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.2f),
                        modifier = Modifier.clickable { retryPlayback() }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("Retry", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Emerald500,
                        modifier = Modifier.clickable {
                            runCatching {
                                context.startActivity(
                                    Intent(Intent.ACTION_VIEW, Uri.parse(baseResolvedUrl))
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            }
                        }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("Open", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        } else if (isHydrating || (isActive && isBuffering && !userPaused)) {
            CircularProgressIndicator(
                color = Color.White,
                strokeWidth = 2.5.dp,
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(34.dp)
            )
        } else if (!facebookFeedStyle && (!isActive || userPaused)) {
            Box(
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(56.dp)
                    .background(Color.Black.copy(alpha = 0.6f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Default.PlayArrow,
                    contentDescription = "Play video",
                    tint = Color.White,
                    modifier = Modifier.size(32.dp)
                )
            }
        }

        val activeSkipLabel = skipLabel
        if (playerError == null && activeSkipLabel != null) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = Color.Black.copy(alpha = 0.78f),
                modifier = Modifier.align(Alignment.Center)
            ) {
                Text(
                    text = activeSkipLabel,
                    color = Color.White,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                )
            }
        }

        // Clean Facebook-style Home Feed Sound button (bottom-right only, zero play/speed clutter)
        if (playerError == null && facebookFeedStyle) {
            IconButton(
                onClick = onToggleSound,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(12.dp)
                    .size(36.dp)
                    .background(Color.Black.copy(alpha = 0.6f), CircleShape)
            ) {
                Icon(
                    imageVector = if (soundOn) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                    contentDescription = if (soundOn) "Mute video" else "Unmute video",
                    tint = Color.White,
                    modifier = Modifier.size(18.dp)
                )
            }
        }

        // Top-right Speed & Sound controls for Profile / non-feed cards
        if (playerError == null && !cropFill && !facebookFeedStyle) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Color.Black.copy(alpha = 0.6f),
                    modifier = Modifier.clickable {
                        speedIndex = (speedIndex + 1) % PLAYBACK_SPEEDS.size
                    }
                ) {
                    Text(
                        text = "${if (playbackSpeed == 1.0f) "1" else playbackSpeed.toString().removeSuffix(".0")}x",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
                    )
                }
                IconButton(
                    onClick = onToggleSound,
                    modifier = Modifier
                        .size(36.dp)
                        .background(Color.Black.copy(alpha = 0.6f), CircleShape)
                ) {
                    Icon(
                        imageVector = if (soundOn) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                        contentDescription = if (soundOn) "Mute video" else "Unmute video",
                        tint = Color.White,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }

        // Bottom Scrubber + Transport Controls (-10s, Play/Pause, +10s, Speed)
        if (playerError == null && showBottomTimeline && !facebookFeedStyle) {
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.88f))
                        )
                    )
                    .padding(horizontal = 10.dp, vertical = 6.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Slider(
                        value = currentProgress,
                        enabled = durationMs > 0L,
                        onValueChange = { ratio ->
                            isDraggingSeek = true
                            dragRatio = ratio
                        },
                        onValueChangeFinished = {
                            if (durationMs > 0L) {
                                val seekTarget = (dragRatio * durationMs).toLong().coerceIn(0L, durationMs)
                                exoPlayer?.seekTo(seekTarget)
                                positionMs = seekTarget
                            }
                            isDraggingSeek = false
                        },
                        colors = SliderDefaults.colors(
                            thumbColor = Emerald500,
                            activeTrackColor = Emerald500,
                            inactiveTrackColor = Color.White.copy(alpha = 0.3f)
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(22.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "${formatVideoDuration(if (isDraggingSeek && durationMs > 0L) (dragRatio * durationMs).toLong() else positionMs)} / ${formatVideoDuration(durationMs)}",
                        color = Color.White.copy(alpha = 0.9f),
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }

                Spacer(modifier = Modifier.height(4.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = Color.White.copy(alpha = 0.16f),
                            modifier = Modifier.clickable(enabled = exoPlayer != null) { seekBySeconds(-10) }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Replay10,
                                    contentDescription = "Previous 10 seconds",
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(3.dp))
                                Text(
                                    text = "-10s",
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        IconButton(
                            onClick = { if (isActive && !isHydrating) userPaused = !userPaused },
                            modifier = Modifier
                                .size(36.dp)
                                .background(Emerald500, CircleShape)
                        ) {
                            Icon(
                                imageVector = if (userPaused || !isActive) Icons.Default.PlayArrow else Icons.Default.Pause,
                                contentDescription = if (userPaused || !isActive) "Play" else "Pause",
                                tint = Color.White,
                                modifier = Modifier.size(20.dp)
                            )
                        }

                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = Color.White.copy(alpha = 0.16f),
                            modifier = Modifier.clickable(enabled = exoPlayer != null) { seekBySeconds(10) }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "+10s",
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace
                                )
                                Spacer(modifier = Modifier.width(3.dp))
                                Icon(
                                    imageVector = Icons.Default.Forward10,
                                    contentDescription = "Next 10 seconds",
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }

                    if (cropFill) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier.clickable {
                                speedIndex = (speedIndex + 1) % PLAYBACK_SPEEDS.size
                            }
                        ) {
                            Text(
                                text = "${if (playbackSpeed == 1.0f) "1" else playbackSpeed.toString().removeSuffix(".0")}x",
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
