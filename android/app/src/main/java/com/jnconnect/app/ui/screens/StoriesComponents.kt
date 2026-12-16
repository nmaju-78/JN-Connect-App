package com.jnconnect.app.ui.screens

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.TextFields
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.Story
import com.jnconnect.app.model.StoryView
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.MusicAudioPlayerBanner
import com.jnconnect.app.ui.components.MusicPickerPanel
import com.jnconnect.app.ui.components.MusicSelectionState
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.components.rememberImageModel
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose50
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.video.VisibilityVideoPlayer
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

data class StoryAuthorGroup(
    val authorUid: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String,
    val stories: List<Story>,
    val hasUnviewed: Boolean
)

private fun storyGradientBrush(id: String): Brush = when (id) {
    "slate" -> Brush.linearGradient(listOf(Color(0xFF0F172A), Color(0xFF334155), Color(0xFF1E293B)))
    "sunset" -> Brush.linearGradient(listOf(Color(0xFFF59E0B), Color(0xFFEA580C), Color(0xFFE11D48)))
    "indigo" -> Brush.linearGradient(listOf(Color(0xFF4F46E5), Color(0xFF7C3AED), Color(0xFF1D4ED8)))
    "rose" -> Brush.linearGradient(listOf(Color(0xFFF43F5E), Color(0xFFEC4899), Color(0xFFC026D3)))
    else -> Brush.linearGradient(listOf(Color(0xFF059669), Color(0xFF0D9488), Color(0xFF047857)))
}

fun buildStoryGroups(
    stories: List<Story>,
    blockedUids: Set<String>,
    viewedStoryIds: Set<String>,
    currentUid: String
): List<StoryAuthorGroup> {
    val nowMs = System.currentTimeMillis()
    val grouped = linkedMapOf<String, MutableList<Story>>()
    stories
        .filter { it.authorUid !in blockedUids && (it.expiresAt?.toDate()?.time ?: 0L) > nowMs }
        .sortedBy { it.createdAt?.toDate()?.time ?: nowMs }
        .forEach { st ->
            grouped.getOrPut(st.authorUid) { mutableListOf() }.add(st)
        }

    return grouped.entries.map { (uid, list) ->
        val latest = list.last()
        StoryAuthorGroup(
            authorUid = uid,
            authorName = latest.authorName,
            authorHandle = latest.authorHandle,
            authorAvatar = latest.authorAvatar,
            stories = list,
            hasUnviewed = list.any { it.id !in viewedStoryIds }
        )
    }.sortedBy { group ->
        when {
            group.authorUid == currentUid -> 0
            group.hasUnviewed -> 1
            else -> 2
        }
    }
}

@Composable
fun StoriesStrip(
    currentUser: PublicProfile,
    storyGroups: List<StoryAuthorGroup>,
    onOpenCreateStory: () -> Unit,
    onOpenGroup: (Int) -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = Color.White,
        shadowElevation = 1.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(vertical = 12.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Stories", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate900)
                Text(
                    text = if (storyGroups.isEmpty()) "Share a 24h moment" else "${storyGroups.size} active",
                    fontSize = 11.sp,
                    color = Slate500
                )
            }
            Spacer(modifier = Modifier.height(10.dp))

            LazyRow(
                contentPadding = PaddingValues(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item(key = "create_story_card") {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(1.dp, Slate200),
                        color = Color.White,
                        modifier = Modifier
                            .width(106.dp)
                            .height(168.dp)
                            .clickable(onClick = onOpenCreateStory)
                    ) {
                        Box(modifier = Modifier.fillMaxSize()) {
                            Column(modifier = Modifier.fillMaxSize()) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .weight(1f)
                                        .background(Slate100),
                                    contentAlignment = Alignment.Center
                                ) {
                                    if (currentUser.avatarUrl.isNotBlank()) {
                                        AsyncImage(
                                            model = rememberImageModel(currentUser.avatarUrl),
                                            contentDescription = "Your profile",
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize()
                                        )
                                    } else {
                                        UserAvatar(
                                            avatarUrl = "",
                                            name = currentUser.displayName,
                                            size = 48.dp
                                        )
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(Color.White)
                                        .padding(top = 18.dp, bottom = 10.dp, start = 6.dp, end = 6.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = "Create Story",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Slate900,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .offset(y = (-34).dp)
                                    .size(32.dp)
                                    .background(Emerald600, CircleShape)
                                    .border(2.5.dp, Color.White, CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Add,
                                    contentDescription = "Create Story",
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }

                items(storyGroups.indices.toList(), key = { idx -> storyGroups[idx].authorUid }) { idx ->
                    val group = storyGroups[idx]
                    val latest = group.stories.last()
                    val isMine = group.authorUid == currentUser.uid

                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(
                            width = if (group.hasUnviewed || isMine) 2.dp else 1.dp,
                            color = if (group.hasUnviewed || isMine) Emerald600 else Slate200
                        ),
                        modifier = Modifier
                            .width(106.dp)
                            .height(168.dp)
                            .clickable { onOpenGroup(idx) }
                    ) {
                        Box(modifier = Modifier.fillMaxSize()) {
                            when {
                                latest.mediaType == "photo" && latest.mediaUrl.isNotBlank() -> {
                                    AsyncImage(
                                        model = rememberImageModel(latest.mediaUrl),
                                        contentDescription = group.authorName,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                }
                                latest.mediaType == "video" -> {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .background(
                                                Brush.verticalGradient(
                                                    listOf(Color(0xFF0F172A), Color(0xFF064E3B))
                                                )
                                            ),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(38.dp)
                                                .background(Color.White.copy(alpha = 0.22f), CircleShape),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = Icons.Default.PlayArrow,
                                                contentDescription = "Video Story",
                                                tint = Color.White,
                                                modifier = Modifier.size(22.dp)
                                            )
                                        }
                                    }
                                }
                                else -> {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .background(storyGradientBrush(latest.bgGradient))
                                            .padding(horizontal = 8.dp, vertical = 34.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = latest.text,
                                            color = Color.White,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            textAlign = TextAlign.Center,
                                            maxLines = 4,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }

                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(
                                        Brush.verticalGradient(
                                            colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.72f)),
                                            startY = 180f
                                        )
                                    )
                            )

                            // Author ring avatar at top-left
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(8.dp)
                                    .size(34.dp)
                                    .border(
                                        width = 2.dp,
                                        color = if (group.hasUnviewed || isMine) Emerald600 else Color.White.copy(alpha = 0.8f),
                                        shape = CircleShape
                                    )
                                    .padding(2.dp)
                            ) {
                                UserAvatar(
                                    avatarUrl = group.authorAvatar,
                                    name = group.authorName,
                                    size = 30.dp
                                )
                            }

                            if (group.stories.size > 1) {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = Color.Black.copy(alpha = 0.55f),
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(8.dp)
                                ) {
                                    Text(
                                        text = "${group.stories.size}",
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    )
                                }
                            }

                            Text(
                                text = if (isMine) "Your Story" else group.authorName,
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier
                                    .align(Alignment.BottomStart)
                                    .padding(horizontal = 8.dp, vertical = 8.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateStoryBottomSheet(
    currentUser: PublicProfile,
    repository: JnRepository,
    musicCatalog: List<MusicCatalogTrack> = emptyList(),
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var storyType by remember { mutableStateOf("text") }
    var textInput by remember { mutableStateOf("") }
    var bgGradient by remember { mutableStateOf("emerald") }
    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    var selectedFileName by remember { mutableStateOf("") }
    var musicSelection by remember { mutableStateOf(MusicSelectionState()) }
    var publishing by remember { mutableStateOf(false) }
    var progress by remember { mutableFloatStateOf(0f) }
    var uploadJob by remember { mutableStateOf<Job?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val mediaPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            selectedUri = uri
            var resolvedName = ""
            runCatching {
                context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) resolvedName = cursor.getString(idx).orEmpty()
                    }
                }
            }
            val mime = context.contentResolver.getType(uri).orEmpty().lowercase()
            val candidate = resolvedName.ifBlank { uri.lastPathSegment.orEmpty() }
            val ext = candidate.substringAfterLast('.', "").lowercase()
            val genericMime = mime.isBlank() || mime == "application/octet-stream"
            val isVideoPick = mime.startsWith("video/") ||
                (genericMime && ext in setOf("mp4", "mov", "webm", "m4v", "3gp", "3g2", "mkv"))
            storyType = if (isVideoPick) "video" else "photo"
            selectedFileName = resolvedName
            errorMsg = null
        }
    }

    ModalBottomSheet(onDismissRequest = { if (!publishing) onDismiss() }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("Create 24-Hour Story", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = Slate900)
                    Text("Visible to JN CONNECT for 24 hours", fontSize = 11.sp, color = Slate500)
                }
                IconButton(enabled = !publishing, onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Slate700)
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = storyType == "text",
                    onClick = { if (!publishing) { storyType = "text"; selectedUri = null } },
                    leadingIcon = { Icon(Icons.Default.TextFields, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Text Card") }
                )
                FilterChip(
                    selected = storyType == "photo" || storyType == "video",
                    onClick = {
                        if (!publishing) {
                            mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                        }
                    },
                    leadingIcon = { Icon(Icons.Default.Image, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Photo / Video") }
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            if (storyType == "text") {
                // Live gradient preview card
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(190.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(storyGradientBrush(bgGradient))
                        .padding(18.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = textInput.ifBlank { "Tap below to type your Story update..." },
                        color = Color.White.copy(alpha = if (textInput.isBlank()) 0.6f else 1f),
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Theme:", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                    Validation.STORY_GRADIENTS.forEach { grad ->
                        Box(
                            modifier = Modifier
                                .size(30.dp)
                                .clip(CircleShape)
                                .background(storyGradientBrush(grad))
                                .border(
                                    width = if (bgGradient == grad) 2.5.dp else 1.dp,
                                    color = if (bgGradient == grad) Slate900 else Slate200,
                                    shape = CircleShape
                                )
                                .clickable(enabled = !publishing) { bgGradient = grad }
                        )
                    }
                }
            } else {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Slate100,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = !publishing) {
                            mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                        }
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        if (selectedUri != null && storyType == "photo") {
                            AsyncImage(
                                model = selectedUri,
                                contentDescription = "Selected Story photo",
                                contentScale = ContentScale.Fit,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 220.dp)
                                    .clip(RoundedCornerShape(12.dp))
                            )
                        } else if (selectedUri != null && storyType == "video") {
                            Icon(Icons.Default.Movie, contentDescription = null, tint = Emerald700, modifier = Modifier.size(34.dp))
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = selectedFileName.ifBlank { "Video selected for Story" },
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 13.sp,
                                color = Slate900
                            )
                        } else {
                            Icon(Icons.Default.Image, contentDescription = null, tint = Emerald700, modifier = Modifier.size(30.dp))
                            Spacer(modifier = Modifier.height(6.dp))
                            Text("Choose Photo or Video for Story", fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = textInput,
                onValueChange = { textInput = it.take(Validation.STORY_TEXT_MAX) },
                enabled = !publishing,
                label = { Text(if (storyType == "text") "Story Message" else "Caption (optional)") },
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )

            Spacer(modifier = Modifier.height(10.dp))
            MusicPickerPanel(
                selection = musicSelection,
                musicCatalog = musicCatalog,
                enabled = !publishing,
                onSelectionChange = { musicSelection = it }
            )

            if (!errorMsg.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Surface(shape = RoundedCornerShape(12.dp), color = Rose50, modifier = Modifier.fillMaxWidth()) {
                    Text(errorMsg!!, color = Rose600, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                }
            }

            if (publishing && progress > 0f && progress < 1f) {
                Spacer(modifier = Modifier.height(10.dp))
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier.fillMaxWidth(),
                    color = Emerald600
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Uploading Story ${(progress * 100).toInt()}%", fontSize = 11.sp, color = Slate500)
                    TextButton(onClick = { uploadJob?.cancel() }) {
                        Text("Cancel", color = Rose600, fontSize = 11.sp)
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
            JnPrimaryButton(
                text = if (publishing) "Sharing Story..." else "Share to Story",
                enabled = !publishing && ((storyType == "text" && textInput.isNotBlank()) || (storyType != "text" && selectedUri != null)),
                onClick = {
                    if (musicSelection.source == "online" && musicSelection.url.isNotBlank()) {
                        val urlErr = Validation.validateAudioUrl(musicSelection.url)
                        if (urlErr != null) {
                            errorMsg = urlErr
                            return@JnPrimaryButton
                        }
                    }
                    val job = scope.launch {
                        publishing = true
                        errorMsg = null
                        progress = 0f
                        try {
                            repository.createStory(
                                context = context,
                                me = currentUser,
                                mediaType = storyType,
                                mediaUri = selectedUri,
                                textRaw = textInput,
                                bgGradientRaw = bgGradient,
                                onProgress = { progress = it },
                                musicUri = musicSelection.fileUri,
                                musicTitle = musicSelection.title,
                                musicArtist = musicSelection.artist,
                                musicUrl = musicSelection.url,
                                musicSource = musicSelection.source
                            )
                            onDismiss()
                        } catch (_: CancellationException) {
                            errorMsg = "Upload cancelled."
                        } catch (err: Exception) {
                            errorMsg = err.message ?: "Unable to share Story."
                        } finally {
                            publishing = false
                        }
                    }
                    uploadJob = job
                }
            )
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StoryViewerDialog(
    groups: List<StoryAuthorGroup>,
    initialGroupIndex: Int,
    currentUser: PublicProfile,
    profiles: List<PublicProfile>,
    repository: JnRepository,
    soundOn: Boolean,
    onToggleSound: () -> Unit,
    onMarkViewed: (storyId: String, reaction: String?) -> Unit,
    onDeleteStory: suspend (Story) -> Unit,
    onSendStoryReply: suspend (target: PublicProfile, story: Story, message: String) -> Unit,
    onClose: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var groupIndex by remember(initialGroupIndex) {
        mutableIntStateOf(initialGroupIndex.coerceIn(0, (groups.size - 1).coerceAtLeast(0)))
    }
    var storyIndex by remember(initialGroupIndex) { mutableIntStateOf(0) }
    var paused by remember { mutableStateOf(false) }
    var elapsedProgress by remember { mutableFloatStateOf(0f) }
    var confirmDeleteId by remember { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf(false) }
    var viewersSheetOpen by remember { mutableStateOf(false) }
    var viewers by remember { mutableStateOf<List<StoryView>>(emptyList()) }
    var viewersLoading by remember { mutableStateOf(false) }
    var replyText by remember { mutableStateOf("") }
    var sentToast by remember { mutableStateOf<String?>(null) }

    val activeGroup = groups.getOrNull(groupIndex)
    val activeStory = activeGroup?.stories?.getOrNull(storyIndex)

    LaunchedEffect(groups) {
        if (groups.isEmpty()) {
            onClose()
        } else if (groupIndex >= groups.size) {
            groupIndex = groups.size - 1
            storyIndex = 0
        } else if (storyIndex >= groups[groupIndex].stories.size) {
            storyIndex = (groups[groupIndex].stories.size - 1).coerceAtLeast(0)
        }
    }

    if (activeGroup == null || activeStory == null) return

    val isOwner = activeStory.authorUid == currentUser.uid
    val authorProfile = remember(profiles, activeGroup) {
        profiles.firstOrNull { it.uid == activeGroup.authorUid } ?: PublicProfile(
            uid = activeGroup.authorUid,
            handle = activeGroup.authorHandle,
            displayName = activeGroup.authorName,
            avatarUrl = activeGroup.authorAvatar
        )
    }

    fun goNext() {
        confirmDeleteId = null
        sentToast = null
        if (storyIndex + 1 < activeGroup.stories.size) {
            storyIndex++
        } else if (groupIndex + 1 < groups.size) {
            groupIndex++
            storyIndex = 0
        } else {
            onClose()
        }
    }

    fun goPrev() {
        confirmDeleteId = null
        sentToast = null
        if (storyIndex > 0) {
            storyIndex--
        } else if (groupIndex > 0) {
            val prevGroup = groups[groupIndex - 1]
            groupIndex--
            storyIndex = (prevGroup.stories.size - 1).coerceAtLeast(0)
        } else {
            elapsedProgress = 0f
        }
    }

    // Record view (for other members' stories) & reset transient controls when story changes
    LaunchedEffect(activeStory.id) {
        elapsedProgress = 0f
        confirmDeleteId = null
        replyText = ""
        sentToast = null
        if (activeStory.authorUid != currentUser.uid) {
            onMarkViewed(activeStory.id, null)
        }
    }

    val holdTimer = paused || viewersSheetOpen || confirmDeleteId != null || replyText.isNotEmpty()
    LaunchedEffect(activeStory.id, holdTimer) {
        if (holdTimer) return@LaunchedEffect
        val durationMs = if (activeStory.mediaType == "video") 15_000L else 6_000L
        val stepMs = 100L
        while (elapsedProgress < 1f) {
            delay(stepMs)
            if (!holdTimer) {
                elapsedProgress = (elapsedProgress + stepMs.toFloat() / durationMs.toFloat()).coerceAtMost(1f)
            }
        }
        goNext()
    }

    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .imePadding()
        ) {
            // Story Body Content
            when {
                activeStory.mediaType == "photo" && activeStory.mediaUrl.isNotBlank() -> {
                    AsyncImage(
                        model = rememberImageModel(activeStory.mediaUrl),
                        contentDescription = activeStory.text,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                activeStory.mediaType == "video" && activeStory.mediaUrl.isNotBlank() -> {
                    VisibilityVideoPlayer(
                        mediaUrl = activeStory.mediaUrl,
                        isActive = !holdTimer,
                        soundOn = soundOn,
                        onToggleSound = onToggleSound,
                        cropFill = false,
                        showBottomTimeline = false,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                else -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(storyGradientBrush(activeStory.bgGradient))
                            .padding(horizontal = 28.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = activeStory.text,
                            color = Color.White,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.ExtraBold,
                            lineHeight = 32.sp,
                            textAlign = TextAlign.Center
                        )
                    }
                }
            }

            // Left / Right tap navigation zones (middle region)
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(top = 84.dp, bottom = 110.dp)
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clickable { goPrev() }
                )
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clickable { goNext() }
                )
            }

            // Top Segmented Progress + Author Header
            Column(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Black.copy(alpha = 0.72f), Color.Transparent)
                        )
                    )
                    .padding(horizontal = 12.dp, vertical = 14.dp)
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    activeGroup.stories.forEachIndexed { idx, _ ->
                        val ratio = when {
                            idx < storyIndex -> 1f
                            idx == storyIndex -> elapsedProgress
                            else -> 0f
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(3.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(Color.White.copy(alpha = 0.35f))
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxHeight()
                                    .fillMaxWidth(ratio)
                                    .background(Color.White)
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        UserAvatar(
                            avatarUrl = activeGroup.authorAvatar,
                            name = activeGroup.authorName,
                            size = 36.dp
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = if (isOwner) "Your Story" else activeGroup.authorName,
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "@${activeGroup.authorHandle} · ${Validation.formatRelativeTime(activeStory.createdAt)}",
                                color = Color.White.copy(alpha = 0.75f),
                                fontSize = 11.sp
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { paused = !paused }) {
                            Icon(
                                imageVector = if (paused) Icons.Default.PlayArrow else Icons.Default.Pause,
                                contentDescription = if (paused) "Resume" else "Pause",
                                tint = Color.White
                            )
                        }
                        if (isOwner) {
                            if (confirmDeleteId == activeStory.id) {
                                TextButton(
                                    enabled = !deleting,
                                    onClick = {
                                        scope.launch {
                                            deleting = true
                                            runCatching { onDeleteStory(activeStory) }
                                            deleting = false
                                            confirmDeleteId = null
                                        }
                                    }
                                ) {
                                    Text(if (deleting) "..." else "Confirm", color = Rose600, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                }
                            } else {
                                IconButton(onClick = { confirmDeleteId = activeStory.id }) {
                                    Icon(Icons.Default.DeleteOutline, contentDescription = "Delete Story", tint = Color.White)
                                }
                            }
                        }
                        IconButton(onClick = onClose) {
                            Icon(Icons.Default.Close, contentDescription = "Close Story", tint = Color.White)
                        }
                    }
                }

                if (activeStory.musicUrl.isNotBlank()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    MusicAudioPlayerBanner(
                        musicTitle = activeStory.musicTitle,
                        musicArtist = activeStory.musicArtist,
                        musicUrl = activeStory.musicUrl,
                        darkTheme = true,
                        autoPlayWhenActive = true,
                        isActive = !holdTimer,
                        soundOn = soundOn,
                        onToggleSound = onToggleSound
                    )
                }
            }

            // Bottom Caption + Actions (Views for owner / Reactions + Reply for viewers)
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))
                        )
                    )
                    .padding(horizontal = 14.dp, vertical = 14.dp)
            ) {
                if (activeStory.mediaType != "text" && activeStory.text.isNotBlank()) {
                    Text(
                        text = activeStory.text,
                        color = Color.White,
                        fontSize = 14.sp,
                        modifier = Modifier.padding(bottom = 10.dp)
                    )
                }

                if (!sentToast.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Emerald600,
                        modifier = Modifier.padding(bottom = 8.dp)
                    ) {
                        Text(
                            text = sentToast!!,
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                        )
                    }
                }

                if (isOwner) {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color.White.copy(alpha = 0.16f),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                viewersSheetOpen = true
                                viewersLoading = true
                                scope.launch {
                                    viewers = repository.loadStoryViewers(activeStory.id)
                                    viewersLoading = false
                                }
                            }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Visibility, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "${activeStory.viewsCount} view${if (activeStory.viewsCount == 1L) "" else "s"} · Tap to see viewers",
                                    color = Color.White,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                } else {
                    // Quick emoji reactions
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.padding(bottom = 8.dp)
                    ) {
                        Validation.STORY_REACTIONS.forEach { emoji ->
                            Surface(
                                shape = CircleShape,
                                color = Color.White.copy(alpha = 0.18f),
                                modifier = Modifier
                                    .size(38.dp)
                                    .clickable {
                                        onMarkViewed(activeStory.id, emoji)
                                        sentToast = "Reacted $emoji"
                                    }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(emoji, fontSize = 18.sp)
                                }
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        OutlinedTextField(
                            value = replyText,
                            onValueChange = { replyText = it.take(300) },
                            placeholder = { Text("Reply to ${activeGroup.authorName}...", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp) },
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                focusedBorderColor = Emerald600,
                                unfocusedBorderColor = Color.White.copy(alpha = 0.35f)
                            ),
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(999.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        IconButton(
                            enabled = replyText.isNotBlank(),
                            onClick = {
                                val msg = replyText.trim()
                                replyText = ""
                                scope.launch {
                                    runCatching { onSendStoryReply(authorProfile, activeStory, msg) }
                                        .onSuccess { sentToast = "Reply sent to @${activeGroup.authorHandle}" }
                                        .onFailure { sentToast = it.message ?: "Could not send reply" }
                                }
                            },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Emerald600, CircleShape)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send reply", tint = Color.White, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }
    }

    if (viewersSheetOpen) {
        ModalBottomSheet(onDismissRequest = { viewersSheetOpen = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 8.dp)
            ) {
                Text(
                    text = "Viewed by (${viewers.size})",
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                    color = Slate900
                )
                Spacer(modifier = Modifier.height(10.dp))
                HorizontalDivider(color = Slate200)
                Spacer(modifier = Modifier.height(8.dp))
                if (viewersLoading) {
                    Text("Loading viewers...", fontSize = 13.sp, color = Slate500, modifier = Modifier.padding(vertical = 18.dp))
                } else if (viewers.isEmpty()) {
                    Text("No views yet.", fontSize = 13.sp, color = Slate500, modifier = Modifier.padding(vertical = 18.dp))
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 320.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(viewers, key = { it.uid }) { v ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    UserAvatar(avatarUrl = v.viewerAvatar, name = v.viewerName, size = 36.dp)
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column {
                                        Text(v.viewerName, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                                        Text(
                                            text = "@${v.viewerHandle} · ${Validation.formatRelativeTime(v.viewedAt)}",
                                            fontSize = 11.sp,
                                            color = Slate500
                                        )
                                    }
                                }
                                if (v.reaction.isNotBlank()) {
                                    Text(v.reaction, fontSize = 18.sp)
                                }
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(18.dp))
            }
        }
    }
}
