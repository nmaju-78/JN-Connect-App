package com.jnconnect.app.ui.video

import android.net.Uri
import android.view.ViewGroup
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.jnconnect.app.BuildConfig
import com.jnconnect.app.util.Validation

/**
 * Visibility-controlled Media3 video player tuned for Tecno Pop 10 & Android phones:
 * - Allocates and prepares ExoPlayer ONLY while isActive && lifecycleResumed so at most
 *   one hardware MediaCodec decoder is held at a time across Feed, Reels, and Profile.
 * - Immediately stops, mutes, and releases decoder when scrolled off-screen or backgrounded.
 * - Handles buffering states, codec/network errors, and one-tap Retry gracefully.
 */
@OptIn(UnstableApi::class)
@Composable
fun VisibilityVideoPlayer(
    mediaUrl: String,
    isActive: Boolean,
    soundOn: Boolean,
    onToggleSound: () -> Unit,
    modifier: Modifier = Modifier,
    cropFill: Boolean = false
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val resolvedUrl = remember(mediaUrl) {
        Validation.resolveMediaUrl(mediaUrl, BuildConfig.API_BASE_URL)
    }

    var userPaused by remember(mediaUrl) { mutableStateOf(false) }
    var lifecycleResumed by remember { mutableStateOf(true) }
    var isBuffering by remember(resolvedUrl) { mutableStateOf(false) }
    var playerError by remember(resolvedUrl) { mutableStateOf<String?>(null) }
    var retryNonce by remember(resolvedUrl) { mutableIntStateOf(0) }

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

    val shouldHoldPlayer = isActive && lifecycleResumed && playerError == null

    val exoPlayer = remember(resolvedUrl, shouldHoldPlayer, retryNonce) {
        if (!shouldHoldPlayer) {
            null
        } else {
            ExoPlayer.Builder(context).build().apply {
                repeatMode = Player.REPEAT_MODE_ONE
                setMediaItem(MediaItem.fromUri(Uri.parse(resolvedUrl)))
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
                    isBuffering = playbackState == Player.STATE_BUFFERING
                }

                override fun onPlayerError(error: PlaybackException) {
                    isBuffering = false
                    playerError = if (error.errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS) {
                        "This video is no longer available on the server. Tap to retry."
                    } else {
                        "Video format could not be played on this device. Tap to retry."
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

    LaunchedEffect(exoPlayer, soundOn, userPaused, isActive, lifecycleResumed) {
        val player = exoPlayer ?: return@LaunchedEffect
        val shouldPlay = isActive && lifecycleResumed && !userPaused
        if (shouldPlay) {
            player.volume = if (soundOn) 1f else 0f
            player.playWhenReady = true
            player.play()
        } else {
            player.volume = 0f
            player.playWhenReady = false
            player.pause()
        }
    }

    Box(
        modifier = modifier
            .background(Color.Black)
            .clickable {
                if (playerError != null) {
                    playerError = null
                    retryNonce++
                } else if (isActive) {
                    userPaused = !userPaused
                }
            }
    ) {
        if (exoPlayer != null) {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        useController = false
                        player = exoPlayer
                        resizeMode = if (cropFill) {
                            AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        } else {
                            AspectRatioFrameLayout.RESIZE_MODE_FIT
                        }
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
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
                    color = Color.White.copy(alpha = 0.85f),
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(10.dp))
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Color.White.copy(alpha = 0.18f),
                    modifier = Modifier.clickable {
                        playerError = null
                        retryNonce++
                    }
                ) {
                    Box(modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)) {
                        Text("Tap to Retry", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        } else if (isActive && isBuffering && !userPaused) {
            CircularProgressIndicator(
                color = Color.White,
                strokeWidth = 2.5.dp,
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(34.dp)
            )
        } else if (!isActive || userPaused) {
            Box(
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(56.dp)
                    .background(Color.Black.copy(alpha = 0.55f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (userPaused || !isActive) Icons.Default.PlayArrow else Icons.Default.Pause,
                    contentDescription = "Video playback state",
                    tint = Color.White,
                    modifier = Modifier.size(30.dp)
                )
            }
        }

        if (playerError == null) {
            IconButton(
                onClick = onToggleSound,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(12.dp)
                    .size(40.dp)
                    .background(Color.Black.copy(alpha = 0.55f), CircleShape)
            ) {
                Icon(
                    imageVector = if (soundOn) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                    contentDescription = if (soundOn) "Mute video" else "Unmute video",
                    tint = Color.White,
                    modifier = Modifier.size(20.dp)
                )
            }
        }
    }
}
