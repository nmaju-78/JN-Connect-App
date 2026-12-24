package com.jnconnect.app.ui.components

import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.AudioFile
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.LibraryMusic
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.jnconnect.app.data.MediaCacheHydrator
import com.jnconnect.app.data.ServerConfig
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.ui.theme.CardWhite
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.util.Validation

@Composable
fun JnOfficialLogo(
    size: Dp = 96.dp,
    modifier: Modifier = Modifier
) {
    val outerCorner = size * 0.22f
    val innerInset = size * 0.125f
    val innerCorner = size * 0.165f
    val dotSize = size * 0.095f
    val gradient = Brush.linearGradient(
        colors = listOf(Emerald600, Emerald700, Slate900),
        start = Offset.Zero,
        end = Offset(Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY)
    )

    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(outerCorner))
            .background(gradient),
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerInset)
                .clip(RoundedCornerShape(innerCorner))
                .background(Color.Transparent)
        ) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                shape = RoundedCornerShape(innerCorner),
                color = Color.Transparent,
                border = BorderStroke((size.value * 0.02f).coerceAtLeast(1.5f).dp, Color.White.copy(alpha = 0.20f))
            ) {}
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = size * 0.10f, end = size * 0.10f)
                    .size(dotSize)
                    .clip(CircleShape)
                    .background(Color(0xFF34D399))
            )
        }
        Text(
            text = "JN",
            color = Color.White,
            fontWeight = FontWeight.ExtraBold,
            fontSize = (size.value * 0.37f).sp,
            letterSpacing = (-1.5f).sp
        )
    }
}

@Composable
fun rememberImageModel(rawUrl: String?): Any? {
    val context = LocalContext.current
    val clean = rawUrl?.trim().orEmpty()
    val isMediaApi = remember(clean) { MediaCacheHydrator.isMediaApiUrl(clean) }

    var hydratedUri by remember(clean) {
        mutableStateOf(
            if (isMediaApi) MediaCacheHydrator.getExistingCachedUri(context, clean) else null
        )
    }

    LaunchedEffect(clean, isMediaApi) {
        if (isMediaApi && hydratedUri == null) {
            val cached = MediaCacheHydrator.hydrateToLocalCache(context, clean)
            if (!cached.isNullOrBlank()) {
                hydratedUri = cached
            }
        }
    }

    return remember(clean, hydratedUri) {
        when {
            clean.isBlank() -> null
            clean.startsWith("data:image/") && clean.contains(";base64,") -> {
                val b64 = clean.substringAfter(";base64,")
                runCatching { Base64.decode(b64, Base64.DEFAULT) }.getOrNull()
            }
            !hydratedUri.isNullOrBlank() -> hydratedUri
            else -> Validation.resolveMediaUrl(clean, ServerConfig.getApiBaseUrl())
        }
    }
}

@Composable
fun UserAvatar(
    avatarUrl: String?,
    name: String,
    size: Dp = 40.dp,
    modifier: Modifier = Modifier
) {
    val model = rememberImageModel(avatarUrl)
    val initials = name.trim().split(Regex("\\s+"))
        .filter { it.isNotEmpty() }
        .take(2)
        .joinToString("") { it.first().uppercase() }
        .ifBlank { "JN" }

    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(Emerald50),
        contentAlignment = Alignment.Center
    ) {
        if (model != null) {
            AsyncImage(
                model = ImageRequest.Builder(LocalContext.current)
                    .data(model)
                    .crossfade(true)
                    .build(),
                contentDescription = name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Text(
                text = initials,
                color = Emerald700,
                fontWeight = FontWeight.Bold,
                fontSize = (size.value * 0.36f).sp
            )
        }
    }
}

@Composable
fun JnCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = CardWhite,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        color = backgroundColor,
        border = BorderStroke(1.dp, Slate200)
    ) {
        Column(modifier = Modifier.padding(16.dp), content = content)
    }
}

@Composable
fun JnPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    containerColor: Color = Emerald600
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = Color.White,
            disabledContainerColor = Slate200,
            disabledContentColor = Slate900.copy(alpha = 0.45f)
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
    ) {
        Text(text = text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    }
}

@Composable
fun AnimatedReactionEmoji(
    emoji: String,
    fontSize: TextUnit,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(label = "react_$emoji")
    val animModifier = when (emoji) {
        "❤️" -> {
            // Heartbeat double-thump ("lub-dub")
            val scale by transition.animateFloat(
                initialValue = 1f,
                targetValue = 1f,
                animationSpec = infiniteRepeatable(
                    animation = keyframes {
                        durationMillis = 1050
                        1f at 0 using FastOutSlowInEasing
                        1.26f at 150 using FastOutSlowInEasing
                        1.02f at 290 using FastOutSlowInEasing
                        1.2f at 440 using FastOutSlowInEasing
                        1f at 650 using FastOutSlowInEasing
                        1f at 1050
                    },
                    repeatMode = RepeatMode.Restart
                ),
                label = "love_scale"
            )
            modifier.graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
        }
        "😂" -> {
            // Laughing bounce & giggle tilt
            val rot by transition.animateFloat(
                initialValue = 0f,
                targetValue = 0f,
                animationSpec = infiniteRepeatable(
                    animation = keyframes {
                        durationMillis = 1150
                        0f at 0
                        -14f at 170
                        14f at 340
                        -10f at 510
                        10f at 680
                        -4f at 860
                        0f at 1150
                    },
                    repeatMode = RepeatMode.Restart
                ),
                label = "haha_rot"
            )
            val ty by transition.animateFloat(
                initialValue = 0f,
                targetValue = 0f,
                animationSpec = infiniteRepeatable(
                    animation = keyframes {
                        durationMillis = 1150
                        0f at 0
                        -5f at 170
                        1f at 340
                        -4f at 510
                        1f at 680
                        0f at 1150
                    },
                    repeatMode = RepeatMode.Restart
                ),
                label = "haha_ty"
            )
            val sc by transition.animateFloat(
                initialValue = 1f,
                targetValue = 1.1f,
                animationSpec = infiniteRepeatable(
                    animation = tween(575, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "haha_sc"
            )
            modifier.graphicsLayer {
                rotationZ = rot
                translationY = ty
                scaleX = sc
                scaleY = sc
            }
        }
        "😡" -> {
            // Angry frown tense vibration + dip down
            val tx by transition.animateFloat(
                initialValue = 0f,
                targetValue = 0f,
                animationSpec = infiniteRepeatable(
                    animation = keyframes {
                        durationMillis = 1050
                        0f at 0 using LinearEasing
                        -3.5f at 120 using LinearEasing
                        3.5f at 240 using LinearEasing
                        -3.5f at 360 using LinearEasing
                        3.5f at 480 using LinearEasing
                        0f at 620 using LinearEasing
                        0f at 1050
                    },
                    repeatMode = RepeatMode.Restart
                ),
                label = "angry_tx"
            )
            val rot by transition.animateFloat(
                initialValue = 0f,
                targetValue = 0f,
                animationSpec = infiniteRepeatable(
                    animation = keyframes {
                        durationMillis = 1050
                        0f at 0
                        -7f at 120
                        7f at 240
                        -6f at 360
                        6f at 480
                        0f at 650
                        0f at 1050
                    },
                    repeatMode = RepeatMode.Restart
                ),
                label = "angry_rot"
            )
            val ty by transition.animateFloat(
                initialValue = 0f,
                targetValue = 3f,
                animationSpec = infiniteRepeatable(
                    animation = tween(525, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "angry_ty"
            )
            modifier.graphicsLayer {
                translationX = tx
                translationY = ty
                rotationZ = rot
            }
        }
        "👍" -> {
            val rot by transition.animateFloat(
                initialValue = -10f,
                targetValue = 8f,
                animationSpec = infiniteRepeatable(
                    animation = tween(680, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "like_rot"
            )
            modifier.graphicsLayer { rotationZ = rot }
        }
        "😮" -> {
            val sc by transition.animateFloat(
                initialValue = 0.96f,
                targetValue = 1.18f,
                animationSpec = infiniteRepeatable(
                    animation = tween(700, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "wow_sc"
            )
            modifier.graphicsLayer {
                scaleX = sc
                scaleY = sc
            }
        }
        "😢" -> {
            val rot by transition.animateFloat(
                initialValue = -6f,
                targetValue = 6f,
                animationSpec = infiniteRepeatable(
                    animation = tween(950, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "sad_rot"
            )
            val ty by transition.animateFloat(
                initialValue = 0f,
                targetValue = 3f,
                animationSpec = infiniteRepeatable(
                    animation = tween(950, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "sad_ty"
            )
            modifier.graphicsLayer {
                rotationZ = rot
                translationY = ty
            }
        }
        "🔥" -> {
            val scY by transition.animateFloat(
                initialValue = 0.98f,
                targetValue = 1.16f,
                animationSpec = infiniteRepeatable(
                    animation = tween(480, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "fire_sy"
            )
            val rot by transition.animateFloat(
                initialValue = -5f,
                targetValue = 5f,
                animationSpec = infiniteRepeatable(
                    animation = tween(480, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "fire_rot"
            )
            modifier.graphicsLayer {
                scaleY = scY
                rotationZ = rot
            }
        }
        else -> modifier
    }

    Text(
        text = emoji,
        fontSize = fontSize,
        modifier = animModifier
    )
}

@Composable
fun ReactionPickerBar(
    currentReaction: String?,
    onSelectEmoji: (String) -> Unit,
    darkTheme: Boolean = false
) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = if (darkTheme) Color.Black.copy(alpha = 0.86f) else Color.White,
        border = BorderStroke(1.dp, if (darkTheme) Color.White.copy(alpha = 0.2f) else Slate200),
        shadowElevation = 4.dp
    ) {
        Row(
            modifier = Modifier
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 8.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Validation.POST_REACTIONS.forEach { emoji ->
                val selected = currentReaction == emoji
                Surface(
                    shape = CircleShape,
                    color = if (selected) Emerald50 else Color.Transparent,
                    modifier = Modifier
                        .size(34.dp)
                        .clickable { onSelectEmoji(emoji) }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        AnimatedReactionEmoji(emoji = emoji, fontSize = 18.sp)
                    }
                }
            }
        }
    }
}

@Composable
fun ReactionBadgesRow(
    reactionCounts: Map<String, Long>,
    totalLikes: Long,
    darkTheme: Boolean = false,
    onClick: (() -> Unit)? = null
) {
    val activePairs = remember(reactionCounts) {
        reactionCounts.entries
            .filter { it.value > 0L && it.key in Validation.POST_REACTIONS }
            .sortedByDescending { it.value }
            .take(4)
    }
    if (totalLikes <= 0L && activePairs.isEmpty()) return

    Row(
        modifier = Modifier
            .let { mod -> if (onClick != null) mod.clickable(onClick = onClick) else mod }
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        if (activePairs.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy((-4).dp)) {
                activePairs.forEach { (emoji, _) ->
                    Surface(
                        shape = CircleShape,
                        color = if (darkTheme) Color.Black.copy(alpha = 0.65f) else Slate100,
                        border = BorderStroke(1.dp, if (darkTheme) Color.White.copy(alpha = 0.2f) else Color.White)
                    ) {
                        AnimatedReactionEmoji(
                            emoji = emoji,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)
                        )
                    }
                }
            }
        }
        val countDisplay = maxOf(totalLikes, activePairs.sumOf { it.value })
        if (countDisplay > 0L) {
            Text(
                text = "$countDisplay reaction${if (countDisplay == 1L) "" else "s"}",
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                color = if (darkTheme) Color.White.copy(alpha = 0.85f) else Slate500
            )
        }
    }
}

data class MusicSelectionState(
    val source: String = "",
    val title: String = "",
    val artist: String = "",
    val url: String = "",
    val fileUri: Uri? = null,
    val fileName: String = ""
) {
    val hasMusic: Boolean
        get() = fileUri != null || url.isNotBlank()
}

@Composable
fun MusicPickerPanel(
    selection: MusicSelectionState,
    musicCatalog: List<MusicCatalogTrack>,
    enabled: Boolean = true,
    onSelectionChange: (MusicSelectionState) -> Unit
) {
    val context = LocalContext.current
    var expanded by remember { mutableStateOf(selection.hasMusic) }
    var activeTab by remember { mutableStateOf("library") }
    var previewTrackId by remember { mutableStateOf<String?>(null) }
    var onlineUrlError by remember { mutableStateOf<String?>(null) }

    val previewUrl = remember(previewTrackId, musicCatalog) {
        val track = musicCatalog.firstOrNull { it.id == previewTrackId }
        track?.let { Validation.resolveMediaUrl(it.streamUrl, ServerConfig.getApiBaseUrl()) }
    }

    val previewPlayer = remember(previewUrl) {
        if (previewUrl.isNullOrBlank()) {
            null
        } else {
            ExoPlayer.Builder(context).build().apply {
                setMediaItem(MediaItem.fromUri(Uri.parse(previewUrl)))
                prepare()
                playWhenReady = true
            }
        }
    }

    DisposableEffect(previewPlayer) {
        if (previewPlayer == null) {
            onDispose { }
        } else {
            val listener = object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (playbackState == Player.STATE_ENDED) {
                        previewTrackId = null
                    }
                }
            }
            previewPlayer.addListener(listener)
            onDispose {
                previewPlayer.removeListener(listener)
                previewPlayer.stop()
                previewPlayer.release()
            }
        }
    }

    val audioPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            var resolvedName = ""
            runCatching {
                context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) resolvedName = cursor.getString(idx).orEmpty()
                    }
                }
            }
            val cleanTitle = resolvedName.substringBeforeLast('.').ifBlank { "My Audio Track" }.take(100)
            onSelectionChange(
                MusicSelectionState(
                    source = "file",
                    title = cleanTitle,
                    artist = "Device Audio",
                    url = "",
                    fileUri = uri,
                    fileName = resolvedName.ifBlank { cleanTitle }
                )
            )
            onlineUrlError = null
        }
    }

    Surface(
        shape = RoundedCornerShape(14.dp),
        color = Slate100,
        border = BorderStroke(1.dp, Slate200),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(enabled = enabled) { expanded = !expanded },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Default.MusicNote, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Column {
                        Text(
                            text = if (selection.hasMusic) "Music: ${selection.title.ifBlank { "Attached Track" }}" else "Add Music (Optional)",
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                            color = Slate900,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (selection.hasMusic) {
                            Text(
                                text = "${selection.artist.ifBlank { "Track" }} · ${selection.source}",
                                fontSize = 11.sp,
                                color = Emerald700,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
                if (selection.hasMusic && enabled) {
                    TextButton(
                        onClick = {
                            previewTrackId = null
                            onSelectionChange(MusicSelectionState())
                        },
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Text("Remove", color = Rose600, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                } else {
                    Text(
                        text = if (expanded) "Hide" else "Choose",
                        color = Emerald700,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            if (expanded) {
                Spacer(modifier = Modifier.height(10.dp))
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = activeTab == "library",
                        onClick = { if (enabled) activeTab = "library" },
                        leadingIcon = { Icon(Icons.Default.LibraryMusic, contentDescription = null, modifier = Modifier.size(15.dp)) },
                        label = { Text("Built-in Library", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = activeTab == "file",
                        onClick = { if (enabled) activeTab = "file" },
                        leadingIcon = { Icon(Icons.Default.AudioFile, contentDescription = null, modifier = Modifier.size(15.dp)) },
                        label = { Text("Device Audio", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = activeTab == "online",
                        onClick = { if (enabled) activeTab = "online" },
                        leadingIcon = { Icon(Icons.Default.Link, contentDescription = null, modifier = Modifier.size(15.dp)) },
                        label = { Text("Online Link", fontSize = 11.sp) }
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                when (activeTab) {
                    "library" -> {
                        if (musicCatalog.isEmpty()) {
                            Text(
                                text = "Built-in music tracks load when the server is reachable. You can still upload device audio or paste an HTTPS link.",
                                fontSize = 11.sp,
                                color = Slate500
                            )
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                musicCatalog.forEach { track ->
                                    val isSelected = selection.source == "library" && selection.url == track.streamUrl
                                    val isPreviewing = previewTrackId == track.id
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = if (isSelected) Emerald50 else Color.White,
                                        border = BorderStroke(1.dp, if (isSelected) Emerald600 else Slate200),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable(enabled = enabled) {
                                                onSelectionChange(
                                                    MusicSelectionState(
                                                        source = "library",
                                                        title = track.title,
                                                        artist = track.artist,
                                                        url = track.streamUrl
                                                    )
                                                )
                                            }
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(track.title, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, color = Slate900, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(
                                                    text = "${track.artist}${if (track.genre.isNotBlank()) " · ${track.genre}" else ""} · ${track.durationSec}s",
                                                    fontSize = 11.sp,
                                                    color = Slate500,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                            IconButton(
                                                enabled = enabled,
                                                onClick = {
                                                    previewTrackId = if (isPreviewing) null else track.id
                                                },
                                                modifier = Modifier
                                                    .size(34.dp)
                                                    .background(if (isPreviewing) Emerald600 else Slate100, CircleShape)
                                            ) {
                                                Icon(
                                                    imageVector = if (isPreviewing) Icons.Default.Pause else Icons.Default.PlayArrow,
                                                    contentDescription = "Preview track",
                                                    tint = if (isPreviewing) Color.White else Slate700,
                                                    modifier = Modifier.size(18.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    "file" -> {
                        OutlinedButton(
                            onClick = { audioPicker.launch("audio/*") },
                            enabled = enabled,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Default.AudioFile, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = if (selection.source == "file" && selection.fileName.isNotBlank()) {
                                    "Selected: ${selection.fileName}"
                                } else {
                                    "Pick MP3 / M4A / WAV from Device (Max 25 MB)"
                                },
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        if (selection.source == "file" && selection.fileUri != null) {
                            Spacer(modifier = Modifier.height(6.dp))
                            OutlinedTextField(
                                value = selection.title,
                                onValueChange = { onSelectionChange(selection.copy(title = it.take(100))) },
                                label = { Text("Track Title (optional)") },
                                singleLine = true,
                                enabled = enabled,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp)
                            )
                        }
                    }

                    "online" -> {
                        val urlDraft = if (selection.source == "online") selection.url else ""
                        val titleDraft = if (selection.source == "online") selection.title else ""
                        val artistDraft = if (selection.source == "online") selection.artist else ""

                        OutlinedTextField(
                            value = urlDraft,
                            onValueChange = { nextUrl ->
                                val trimmed = nextUrl.take(500)
                                onlineUrlError = if (trimmed.isNotBlank()) Validation.validateAudioUrl(trimmed) else null
                                onSelectionChange(
                                    MusicSelectionState(
                                        source = "online",
                                        title = titleDraft,
                                        artist = artistDraft,
                                        url = trimmed
                                    )
                                )
                            },
                            label = { Text("Online Audio URL (https://...)") },
                            placeholder = { Text("https://example.com/song.mp3") },
                            singleLine = true,
                            enabled = enabled,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp)
                        )
                        if (!onlineUrlError.isNullOrBlank()) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(onlineUrlError!!, color = Rose600, fontSize = 11.sp)
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = titleDraft,
                                onValueChange = { nextTitle ->
                                    onSelectionChange(
                                        MusicSelectionState(
                                            source = "online",
                                            title = nextTitle.take(100),
                                            artist = artistDraft,
                                            url = urlDraft
                                        )
                                    )
                                },
                                label = { Text("Title") },
                                singleLine = true,
                                enabled = enabled,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp)
                            )
                            OutlinedTextField(
                                value = artistDraft,
                                onValueChange = { nextArtist ->
                                    onSelectionChange(
                                        MusicSelectionState(
                                            source = "online",
                                            title = titleDraft,
                                            artist = nextArtist.take(80),
                                            url = urlDraft
                                        )
                                    )
                                },
                                label = { Text("Artist") },
                                singleLine = true,
                                enabled = enabled,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
fun MusicAudioPlayerBanner(
    musicTitle: String,
    musicArtist: String,
    musicUrl: String,
    darkTheme: Boolean = false,
    autoPlayWhenActive: Boolean = false,
    isActive: Boolean = true,
    soundOn: Boolean = true,
    onToggleSound: (() -> Unit)? = null
) {
    val cleanUrl = musicUrl.trim()
    if (cleanUrl.isBlank()) return

    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var lifecycleResumed by remember { mutableStateOf(true) }
    var userPlaying by remember(cleanUrl) { mutableStateOf(autoPlayWhenActive) }

    val baseResolved = remember(cleanUrl) {
        Validation.resolveMediaUrl(cleanUrl, ServerConfig.getApiBaseUrl())
    }
    val isMediaApi = remember(cleanUrl) { MediaCacheHydrator.isMediaApiUrl(cleanUrl) }
    var activeUri by remember(cleanUrl) {
        mutableStateOf(
            if (isMediaApi) MediaCacheHydrator.getExistingCachedUri(context, cleanUrl) ?: baseResolved else baseResolved
        )
    }

    LaunchedEffect(cleanUrl, isMediaApi) {
        if (isMediaApi) {
            val cached = MediaCacheHydrator.hydrateToLocalCache(context, cleanUrl)
            if (!cached.isNullOrBlank()) {
                activeUri = cached
            }
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> lifecycleResumed = true
                Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_STOP -> lifecycleResumed = false
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val shouldHold = isActive && lifecycleResumed && (autoPlayWhenActive || userPlaying)
    val exoPlayer = remember(activeUri, shouldHold) {
        if (!shouldHold) {
            null
        } else {
            ExoPlayer.Builder(context).build().apply {
                repeatMode = Player.REPEAT_MODE_ONE
                setMediaItem(MediaItem.fromUri(Uri.parse(activeUri)))
                prepare()
            }
        }
    }

    DisposableEffect(exoPlayer) {
        if (exoPlayer == null) {
            onDispose { }
        } else {
            val listener = object : Player.Listener {
                override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                    if (!autoPlayWhenActive) {
                        userPlaying = false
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

    LaunchedEffect(exoPlayer, shouldHold, soundOn, autoPlayWhenActive, userPlaying) {
        val player = exoPlayer ?: return@LaunchedEffect
        val playNow = shouldHold && (if (autoPlayWhenActive) true else userPlaying)
        if (playNow) {
            player.volume = if (soundOn) 1f else 0f
            player.playWhenReady = true
            player.play()
        } else {
            player.volume = 0f
            player.playWhenReady = false
            player.pause()
        }
    }

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (darkTheme) Color.Black.copy(alpha = 0.56f) else Emerald50,
        border = BorderStroke(1.dp, if (darkTheme) Color.White.copy(alpha = 0.2f) else Emerald600.copy(alpha = 0.25f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .weight(1f)
                    .let {
                        if (!autoPlayWhenActive) it.clickable { userPlaying = !userPlaying } else it
                    }
            ) {
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .background(if (darkTheme) Emerald600 else Emerald700, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (!autoPlayWhenActive && userPlaying) Icons.Default.Pause else if (!autoPlayWhenActive) Icons.Default.PlayArrow else Icons.Default.MusicNote,
                        contentDescription = "Music",
                        tint = Color.White,
                        modifier = Modifier.size(16.dp)
                    )
                }
                Spacer(modifier = Modifier.width(8.dp))
                Column {
                    Text(
                        text = musicTitle.ifBlank { "Attached Music" },
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (darkTheme) Color.White else Slate900,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (musicArtist.isNotBlank()) {
                        Text(
                            text = musicArtist,
                            fontSize = 10.sp,
                            color = if (darkTheme) Color.White.copy(alpha = 0.75f) else Emerald700,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            if (onToggleSound != null) {
                IconButton(
                    onClick = onToggleSound,
                    modifier = Modifier.size(30.dp)
                ) {
                    Icon(
                        imageVector = if (soundOn) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                        contentDescription = if (soundOn) "Mute audio" else "Unmute audio",
                        tint = if (darkTheme) Color.White else Emerald700,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
    }
}

