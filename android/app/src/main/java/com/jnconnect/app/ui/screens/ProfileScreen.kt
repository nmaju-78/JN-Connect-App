package com.jnconnect.app.ui.screens

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PrivacyLevel
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.MusicAudioPlayerBanner
import com.jnconnect.app.ui.components.AnimatedReactionEmoji
import com.jnconnect.app.ui.components.ReactionBadgesRow
import com.jnconnect.app.ui.components.ReactionPickerBar
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.components.rememberImageModel
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.ui.video.VisibilityVideoPlayer
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.launch
import kotlin.math.abs

@Composable
fun ProfileScreen(
    currentUser: PublicProfile,
    targetProfile: PublicProfile,
    posts: List<Post>,
    pages: List<Page> = emptyList(),
    isFollowing: Boolean,
    postReactions: Map<String, String> = emptyMap(),
    soundOn: Boolean,
    onToggleSound: () -> Unit,
    onToggleReaction: (Post, String) -> Unit = { _, _ -> },
    onOpenComments: (Post) -> Unit = {},
    repository: JnRepository,
    openEditorInitially: Boolean = false,
    openCreatePageInitially: Boolean = false,
    onConsumeOpenCreatePage: () -> Unit = {},
    onBack: (() -> Unit)? = null,
    onOpenSettings: () -> Unit,
    onOpenPage: (String) -> Unit = {},
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenChat: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onBlockUser: (PublicProfile) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isMe = currentUser.uid == targetProfile.uid
    val userPosts = remember(posts, targetProfile.uid) {
        posts.filter { it.authorUid == targetProfile.uid }
    }
    val profilePages = remember(pages, targetProfile.uid) {
        pages.filter { it.ownerUid == targetProfile.uid }
    }
    var editorOpen by remember(openEditorInitially) { mutableStateOf(openEditorInitially) }
    var createPageOpen by remember { mutableStateOf(openCreatePageInitially && isMe) }
    LaunchedEffect(openCreatePageInitially, isMe) {
        if (openCreatePageInitially && isMe) {
            createPageOpen = true
            onConsumeOpenCreatePage()
        }
    }
    val listState = rememberLazyListState()

    val activeVideoPostId by remember(userPosts) {
        derivedStateOf {
            val layoutInfo = listState.layoutInfo
            val viewportCenter = (layoutInfo.viewportStartOffset + layoutInfo.viewportEndOffset) / 2
            var bestPostId: String? = null
            var bestDistance = Int.MAX_VALUE
            for (item in layoutInfo.visibleItemsInfo) {
                val key = item.key as? String ?: continue
                val post = userPosts.firstOrNull { it.id == key } ?: continue
                if (post.mediaType != "video" || post.mediaUrl.isBlank()) continue
                val visibleTop = maxOf(item.offset, layoutInfo.viewportStartOffset)
                val visibleBottom = minOf(item.offset + item.size, layoutInfo.viewportEndOffset)
                val visibleHeight = visibleBottom - visibleTop
                if (item.size <= 0 || visibleHeight < item.size * 0.45f) continue
                val dist = abs((item.offset + item.size / 2) - viewportCenter)
                if (dist < bestDistance) {
                    bestDistance = dist
                    bestPostId = post.id
                }
            }
            bestPostId
        }
    }

    fun canSee(level: PrivacyLevel): Boolean = when {
        isMe -> true
        level == PrivacyLevel.PUBLIC -> true
        level == PrivacyLevel.FOLLOWERS -> isFollowing
        else -> false
    }

    LazyColumn(
        state = listState,
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            JnCard {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(140.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(
                            Brush.linearGradient(
                                listOf(Emerald600, Slate900)
                            )
                        )
                ) {
                    val coverModel = rememberImageModel(targetProfile.coverUrl)
                    if (coverModel != null) {
                        AsyncImage(
                            model = coverModel,
                            contentDescription = "Cover photo",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                    if (onBack != null) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .padding(6.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                        }
                    }
                    if (isMe) {
                        IconButton(
                            onClick = onOpenSettings,
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(6.dp)
                        ) {
                            Icon(Icons.Default.Settings, contentDescription = "Settings", tint = Color.White)
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        UserAvatar(targetProfile.avatarUrl, targetProfile.displayName, 64.dp)
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text(targetProfile.displayName, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Slate900)
                            Text("@${targetProfile.handle}", fontSize = 12.sp, color = Slate500, fontFamily = FontFamily.Monospace)
                        }
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    StatCol("Posts", targetProfile.postsCount)
                    StatCol("Followers", targetProfile.followersCount)
                    StatCol("Following", targetProfile.followingCount)
                }

                Spacer(modifier = Modifier.height(14.dp))
                if (isMe) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { editorOpen = true },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Edit Profile", fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { createPageOpen = true },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Flag, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Create Page", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                        }
                    }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        JnPrimaryButton(
                            text = if (isFollowing) "Following" else "Follow",
                            onClick = { onToggleFollow(targetProfile) },
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedButton(
                            onClick = { onOpenChat(targetProfile) },
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text("Chat", fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { onOpenSendMoney(targetProfile) },
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text("Pay", fontSize = 12.sp, color = Emerald700)
                        }
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    TextButton(onClick = { onBlockUser(targetProfile) }) {
                        Icon(Icons.Default.Block, contentDescription = null, tint = Rose600, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Block User", color = Rose600, fontSize = 12.sp)
                    }
                }
            }
        }

        // About Info with Privacy Controls
        item {
            JnCard {
                Text("About", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                Spacer(modifier = Modifier.height(8.dp))
                if (canSee(targetProfile.privacyBio) && targetProfile.bio.isNotBlank()) {
                    Text(targetProfile.bio, fontSize = 13.sp, color = Slate700)
                    Spacer(modifier = Modifier.height(8.dp))
                }
                if (canSee(targetProfile.privacyWork) && targetProfile.work.isNotBlank()) {
                    ProfileInfoRow(Icons.Default.Work, targetProfile.work)
                }
                if (canSee(targetProfile.privacySchool) && targetProfile.school.isNotBlank()) {
                    ProfileInfoRow(Icons.Default.School, targetProfile.school)
                }
                if (canSee(targetProfile.privacyRelationship) && targetProfile.relationshipStatus.isNotBlank()) {
                    ProfileInfoRow(Icons.Default.Favorite, targetProfile.relationshipStatus)
                }
                if (canSee(targetProfile.privacyLocation) && targetProfile.location.isNotBlank()) {
                    ProfileInfoRow(Icons.Default.LocationOn, targetProfile.location)
                }
                if (targetProfile.bio.isBlank() && targetProfile.work.isBlank() && targetProfile.school.isBlank() && targetProfile.location.isBlank()) {
                    Text("No profile details added yet.", fontSize = 12.sp, color = Slate500)
                }
            }
        }

        // Pages managed from Profile
        item(key = "profile_pages_section") {
            JnCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Pages (${profilePages.size})",
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp,
                        color = Slate900
                    )
                    if (isMe) {
                        TextButton(onClick = { createPageOpen = true }) {
                            Icon(Icons.Default.Add, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Create Page", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                        }
                    }
                }
                if (profilePages.isEmpty()) {
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = if (isMe) {
                            "Launch a public Page from your Profile for your brand, shop, or community."
                        } else {
                            "No public Pages created yet."
                        },
                        fontSize = 12.sp,
                        color = Slate500
                    )
                } else {
                    Spacer(modifier = Modifier.height(8.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        profilePages.forEach { pg ->
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = Slate100,
                                border = BorderStroke(1.dp, Slate200),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onOpenPage(pg.id) }
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    UserAvatar(avatarUrl = pg.avatarUrl, name = pg.name, size = 40.dp)
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = pg.name,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.sp,
                                            color = Slate900,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "@${pg.handle} · ${pg.followersCount} followers",
                                            fontSize = 11.sp,
                                            color = Slate500,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Text(
                                        text = if (isMe) "Manage" else "Open",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Emerald700
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        item {
            Text("Posts (${userPosts.size})", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
        }
        items(userPosts, key = { it.id }) { post ->
            var showReactions by remember(post.id) { mutableStateOf(false) }
            val myReaction = postReactions[post.id]

            JnCard {
                if (post.caption.isNotBlank()) {
                    val isShortStatus = post.mediaType == "text" && post.caption.length <= 140
                    Text(
                        text = post.caption,
                        fontSize = if (isShortStatus) 16.sp else 13.sp,
                        lineHeight = if (isShortStatus) 22.sp else 19.sp,
                        color = Slate900
                    )
                }
                if (post.mediaType == "photo" && post.mediaUrl.isNotBlank()) {
                    if (post.caption.isNotBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                    }
                    AsyncImage(
                        model = rememberImageModel(post.mediaUrl),
                        contentDescription = post.caption,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 400.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(Slate100)
                    )
                    if (post.musicUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        MusicAudioPlayerBanner(
                            musicTitle = post.musicTitle,
                            musicArtist = post.musicArtist,
                            musicUrl = post.musicUrl,
                            autoPlayWhenActive = false,
                            soundOn = soundOn,
                            onToggleSound = onToggleSound
                        )
                    }
                } else if (post.mediaType == "video" && post.mediaUrl.isNotBlank()) {
                    if (post.caption.isNotBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                    }
                    VisibilityVideoPlayer(
                        mediaUrl = post.mediaUrl,
                        isActive = activeVideoPostId == post.id,
                        soundOn = soundOn,
                        onToggleSound = onToggleSound,
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(4f / 5f)
                            .clip(RoundedCornerShape(14.dp))
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))
                ReactionBadgesRow(
                    reactionCounts = post.reactionCounts,
                    totalLikes = post.likesCount,
                    onClick = { showReactions = !showReactions }
                )

                if (showReactions) {
                    Spacer(modifier = Modifier.height(6.dp))
                    ReactionPickerBar(
                        currentReaction = myReaction,
                        onSelectEmoji = { emoji ->
                            onToggleReaction(post, emoji)
                            showReactions = false
                        }
                    )
                }

                Spacer(modifier = Modifier.height(6.dp))
                HorizontalDivider(color = Slate200)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { showReactions = !showReactions }) {
                        if (!myReaction.isNullOrBlank()) {
                            AnimatedReactionEmoji(emoji = myReaction, fontSize = 16.sp)
                        } else {
                            Icon(
                                imageVector = Icons.Default.FavoriteBorder,
                                contentDescription = "React",
                                tint = Slate700,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (myReaction != null) "Reacted" else "React",
                            color = if (myReaction != null) Emerald700 else Slate700,
                            fontSize = 12.sp,
                            fontWeight = if (myReaction != null) FontWeight.SemiBold else FontWeight.Normal
                        )
                    }
                    TextButton(onClick = { onOpenComments(post) }) {
                        Icon(
                            imageVector = Icons.Default.ChatBubbleOutline,
                            contentDescription = "Comments",
                            tint = Slate700,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("${post.commentsCount}", color = Slate700, fontSize = 12.sp)
                    }
                    if ((post.mediaType == "photo" || post.mediaType == "video") && post.mediaUrl.isNotBlank()) {
                        TextButton(onClick = {
                            val isVideo = post.mediaType == "video"
                            Toast.makeText(
                                context,
                                if (isVideo) "Downloading video..." else "Downloading image...",
                                Toast.LENGTH_SHORT
                            ).show()
                            scope.launch {
                                val (_, msg) = repository.downloadMediaToGallery(
                                    context = context,
                                    mediaUrl = post.mediaUrl,
                                    filenameBase = "jn-${post.mediaType}-${post.authorHandle}-${post.id.take(6)}",
                                    isVideo = isVideo
                                )
                                Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
                            }
                        }) {
                            Icon(
                                imageVector = Icons.Default.Download,
                                contentDescription = if (post.mediaType == "video") "Download video" else "Download photo",
                                tint = Emerald700,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Save", color = Emerald700, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }

    if (editorOpen && isMe) {
        EditProfileModalSheet(
            profile = currentUser,
            repository = repository,
            onDismiss = { editorOpen = false }
        )
    }

    if (createPageOpen && isMe) {
        PageEditorBottomSheet(
            currentUser = currentUser,
            initialPage = null,
            repository = repository,
            onDismiss = { createPageOpen = false },
            onSaved = { createPageOpen = false }
        )
    }
}

@Composable
private fun StatCol(label: String, value: Long) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text("$value", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
        Text(label, fontSize = 11.sp, color = Slate500)
    }
}

@Composable
private fun ProfileInfoRow(icon: ImageVector, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 4.dp)) {
        Icon(icon, contentDescription = null, tint = Slate500, modifier = Modifier.size(16.dp))
        Spacer(modifier = Modifier.width(8.dp))
        Text(text, fontSize = 13.sp, color = Slate700)
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun EditProfileModalSheet(
    profile: PublicProfile,
    repository: JnRepository,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var displayName by remember { mutableStateOf(profile.displayName) }
    var handle by remember { mutableStateOf(profile.handle) }
    var bio by remember { mutableStateOf(profile.bio) }
    var work by remember { mutableStateOf(profile.work) }
    var school by remember { mutableStateOf(profile.school) }
    var relationshipStatus by remember { mutableStateOf(profile.relationshipStatus) }
    var location by remember { mutableStateOf(profile.location) }
    var avatarUrl by remember { mutableStateOf(profile.avatarUrl) }
    var coverUrl by remember { mutableStateOf(profile.coverUrl) }
    var privacyBio by remember { mutableStateOf(profile.privacyBio) }
    var privacyWork by remember { mutableStateOf(profile.privacyWork) }
    var privacySchool by remember { mutableStateOf(profile.privacySchool) }
    var privacyRel by remember { mutableStateOf(profile.privacyRelationship) }
    var privacyLocation by remember { mutableStateOf(profile.privacyLocation) }
    var saving by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                runCatching { repository.api.compressImageUriToDataUrl(context, uri, 512, 240_000) }
                    .onSuccess { avatarUrl = it }
                    .onFailure { errorMsg = it.message }
            }
        }
    }
    val coverPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                runCatching { repository.api.compressImageUriToDataUrl(context, uri, 1080, 320_000) }
                    .onSuccess { coverUrl = it }
                    .onFailure { errorMsg = it.message }
            }
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Edit Profile & Privacy", fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Slate900)

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = { avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Avatar", fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = { coverPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Cover Photo", fontSize = 12.sp)
                }
            }

            OutlinedTextField(value = displayName, onValueChange = { displayName = it.take(60) }, label = { Text("Full Name") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
            OutlinedTextField(value = handle, onValueChange = { handle = Validation.sanitizeHandle(it) }, label = { Text("Username") }, prefix = { Text("@") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))

            OutlinedTextField(value = bio, onValueChange = { bio = it.take(240) }, label = { Text("Bio / About Me") }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
            PrivacyRow("Bio Visibility", privacyBio) { privacyBio = it }

            OutlinedTextField(value = work, onValueChange = { work = it.take(80) }, label = { Text("Work / Occupation") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
            PrivacyRow("Work Visibility", privacyWork) { privacyWork = it }

            OutlinedTextField(value = school, onValueChange = { school = it.take(80) }, label = { Text("College / School") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
            PrivacyRow("School Visibility", privacySchool) { privacySchool = it }

            Text("Relationship Status", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Validation.RELATIONSHIP_OPTIONS.forEach { opt ->
                    FilterChip(
                        selected = relationshipStatus == opt,
                        onClick = { relationshipStatus = opt },
                        label = { Text(opt.ifBlank { "None" }, fontSize = 11.sp) }
                    )
                }
            }
            PrivacyRow("Relationship Visibility", privacyRel) { privacyRel = it }

            OutlinedTextField(value = location, onValueChange = { location = it.take(60) }, label = { Text("Location") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
            PrivacyRow("Location Visibility", privacyLocation) { privacyLocation = it }

            if (!errorMsg.isNullOrBlank()) {
                Text(errorMsg!!, color = Rose600, fontSize = 12.sp)
            }

            JnPrimaryButton(
                text = if (saving) "Saving..." else "Save Profile Changes",
                enabled = !saving,
                onClick = {
                    scope.launch {
                        saving = true; errorMsg = null
                        runCatching {
                            repository.updateProfile(
                                profile, displayName, handle, bio, work, school,
                                relationshipStatus, location, avatarUrl, coverUrl,
                                privacyBio, privacyWork, privacySchool, privacyRel, privacyLocation
                            )
                        }.onSuccess { onDismiss() }
                            .onFailure { errorMsg = it.message }
                        saving = false
                    }
                }
            )
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun PrivacyRow(label: String, selected: PrivacyLevel, onSelect: (PrivacyLevel) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, fontSize = 11.sp, color = Slate500)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            PrivacyLevel.entries.forEach { lvl ->
                FilterChip(
                    selected = selected == lvl,
                    onClick = { onSelect(lvl) },
                    label = { Text(lvl.label, fontSize = 10.sp) }
                )
            }
        }
    }
}
