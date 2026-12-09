package com.jnconnect.app.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.TextFields
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.components.rememberImageModel
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.ReelsDark
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.ui.video.VisibilityVideoPlayer
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs

@Composable
fun FeedScreen(
    currentUser: PublicProfile,
    posts: List<Post>,
    profiles: List<PublicProfile>,
    followingIds: Set<String>,
    likedPostIds: Set<String>,
    blockedUids: Set<String>,
    soundOn: Boolean,
    onToggleSound: () -> Unit,
    onOpenCompose: (String) -> Unit,
    onToggleLike: (Post) -> Unit,
    onOpenComments: (Post) -> Unit,
    onDeletePost: (Post) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenChat: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onViewProfile: (PublicProfile) -> Unit
) {
    var selectedFilter by remember { mutableStateOf("all") }
    val visiblePosts = remember(posts, blockedUids, followingIds, currentUser.uid, selectedFilter) {
        posts.filter { post ->
            if (post.authorUid in blockedUids) return@filter false
            when (selectedFilter) {
                "following" -> post.authorUid in followingIds || post.authorUid == currentUser.uid
                "photos" -> post.mediaType == "photo"
                "videos" -> post.mediaType == "video"
                else -> true
            }
        }
    }
    val listState = rememberLazyListState()

    // Strict visibility calculation: only the single visible video closest to viewport center plays
    val activeVideoPostId by remember(visiblePosts) {
        derivedStateOf {
            val layoutInfo = listState.layoutInfo
            val viewportCenter = (layoutInfo.viewportStartOffset + layoutInfo.viewportEndOffset) / 2
            var bestPostId: String? = null
            var bestDistance = Int.MAX_VALUE

            for (item in layoutInfo.visibleItemsInfo) {
                val key = item.key as? String ?: continue
                val post = visiblePosts.firstOrNull { it.id == key } ?: continue
                if (post.mediaType != "video" || post.mediaUrl.isBlank()) continue
                val itemCenter = item.offset + item.size / 2
                val visibleTop = maxOf(item.offset, layoutInfo.viewportStartOffset)
                val visibleBottom = minOf(item.offset + item.size, layoutInfo.viewportEndOffset)
                val visibleHeight = visibleBottom - visibleTop
                if (item.size <= 0 || visibleHeight < item.size * 0.45f) continue
                val dist = abs(itemCenter - viewportCenter)
                if (dist < bestDistance) {
                    bestDistance = dist
                    bestPostId = post.id
                }
            }
            bestPostId
        }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item(key = "composer_banner") {
            JnCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    UserAvatar(avatarUrl = currentUser.avatarUrl, name = currentUser.displayName, size = 40.dp)
                    Spacer(modifier = Modifier.width(12.dp))
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Slate100,
                        modifier = Modifier
                            .weight(1f)
                            .clickable { onOpenCompose("photo") }
                    ) {
                        Text(
                            text = "Share a moment, photo, or reel...",
                            color = Slate500,
                            fontSize = 13.sp,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = { onOpenCompose("photo") },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Image, contentDescription = null, modifier = Modifier.size(16.dp), tint = Emerald700)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Photo", fontSize = 12.sp, color = Slate900)
                    }
                    OutlinedButton(
                        onClick = { onOpenCompose("video") },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Movie, contentDescription = null, modifier = Modifier.size(16.dp), tint = Emerald700)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Video Reel", fontSize = 12.sp, color = Slate900)
                    }
                }
            }
        }

        item(key = "feed_filters") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf(
                    "all" to "All",
                    "following" to "Following",
                    "photos" to "Photos",
                    "videos" to "Videos"
                ).forEach { (id, label) ->
                    FilterChip(
                        selected = selectedFilter == id,
                        onClick = { selectedFilter = id },
                        label = { Text(label, fontSize = 12.sp) }
                    )
                }
            }
        }

        if (visiblePosts.isEmpty()) {
            item(key = "empty_feed") {
                JnCard {
                    Text(
                        text = "No posts yet",
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        color = Slate900
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Tap Photo or Video Reel above to publish the first moment.",
                        fontSize = 13.sp,
                        color = Slate500
                    )
                }
            }
        } else {
            items(visiblePosts, key = { it.id }) { post ->
                val authorProfile = remember(profiles, post.authorUid) {
                    profiles.firstOrNull { it.uid == post.authorUid } ?: PublicProfile(
                        uid = post.authorUid,
                        handle = post.authorHandle,
                        displayName = post.authorName,
                        avatarUrl = post.authorAvatar
                    )
                }
                val isOwner = post.authorUid == currentUser.uid
                val isFollowing = post.authorUid in followingIds
                val isLiked = post.id in likedPostIds

                JnCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .weight(1f)
                                .clickable { onViewProfile(authorProfile) }
                        ) {
                            UserAvatar(avatarUrl = post.authorAvatar, name = post.authorName, size = 40.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(
                                    text = post.authorName,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = Slate900,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "@${post.authorHandle} · ${Validation.formatRelativeTime(post.createdAt)}",
                                    fontSize = 11.sp,
                                    color = Slate500
                                )
                            }
                        }

                        if (isOwner) {
                            IconButton(onClick = { onDeletePost(post) }) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "Delete post", tint = Slate500)
                            }
                        } else {
                            TextButton(onClick = { onToggleFollow(authorProfile) }) {
                                Text(
                                    text = if (isFollowing) "Following" else "Follow",
                                    color = if (isFollowing) Slate500 else Emerald700,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }

                    if (post.caption.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = post.caption,
                            fontSize = 14.sp,
                            lineHeight = 20.sp,
                            color = Slate900
                        )
                    }

                    if (post.mediaType == "photo" && post.mediaUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        val photoModel = rememberImageModel(post.mediaUrl)
                        AsyncImage(
                            model = photoModel,
                            contentDescription = post.caption,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(4f / 3f)
                                .clip(RoundedCornerShape(16.dp))
                                .background(Slate100)
                        )
                    } else if (post.mediaType == "video" && post.mediaUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        VisibilityVideoPlayer(
                            mediaUrl = post.mediaUrl,
                            isActive = activeVideoPostId == post.id,
                            soundOn = soundOn,
                            onToggleSound = onToggleSound,
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(4f / 5f)
                                .clip(RoundedCornerShape(16.dp))
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    HorizontalDivider(color = Slate200)
                    Spacer(modifier = Modifier.height(6.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            TextButton(onClick = { onToggleLike(post) }) {
                                Icon(
                                    imageVector = if (isLiked) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                    contentDescription = "Like",
                                    tint = if (isLiked) Rose600 else Slate700,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("${post.likesCount}", color = Slate700, fontSize = 12.sp)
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
                        }

                        if (!isOwner) {
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                TextButton(onClick = { onOpenChat(authorProfile) }) {
                                    Text("Chat", fontSize = 12.sp, color = Slate700)
                                }
                                TextButton(onClick = { onOpenSendMoney(authorProfile) }) {
                                    Icon(
                                        Icons.Default.AccountBalanceWallet,
                                        contentDescription = null,
                                        tint = Emerald700,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Pay", fontSize = 12.sp, color = Emerald700, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ReelsScreen(
    currentUser: PublicProfile,
    posts: List<Post>,
    profiles: List<PublicProfile>,
    followingIds: Set<String>,
    likedPostIds: Set<String>,
    blockedUids: Set<String>,
    soundOn: Boolean,
    onToggleSound: () -> Unit,
    onOpenComposeVideo: () -> Unit,
    onToggleLike: (Post) -> Unit,
    onOpenComments: (Post) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit
) {
    val reels = remember(posts, blockedUids) {
        posts.filter { it.mediaType == "video" && it.mediaUrl.isNotBlank() && it.authorUid !in blockedUids }
    }

    if (reels.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ReelsDark)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("No Video Reels Yet", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text("Upload a vertical video from your phone gallery.", color = Color.White.copy(alpha = 0.7f), fontSize = 13.sp)
                Spacer(modifier = Modifier.height(16.dp))
                JnPrimaryButton(text = "Upload Video Reel", onClick = onOpenComposeVideo)
            }
        }
        return
    }

    val pagerState = rememberPagerState(pageCount = { reels.size })

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ReelsDark)
    ) {
        VerticalPager(
            state = pagerState,
            modifier = Modifier.fillMaxSize()
        ) { page ->
            val reel = reels[page]
            val author = profiles.firstOrNull { it.uid == reel.authorUid } ?: PublicProfile(
                uid = reel.authorUid,
                handle = reel.authorHandle,
                displayName = reel.authorName,
                avatarUrl = reel.authorAvatar
            )
            val isLiked = reel.id in likedPostIds
            val isFollowing = reel.authorUid in followingIds
            val isOwner = reel.authorUid == currentUser.uid

            Box(modifier = Modifier.fillMaxSize()) {
                VisibilityVideoPlayer(
                    mediaUrl = reel.mediaUrl,
                    isActive = pagerState.settledPage == page,
                    soundOn = soundOn,
                    onToggleSound = onToggleSound,
                    cropFill = true,
                    modifier = Modifier.fillMaxSize()
                )

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.BottomCenter)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))
                            )
                        )
                        .padding(start = 16.dp, end = 74.dp, top = 48.dp, bottom = 22.dp)
                ) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            UserAvatar(avatarUrl = reel.authorAvatar, name = reel.authorName, size = 34.dp)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "@${reel.authorHandle}",
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                            if (!isOwner) {
                                Spacer(modifier = Modifier.width(10.dp))
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (isFollowing) Color.White.copy(alpha = 0.18f) else Emerald600,
                                    modifier = Modifier.clickable { onToggleFollow(author) }
                                ) {
                                    Text(
                                        text = if (isFollowing) "Following" else "Follow",
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                        if (reel.caption.isNotBlank()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = reel.caption,
                                color = Color.White.copy(alpha = 0.92f),
                                fontSize = 13.sp,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }

                Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 12.dp, bottom = 72.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IconButton(
                            onClick = { onToggleLike(reel) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Color.Black.copy(alpha = 0.45f), CircleShape)
                        ) {
                            Icon(
                                imageVector = if (isLiked) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                contentDescription = "Like reel",
                                tint = if (isLiked) Rose600 else Color.White
                            )
                        }
                        Text("${reel.likesCount}", color = Color.White, fontSize = 11.sp)
                    }

                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IconButton(
                            onClick = { onOpenComments(reel) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Color.Black.copy(alpha = 0.45f), CircleShape)
                        ) {
                            Icon(Icons.Default.ChatBubbleOutline, contentDescription = "Comment", tint = Color.White)
                        }
                        Text("${reel.commentsCount}", color = Color.White, fontSize = 11.sp)
                    }

                    if (!isOwner) {
                        IconButton(
                            onClick = { onOpenSendMoney(author) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Emerald600, CircleShape)
                        ) {
                            Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Send Naira", tint = Color.White)
                        }
                    }

                    IconButton(
                        onClick = onOpenComposeVideo,
                        modifier = Modifier
                            .size(44.dp)
                            .background(Color.White.copy(alpha = 0.2f), CircleShape)
                    ) {
                        Icon(Icons.Default.Add, contentDescription = "Create Reel", tint = Color.White)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ComposeBottomSheet(
    defaultMediaType: String,
    repository: JnRepository,
    currentUser: PublicProfile,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var mediaType by remember(defaultMediaType) { mutableStateOf(defaultMediaType) }
    var category by remember(defaultMediaType) {
        mutableStateOf(
            when (defaultMediaType) {
                "video" -> "Reel"
                "text" -> "Update"
                else -> "Moment"
            }
        )
    }
    var caption by remember { mutableStateOf("") }
    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    var progress by remember { mutableFloatStateOf(0f) }
    var publishing by remember { mutableStateOf(false) }
    var uploadJob by remember { mutableStateOf<Job?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val mediaPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            selectedUri = uri
            val mime = context.contentResolver.getType(uri).orEmpty()
            if (mime.startsWith("video/")) {
                mediaType = "video"
            } else if (mime.startsWith("image/")) {
                mediaType = "photo"
            }
            category = if (mediaType == "video") "Reel" else "Moment"
            errorMsg = null
        }
    }

    ModalBottomSheet(onDismissRequest = { if (!publishing) onDismiss() }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .padding(horizontal = 20.dp, vertical = 12.dp)
        ) {
            Text("Create Post or Video Reel", fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Slate900)
            Spacer(modifier = Modifier.height(10.dp))

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = mediaType == "text",
                    enabled = !publishing,
                    onClick = { mediaType = "text"; category = "Update"; selectedUri = null },
                    label = { Text("Text") },
                    leadingIcon = { Icon(Icons.Default.TextFields, contentDescription = null, modifier = Modifier.size(16.dp)) }
                )
                FilterChip(
                    selected = mediaType == "photo",
                    enabled = !publishing,
                    onClick = {
                        mediaType = "photo"
                        category = "Moment"
                        mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    label = { Text("Photo") },
                    leadingIcon = { Icon(Icons.Default.Image, contentDescription = null, modifier = Modifier.size(16.dp)) }
                )
                FilterChip(
                    selected = mediaType == "video",
                    enabled = !publishing,
                    onClick = {
                        mediaType = "video"
                        category = "Reel"
                        mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                    },
                    label = { Text("Video Reel") },
                    leadingIcon = { Icon(Icons.Default.Movie, contentDescription = null, modifier = Modifier.size(16.dp)) }
                )
            }

            if (selectedUri != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Surface(shape = RoundedCornerShape(12.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = if (mediaType == "video") "Video selected and ready for 4 MB chunked upload (up to 100 MB)." else "Photo selected and ready to upload.",
                        color = Emerald700,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = caption,
                onValueChange = { caption = it.take(Validation.CAPTION_MAX) },
                enabled = !publishing,
                label = { Text("Write a caption...") },
                minLines = 3,
                maxLines = 5,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )

            Spacer(modifier = Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Category", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Slate500)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Moment", "Reel", "Update").forEach { cat ->
                        FilterChip(
                            selected = category == cat,
                            enabled = !publishing,
                            onClick = { category = cat },
                            label = { Text(cat, fontSize = 11.sp) }
                        )
                    }
                }
            }

            if (publishing && mediaType != "text") {
                Spacer(modifier = Modifier.height(10.dp))
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier.fillMaxWidth(),
                    color = Emerald600
                )
                Text(
                    text = "Uploading media... ${(progress * 100).toInt()}%",
                    fontSize = 12.sp,
                    color = Slate500,
                    modifier = Modifier.padding(top = 4.dp)
                )
            }

            if (!errorMsg.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(errorMsg!!, color = Rose600, fontSize = 12.sp)
            }

            Spacer(modifier = Modifier.height(14.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (publishing) {
                    OutlinedButton(
                        onClick = {
                            uploadJob?.cancel()
                            uploadJob = null
                            publishing = false
                            progress = 0f
                            errorMsg = "Upload cancelled."
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.height(50.dp)
                    ) {
                        Text("Cancel", color = Slate700, fontWeight = FontWeight.SemiBold)
                    }
                }
                Box(modifier = Modifier.weight(1f)) {
                    JnPrimaryButton(
                        text = if (publishing) "Publishing..." else "Publish Now",
                        enabled = !publishing,
                        onClick = {
                            if (mediaType != "text" && selectedUri == null) {
                                errorMsg = "Select a ${if (mediaType == "video") "video" else "photo"} from your Tecno gallery first."
                                return@JnPrimaryButton
                            }
                            uploadJob = scope.launch {
                                publishing = true
                                progress = 0f
                                errorMsg = null
                                try {
                                    repository.publishPost(context, currentUser, caption, mediaType, selectedUri, category) { p ->
                                        progress = p
                                    }
                                    onDismiss()
                                } catch (ce: CancellationException) {
                                    errorMsg = "Upload cancelled."
                                } catch (err: Exception) {
                                    errorMsg = err.message ?: "Unable to publish post."
                                } finally {
                                    publishing = false
                                    uploadJob = null
                                }
                            }
                        }
                    )
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CommentsBottomSheet(
    post: Post,
    currentUser: PublicProfile,
    repository: JnRepository,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val comments by repository.observePostComments(post.id).collectAsState(initial = emptyList())
    var commentText by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .padding(horizontal = 16.dp, vertical = 8.dp)
        ) {
            Text(
                text = "Comments on ${post.authorName}'s post",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                color = Slate900
            )
            Spacer(modifier = Modifier.height(10.dp))

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 120.dp, max = 320.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (comments.isEmpty()) {
                    item {
                        Text("No comments yet. Start the conversation.", color = Slate500, fontSize = 13.sp)
                    }
                } else {
                    items(comments, key = { it.id }) { comment ->
                        Row(verticalAlignment = Alignment.Top) {
                            UserAvatar(avatarUrl = comment.authorAvatar, name = comment.authorName, size = 32.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(comment.authorName, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(Validation.formatRelativeTime(comment.createdAt), fontSize = 11.sp, color = Slate500)
                                }
                                Text(comment.text, fontSize = 13.sp, color = Slate700)
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = commentText,
                    onValueChange = { commentText = it.take(Validation.COMMENT_MAX) },
                    placeholder = { Text("Add a comment...") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                IconButton(
                    enabled = commentText.isNotBlank() && !sending,
                    onClick = {
                        scope.launch {
                            sending = true
                            runCatching { repository.addComment(post, currentUser, commentText) }
                                .onSuccess { commentText = "" }
                            sending = false
                        }
                    },
                    modifier = Modifier
                        .size(46.dp)
                        .background(Emerald600, RoundedCornerShape(14.dp))
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send comment", tint = Color.White)
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}
